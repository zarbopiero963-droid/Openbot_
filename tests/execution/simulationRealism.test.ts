import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BetRecord, BetSide, Bookmaker, Market, PlaceBetRequest } from '@bolt-types/index'
vi.mock('electron', () => ({ app: { getPath: () => '/tmp/openbot-d05-test', isPackaged: false, on: vi.fn() }, BrowserWindow: vi.fn(), session: {}, safeStorage: { isEncryptionAvailable: () => false }, shell: {} }))

import { MAX_SIMULATION_LATENCY_MS, mergeSettingsWithDefaults } from '../../src/config/index'
import { setSimulationClosing, StorageBackedSimulationProvider } from '../../src/execution/SimulationOrderAdapter'
import { commissionRateFor } from '../../src/execution/betSettlementMath'
import { killSwitch } from '../../src/execution/killSwitch'
import { SettlementService } from '../../src/execution/SettlementService'
import { StorageManager } from '../../src/storage/index'

/** RC-D05: age of the prices, delay of the orders and commission of the account, with a clock moved by the test. */
const START = Date.parse('2026-12-22T12:00:00.000Z')
const MINUTE = 60_000
let dir: string
let storage: StorageManager
let slept: number[]
let reads: number

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'openbot-d05-'))
  storage = new StorageManager()
  storage.setBookmaker('betdex')
  expect((await storage.initialize(dir)).initialized).toBe(true)
  slept = []
  reads = 0
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(START)
})
afterEach(async () => {
  setSimulationClosing(false)
  vi.useRealTimers()
  vi.restoreAllMocks()
  await storage.close()
  rmSync(dir, { recursive: true, force: true })
})

const book = (over: Partial<Market> = {}, backOffers = [{ odds: 2, available: 100 }]): Market => ({
  id: 'm', eventId: 'e', name: 'M', type: 'T', status: 'OPEN', inPlay: false, capturedAt: new Date(Date.now()).toISOString(),
  selections: [{ id: 's', name: 'S', backOffers, layOffers: [{ odds: 2.02, available: 100 }] }], ...over
})
/** Each read takes the next book; the last one stays. */
async function place(books: Array<() => Market>, over: Partial<PlaceBetRequest> = {}, account?: string) {
  const same = { eventId: 'e', marketId: 'm', selectionId: 's', side: 'BACK' as BetSide, odds: 2, stake: 10, clientReference: 'ref', ...over }
  const sim = new StorageBackedSimulationProvider(storage, async (ms) => { slept.push(ms); vi.setSystemTime(Date.now() + ms); return true })
  return sim.placeSimulatedOrder(
    { orderType: 'LIMIT', ...same } as PlaceBetRequest,
    { id: 'b', mode: 'SIMULATION', ...same } as unknown as BetRecord,
    { getMarketData: async () => books[Math.min(reads++, books.length - 1)](), ...(account === undefined ? {} : { commissionAccount: account }) }
  )
}
const order = async () => (await storage.findSimulatedProviderOrdersByReference('ref'))[0]
const aged = (ms: number) => () => book({ capturedAt: new Date(Date.now() - ms).toISOString() })

