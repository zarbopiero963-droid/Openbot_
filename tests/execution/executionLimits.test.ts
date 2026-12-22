import { spawn } from 'child_process'
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppSettings, BetRecord, BettingProvider, PlaceBetRequest, PlaceBetResult, Signal } from '@bolt-types/index'

// RC-B04: operating limits applied by the real ExecutionEngine with the real StorageManager and database;
// the provider is a spy (level 1, LIVE only in a temporary database, no network).
const h = vi.hoisted(() => ({ warning: vi.fn() }))
vi.mock('@logging/index', () => ({
  logger: { info: vi.fn(), warning: h.warning, debug: vi.fn(), error: vi.fn() },
  formatEventLogPrefix: () => ''
}))
vi.mock('@api/activeProvider', () => ({ getActiveBookmaker: () => 'betfair' }))
vi.mock('@telegram/index', () => ({ telegramNotifier: { notifyBetPlaced: vi.fn() } }))

import { getDefaultSettings, mergeSettingsWithDefaults } from '@config/index'
import { StorageManager } from '@storage/index'
import { runSql } from '@storage/database'
import { ExecutionEngine } from '../../src/execution/ExecutionEngine'
import { exceedsLimit, RiskManager, type RiskSnapshot } from '../../src/execution/RiskManager'
import { openRealGate } from '../helpers/liveGate'

const CHILD_PROCESS_TEST_TIMEOUT_MS = 40_000
let dir: string
let storage: StorageManager
let engine: ExecutionEngine
beforeEach(async () => {
  h.warning.mockClear()
  dir = mkdtempSync(join(tmpdir(), 'openbot-limits-'))
  storage = new StorageManager()
  storage.setBookmaker('betfair')
  expect((await storage.initialize(dir)).initialized).toBe(true)
  await openRealGate(storage)
  engine = new ExecutionEngine()
  engine.setMode('REAL')
})
afterEach(async () => {
  await storage.close()
  rmSync(dir, { recursive: true, force: true })
})

const signal = (over: Partial<Signal> = {}): Signal => ({
  strategyId: 's', strategyName: 'S', gameId: 'e', eventId: 'e', marketId: 'new', marketName: 'M', selectionId: 'x', selectionName: 'X',
  side: 'BACK', odds: 2, orderOdds: 2, stake: 10, timestamp: '2026-12-22T10:00:00.000Z', reason: 't', ...over
})
const spy = () => vi.fn(async (_request: PlaceBetRequest): Promise<PlaceBetResult> => ({ success: true, status: 'ACCEPTED', betId: 'b1' }))
const run = (placeBet: ReturnType<typeof spy>, over: Partial<Signal> = {}) => engine.execute(signal(over), {
  placeBet,
  getMarketData: async (id: string) => ({
    id, eventId: 'e', name: 'M', type: 'MATCH_ODDS', status: 'OPEN', capturedAt: new Date().toISOString(),
    selections: [{ id: 'x', name: 'X', layOdds: 2, layAvailable: 4, backOdds: 2, backAvailable: 4 }]
  })
} as unknown as BettingProvider, storage, 'A v B', 'M')
const limits = (over: Partial<Record<keyof AppSettings, unknown>>) => storage.saveSettings(over as Partial<AppSettings>)
let rows = 0
const store = (over: Partial<BetRecord> = {}) => storage.saveBet({
  id: `row-${++rows}`, strategyId: 'other', strategyName: 'O', eventId: 'e2', eventName: 'C v D', marketId: `m${rows}`, marketName: 'M',
  selectionId: 'x', selectionName: 'X', side: 'BACK', odds: 2, stake: 10, status: 'ACCEPTED', mode: 'REAL',
  placedAt: new Date().toISOString(), externalBetId: `p${rows}`, ...over
}, `key-${rows}`)
const refused = { success: false, status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'RISK_LIMIT' } }
const sent = async (over: Partial<Signal> = {}) => { const p = spy(); const result = await run(p, over); return { calls: p.mock.calls.length, result, request: p.mock.calls[0]?.[0] } }

