import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@api/activeProvider', () => ({ getActiveBookmaker: () => 'betfair' }))
vi.mock('electron', () => ({ app: { getPath: () => '/tmp' }, session: {}, safeStorage: {} }))
vi.mock('@telegram/index', () => ({ telegramNotifier: { notifyBetPlaced: vi.fn() } }))
vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import type { BetRecord, BettingProvider, PlaceBetResult, Signal } from '@bolt-types/index'
import { StorageManager } from '@storage/index'
import { ExecutionEngine } from '../../src/execution/ExecutionEngine'
import { killSwitch } from '../../src/execution/killSwitch'
import { NotFoundBackoff, OrderReconciliationService, type OrderReferenceLookup, type ReconciliationStorage } from '../../src/execution/OrderReconciliationService'
import { realGate } from '../../src/execution/realGate'
import { openRealGate } from '../helpers/liveGate'

/** RC-R02, FU-G01-C: an exception before the request that makes the order is "not sent"; after it, uncertain. */
const SIGNAL = { strategyId: 's', strategyName: 'S', eventId: 'e', marketId: 'm', selectionId: 'x', selectionName: 'X', side: 'BACK', odds: 2, orderOdds: 2, stake: 10 } as Signal

describe('FU-G01-C — exceptions of a placement', () => {
  let dir: string
  let storage: StorageManager
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-r02-'))
    storage = new StorageManager()
    storage.setBookmaker('betfair')
    await storage.initialize(dir)
    await openRealGate(storage)
  })
  afterEach(async () => {
    await storage.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const execute = async (placeBet: () => Promise<PlaceBetResult>, reviewed: boolean): Promise<{ result: PlaceBetResult; stored: BetRecord }> => {
    const engine = new ExecutionEngine()
    engine.setMode('REAL')
    const provider = { placeBet, isConnected: () => true, ...(reviewed ? { gatesEveryCreate: true } : {}) } as unknown as BettingProvider
    const result = await engine.execute(SIGNAL, provider, storage, 'A v B', 'MO')
    return { result, stored: (await storage.getBets())[0] }
  }

  it('failing read before the order → NOT_SENT: no exposure, kill switch untouched, a new order is possible', async () => {
    const { result, stored } = await execute(async () => { throw new Error('book unavailable') }, true)
    expect(result).toMatchObject({ success: false, status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'PRE_SEND_ERROR' } })
    expect(stored).toMatchObject({ status: 'REJECTED', statusMessage: expect.stringContaining('book unavailable') })
    expect(await storage.getOpenExposure('REAL')).toBe(0)
    expect(killSwitch.isActive()).toBe(false)
    expect((await storage.getOrderEvents(stored.id)).map((event) => event.outcome).filter(Boolean)).toEqual(['PLACE', 'NOT_SENT'])
    expect((await execute(async () => ({ success: true, status: 'ACCEPTED', betId: '1' }), true)).result.status).toBe('ACCEPTED')
  })

  it.each([
    ['after the gate let the order go', async () => { realGate.blockMutation('POST'); throw new Error('ECONNRESET') }, true],
    ['of an adapter that was not reviewed', async () => { throw new Error('ECONNRESET') }, false]
  ] as Array<[string, () => Promise<PlaceBetResult>, boolean]>)('exception %s → UNKNOWN, exposure kept, no resend', async (_name, place, reviewed) => {
    const { result, stored } = await execute(place, reviewed)
    expect(result.status).toBe('UNKNOWN')
    expect(result.rejectionEvidence).toBeUndefined()
    expect(stored.status).toBe('UNKNOWN')
    expect(await storage.getOpenExposure('REAL')).toBe(10)
    expect(killSwitch.isActive()).toBe(true)
  })

  it('a request refused by the gate, or a cancellation, is not an order that left', async () => {
    const { result } = await execute(async () => {
      realGate.blockMutation('DELETE', 'cancel')
      throw new Error('late read')
    }, true)
    expect(result.rejectionEvidence).toEqual({ kind: 'NOT_SENT', reason: 'PRE_SEND_ERROR' })
  })

  it('a cancellation of another order meanwhile does not make this failure uncertain', async () => {
    let read!: (error: Error) => void
    const placing = execute(() => new Promise((_done, fail) => { read = fail }), true)
    await vi.waitFor(() => expect(read).toBeDefined())
    expect(realGate.blockMutation('DELETE', 'cancel')).toBeNull()
    read(new Error('book unavailable'))
    expect((await placing).result.status).toBe('REJECTED')
  })

  it('what the failed placement left running cannot send the order later', async () => {
    let release!: () => void
    const slow = new Promise<void>((done) => { release = done })
    let late: Promise<unknown> | undefined
    const { result } = await execute(async () => {
      late = slow.then(() => realGate.blockMutation('late POST'))
      throw new Error('preparation timed out')
    }, true)
    expect(result.status).toBe('REJECTED')
    release()
    expect(await late).toMatchObject({ reason: 'REAL_DISABLED', message: expect.stringContaining('envio já encerrado') })
    expect(realGate.blockMutation('another order')).toBeNull()
  })
})

describe('FU-R01-A — orders the provider always answers "not found" for', () => {
  const GRACE = 15 * 60_000
  const at = Date.parse('2026-12-22T10:00:00.000Z')
  const order = (id: string, placedAt: number): BetRecord => ({ id, clientReference: `r-${id}`, mode: 'REAL', status: 'UNKNOWN', stake: 1, placedAt: new Date(placedAt).toISOString() }) as BetRecord

  it('every cycle in the first 15 minutes, then from one minute up to one hour; reported as not found all the time', async () => {
    let now = at
    const backoff = new NotFoundBackoff(GRACE, () => now)
    const asked: number[] = []
    const provider: OrderReferenceLookup = {
      bookmaker: 'magicmarkets', accountKey: 'k', referenceLookupMode: 'REAL',
      findOrdersByClientReference: async () => { asked.push((now - at) / 60_000); return null }
    }
    const storage = { getBookmaker: () => 'magicmarkets', getOrdersAwaitingReconciliation: async () => [order('a', at)], applyReconciliationResult: async () => true } as ReconciliationStorage
    for (; now < at + 24 * 3_600_000; now += 15_000) {
      const report = await new OrderReconciliationService().reconcile(storage, provider, 'REAL', 'k', { backoff })
      expect(report).toMatchObject({ unresolved: 1, outcomes: [{ betId: 'a', outcome: 'not-found' }] })
    }
    expect(asked.filter((minute) => minute < 15)).toHaveLength(60)
    const late = asked.filter((minute) => minute >= 15)
    expect(late.slice(0, 8)).toEqual([15, 16, 18, 22, 30, 46, 78, 138])
    expect(late.slice(8, 11)).toEqual([198, 258, 318])
    expect(late.length).toBeLessThan(32)
  })

  it('any other answer asks again at the next cycle; one order does not slow another down', () => {
    const backoff = new NotFoundBackoff(GRACE, () => at)
    const old = order('a', at - 86_400_000)
    backoff.record(old, true)
    expect([backoff.isWaiting('a'), backoff.isWaiting('b')]).toEqual([true, false])
    backoff.record(old, false)
    expect(backoff.isWaiting('a')).toBe(false)
  })
})