describe('age of the prices (limit approved by the owner: 5 s, included)', () => {
  it.each([['T-D05-03', 4000], ['T-D05-04', 5000], ['now', 0]])('%s: %d ms → accepted', async (_id, age) => {
    expect(await place([aged(age)])).toMatchObject({ status: 'ACCEPTED', matchedStake: 10 })
    expect((await order()).execution?.bookSnapshot.capturedAt).toBe(new Date(START - age).toISOString())
  })
  it.each([['T-D05-02', 6000], ['just over', 5001]])('%s: %d ms → REJECTED, no order', async (_id, age) => {
    expect(await place([aged(age)])).toMatchObject({ success: false, status: 'REJECTED', error: expect.stringContaining('too old') })
    expect(await order()).toBeUndefined()
  })
  it.each<[string, string | undefined]>([['missing', undefined], ['empty', ''], ['unreadable', 'today'], ['in the future', new Date(START + 1).toISOString()]])(
    'T-D05-05: time %s → REJECTED, no order', async (_name, capturedAt) => {
      expect(await place([() => book({ capturedAt })])).toMatchObject({ success: false, status: 'REJECTED', error: expect.stringContaining('reliable time') })
      expect(await order()).toBeUndefined()
    })
  it('the time spent reading counts', async () => {
    const slow = () => { const market = book(); vi.setSystemTime(Date.now() + 5001); return market }
    expect(await place([slow])).toMatchObject({ status: 'REJECTED', error: expect.stringContaining('too old') })
  })
  it('T-D05-06: the limit is for prices and sizes only, not for the data of the game or of the signal', async () => {
    const service = new SettlementService() as never as { resolveProfit: (...args: unknown[]) => Promise<unknown> }
    await storage.saveSettings({ commissionRatesByBookmaker: { betdex: 0 } })
    expect(await place([() => book({}, [{ odds: 2, available: 100, unchangedSince: new Date(START - 119 * MINUTE).toISOString() } as never])])).toMatchObject({
      status: 'ACCEPTED', message: 'SIM fully matched: 10.00'
    })
    vi.setSystemTime(START + 24 * 60 * MINUTE)
    const old = { id: 'e', homeTeam: 'S', awayTeam: 'Z', homeScore: 1, awayScore: 0, status: 'FT', kickoffAt: new Date(START).toISOString() }
    const bet = { id: 'b', mode: 'SIMULATION', status: 'ACCEPTED', eventId: 'e', marketId: 'm', marketName: 'Match Odds', selectionId: 's', selectionName: 'S', side: 'BACK', odds: 2, stake: 10, clientReference: 'ref' }
    expect(await service.resolveProfit(bet, old, storage, 'betdex')).toMatchObject({ profit: 10 })
  })
  it('a price that stands for over 2 hours is taken, and the order says it', async () => {
    const stands = (minutes: number) => [{ odds: 2, available: 100, unchangedSince: new Date(START - minutes * MINUTE).toISOString() } as never]
    expect(await place([() => book({}, stands(121))])).toMatchObject({ status: 'ACCEPTED', message: expect.stringContaining('over 2 hours') })
  })
})

describe('delay of the orders', () => {
  const live = (over: Partial<Market> = {}, offers?: Array<{ odds: number; available: number }>) => () => book({ inPlay: true, orderDelayMs: 5000, ...over }, offers)
  it('T-D05-FU-02: in play the order meets the prices of after the delay', async () => {
    const placed = await place([live({}, [{ odds: 2.2, available: 100 }]), live({}, [{ odds: 2, available: 4 }])])
    expect(placed).toMatchObject({ status: 'UNMATCHED', matchedStake: 4, matchedOdds: 2, message: expect.stringContaining('delay of 5000 ms') })
    expect(placed.message).not.toContain('not known')
    expect([slept, reads]).toEqual([[5000], 2])
    expect((await order()).execution).toMatchObject({ bookSnapshot: { delayMs: 5000 }, snapshotAt: new Date(START + 5000).toISOString() })
  })
  it('before the game: one read, no wait', async () => {
    expect((await place([() => book({ inPlay: false })])).message).toBe('SIM fully matched: 10.00')
    expect([slept, reads]).toEqual([[], 1])
  })
  it('latency of the user: always the same, added to the delay of the house', async () => {
    await storage.saveSettings({ simulationLatencyMs: 300 })
    await place([live()])
    expect(slept).toEqual([5300])
  })
  it('latency alone, before the game', async () => {
    await storage.saveSettings({ simulationLatencyMs: 300 })
    expect(await place([() => book()])).toMatchObject({ status: 'ACCEPTED' })
    expect([slept, reads]).toEqual([[300], 2])
  })
  it.each<[string, () => Market]>([
    ['suspended (a goal)', live({ status: 'SUSPENDED' })],
    ['without a time', live({ capturedAt: undefined })],
    ['of another game', live({ eventId: 'x' })]
  ])('market %s after the delay → REJECTED, no order', async (_name, later) => {
    expect(await place([live(), later])).toMatchObject({ success: false, status: 'REJECTED', error: expect.stringContaining('after a delay of 5000 ms') })
    expect(await order()).toBeUndefined()
  })
  it('kill switch during the delay → REJECTED, no order', async () => {
    const blocked = vi.spyOn(killSwitch, 'blockMutation').mockReturnValueOnce(null).mockReturnValue('kill switch')
    expect(await place([live()])).toMatchObject({ success: false, status: 'REJECTED' })
    expect(blocked).toHaveBeenCalledTimes(2)
    expect(await order()).toBeUndefined()
  })
  it.each([-1, 30_001, NaN, Infinity])('delay of %d ms: not a delay of an order → REJECTED, no wait', async (orderDelayMs) => {
    expect(await place([live({ orderDelayMs })])).toMatchObject({ status: 'REJECTED', error: expect.stringContaining('not usable') })
    expect(slept).toEqual([])
  })
  it('in play without a published delay: matched at once, and the order says it', async () => {
    expect(await place([live({ orderDelayMs: undefined })])).toMatchObject({ status: 'ACCEPTED', message: expect.stringContaining('delay of the house not known, not simulated') })
    expect(slept).toEqual([])
  })
})