it('RC-D01: an order the house never takes in REAL leaves no row, at every cycle; the others and the simulation go on', async () => {
  const placeBet = spy()
  const provider = {
    placeBet, unsupportedRealOrder: ({ side }: { side: string }) => (side === 'LAY' ? 'LAY not supported' : undefined),
    getMarketData: async (id: string) => ({ id, eventId: 'e', name: 'M', type: 'M', status: 'OPEN', capturedAt: new Date().toISOString(), selections: [{ id: 'x', name: 'X', layOdds: 2, layAvailable: 99 }] })
  } as unknown as BettingProvider
  const go = (over: Partial<Signal>) => engine.execute(signal(over), provider, storage, 'A v B', 'M')
  for (let i = 0; i < 3; i++) {
    expect(await go({ side: 'LAY' })).toMatchObject({ status: 'REJECTED', error: 'LAY not supported', rejectionEvidence: { kind: 'NOT_SENT', reason: 'ORDER_NOT_SUPPORTED' } })
  }
  expect(await storage.getBets()).toEqual([])
  expect(h.warning.mock.calls.map(([message]) => message)).toEqual(Array(3).fill('A v B — LAY not supported'))
  expect((await go({})).status).toBe('ACCEPTED')
  engine.setMode('SIMULATION')
  expect((await go({ side: 'LAY', marketId: 'sim' })).status).toBe('ACCEPTED')
  expect(placeBet).toHaveBeenCalledTimes(1)
})

const expectRefused = async (over: Partial<Signal>, reason: string) => {
  const before = (await storage.getBets()).length
  const { calls, result } = await sent(over)
  expect(calls).toBe(0)
  expect(result).toMatchObject(refused)
  expect(result.error).toContain(reason)
  expect(h.warning.mock.calls.some(([message]) => String(message).includes(reason))).toBe(true)
  expect(await storage.getBets()).toHaveLength(before)
}

describe('T-B04-01 — limits on an order started directly, outside the bot cycle', () => {
  it('stake: the maximum is sent, above it is refused before anything is stored', async () => {
    await limits({ maxStake: 10 })
    await expectRefused({ stake: 10.01 }, 'excede limite')
    expect((await sent({ stake: 10 })).calls).toBe(1)
  })

  it('daily number of orders, orders per market and open orders per strategy', async () => {
    await store({ strategyId: 's', eventId: 'e', marketId: 'new', selectionId: 'y' })
    await expectRefused({}, 'nesta estratégia/jogo/mercado')
    await limits({ maxBetsPerGame: 5, maxSimultaneousBets: 1 })
    await expectRefused({}, 'simultâneas')
    await limits({ maxSimultaneousBets: 5, dailyLimit: 1 })
    await expectRefused({}, 'limite diário')
    await limits({ dailyLimit: 2 })
    expect((await sent()).calls).toBe(1)
  })

  it('a limit changed in the database applies to the next order', async () => {
    expect((await sent({ marketId: 'a' })).calls).toBe(1)
    await limits({ maxExposure: 15 })
    await expectRefused({ marketId: 'b' }, 'exposição máxima')
  })

  it('an order settled today counts in the daily number; an uncertain one without provider id counts on its market', async () => {
    await limits({ dailyLimit: 1 })
    await store({ status: 'SETTLED', result: 1, settledAt: new Date().toISOString() })
    await expectRefused({}, 'limite diário')
    await limits({ dailyLimit: 5 })
    engine.setMode('SIMULATION') // in REAL an uncertain order without reference also turns the kill switch on
    await store({ strategyId: 's', eventId: 'e', marketId: 'new', selectionId: 'y', status: 'UNKNOWN', externalBetId: undefined, mode: 'SIMULATION' })
    await expectRefused({}, 'nesta estratégia/jogo/mercado')
  })

  it('refusing keeps the order possible later', async () => {
    await limits({ maxStake: 5 })
    await expectRefused({}, 'excede limite')
    await limits({ maxStake: 10 })
    expect((await sent()).calls).toBe(1)
  })
})

