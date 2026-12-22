import { spawn } from 'child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, rmdirSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join, resolve } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BetRecord, Bookmaker, Game } from '@bolt-types/index'

// RC-C03: settlement, recovery, operator and cancellation timers on the same rows, with the real storage and services;
// the bookmakers answer with fake data (evidence level 1, no network, LIVE OFF).
const h = vi.hoisted(() => ({ house: 'betdex' as string, current: [] as unknown[], settled: [] as unknown[], betional: undefined as unknown, openFails: false }))
vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() }, formatEventLogPrefix: () => '' }))
vi.mock('@auth/index', () => ({ authManager: {} }))
vi.mock('@futodds/index', () => ({ futoddsClient: { getKnownGames: () => [] } }))
vi.mock('@api/activeProvider', () => ({ getActiveBookmaker: () => h.house }))
vi.mock('@telegram/index', () => ({ telegramNotifier: { notifyBetPlaced: vi.fn() } }))
vi.mock('electron', () => ({ session: { fromPartition: () => ({}) } }))
vi.mock('@browser/BrowserManager', () => ({ BETFAIR_PARTITION: 'persist:test', browserManager: { getWebContents: () => null } }))
vi.mock('@browser/externalChrome', () => ({ externalChromeSession: { hasOpenPage: () => false, fetchJson: vi.fn() } }))
vi.mock('@browser/index', () => ({ betfairBrowser: { isConnected: () => true, getWebContents: () => null } }))
vi.mock('../../src/ex96/Ex96Session', () => ({ ex96Session: { isConnected: () => true, requestJson: async (path: string) => ({ ok: true, status: 200, data: path.includes('betsType=won') ? h.settled : h.current, ...(h.openFails && !path.includes('betsType=won') ? { ok: false, status: 500, data: null } : {}) }) } }))
vi.mock('../../src/betional/BetionalSession', () => ({
  betionalSession: { isConnected: () => true, fetchJson: async (path: string) => (path.startsWith('/api/orders?ids=') ? { ok: true, status: 200, data: { offers: [h.betional] } } : { ok: true, status: 200, data: { settled: [] } }) }
}))

import { logger } from '@logging/index'
import { StorageManager } from '@storage/index'
import { queryAll, runSql } from '@storage/database'
import { betfairApiExecutor } from '@betfair/BetfairApiExecutor'
import { classifyBetfairOrder } from '@betfair/responseParser'
import { magicApi, magicMarketsProvider } from '@magicmarkets/index'
import { MagicApi } from '../../src/magicmarkets/MagicApi'
import { MagicMarketsProvider } from '../../src/magicmarkets/MagicMarketsProvider'
import { ex96Provider } from '../../src/ex96/Ex96Provider'
import { betdexProvider } from '../../src/betdex/BetdexProvider'
import { fourcastersProviders } from '../../src/fourcasters/index'
import { classifyFourcastersBets } from '../../src/fourcasters/fourcastersOrderStatus'
import { orderAudit } from '../../src/execution/orderAudit'
import { OrderResolutionService } from '../../src/execution/OrderResolutionService'
import type { OrderEvidence } from '../../src/execution/orderEvidence'
import { SettlementService } from '../../src/execution/SettlementService'
import { openRealGate } from '../helpers/liveGate'

const FC_REF = `${'a'.repeat(24)}/${'c'.repeat(32)}`
const REASON = 'conferido em Minhas apostas'
const HOUR = 3_600_000
const ago = (ms: number): string => new Date(Date.now() - ms).toISOString()
const game: Game = { id: 'e', homeTeam: 'Home', awayTeam: 'Away', homeScore: 1, awayScore: 0, status: 'FINISHED', minute: 90 }
let dir: string
let storage: StorageManager
const service = new SettlementService()

async function open(house = h.house): Promise<StorageManager> {
  h.house = house
  const manager = new StorageManager()
  manager.setBookmaker(house as Bookmaker)
  expect((await manager.initialize(dir)).initialized).toBe(true)
  return manager
}
const at = async (house: string): Promise<void> => { await storage.close(); storage = await open(house) }
const save = (over: Partial<BetRecord> = {}): Promise<void> => storage.saveBet({
  id: 'b1', strategyId: 's', strategyName: 'S', eventId: 'e', eventName: 'Home x Away', marketId: 'fb|ev1|for,ml,h', marketName: 'M', selectionId: 'x', selectionName: 'Home',
  side: 'BACK', odds: 2, stake: 8, status: 'UNMATCHED', mode: 'REAL', placedAt: ago(10 * 60_000), externalBetId: h.house === 'fourcasters' ? FC_REF : '1', clientReference: 'ref-1', ...over
})
const bet = async (id = 'b1'): Promise<BetRecord> => (await storage.getBets()).find((item) => item.id === id)!
const steps = (id = 'b1'): string[] => queryAll<{ to_status: string }>("SELECT to_status FROM order_events WHERE bet_id = ? AND event_type IN ('BASELINE', 'STATUS') ORDER BY id", [id]).map((e) => e.to_status)
const events = (id = 'b1'): Array<{ event_type: string; outcome: string; payload: string }> =>
  queryAll('SELECT e.event_type, e.outcome, p.payload_sanitized AS payload FROM order_events e LEFT JOIN order_event_payloads p ON p.event_id = e.id WHERE e.bet_id = ? ORDER BY e.id', [id])