describe('one order at a time, without holding the others', () => {
  const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
  it('not known whether the game is in play: the order says it', async () => {
    expect(await place([() => book({ inPlay: undefined })])).toMatchObject({ status: 'ACCEPTED', message: expect.stringContaining('not known whether the game is in play') })
  })
  it('the order lock goes to who asked first, not to the next order of a row', async () => {
    const done: string[] = []
    const row = (async () => { for (const n of [1, 2, 3, 4]) await storage.withOrderExecutionLock(async () => { await pause(60); done.push(`order ${n}`) }) })()
    await pause(20)
    await Promise.all([row, storage.withOrderExecutionLock(async () => { done.push('command') })])
    expect(done).toEqual(['order 1', 'command', 'order 2', 'order 3', 'order 4'])
  })
  it('a failed operation gives its turn', async () => {
    await expect(storage.withOrderExecutionLock(async () => { throw new Error('x') })).rejects.toThrow('x')
    expect(await storage.withOrderExecutionLock(async () => 'next')).toBe('next')
  })
  it('closed while in the queue: an error, the database is not opened again', async () => {
    let free!: () => void
    const holder = storage.withOrderExecutionLock(() => new Promise<void>((resolve) => { free = resolve }))
    const queued = storage.withOrderExecutionLock(async () => 'ran').catch((error: Error) => error.message)
    await pause(50)
    await storage.close()
    free()
    await holder.catch(() => undefined)
    expect(await queued).toContain('Storage closed')
  })
  it.each<[string, number, () => Partial<Market>, string[]]>([
    ['in its delay', 0, () => ({ inPlay: true, orderDelayMs: 20_000 }), ['during its delay']],
    ['still reading its prices, delay to come', 2_900, () => ({ inPlay: true, orderDelayMs: 20_000 }), ['snapshot unavailable']],
    ['still reading its prices, no delay', 2_900, () => ({}), ['snapshot unavailable']],
    ['in its delay, with another one in the queue', 0, () => ({ inPlay: true, orderDelayMs: 20_000 }), ['during its delay', 'order cancelled']],
    // The application closes while the prices just read are checked.
    ['about to start its delay', 0, () => ({ inPlay: true, get orderDelayMs() { setSimulationClosing(true); return 20_000 } }), ['during its delay']]
  ])('closing with an order %s: REJECTED before the storage closes, no kill switch', async (name, readMs, over, errors) => {
    const orders = errors.length
    const sim = new StorageBackedSimulationProvider(storage)
    const openWhenDone: boolean[] = []
    const placed = Array.from({ length: orders }, (_, n) => storage.withOrderExecutionLock(async () => {
      const same = { eventId: 'e', marketId: 'm', selectionId: 's', side: 'BACK' as BetSide, odds: 2, stake: 10, clientReference: `ref${n}` }
      const result = await sim.placeSimulatedOrder({ orderType: 'LIMIT', ...same } as PlaceBetRequest, { id: `b${n}`, mode: 'SIMULATION', ...same } as unknown as BetRecord, {
        getMarketData: async () => { if (readMs) await pause(readMs); const market = book(); return Object.defineProperties(market, Object.getOwnPropertyDescriptors(over())) }
      })
      openWhenDone.push(storage.isInitialized())
      return result
    }))
    await pause(100)
    if (!name.startsWith('about')) setSimulationClosing(true)
    await storage.close()
    for (const [n, result] of (await Promise.all(placed)).entries()) {
      expect(result).toMatchObject({ success: false, status: 'REJECTED', error: expect.stringContaining('closing') })
      expect(result.error).toContain(errors[n])
    }
    expect(openWhenDone).toEqual(Array(orders).fill(true))
    expect(killSwitch.isActive()).toBe(false)
  })
  it('who waits too long gets an error, does not pass the others and leaves the queue working', async () => {
    const done: string[] = []
    let free!: () => void
    let holder!: Promise<void>
    await new Promise<void>((taken) => { holder = storage.withOrderExecutionLock(() => new Promise<void>((resolve) => { free = resolve; taken() })) })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const late = storage.withOrderExecutionLock(async () => { done.push('late') }).catch((error: Error) => error.message)
    await vi.advanceTimersByTimeAsync(60_000)
    const third = storage.withOrderExecutionLock(async () => { done.push('third') })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(await late).toContain('Timed out')
    const fourth = storage.withOrderExecutionLock(async () => { done.push('fourth') })
    await vi.advanceTimersByTimeAsync(100)
    expect(done).toEqual([])
    free()
    vi.useRealTimers()
    await Promise.all([holder, third, fourth])
    expect(done).toEqual(['third', 'fourth'])
  })
  it('after somebody waited too long, closing still waits for who has the lock', async () => {
    let free!: () => void
    let holder!: Promise<void>
    await new Promise<void>((taken) => { holder = storage.withOrderExecutionLock(() => new Promise<void>((resolve) => { free = resolve; taken() })) })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const late = storage.withOrderExecutionLock(async () => undefined).catch((error: Error) => error.message)
    await vi.advanceTimersByTimeAsync(120_000)
    expect(await late).toContain('Timed out')
    vi.useRealTimers()
    const closed = storage.close()
    await pause(50)
    expect(storage.isInitialized()).toBe(true)
    free()
    await Promise.all([holder, closed])
  })
  it('a lock file that cannot be released does not block the queue', async () => {
    const lock = join(dir, readdirSync(dir).find((name) => name.endsWith('.db'))! + '.order.lock')
    await expect(storage.withOrderExecutionLock(async () => { writeFileSync(lock, 'not json') })).rejects.toThrow()
    rmSync(lock)
    expect(await storage.withOrderExecutionLock(async () => 'next')).toBe('next')
  }, 5000)
})