describe('T-B04-02 — exposure from the database', () => {
  it('LAY counts its liability, for the open orders and for the new one', async () => {
    await limits({ maxExposure: 100 })
    await store({ side: 'LAY', odds: 5, stake: 15, status: 'UNMATCHED' }) // 60 at risk, partly filled or not
    await expectRefused({ side: 'LAY', odds: 5.1, orderOdds: 5.1, stake: 10 }, 'exposição máxima')
    const { calls, request } = await sent({ side: 'LAY', odds: 5, orderOdds: 5, stake: 10 })
    expect(calls).toBe(1)
    expect(request!.maxLiability).toBeCloseTo(40)
  })

  it.each([['ACCEPTED', true], ['PENDING', true], ['UNKNOWN', true], ['UNMATCHED', true], ['REJECTED', false], ['LAPSED', false], ['CANCELLED', false], ['VOIDED', false]] as const)(
    '%s counts as open: %s', async (status, counts) => {
      await limits({ maxExposure: 15 })
      await store({ status })
      expect((await sent()).calls).toBe(counts ? 0 : 1)
    })

  it('SIM and REAL are separate, and so are the bookmakers', async () => {
    await limits({ maxExposure: 15 })
    await store({ mode: 'SIMULATION' })
    await store()
    runSql(`UPDATE bets SET bookmaker = 'ex96' WHERE mode = 'REAL'`)
    expect((await sent()).calls).toBe(1)
    engine.setMode('SIMULATION')
    await expectRefused({ marketId: 'sim' }, 'exposição máxima')
  })

  it('SIM: the open remainder of a partly filled order still counts, until it expires', async () => {
    engine.setMode('SIMULATION')
    await limits({ maxExposure: 15 })
    expect((await run(spy(), { marketId: 'first' })).matchedStake).toBe(4)
    expect((await storage.getBets())[0]).toMatchObject({ status: 'UNMATCHED', stake: 4 })
    await expectRefused({ marketId: 'second' }, 'exposição máxima')
    await storage.expireSimulatedOrders(new Date(Date.now() + 3_600_000))
    expect((await run(spy(), { marketId: 'second' })).success).toBe(true)
  })

  it('SIM LAY: the open remainder counts at the limit price, not at the better price already filled', async () => {
    engine.setMode('SIMULATION')
    await limits({ maxExposure: 25 })
    expect(await run(spy(), { marketId: 'first', side: 'LAY', odds: 3, orderOdds: 3 })).toMatchObject({ matchedStake: 4, matchedOdds: 2 })
    expect(storage.getRiskSnapshot('SIMULATION', signal()).openExposure).toBe(20)
    await expectRefused({ marketId: 'second' }, 'exposição máxima')
  })
})

describe('daily loss', () => {
  const settled = (result: number | undefined, over: Partial<BetRecord> = {}) =>
    store({ status: 'SETTLED', result, settledAt: new Date().toISOString(), ...over })

  it('the loss of today plus what is open plus the new risk never exceeds the limit', async () => {
    await limits({ maxDailyLoss: 100 })
    await settled(-75)
    await store({ stake: 10 })
    await expectRefused({ stake: 15.01 }, 'perda diária')
    const { calls, request } = await sent({ stake: 15 })
    expect(calls).toBe(1)
    expect(request!.maxLiability).toBeCloseTo(15)
  })

  it('counts the day of settlement; a win compensates a loss but never raises the limit', async () => {
    await limits({ maxDailyLoss: 100 })
    await settled(-95, { settledAt: '2026-01-02T10:00:00.000Z' })
    expect((await sent({ stake: 100 })).calls).toBe(1)
    runSql(`DELETE FROM bets`)
    await settled(-95, { placedAt: '2026-01-02T10:00:00.000Z' })
    await expectRefused({}, 'perda diária')
    await settled(500)
    await expectRefused({ stake: 101 }, 'perda diária')
    expect((await sent()).calls).toBe(1)
  })

  it('an order settled today without a result counts as lost; a SIM win does not cover a REAL loss', async () => {
    await limits({ maxDailyLoss: 100 })
    await settled(undefined, { side: 'LAY', odds: 5, stake: 24 })
    await settled(500, { mode: 'SIMULATION' })
    await expectRefused({}, 'perda diária')
  })
})