const warnings = (): string[] => vi.mocked(logger.warning).mock.calls.map(([text]) => String(text))
/** Something else holds the order lock until the returned function is called. */
async function busy(): Promise<() => void> {
  let free = (): void => {}
  await new Promise<void>((taken) => { void storage.withOrderExecutionLock(() => new Promise<void>((done) => { free = done; taken() })) })
  return () => free()
}
const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))
const won = { status: 'SETTLED', open: false, matchedStake: 8, matchedOdds: 2, remainingStake: 0, profit: 7.92, reason: '' }

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'openbot-settlement-'))
  Object.assign(h, { house: 'betdex', current: [], settled: [], betional: undefined, openFails: false })
  vi.mocked(logger.warning).mockClear()
  storage = await open()
  await openRealGate(storage)
  Object.assign(betdexProvider, { connected: true })
  Object.assign(fourcastersProviders.fourcasters, { connected: true })
  vi.spyOn(betdexProvider, 'readOrder').mockResolvedValue(won as never)
  vi.spyOn(magicApi, 'getEvent').mockResolvedValue(null as never)
})
afterEach(async () => {
  vi.restoreAllMocks()
  await storage.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('T-C03-01 — settlement and recovery on the same row', () => {
  const recover = (id: string): Promise<boolean> => storage.withOrderExecutionLock(() => storage.applyReconciliationResult(id, 'REAL', 'ACCEPTED', '1', 8, 2, 'acc', 0))

  // The 1000 rounds of the card run on the compiled code: rc-c03-inprocess.cjs.
  it('150 rounds at the same time: each state once, always the same end, no change lost', async () => {
    const paths = new Set<string>()
    for (let n = 0; n < 150; n++) {
      if (n % 50 === 0) runSql('DELETE FROM bets')
      const id = `b${n}`
      await save({ id, status: 'PENDING', clientReference: `ref-${n}`, selectionId: `x${n}` })
      // Together, or one just before the other.
      const settle = async (): Promise<unknown> => { if (n % 4 === 1) await pause(8); return service.settleOpenBets(storage, []) }
      const recovery = async (): Promise<unknown> => { if (n % 4 === 3) await pause(8); return recover(id) }
      await Promise.all([settle(), recovery()])
      const path = steps(id).join(' ')
      expect(['PENDING SETTLED', 'PENDING ACCEPTED', 'PENDING ACCEPTED SETTLED']).toContain(path)
      paths.add(path.split(' ')[1])
      // Refused because the recovery came first: decided again at the next check.
      await service.settleOpenBets(storage, [])
      expect(new Set(steps(id)).size).toBe(steps(id).length)
      expect(await bet(id)).toMatchObject({ status: 'SETTLED', result: 7.92, matchedStake: 8, remainingStake: 0 })
    }
    expect([...paths].sort()).toEqual(['ACCEPTED', 'SETTLED'])
  }, 120_000)

  it('three checks at the same time: one change, one event', async () => {
    await save({ status: 'ACCEPTED' })
    expect((await Promise.all([1, 2, 3].map(() => service.settleOpenBets(storage, [])))).reduce((a, b) => a + b)).toBe(1)
    expect(steps()).toEqual(['ACCEPTED', 'SETTLED'])
  })

  it('waits for the lock, then finds the row changed: nothing is applied', async () => {
    await save({ status: 'PENDING' })
    const free = await busy()
    const settling = service.settleOpenBets(storage, [])
    await pause(60)
    expect((await bet()).status).toBe('PENDING')
    await storage.applyReconciliationResult('b1', 'REAL', 'ACCEPTED', '1', 8, 2, 'acc', 0)
    free()
    expect(await settling).toBe(0)
    expect(steps()).toEqual(['PENDING', 'ACCEPTED'])
  })

  it.each([
    ['status', "status = 'UNKNOWN'"], ['number', "external_bet_id = '2'"], ['stake', 'stake = 9'], ['price', 'odds = 3'], ['price sent', 'limit_odds = 3'], ['matched', 'matched_stake = 1'],
    ['matched price', 'matched_odds = 3'], ['open part', 'remaining_stake = 1'], ['result', 'result = 1'], ['mark', "review_mark = 'REVIEWED'"], ['bookmaker', "bookmaker = 'betfair'"]
  ])('changed meanwhile (%s): not overwritten', async (_name, change) => {
    await save({ status: 'ACCEPTED' })
    const seen = await bet()
    runSql(`UPDATE bets SET ${change}`)
    const before = queryAll('SELECT * FROM bets')
    expect(await storage.applySettlement(seen, { status: 'SETTLED', result: 5 })).toBeNull()
    expect(queryAll('SELECT * FROM bets')).toEqual(before)
  })

  it('an uncertain row the settlement resolves is read-only from then on, a known one is not', async () => {
    await save({ status: 'PENDING' })
    await save({ id: 'b2', status: 'ACCEPTED', clientReference: 'r2', selectionId: 'y' })
    vi.mocked(betdexProvider.readOrder).mockResolvedValue({ ...won, status: 'UNMATCHED', matchedStake: 0, remainingStake: 8, profit: undefined } as never)
    await service.refreshUnmatchedBets(storage)
    expect(storage.getAutoMutationGuard('b1')).toEqual({ exists: true, recovered: true, uncertain: false })
    expect(storage.getAutoMutationGuard('b2').recovered).toBe(false)
  })

  it('two writes in the same check: the second is decided on the row left by the first', async () => {
    await at('magicmarkets')
    await save()
    vi.spyOn(magicApi, 'getBetTypeWinlossGrid').mockResolvedValue(undefined as never)
    vi.spyOn(magicApi, 'getOrder').mockResolvedValue({ order_id: 1, status: 'done', closed: true, price: 2, stake: ['USDT', 8], bets: [] } as never)
    await save({ id: 'b2', status: 'ACCEPTED', clientReference: 'r2', selectionId: 'y', externalBetId: '2' })
    expect(await service.settleOpenBets(storage, [game])).toBe(1)
    expect(await bet('b2')).toMatchObject({ status: 'SETTLED', result: 8, matchedStake: 8 })
  })
})

describe('T-C03-FU-01 — writes outside the lock', () => {
  const timer = (send: () => Promise<{ ok: boolean }>) => orderAudit.forOrder('b1', 'EXECUTION', storage, () => orderAudit.cancel('test', send))

  it('a cancellation does not wait for a busy lock; request and outcome enter the history in order', async () => {
    await save()
    const free = await busy()
    const started = Date.now()
    const send = vi.fn(async () => ({ ok: true }))
    const cancelling = timer(send)
    await vi.waitFor(() => expect(send).toHaveBeenCalled(), { timeout: 2000 })
    expect(Date.now() - started).toBeLessThan(1500)
    expect(events().filter((e) => e.event_type.startsWith('PROVIDER'))).toEqual([])
    free()
    expect(await cancelling).toEqual({ ok: true })
    expect(events().slice(1).map((e) => [e.event_type, e.outcome])).toEqual([['PROVIDER_REQUEST', 'CANCEL'], ['PROVIDER_RESULT', 'CANCEL_CONFIRMED']])
    expect(JSON.parse(events().at(-1)!.payload)).toEqual({ sentAt: expect.any(String) })
  })

  it.each([['answered', async () => ({ ok: true })], ['failed', async () => { throw new Error('lost') }]] as const)('the outcome (%s) is never stored before a late request', async (_name, send) => {
    await save()
    const store = storage.recordProviderRequest.bind(storage)
    vi.spyOn(storage, 'recordProviderRequest').mockImplementation(async (...args) => { await pause(600); await store(...args) })
    await timer(send as () => Promise<{ ok: boolean }>).catch(() => undefined)
    expect(events().slice(1).map((e) => e.event_type)).toEqual(['PROVIDER_REQUEST', 'PROVIDER_RESULT'])
  })

  it('with a free lock the request is stored before it is sent', async () => {
    await save()
    let before: string[] = []
    await timer(async () => { before = events().map((e) => e.event_type); return { ok: true } })
    expect(before).toEqual(['STATUS', 'PROVIDER_REQUEST'])
    expect(JSON.parse(events().at(-1)!.payload)).toEqual({})
  })

  it('inside a placement the lock is already owned: no wait; a timer left by it takes the lock again', async () => {
    await save()
    let fired: Promise<unknown> = Promise.resolve()
    await storage.withOrderExecutionLock(async () => {
      const started = Date.now()
      await storage.recordProviderRequest('b1', 'PLACE', 'EXECUTION', {})
      expect(Date.now() - started).toBeLessThan(1000)
      fired = new Promise((done) => setTimeout(() => done(storage.recordProviderRequest('b1', 'CANCEL', 'EXECUTION', {})), 80))
    })
    const locked = vi.spyOn(storage, 'withOrderExecutionLock')
    await fired
    expect(locked).toHaveBeenCalledTimes(1)
    expect(events().map((e) => e.outcome)).toEqual([null, 'PLACE', 'CANCEL'])
  })

  it('two processes: neither the settlement nor a cancellation removes the orders stored by the other', async () => {
    const count = 60
    await save({ status: 'ACCEPTED' })
    const child = spawn(process.execPath, [resolve('tests/helpers/run-typescript-child.mjs'), resolve('tests/helpers/place-orders-child.ts'), dir, String(count)], { stdio: ['ignore', 'pipe', 'inherit'] })
    let running = true
    const ended = new Promise<number | null>((done) => child.once('exit', (code) => { running = false; done(code) }))
    await new Promise<void>((ready) => child.stdout.on('data', (chunk: Buffer) => { if (chunk.toString().includes('READY')) ready() }))
    let changes = 0
    for (let n = 0; running; n++) {
      const seen = await bet()
      if (await storage.applySettlement(seen, { status: 'ACCEPTED', odds: 2 + (n % 50) / 100 })) changes++
      await timer(async () => ({ ok: n % 2 === 0 }))
    }
    expect(await ended).toBe(0)
    await storage.withOrderExecutionLock(async () => undefined)
    expect((await storage.getBets()).filter((item) => item.id.startsWith('child-'))).toHaveLength(count)
    expect(changes).toBeGreaterThan(3)
  }, 60_000)

  it('cleaning the history does not remove an order stored by another process', async () => {
    await save({ status: 'SETTLED', placedAt: ago(72 * HOUR) })
    const path = join(dir, 'openbot.db')
    const stale = readFileSync(path)
    await save({ id: 'b2', status: 'PENDING', clientReference: 'r2', selectionId: 'y' })
    const newer = readFileSync(path)
    writeFileSync(path, stale)
    await storage.withOrderExecutionLock(async () => undefined)
    writeFileSync(path, newer)
    expect(await storage.deleteBets(['b1'])).toBeLessThanOrEqual(1)
    expect((await storage.getBets()).map((item) => item.id)).toContain('b2')
  })

  it('a file that cannot be read for a moment: the rows can still be read, nothing is written until it is read again', async () => {
    await save({ status: 'ACCEPTED' })
    const path = join(dir, 'openbot.db')
    renameSync(path, `${path}.away`)
    mkdirSync(path)
    expect(await service.settleOpenBets(storage, [])).toBe(0)
    expect((await bet()).status).toBe('ACCEPTED')
    expect(await storage.getOpenExposure('REAL')).toBe(8)
    expect(storage.getAutoMutationGuard('b1').exists).toBe(true)
    rmdirSync(path)
    renameSync(`${path}.away`, path)
    const bytes = readFileSync(path)
    expect(() => runSql('UPDATE bets SET stake = 1')).toThrow('escrita recusada')
    expect(readFileSync(path).equals(bytes)).toBe(true)
    expect(await service.settleOpenBets(storage, [])).toBe(1)
    expect(await bet()).toMatchObject({ status: 'SETTLED', stake: 8 })
    runSql('UPDATE bets SET stake = 9')
    expect((await bet()).stake).toBe(9)
  })

  it('T-C04-FU-03 — settlement started by code that owns the lock: ends at once and the lock is not released before its time', async () => {
    await save({ status: 'ACCEPTED' })
    const order: string[] = []
    let other: Promise<unknown> = Promise.resolve()
    const started = Date.now()
    await storage.withOrderExecutionLock(async () => {
      expect(await service.settleOpenBets(storage, [])).toBe(1)
      other = new Promise((done) => { setImmediate(() => { void storage.withOrderExecutionLock(async () => { order.push('other') }).then(done) }) })
      await pause(100)
      order.push('owner')
    })
    await other
    expect(order).toEqual(['owner', 'other'])
    expect(Date.now() - started).toBeLessThan(3000)
    expect((await bet()).status).toBe('SETTLED')
  })

  it('the file is missing: no empty database takes its place, orders and exposure stay', async () => {
    await save({ status: 'ACCEPTED' })
    const path = join(dir, 'openbot.db')
    renameSync(path, `${path}.away`)
    await expect(storage.withOrderExecutionLock(async () => undefined)).rejects.toThrow('ausente')
    expect(existsSync(path)).toBe(false)
    expect(await storage.getOpenExposure('REAL')).toBe(8)
    expect(() => runSql('DELETE FROM bets')).toThrow('escrita recusada')
    renameSync(`${path}.away`, path)
    await storage.withOrderExecutionLock(async () => undefined)
    expect(await storage.getOpenExposure('REAL')).toBe(8)
  })

  it.each<[string, () => Promise<unknown>]>([
    ['the check of the open orders', () => service.refreshUnmatchedBets(storage)],
    ['the check of the open orders of Betfair, Betional and 96EX', () => storage.getOpenRealBets()],
    ['the settlement', () => service.settleOpenBets(storage, [])],
    ['the start of a cycle', () => storage.upsertGames([game])]
  ])('readable again and nothing changed: %s allows the writes again', async (_name, check) => {
    await save({ status: 'ACCEPTED' })
    vi.mocked(betdexProvider.readOrder).mockResolvedValue(null as never)
    const path = join(dir, 'openbot.db')
    renameSync(path, `${path}.away`)
    await storage.withOrderExecutionLock(async () => undefined).catch(() => undefined)
    // Still missing: the check goes on with the copy it has.
    await check().catch(() => undefined)
    expect(await storage.getOpenRealBets()).toHaveLength(1)
    expect(await storage.getOpenExposure('REAL')).toBe(8)
    expect(() => runSql('UPDATE bets SET stake = 9')).toThrow('escrita recusada')
    renameSync(`${path}.away`, path)
    await check()
    runSql('UPDATE bets SET stake = 9')
    expect((await bet()).stake).toBe(9)
  })

  it.each([
    ['ex96', () => { h.current = [{ offerId: '1', side: 'BACK', price: 2, averagePrice: 2, offerState: 'PLACED', sizePlaced: 8, sizeMatched: 0, sizeRemaining: 8 }] }],
    ['betional', () => { h.betional = { id: '1', status: 'open', stake: 8, odds: 2, stakeMatched: 0 } }],
    ['betfair', () => { vi.spyOn(betfairApiExecutor, 'resolveBetOrder').mockResolvedValue({ betId: '1', lifecycle: 'UNMATCHED', matchedStake: 0, remainingStake: 8, matchedOdds: 2 } as never) }]
  ] as Array<[string, () => void]>)('%s: a row that did not change does not take the lock at every check', async (house, answer) => {
    await at(house)
    await save()
    answer()
    await service.refreshUnmatchedBets(storage)
    const locked = vi.spyOn(storage, 'withOrderExecutionLock')
    expect(await service.refreshUnmatchedBets(storage)).toBe(0)
    expect(locked).not.toHaveBeenCalled()
  })

  it('96EX: a new price alone is stored', async () => {
    await at('ex96')
    await save()
    h.current = [{ offerId: '1', side: 'BACK', price: 2.5, offerState: 'PLACED', sizePlaced: 8, sizeMatched: 0, sizeRemaining: 8 }]
    await service.refreshUnmatchedBets(storage)
    h.current = [{ offerId: '1', side: 'BACK', price: 2.6, offerState: 'PLACED', sizePlaced: 8, sizeMatched: 0, sizeRemaining: 8 }]
    expect(await service.refreshUnmatchedBets(storage)).toBe(1)
    expect((await bet()).odds).toBe(2.6)
  })

  it('Betfair: a number learned later is stored, also when nothing else changed', async () => {
    await at('betfair')
    await save({ externalBetId: undefined })
    vi.spyOn(betfairApiExecutor, 'resolveBetOrder').mockResolvedValue({ betId: '77', lifecycle: 'UNMATCHED' } as never)
    expect(await service.refreshUnmatchedBets(storage)).toBe(1)
    expect((await bet()).externalBetId).toBe('77')
  })

  it('an answer read before the operator decided does not replace the decision', async () => {
    await save({ status: 'UNKNOWN', placedAt: ago(HOUR) })
    let answer = (_value: unknown): void => {}
    vi.mocked(betdexProvider.readOrder).mockReturnValue(new Promise((done) => { answer = done }) as never)
    const settling = service.settleOpenBets(storage, [])
    await vi.waitFor(() => expect(betdexProvider.readOrder).toHaveBeenCalled())
    const operator = new OrderResolutionService({ storage, mode: () => 'REAL', source: () => null })
    const first = await operator.prepare({ betId: 'b1', decision: 'CLOSED_UNMATCHED', reason: REASON })
    expect(await operator.confirm((first as { token: string }).token)).toEqual({ ok: true, status: 'CANCELLED' })
    answer(won)
    expect(await settling).toBe(0)
    expect(steps()).toEqual(['UNKNOWN', 'CANCELLED'])
  })
})

describe('T-C03-FU-02 — closed without saying how much was matched', () => {
  const HOUSES: Array<[string, string, (given: boolean) => void]> = [
    ['betfair', 'LAPSED', (given) => void vi.spyOn(betfairApiExecutor, 'resolveBetOrder').mockResolvedValue(classifyBetfairOrder({ betId: '1', orderStatus: 'LAPSED', ...(given ? { sizeMatched: 0 } : {}) }))],
    ['betfair', 'CANCELLED', (given) => void vi.spyOn(betfairApiExecutor, 'resolveBetOrder').mockResolvedValue(classifyBetfairOrder({ betId: '1', orderStatus: 'CANCELLED', ...(given ? { sizeMatched: 0 } : {}) }))],
    ['betional', 'CANCELLED', (given) => { h.betional = { id: '1', status: 'cancelled', stake: 8, odds: 2, ...(given ? { stakeMatched: 0 } : {}) } }],
    ['ex96', 'CANCELLED', (given) => { h.current = [{ offerId: '1', side: 'BACK', price: 2, offerState: 'CANCELLED', sizePlaced: 8, sizeRemaining: 0, ...(given ? { sizeMatched: 0 } : {}) }] }],
    ['betdex', 'LAPSED', (given) => void vi.mocked(betdexProvider.readOrder).mockResolvedValue({ status: 'LAPSED', open: false, reason: '', ...(given ? { matchedStake: 0 } : {}) } as never)],
    ['fourcasters', 'LAPSED', (given) => void vi.spyOn(fourcastersProviders.fourcasters, 'readOrder').mockResolvedValue(classifyFourcastersBets({ unmatched: [{ remaining: 8, odds: 100, cancelled: true }], matched: given ? [] : [{ odds: 100 }], graded: [] } as never, 'BACK'))],
    ['magicmarkets', 'LAPSED', (given) => void vi.spyOn(magicApi, 'getOrder').mockResolvedValue({ order_id: 1, status: 'failed', closed: true, close_reason: 'timed_out', price: null, stake: given ? ['USDT', 0] : null, bets: given ? [] : [{}] } as never)]
  ]
  it.each(HOUSES)('%s, %s: the row stays as it is; closed when the bookmaker says zero', async (house, closed, answer) => {
    await at(house)
    await save({ status: 'ACCEPTED' })
    await save({ id: 'b2', status: 'UNMATCHED', clientReference: 'r2', selectionId: 'y' })
    answer(false)
    await service.refreshUnmatchedBets(storage)
    await service.settleOpenBets(storage, [])
    expect((await bet()).status).toBe('ACCEPTED')
    expect((await bet('b2')).status).toBe('UNMATCHED')
    expect(await storage.getOpenExposure('REAL')).toBe(16)
    answer(true)
    await service.refreshUnmatchedBets(storage)
    expect((await bet('b2')).status).toBe(closed)
  })

  it('one warning for each row, not one for each check', async () => {
    await save({ id: 'warned' })
    vi.mocked(betdexProvider.readOrder).mockResolvedValue({ status: 'LAPSED', open: false, reason: '' } as never)
    await service.refreshUnmatchedBets(storage)
    await service.refreshUnmatchedBets(storage)
    expect(warnings().filter((text) => text.includes('warned') && text.includes('sem dizer quanto'))).toHaveLength(1)
  })

  it('4casters: matched rows without an amount are not "nothing matched", also with a part in the book', () => {
    const rows = (bets: object): unknown => classifyFourcastersBets({ unmatched: [], matched: [], graded: [], ...bets } as never, 'BACK')
    expect(rows({ matched: [{ odds: 100 }] })).toMatchObject({ status: 'UNKNOWN', open: false })
    expect(rows({ matched: [{ odds: 100 }], unmatched: [{ remaining: 3, odds: 100 }] })).toMatchObject({ status: 'UNKNOWN', open: true })
    expect(rows({ matched: [{ bet: 0, odds: 100 }] })).toMatchObject({ status: 'LAPSED', matchedStake: 0 })
    expect(rows({ unmatched: [{ remaining: 3, odds: 100 }] })).toMatchObject({ status: 'UNMATCHED', matchedStake: 0 })
  })

  it('Betfair: closed with nothing matched because it was voided', () => {
    expect(classifyBetfairOrder({ betId: '1', orderStatus: 'CANCELLED', sizeMatched: 0, sizeVoided: 8 })).toMatchObject({ lifecycle: 'VOIDED' })
    expect(classifyBetfairOrder({ betId: '1', orderStatus: 'LAPSED', sizeMatched: 0, sizeVoided: 0 })).toMatchObject({ lifecycle: 'LAPSED' })
    expect(classifyBetfairOrder({ betId: '1', orderStatus: 'CANCELLED', sizeMatched: 3, sizeVoided: 5 })).toMatchObject({ lifecycle: 'CANCELLED', matchedStake: 3 })
    expect(classifyBetfairOrder({ betId: '1', orderStatus: 'EXECUTABLE', sizeMatched: 0, sizeVoided: 3, sizeRemaining: 5 })?.lifecycle).not.toBe('VOIDED')
    expect(classifyBetfairOrder({ betId: '1', orderStatus: 'CANCELLED', sizeVoided: 8 })).toMatchObject({ lifecycle: 'CANCELLED', matchedStake: undefined })
  })
})

describe('T-C03-FU-03 — Magic Markets: the order cannot be read', () => {
  const api = (status: number): MagicApi => {
    const client = new MagicApi()
    vi.spyOn(client as unknown as { request(): Promise<unknown> }, 'request').mockResolvedValue({ ok: false, status, error: `HTTP ${status}` })
    return client
  }
  it.each([[404, null], [500, undefined], [0, undefined], [401, undefined]])('HTTP %i → %s', async (status, expected) => {
    expect(await api(status).getOrder('1')).toBe(expected)
  })

  it.each([['not found', null], ['not read', undefined]])('%s: an old open order stays as it is and in the exposure', async (_name, answer) => {
    await at('magicmarkets')
    await save({ placedAt: ago(2 * HOUR) })
    vi.spyOn(magicApi, 'getOrder').mockResolvedValue(answer)
    await service.refreshUnmatchedBets(storage)
    await service.settleOpenBets(storage, [])
    expect(steps()).toEqual(['UNMATCHED'])
    expect(await storage.getOpenExposure('REAL')).toBe(8)
    expect(storage.getOrdersToReview()).toMatchObject([{ kind: 'OVERDUE' }])
  })

  it('as evidence for the operator: not found and not read are different answers', async () => {
    const provider = new MagicMarketsProvider()
    Object.assign(provider, { connected: true })
    await at('magicmarkets')
    await save()
    vi.spyOn(magicApi, 'getOrder').mockResolvedValueOnce(null).mockResolvedValueOnce(undefined)
    expect(await provider.readOrderEvidence(await bet(), '1')).toBeNull()
    expect(await provider.readOrderEvidence(await bet(), '1')).toBeUndefined()
    void magicMarketsProvider
  })
})

describe('T-C03-FU-04 — an open order the bookmaker does not close', () => {
  let answer: OrderEvidence | null | undefined
  const operator = (): OrderResolutionService => new OrderResolutionService({
    storage, mode: () => 'REAL',
    source: () => ({ evidenceBy: 'ORDER_ID', accountKey: 'acc', isConnected: () => true, readOrderEvidence: async () => answer }) as never
  })
  const evidence = (over: Partial<OrderEvidence>): OrderEvidence => ({
    externalBetId: '1', bookmaker: 'betdex', accountKey: 'acc', status: 'ACCEPTED', eventId: 'e', marketId: 'fb|ev1|for,ml,h', selectionId: 'x', side: 'BACK', requestedStake: 8, requestedOdds: 2, ...over
  }) as OrderEvidence
  const resolveIt = async (request: object): Promise<unknown> => {
    const service = operator()
    const first = await service.prepare({ betId: 'b1', reason: REASON, ...request } as never)
    return first.ok ? service.confirm(first.token) : first
  }
  beforeEach(() => { answer = undefined })

  it.each([
    ['ACCEPTED', 5.9, null, []], ['ACCEPTED', 6.1, null, ['OVERDUE']], ['ACCEPTED', 30, 5.9, []], ['ACCEPTED', 30, 6.1, ['OVERDUE']], ['ACCEPTED', 5, 30, []],
    ['UNMATCHED', 0.9, null, []], ['UNMATCHED', 1.1, null, ['OVERDUE']], ['SETTLED', 30, null, []], ['LAPSED', 30, null, []], ['UNKNOWN', 30, null, ['UNCERTAIN']]
  ] as const)('%s, placed %d hours ago, kick-off %s: %j', async (status, placed, kickoff, listed) => {
    if (kickoff !== null) await storage.upsertGames([{ ...game, id: 'e', kickoffAt: ago(kickoff * HOUR) }])
    await save({ status, placedAt: ago(placed * HOUR) })
    expect(operator().list().map((item) => item.kind)).toEqual(listed)
  })

  it('a simulated order is never listed as overdue', async () => {
    await save({ mode: 'SIMULATION', status: 'ACCEPTED', placedAt: ago(30 * HOUR) })
    expect(operator().list()).toEqual([])
    const simulated = new OrderResolutionService({ storage, mode: () => 'SIMULATION', source: () => null })
    expect(await simulated.prepare({ betId: 'b1', decision: 'NOT_PLACED', reason: REASON })).toEqual({ ok: false, error: expect.stringContaining('não está incerta') })
  })

  it('no usable result: one warning, still in the exposure, then the operator says how it ended', async () => {
    await save({ status: 'ACCEPTED', placedAt: ago(30 * HOUR) })
    vi.mocked(betdexProvider.readOrder).mockResolvedValue(null as never)
    await service.settleOpenBets(storage, [game])
    await service.settleOpenBets(storage, [game])
    expect(warnings().filter((text) => text.includes('Ordens a verificar'))).toHaveLength(1)
    expect(await storage.getOpenExposure('REAL')).toBe(8)
    expect(await resolveIt({ decision: 'SETTLED', result: 8 })).toEqual({ ok: true, status: 'SETTLED' })
    expect(await bet()).toMatchObject({ status: 'SETTLED', result: 8 })
    expect(await storage.getOpenExposure('REAL')).toBe(0)
    expect(operator().list()).toMatchObject([{ kind: 'RESOLVED' }])
    expect(await resolveIt({ decision: 'REOPEN' })).toEqual({ ok: true, status: 'ACCEPTED' })
    expect(await storage.getOpenExposure('REAL')).toBe(8)
    expect(operator().list()).toMatchObject([{ kind: 'OVERDUE', reopenable: false }])
  })

  it('declared open by the operator, then overdue: listed as such, and it can also be reopened', async () => {
    await save({ status: 'UNKNOWN', placedAt: ago(30 * HOUR) })
    expect(await resolveIt({ decision: 'ACCEPTED' })).toEqual({ ok: true, status: 'ACCEPTED' })
    expect(operator().list()).toMatchObject([{ kind: 'OVERDUE', reopenable: true }])
    expect(await resolveIt({ decision: 'SETTLED', result: -8 })).toEqual({ ok: true, status: 'SETTLED' })
  })

  it('closed without a match, for an order that was accepted: allowed, with a warning in the summary', async () => {
    await save({ status: 'ACCEPTED', placedAt: ago(30 * HOUR) })
    const request = { betId: 'b1', decision: 'CLOSED_UNMATCHED' as const, reason: REASON }
    expect(await operator().prepare(request)).toMatchObject({ ok: true, evidence: expect.stringContaining('sairá da exposição') })
    runSql("UPDATE bets SET status = 'UNMATCHED'")
    expect(await operator().prepare(request)).toMatchObject({ ok: true, evidence: expect.not.stringContaining('sairá da exposição') })
  })

  it('recent order without a result yet: no warning', async () => {
    await save({ id: 'recent', status: 'ACCEPTED' })
    vi.mocked(betdexProvider.readOrder).mockResolvedValue(null as never)
    await service.settleOpenBets(storage, [])
    expect(warnings().filter((text) => text.includes('recent'))).toEqual([])
  })

  it.each([['NOT_PLACED', 'ACCEPTED'], ['ACCEPTED', 'UNMATCHED'], ['UNMATCHED', 'ACCEPTED']] as const)('%s is not an answer for an order that is %s', async (decision, status) => {
    await save({ status, placedAt: ago(30 * HOUR) })
    expect(await resolveIt({ decision })).toEqual({ ok: false, error: expect.stringContaining('já consta como') })
    expect(steps()).toEqual([status])
  })

  it('evidence of the bookmaker: refused when it says the same, applied when it says how it ended', async () => {
    await save({ status: 'UNMATCHED', placedAt: ago(30 * HOUR) })
    answer = evidence({ status: 'UNMATCHED', matchedStake: 0 })
    expect(await resolveIt({ decision: 'EVIDENCE' })).toEqual({ ok: false, error: expect.stringContaining('confirma o estado atual') })
    expect(await resolveIt({ decision: 'CLOSED_UNMATCHED' })).toEqual({ ok: false, error: expect.stringContaining('responde outra coisa') })
    answer = evidence({ status: 'CANCELLED', matchedStake: 0, remainingStake: 0 })
    expect(await resolveIt({ decision: 'EVIDENCE' })).toEqual({ ok: true, status: 'CANCELLED' })
    expect(await bet()).toMatchObject({ status: 'CANCELLED', result: 0, matchedStake: 0 })
  })

  it('a part known as matched cannot be declared closed without a match', async () => {
    await save({ status: 'ACCEPTED', placedAt: ago(30 * HOUR) })
    await storage.updateBetStatus('b1', 'ACCEPTED', undefined, undefined, undefined, undefined, undefined, { matchedStake: 3, matchedOdds: 2, remainingStake: 5 })
    expect(await resolveIt({ decision: 'CLOSED_UNMATCHED' })).toEqual({ ok: false, error: expect.stringContaining('já constava como correspondido') })
    // Nor can the bookmaker's answer say it: the settlement refuses the same answer.
    for (const [status, matchedStake] of [['CANCELLED', 0], ['LAPSED', 0], ['CANCELLED', undefined], ['UNMATCHED', 0]] as const) {
      answer = evidence({ status, matchedStake, remainingStake: 0 })
      expect(await resolveIt({ decision: 'EVIDENCE' })).toEqual({ ok: false, error: expect.stringContaining('já constava como correspondido') })
    }
    expect(await storage.getOpenExposure('REAL')).toBe(8)
    expect(await bet()).toMatchObject({ status: 'ACCEPTED', matchedStake: 3 })
    // Accepted without an amount says nothing against the part already known.
    runSql("UPDATE bets SET status = 'UNMATCHED'")
    answer = evidence({ status: 'ACCEPTED' })
    expect(await resolveIt({ decision: 'EVIDENCE' })).toEqual({ ok: true, status: 'ACCEPTED' })
    answer = evidence({ status: 'VOIDED', matchedStake: 0, remainingStake: 0 })
    expect(await resolveIt({ decision: 'EVIDENCE' })).toEqual({ ok: true, status: 'VOIDED' })
  })
})

describe('T-C03-FU-05 — 96EX: only the list of the settled offers knows the end', () => {
  const settled = (over: object): void => { h.settled = [{ offerId: '1', side: 'BACK', price: 2, averagePrice: 2, sizePlaced: 8, ...over }] }
  beforeEach(async () => { await at('ex96') })

  it('nothing matched at the last read, matched and settled while the application was closed', async () => {
    await save()
    settled({ offerState: 'SETTLED', sizeMatched: 8, profit: 8 })
    expect(await service.settleOpenBets(storage, [])).toBe(1)
    expect(await bet()).toMatchObject({ status: 'SETTLED', result: 8, matchedStake: 8, matchedOdds: 2 })
  })

  it('still open: not settled', async () => {
    await save()
    h.current = [{ offerId: '1', side: 'BACK', price: 2, offerState: 'PLACED', sizePlaced: 8, sizeMatched: 0, sizeRemaining: 8 }]
    settled({ offerState: 'SETTLED', sizeMatched: 8, profit: 8 })
    expect(await service.settleOpenBets(storage, [])).toBe(0)
    expect((await bet()).status).toBe('UNMATCHED')
  })

  it.each((['PENDING', 'UNKNOWN', 'ACCEPTED', 'UNMATCHED'] as const).flatMap((status) => (['CANCELLED', 'LAPSED'] as const).map((state) => [status, state] as const)))('%s, quantity not known, %s for zero: closed, out of the exposure', async (status, state) => {
    await save({ status })
    settled({ offerState: state, sizeMatched: 0, profit: 0 })
    expect(await service.settleOpenBets(storage, [])).toBe(0)
    expect(await bet()).toMatchObject({ status: state, result: 0, matchedStake: 0, remainingStake: 0 })
    expect(await storage.getOpenExposure('REAL')).toBe(0)
  })

  const part = (offerState: string, sizeMatched: number | undefined, profit: number | undefined, over: object = {}): object =>
    ({ offerId: '1', side: 'BACK', price: 2, averagePrice: 2, sizePlaced: 8, offerState, sizeMatched, profit, ...over })
  const PARTS: Array<[string, object[], object]> = [
    ['the cancelled rest and a lost part', [part('CANCELLED', 0, 0), part('SETTLED', 5, -5)], { status: 'SETTLED', result: -5, matchedStake: 5 }],
    ['two settled parts at different prices', [part('SETTLED', 5, 5), part('SETTLED', 3, 6, { averagePrice: 3 })], { status: 'SETTLED', result: 11, matchedStake: 8, matchedOdds: 2.375 }],
    ['both closed for zero', [part('CANCELLED', 0, 0), part('CANCELLED', 0, 0)], { status: 'CANCELLED', result: 0 }],
    ['closed for zero in two ways', [part('CANCELLED', 0, 0), part('VOIDED', 0, 0)], { status: 'UNMATCHED' }],
    ['one part without its amount', [part('CANCELLED', 0, 0), part('SETTLED', undefined, -5)], { status: 'UNMATCHED' }],
    ['one part without its amount, for no result', [part('SETTLED', undefined, 0), part('SETTLED', 5, -5)], { status: 'UNMATCHED' }],
    ['the cancelled rest and a part settled for zero', [part('CANCELLED', 0, 0), part('SETTLED', 5, 0)], { status: 'SETTLED', result: 0, matchedStake: 5 }],
    ['one part without its result', [part('SETTLED', 3, 3), part('SETTLED', 5, undefined)], { status: 'UNMATCHED' }],
    ['a result for nothing matched', [part('CANCELLED', 0, 0), part('CANCELLED', 0, -5)], { status: 'UNMATCHED' }],
    ['one part not settled yet', [part('CANCELLED', 3, 0), part('CANCELLED', 5, 5)], { status: 'UNMATCHED' }],
    ['one part voided', [part('VOIDED', 3, 0), part('SETTLED', 5, 5)], { status: 'UNMATCHED' }],
    ['more than was asked', [part('SETTLED', 8, 8), part('SETTLED', 8, 8)], { status: 'UNMATCHED' }]
  ]
  it.each(PARTS.flatMap(([name, rows, expected]) => [[name, rows, expected], [`${name}, reversed`, [...rows].reverse(), expected]] as Array<[string, object[], object]>))(
    'several entries of one offer, %s', async (_name, rows, expected) => {
      await save()
      h.settled = [part('SETTLED', 8, 80, { offerId: '2' }), ...rows]
      await service.settleOpenBets(storage, [])
      expect(await bet()).toMatchObject(expected)
      expect(await storage.getOpenExposure('REAL')).toBe('result' in expected ? 0 : 8)
    })

  it('as evidence for the operator: the same sum of the entries, or none', async () => {
    await save()
    h.settled = [part('CANCELLED', 0, 0), part('SETTLED', 5, -5)]
    expect(await ex96Provider.readOrderEvidence(await bet(), '1')).toMatchObject({ status: 'ACCEPTED', matchedStake: 5 })
    h.settled = [part('CANCELLED', 0, 0), part('SETTLED', undefined, -5)]
    expect(await ex96Provider.readOrderEvidence(await bet(), '1')).toBeUndefined()
  })

  it.each<[string, () => void]>([
    ['the open list cannot be read', () => { h.openFails = true }],
    ['the offer is also in the open list', () => { h.current = [{ offerId: '1', side: 'BACK', price: 2, offerState: 'MATCHED', sizePlaced: 8, sizeMatched: 5, sizeRemaining: 0 }] }],
    ['the open list has more pages', () => { h.current = { content: [], last: false } as never }],
    ['the settled list has more pages', () => { h.settled = { content: h.settled, last: false } as never }]
  ])('closed for zero, but %s: the row stays', async (_name, change) => {
    await save()
    h.settled = [part('CANCELLED', 0, 0)]
    change()
    await service.settleOpenBets(storage, [])
    expect((await bet()).status).toBe('UNMATCHED')
    expect(await storage.getOpenExposure('REAL')).toBe(8)
  })

  it('zero not said, or a part already matched: the row stays', async () => {
    await save({ status: 'ACCEPTED' })
    settled({ offerState: 'CANCELLED', profit: 0 })
    await service.settleOpenBets(storage, [])
    expect((await bet()).status).toBe('ACCEPTED')
    await storage.updateBetStatus('b1', 'ACCEPTED', undefined, undefined, undefined, undefined, undefined, { matchedStake: 5, matchedOdds: 2, remainingStake: 3 })
    settled({ offerState: 'CANCELLED', sizeMatched: 0, profit: 0 })
    await service.settleOpenBets(storage, [])
    expect(await bet()).toMatchObject({ status: 'ACCEPTED', matchedStake: 5 })
  })
})