describe('T-D05-FU-03, T-D05-FU-04: smallest amounts of the house', () => {
  it('stake under the minimum → REJECTED; equal → accepted', async () => {
    expect(await place([() => book({ minStake: 1 })], { stake: 0.99 })).toMatchObject({ status: 'REJECTED', error: expect.stringContaining('below the minimum') })
    expect(await place([() => book({ minStake: 1 })], { stake: 1 })).toMatchObject({ status: 'ACCEPTED' })
  })
  it.each<[string, Partial<PlaceBetRequest>, string]>([
    ['BACK 9 at 2: the other side risks 9', { stake: 9 }, 'ACCEPTED'],
    ['BACK 10 at 2: it risks 10', { stake: 10 }, 'UNMATCHED'],
    ['BACK 15 at 1.5: it risks 7.50', { odds: 1.5, stake: 15 }, 'ACCEPTED'],
    ['BACK 20 at 1.5: it risks 10', { odds: 1.5, stake: 20 }, 'UNMATCHED'],
    ['LAY 9 at 3: it risks 9', { side: 'LAY', odds: 3, stake: 9 }, 'ACCEPTED'],
    ['LAY 10 at 3: it risks 10', { side: 'LAY', odds: 3, stake: 10 }, 'UNMATCHED']
  ])('%s → rest in the book only from 10', async (_name, over, status) => {
    const thin = () => book({ minRestingCounterpart: 10, selections: [{ id: 's', name: 'S', backOffers: [{ odds: 2, available: 5 }], layOffers: [{ odds: 3, available: 5 }] }] })
    expect(await place([thin], over)).toMatchObject({ status, matchedStake: 5 })
  })
})