describe('clearing the history does not free the limits', () => {
  const today = new Date().toISOString()
  const old = '2026-01-02T10:00:00.000Z'
  it.each([
    ['open', { status: 'ACCEPTED', placedAt: old }, 0], ['partly open', { status: 'UNMATCHED', placedAt: old }, 0],
    ['pending', { status: 'PENDING', placedAt: old }, 0], ['uncertain', { status: 'UNKNOWN', placedAt: old }, 0],
    ['settled today', { status: 'SETTLED', placedAt: old, settledAt: today }, 0],
    ['placed today', { status: 'SETTLED', placedAt: today, settledAt: today }, 0],
    ['placed today, inconsistent settlement date', { status: 'SETTLED', placedAt: today, settledAt: old }, 0],
    ['cancelled today', { status: 'CANCELLED', placedAt: today }, 0],
    ['rejected by the provider today', { status: 'REJECTED', placedAt: today }, 0],
    ['never sent today', { status: 'REJECTED', placedAt: today, externalBetId: undefined }, 1],
    ['settled before today', { status: 'SETTLED', placedAt: old, settledAt: old }, 1],
    ['lapsed before today', { status: 'LAPSED', placedAt: old }, 1]
  ] as const)('%s', async (_name, over, deleted) => {
    await store(over)
    const ids = (await storage.getBets()).map((bet) => bet.id)
    expect(await storage.deleteBets([...ids, 'missing'])).toBe(deleted)
    expect(await storage.getBets()).toHaveLength(1 - deleted)
  })

  it('exposure and loss of today still refuse the next order', async () => {
    await limits({ maxExposure: 15, maxDailyLoss: 100 })
    expect((await sent({ marketId: 'a' })).calls).toBe(1)
    await store({ status: 'SETTLED', result: -95, settledAt: today })
    await storage.deleteBets((await storage.getBets()).map((bet) => bet.id))
    await expectRefused({ marketId: 'b' }, 'exposição máxima')
    await limits({ maxExposure: 1000 })
    await expectRefused({ marketId: 'b' }, 'perda diária')
  })
})

describe('T-B04-04 — fail closed', () => {
  it.each(['maxStake', 'maxExposure', 'maxDailyLoss', 'dailyLimit', 'maxBetsPerGame', 'maxSimultaneousBets'] as const)('%s NaN, text or negative in the database', async (key) => {
    for (const value of [Number.NaN, '1000', -1]) {
      await limits({ [key]: value })
      await expectRefused({}, `(${key})`)
    }
  })

  it('an installation saved before maxDailyLoss existed gets the documented default', async () => {
    await limits({ maxStake: 500 })
    expect((await storage.getSettings()).maxDailyLoss).toBe(1000)
  })

  it('exposure that cannot be read, and invalid orders', async () => {
    const read = vi.spyOn(storage, 'getRiskSnapshot').mockImplementation(() => { throw new Error('boom') })
    await expectRefused({}, 'não verificáveis (boom)')
    read.mockRestore()
    await expectRefused({ side: 'LAY', orderOdds: Number.NaN }, 'odd inválida')
    await expectRefused({ stake: Number.NaN }, 'stake inválida')
    await expectRefused({ stake: 0 }, 'stake inválida')
  })

  it('no bookmaker selected: the storage refuses to answer zero', () => {
    const other = new StorageManager()
    expect(() => other.getRiskSnapshot('REAL', signal())).toThrow('indisponível')
  })

  it('exceedsLimit: a value that is not a number exceeds; a rounding error of the sum does not', () => {
    expect(exceedsLimit(Number.NaN, 10)).toBe(true)
    expect(exceedsLimit(10, Number.NaN)).toBe(true)
    expect(exceedsLimit(0.1 + 0.2, 0.3)).toBe(false)
    expect(exceedsLimit(0.31, 0.3)).toBe(true)
  })

  it('RiskManager.checkLimits: missing limits and incomplete data', () => {
    const manager = new RiskManager()
    const zero: RiskSnapshot = { openExposure: 0, betsToday: 0, openBetsCount: 0, betsOnScope: 0, resultToday: 0 }
    const check = (settings: AppSettings, snapshot = zero, over: Partial<Signal> = {}) => manager.checkLimits(signal(over), settings, snapshot).approved
    expect(check(getDefaultSettings())).toBe(true)
    expect(check(mergeSettingsWithDefaults({ maxExposure: undefined }))).toBe(false)
    for (const key of Object.keys(zero)) expect(check(getDefaultSettings(), { ...zero, [key]: Number.NaN })).toBe(false)
    expect(check(getDefaultSettings(), { ...zero, openExposure: -1 })).toBe(false)
    expect(check(getDefaultSettings(), zero, { side: 'x' as never })).toBe(false)
  })
})

