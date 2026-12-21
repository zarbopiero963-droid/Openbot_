import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@api/activeProvider', () => ({ getActiveBookmaker: () => 'betfair' }))
vi.mock('@telegram/index', () => ({ telegramNotifier: { notifyBetPlaced: vi.fn() } }))
vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import type { BettingProvider, PlaceBetResult, Signal } from '@bolt-types/index'
import { StorageManager } from '@storage/index'
import { ExecutionEngine } from '../../src/execution/ExecutionEngine'

let storage: StorageManager | undefined
let dir: string | undefined
afterEach(async () => {
  if (storage) await storage.close()
  storage = undefined
  if (dir) rmSync(dir, { recursive: true, force: true })
  dir = undefined
})

const signal: Signal = {
  strategyId: 'g01-strategy', strategyName: 'G01', gameId: 'g01-event', eventId: 'g01-event',
  marketId: 'g01-market', marketName: 'Match Odds', selectionId: 'home', selectionName: 'Home',
  side: 'BACK', odds: 2, orderOdds: 2, stake: 5, timestamp: '2026-12-20T10:00:00.000Z', reason: 'RC-G01'
}

async function setup(place: (n: number) => Promise<PlaceBetResult>) {
  dir = mkdtempSync(join(tmpdir(), 'openbot-g01-'))
  storage = new StorageManager()
  storage.setBookmaker('betfair')
  expect((await storage.initialize(dir)).initialized).toBe(true)
  const engine = new ExecutionEngine()
  engine.setMode('REAL')
  let calls = 0
  const placeBet = vi.fn(async () => place(++calls))
  const provider = { placeBet, createClientReference: () => `ref-${calls + 1}` } as unknown as BettingProvider
  return { engine, provider, placeBet, storage }
}

async function rows(s: StorageManager) {
  return (await s.getBets()).filter((b) => b.strategyId === signal.strategyId)
}

describe('RC-G01 — REAL placement outcomes in ExecutionEngine (mock provider; LIVE OFF)', () => {
  it('a provider REJECTED without evidence is stored as UNKNOWN and blocks a resend', async () => {
    const { engine, provider, placeBet, storage: s } = await setup(async () => ({ success: false, status: 'REJECTED', error: 'HTTP 504 gateway timeout' }))
    const first = await engine.execute(signal, provider, s, 'Home v Away', 'Match Odds')
    expect(first).toMatchObject({ success: false, status: 'UNKNOWN' })
    const second = await engine.execute(signal, provider, s, 'Home v Away', 'Match Odds')
    expect(second.success).toBe(false)
    expect(placeBet).toHaveBeenCalledTimes(1)
    const stored = await rows(s)
    expect(stored).toHaveLength(1)
    expect(stored[0]).toMatchObject({ status: 'UNKNOWN', mode: 'REAL' })
    expect(stored[0].clientReference).toBeTruthy()
    expect((await s.getOrdersAwaitingReconciliation('REAL')).map((b) => b.id)).toContain(stored[0].id)
  })

  it('a thrown placement is stored as UNKNOWN (not left PENDING, not REJECTED) and blocks a resend', async () => {
    const { engine, provider, placeBet, storage: s } = await setup(async () => { throw new Error('socket hang up') })
    const first = await engine.execute(signal, provider, s, 'Home v Away', 'Match Odds')
    expect(first).toEqual({ success: false, status: 'UNKNOWN', error: 'socket hang up' })
    await engine.execute(signal, provider, s, 'Home v Away', 'Match Odds')
    expect(placeBet).toHaveBeenCalledTimes(1)
    const stored = await rows(s)
    expect(stored).toHaveLength(1)
    expect(stored[0].status).toBe('UNKNOWN')
  })

  it('UNKNOWN keeps the provider bet id for read-only reconciliation', async () => {
    const { engine, provider, storage: s } = await setup(async () => ({ success: false, status: 'REJECTED', betId: 'ext-1', error: 'ambiguous' }))
    await engine.execute(signal, provider, s, 'Home v Away', 'Match Odds')
    const stored = await rows(s)
    expect(stored[0]).toMatchObject({ status: 'UNKNOWN', externalBetId: 'ext-1' })
  })

  it('a rejection with NOT_SENT evidence stays REJECTED and a later intent may be sent', async () => {
    const { engine, provider, placeBet, storage: s } = await setup(async (n) => n === 1
      ? { success: false, status: 'REJECTED', error: 'stake below minimum', rejectionEvidence: { kind: 'NOT_SENT', reason: 'stake below minimum' } }
      : { success: true, status: 'ACCEPTED', betId: 'ext-2' })
    const first = await engine.execute(signal, provider, s, 'Home v Away', 'Match Odds')
    expect(first).toMatchObject({ success: false, status: 'REJECTED' })
    const second = await engine.execute(signal, provider, s, 'Home v Away', 'Match Odds')
    expect(second).toMatchObject({ success: true, status: 'ACCEPTED' })
    expect(placeBet).toHaveBeenCalledTimes(2)
  })

  it('a contradictory success (success + REJECTED) is stored as UNKNOWN, never ACCEPTED', async () => {
    const { engine, provider, storage: s } = await setup(async () => ({ success: true, status: 'REJECTED', betId: 'ext-3' }))
    const result = await engine.execute(signal, provider, s, 'Home v Away', 'Match Odds')
    expect(result).toMatchObject({ success: false, status: 'UNKNOWN' })
    const stored = await rows(s)
    expect(stored[0]).toMatchObject({ status: 'UNKNOWN', externalBetId: 'ext-3' })
  })

  it('accepted placements are unchanged', async () => {
    const { engine, provider, storage: s } = await setup(async () => ({ success: true, status: 'ACCEPTED', betId: 'ext-4', matchedOdds: 2 }))
    const result = await engine.execute(signal, provider, s, 'Home v Away', 'Match Odds')
    expect(result).toMatchObject({ success: true, status: 'ACCEPTED' })
    expect((await rows(s))[0]).toMatchObject({ status: 'ACCEPTED', externalBetId: 'ext-4' })
  })
})