describe('T-D05-01 — commission of the account', () => {
  const bet = { id: 'b', mode: 'SIMULATION', status: 'ACCEPTED', side: 'BACK', odds: 2, stake: 10, clientReference: 'ref', eventId: 'e', marketId: 'm' }
  const net = async (house: Bookmaker = 'betdex') => {
    const service = new SettlementService() as unknown as { resolveFromGameScore: () => number; resolveProfit: (...args: unknown[]) => Promise<{ profit: number } | null> }
    vi.spyOn(service, 'resolveFromGameScore').mockReturnValue(10)
    return (await service.resolveProfit(bet, { id: 'e', homeTeam: 'S', awayTeam: 'Z', status: 'FT', homeScore: 1, awayScore: 0 }, storage, house))?.profit ?? null
  }
  it('2% of 10.00 won → 9.80', async () => {
    await storage.saveSettings({ commissionRatesByBookmaker: { betdex: 0.02 } })
    await place([() => book()], {}, 'wallet-a')
    expect(await net()).toBe(9.8)
  })
  it('the rate of the account the order was made with, not of another one; the rate of the bookmaker is the default', async () => {
    await place([() => book()], {}, 'wallet-a')
    expect((await order()).execution?.bookSnapshot.account).toBe('wallet-a')
    await storage.saveSettings({ commissionRatesByBookmaker: { betdex: 0.05 }, commissionRatesByAccount: { betdex: { 'wallet-a': 0.02, 'wallet-b': 0.5 } } })
    expect(await net()).toBe(9.8)
    await storage.saveSettings({ commissionRatesByAccount: { betdex: { 'wallet-b': 0.5 } } })
    expect(await net()).toBe(9.5)
    await storage.saveSettings({ commissionRatesByAccount: { betdex: { 'wallet-a': 0 } } })
    expect(await net()).toBe(10)
  })
  it('no rate for the account nor for the bookmaker → not settled as net', async () => {
    await place([() => book()], {}, 'wallet-a')
    await storage.saveSettings({ commissionRatesByAccount: { betdex: { 'wallet-b': 0.5 } } })
    expect(await net()).toBeNull()
  })
  it('order without an account (older, or a house that gives none) → rate of the bookmaker', async () => {
    await place([() => book()], {}, '')
    expect((await order()).execution?.bookSnapshot).not.toHaveProperty('account')
    await storage.saveSettings({ commissionRatesByBookmaker: { betdex: 0.05 }, commissionRatesByAccount: { betdex: { 'wallet-b': 0.5 } } })
    expect(await net()).toBe(9.5)
  })
  it('names of an object are not accounts', () => {
    expect(commissionRateFor({ commissionRatesByBookmaker: { betdex: 0.1 }, commissionRatesByAccount: { betdex: {} } }, 'betdex', 'toString')).toBe(0.1)
    expect(commissionRateFor({ commissionRatesByBookmaker: {} }, null, 'a')).toBeUndefined()
  })
})

describe('settings', () => {
  it('rates of the accounts: only known houses and rates between 0 and 1', () => {
    expect(mergeSettingsWithDefaults().commissionRatesByAccount).toEqual({})
    expect(mergeSettingsWithDefaults({ commissionRatesByAccount: { betdex: { a: 0.02, b: 2, c: '0.1', ' ': 0.1 }, other: { a: 0.1 }, ex96: 3, golazo: [0.1] } as never }).commissionRatesByAccount)
      .toEqual({ betdex: { a: 0.02 } })
    expect(mergeSettingsWithDefaults({ commissionRatesByAccount: 'x' as never }).commissionRatesByAccount).toEqual({})
  })
  it.each<[unknown, number]>([[undefined, 0], ['300', 0], [NaN, 0], [Infinity, 0], [-5, 0], [300.4, 300], [99_999, MAX_SIMULATION_LATENCY_MS]])('latency %s → %d ms', (value, expected) => {
    expect(mergeSettingsWithDefaults({ simulationLatencyMs: value as number }).simulationLatencyMs).toBe(expected)
  })
})