describe('RC-A01 — Futodds authorization, asked under the order lock', () => {
  it.each(['SIMULATION', 'REAL'] as const)('%s: lost or suspended while the order waits → not sent, not stored', async (mode) => {
    engine.setMode(mode)
    const p = spy()
    let authorized = true
    let release = () => {}
    let holder!: Promise<void>
    await new Promise<void>((locked) => {
      holder = storage.withOrderExecutionLock(() => new Promise<void>((resolve) => { release = resolve; locked() }))
    })
    const place = () => engine.execute(signal(), { placeBet: p, getMarketData: async () => null } as unknown as BettingProvider, storage, 'E', 'M', mode,
      () => (authorized ? null : 'verificação Futodds suspensa'))
    const waiting = place()
    authorized = false
    release()
    await holder
    expect(await waiting).toMatchObject({ status: 'REJECTED', placementMode: mode, rejectionEvidence: { kind: 'NOT_SENT', reason: 'NOT_AUTHORIZED' } })
    expect(p).not.toHaveBeenCalled()
    expect(await storage.getBets()).toHaveLength(0)
    authorized = true
    if (mode === 'REAL') expect((await place()).success).toBe(true)
  })

  it.each(['SIMULATION', 'REAL'] as const)('%s: lost while the order is being prepared → not sent, and possible again later', async (mode) => {
    engine.setMode(mode)
    const p = spy()
    let authorized = true
    const save = storage.saveBet.bind(storage)
    vi.spyOn(storage, 'saveBet').mockImplementationOnce(async (...args) => { await save(...args); authorized = false })
    const place = () => engine.execute(signal(), { placeBet: p, getMarketData: async () => null } as unknown as BettingProvider, storage, 'E', 'M', mode,
      () => (authorized ? null : 'verificação Futodds suspensa'))
    expect(await place()).toMatchObject({ status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'NOT_AUTHORIZED' } })
    expect(p).not.toHaveBeenCalled()
    expect((await storage.getBets()).map((bet) => bet.status)).toEqual(['REJECTED'])
    authorized = true
    if (mode === 'REAL') expect((await place()).success).toBe(true)
  })
})

describe('T-B04-03 — aggregate limit', () => {
  it('two concurrent orders of the same process: only one is sent', async () => {
    await limits({ maxExposure: 15 })
    const p = spy()
    const results = await Promise.all([run(p, { marketId: 'a' }), run(p, { marketId: 'b' })])
    expect(p).toHaveBeenCalledTimes(1)
    expect(results.filter((item) => item.rejectionEvidence?.kind === 'NOT_SENT')).toHaveLength(1)
  })

  it('two processes on the same database: only one order is accepted', async () => {
    await limits({ maxExposure: 7 })
    await storage.close()
    const child = (market: string) => new Promise<{ success: boolean; evidence?: unknown }>((resolve, reject) => {
      const proc = spawn(process.execPath, [
        join(process.cwd(), 'node_modules/vitest/vitest.mjs'), 'run', join(process.cwd(), 'tests/helpers/execute-simulated-order-child.test.ts'), '--reporter=dot'
      ], { env: { ...process.env, OPENBOT_CROSS_PROCESS_TEST_DIR: dir, OPENBOT_CROSS_PROCESS_TEST_ACTION: 'execute', OPENBOT_CROSS_PROCESS_TEST_MARKET: market } })
      let out = ''
      proc.stdout.on('data', (chunk) => { out += chunk })
      proc.stderr.on('data', (chunk) => { out += chunk })
      proc.on('error', reject)
      proc.on('close', () => {
        const match = out.match(/CROSS_PROCESS_RESULT:(\{.*\})/)
        if (match) resolve(JSON.parse(match[1]).result)
        else reject(new Error(out))
      })
    })
    const results = await Promise.all([child('market-a'), child('market-b')])
    expect(results.filter((item) => item.success)).toHaveLength(1)
    expect(results.find((item) => !item.success)!.evidence).toEqual({ kind: 'NOT_SENT', reason: 'RISK_LIMIT' })
    expect((await storage.initialize(dir)).initialized).toBe(true)
    expect(await storage.getBets()).toHaveLength(1)
  }, CHILD_PROCESS_TEST_TIMEOUT_MS)
})
