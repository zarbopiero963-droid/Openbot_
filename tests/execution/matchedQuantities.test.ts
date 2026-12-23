import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import initSqlJs from 'sql.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BetRecord, Bookmaker, BettingProvider, Game, PlaceBetRequest, PlaceBetResult, Signal } from '@bolt-types/index'

// RC-C02: requested, matched and open stake of REAL rows, with the real storage, engine, settlement service and
// provider classes; only sessions and API clients answer with fake data (evidence level 1, no network, LIVE OFF).
const h = vi.hoisted(() => ({ house: 'betfair' as string, order: undefined as unknown, listed: undefined as unknown, posted: undefined as unknown, deletes: 0 }))
vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() }, formatEventLogPrefix: () => '' }))
vi.mock('@auth/index', () => ({ authManager: {} }))
vi.mock('@futodds/index', () => ({ futoddsClient: { getKnownGames: () => [] } }))
vi.mock('@api/activeProvider', () => ({ getActiveBookmaker: () => h.house }))
vi.mock('@telegram/index', () => ({ telegramNotifier: { notifyBetPlaced: vi.fn() } }))
vi.mock('electron', () => ({ session: { fromPartition: () => ({}) } }))
vi.mock('@browser/BrowserManager', () => ({ BETFAIR_PARTITION: 'persist:test', browserManager: { getWebContents: () => null } }))
vi.mock('@browser/externalChrome', () => ({ externalChromeSession: { hasOpenPage: () => false, fetchJson: vi.fn() } }))
vi.mock('@browser/index', () => ({ betfairBrowser: { isConnected: () => true, getWebContents: () => null } }))
vi.mock('../../src/ex96/Ex96Session', () => ({ ex96Session: { isConnected: () => true, requestJson: async (path: string) => ({ ok: true, status: 200, data: path.includes('betsType=won') ? (h.listed ?? []) : h.order ? [h.order] : [] }) } }))
vi.mock('../../src/betional/BetionalSession', () => ({
  betionalSession: {
    isConnected: () => true,
    fetchJson: async (path: string, options?: { method?: string }) => {
      if (options?.method === 'POST') return { ok: true, status: 200, data: { offers: [h.posted] } }
      if (options?.method === 'DELETE') { h.deletes++; return { ok: true, status: 200 } }
      if (path.startsWith('/api/orders?ids=')) return h.order ? { ok: true, status: 200, data: { offers: [h.order] } } : { ok: false, status: 500 }
      if (path === '/api/positions') return { ok: true, status: 200, data: { settled: h.listed ?? [] } }
      return { ok: true, status: 200, data: [] }
    }
  }
}))

import { logger } from '@logging/index'
import { StorageManager, type OrderFill } from '@storage/index'
import { queryAll, runSql } from '@storage/database'
import { betfairApiExecutor } from '@betfair/BetfairApiExecutor'
import { classifyBetfairOrder } from '@betfair/responseParser'
import { magicApi, magicMarketsProvider } from '@magicmarkets/index'
import { MagicMarketsProvider } from '../../src/magicmarkets/MagicMarketsProvider'
import { classifyMagicOrder } from '../../src/magicmarkets/magicOrderStatus'
import { magicOrderQuantities, magicRecoveryStatus } from '../../src/magicmarkets/magicOrderRecovery'
import { betdexApi } from '../../src/betdex/BetdexApi'
import { betdexProvider } from '../../src/betdex/BetdexProvider'
import { fourcastersProviders } from '../../src/fourcasters/index'
import { FourcastersProvider } from '../../src/fourcasters/FourcastersProvider'
import { ex96Quantities, parseCurrentBets } from '../../src/ex96/ex96Parser'
import { BetionalProvider } from '../../src/betional/BetionalProvider'
import { ExecutionEngine } from '../../src/execution/ExecutionEngine'
import { orderAudit } from '../../src/execution/orderAudit'
import { refuseAboveMaxLiability } from '../../src/execution/notSent'
import { SettlementService } from '../../src/execution/SettlementService'
import { schemaGuard } from '../../src/schema/SchemaGuard'
import { resolvePlacementStatus } from '../../src/execution/placeResultStatus'
import { betTotals, stakeSplit } from '../../src/ui/utils/betTotals'
import { openRealGate } from '../helpers/liveGate'

const FC_REF = `${'a'.repeat(24)}/${'c'.repeat(32)}`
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
const reopen = async (house?: string): Promise<void> => { await storage.close(); storage = await open(house) }
const save = async (over: Partial<BetRecord> = {}): Promise<void> => storage.saveBet({
  id: 'b1', strategyId: 's', strategyName: 'S', eventId: 'e', eventName: 'Home x Away', marketId: 'fb|ev1|for,ml,h', marketName: 'M', selectionId: 'x', selectionName: 'Home',
  side: 'BACK', odds: 2, stake: 8, status: 'UNMATCHED', mode: 'REAL', placedAt: new Date().toISOString(), externalBetId: h.house === 'fourcasters' ? FC_REF : '1', clientReference: 'ref-1', ...over
})
const bet = async (): Promise<BetRecord> => (await storage.getBets())[0]
const exposure = (): Promise<number> => storage.getOpenExposure('REAL')
const risk = (): number => storage.getRiskSnapshot('REAL', { strategyId: 's', eventId: 'e', marketId: 'm' }).openExposure
const quantities = async (): Promise<unknown> => { const { status, matchedStake, matchedOdds, remainingStake } = await bet(); return { status, matchedStake, matchedOdds, remainingStake } }
const expectExposure = async (value: number): Promise<void> => {
  expect(await exposure()).toBeCloseTo(value, 6)
  expect(risk()).toBeCloseTo(value, 6)
}

beforeEach(async () => {
  // RC-G04: the short synthetic answers of one test must not stop the orders of the next.
  schemaGuard.reset()
  dir = mkdtempSync(join(tmpdir(), 'openbot-quantities-'))
  Object.assign(h, { house: 'betfair', order: undefined, listed: undefined, posted: undefined, deletes: 0 })
  storage = await open()
  vi.spyOn(betfairApiExecutor, 'resolveBetOrder').mockImplementation(async () => (h.order ? classifyBetfairOrder(h.order as Record<string, unknown>) : null))
  vi.spyOn(magicApi, 'getOrder').mockImplementation(async () => (h.order ?? null) as never)
  vi.spyOn(magicApi, 'getEvent').mockResolvedValue(null as never)
  vi.spyOn(betdexApi, 'getOrder').mockImplementation(async () => h.order as never)
  vi.spyOn(betdexApi, 'orderTrades').mockResolvedValue([])
  Object.assign(betdexProvider, { connected: true })
  Object.assign(fourcastersProviders.fourcasters, { connected: true, api: { betsByReference: async () => h.order } })
  void magicMarketsProvider
})
afterEach(async () => {
  vi.restoreAllMocks()
  await storage.close()
  rmSync(dir, { recursive: true, force: true })
})

/** One order of stake 8 at each bookmaker, as each one describes it. */
const HOUSES: Record<string, { partial: unknown; closed: unknown; whole: unknown; openRest: number | undefined }> = {
  betfair: {
    partial: { betId: '1', orderStatus: 'EXECUTABLE', sizeMatched: 5, sizeRemaining: 3, averagePriceMatched: 2 },
    closed: { betId: '1', orderStatus: 'LAPSED', sizeMatched: 5, averagePriceMatched: 2 },
    whole: { betId: '1', orderStatus: 'EXECUTION_COMPLETE', sizeMatched: 8, averagePriceMatched: 2 }, openRest: 3
  },
  betional: {
    partial: { id: '1', status: 'open', stake: 8, stakeMatched: 5, odds: 2 }, closed: { id: '1', status: 'cancelled', stake: 8, stakeMatched: 5, odds: 2 },
    whole: { id: '1', status: 'matched', stake: 8, stakeMatched: 8, odds: 2 }, openRest: 3
  },
  ex96: {
    partial: { offerId: '1', side: 'BACK', price: 2, averagePrice: 2, offerState: 'PLACED', sizePlaced: 8, sizeMatched: 5, sizeRemaining: 3 },
    closed: { offerId: '1', side: 'BACK', price: 2, averagePrice: 2, offerState: 'CANCELLED', sizePlaced: 8, sizeMatched: 5, sizeRemaining: 0 },
    whole: { offerId: '1', side: 'BACK', price: 2, averagePrice: 2, offerState: 'MATCHED', sizePlaced: 8, sizeMatched: 8, sizeRemaining: 0 }, openRest: 3
  },
  betdex: {
    partial: { orders: [{ id: '1', status: 'PartiallyMatched', stake: 8, stakeUnmatched: 3, price: 2 }], trades: [{ id: 't', stake: 5, price: 2 }], markets: [] },
    closed: { orders: [{ id: '1', status: 'Cancelled', stake: 8, stakeUnmatched: 0, stakeVoided: 3, price: 2 }], trades: [{ id: 't', stake: 5, price: 2 }], markets: [] },
    whole: { orders: [{ id: '1', status: 'Matched', stake: 8, stakeUnmatched: 0, price: 2 }], trades: [{ id: 't', stake: 8, price: 2 }], markets: [] }, openRest: 3
  },
  fourcasters: {
    partial: { unmatched: [{ remaining: 3, odds: 100 }], matched: [{ bet: 5, odds: 100 }], graded: [] }, closed: { unmatched: [{ remaining: 3, odds: 100, cancelled: true }], matched: [{ bet: 5, odds: 100 }], graded: [] },
    whole: { unmatched: [], matched: [{ bet: 8, odds: 100 }], graded: [] }, openRest: undefined
  },
  magicmarkets: {
    partial: { order_id: 1, status: 'open', price: null, stake: null, bets: [{ got_price: 2, got_stake: ['USDT', 5] }] },
    closed: { order_id: 1, status: 'partial_void', closed: true, close_reason: 'timed_out', price: 2, stake: ['USDT', 5], bets: [] },
    whole: { order_id: 1, status: 'done', closed: true, price: 2, stake: ['USDT', 8], bets: [] }, openRest: undefined
  }
}

describe('T-C02-01, T-C02-FU-01, T-C02-FU-02, T-C02-FU-04 — an order of 8 matched for 5', () => {
  it.each(Object.keys(HOUSES))('%s: matched and open apart, closed for the rest, then whole; same after a restart', async (house) => {
    const { partial, closed, whole, openRest } = HOUSES[house]
    await reopen(house)
    await save()
    await expectExposure(8)

    h.order = partial
    expect(await service.refreshUnmatchedBets(storage)).toBe(1)
    expect(await bet()).toMatchObject({ stake: 8, matchedStake: 5, matchedOdds: 2, limitOdds: 2 })
    expect((await bet()).remainingStake).toBe(openRest)
    await reopen(house)
    await expectExposure(8)

    h.order = closed
    await service.refreshUnmatchedBets(storage)
    expect(await quantities()).toEqual({ status: 'ACCEPTED', matchedStake: 5, matchedOdds: 2, remainingStake: 0 })
    await reopen(house)
    await expectExposure(5)
    // Nothing new: the row, and its history, stay as they are.
    const events = queryAll('SELECT * FROM order_events').length
    await service.refreshUnmatchedBets(storage)
    expect(queryAll('SELECT * FROM order_events')).toHaveLength(events)

    h.order = whole
    await service.refreshUnmatchedBets(storage)
    expect(await quantities()).toEqual({ status: 'ACCEPTED', matchedStake: 8, matchedOdds: 2, remainingStake: 0 })
    await expectExposure(8)
  })

  it.each([
    ['LAPSED', { matchedStake: 0 }], ['CANCELLED', { matchedStake: 0 }]
  ] as const)('Betfair %s with nothing matched: closed, out of the exposure', async (orderStatus) => {
    await save()
    h.order = { betId: '1', orderStatus, sizeMatched: 0 }
    await service.refreshUnmatchedBets(storage)
    expect(await quantities()).toMatchObject({ status: orderStatus, matchedStake: 0, remainingStake: 0 })
    await expectExposure(0)
  })

  it('Betfair, settled by the settlement check: the same rule, then the result on 5', async () => {
    await save({ status: 'ACCEPTED' })
    h.order = HOUSES.betfair.closed
    const game: Game = { id: 'e', homeTeam: 'Home', awayTeam: 'Away', homeScore: 1, awayScore: 0, status: 'FINISHED', minute: 90 }
    expect(await service.settleOpenBets(storage, [game])).toBe(0)
    expect(await quantities()).toMatchObject({ status: 'ACCEPTED', matchedStake: 5, remainingStake: 0 })
    expect(await service.settleOpenBets(storage, [game])).toBe(1)
    expect(await bet()).toMatchObject({ status: 'SETTLED', result: 5, stake: 8, matchedStake: 5 })
  })

  it('a part still open when last read: no result is computed here, only the bookmaker gives it', async () => {
    await save({ status: 'ACCEPTED' })
    h.order = HOUSES.betfair.partial
    const game: Game = { id: 'e', homeTeam: 'Home', awayTeam: 'Away', homeScore: 1, awayScore: 0, status: 'FINISHED', minute: 90 }
    await service.settleOpenBets(storage, [game])
    expect(await service.settleOpenBets(storage, [game])).toBe(0)
    h.order = { betId: '1', orderStatus: 'SETTLED', sizeMatched: 6, averagePriceMatched: 2, settledProfit: 6 }
    expect(await service.settleOpenBets(storage, [game])).toBe(1)
    expect(await bet()).toMatchObject({ status: 'SETTLED', result: 6, matchedStake: 6, remainingStake: 0 })
  })

  it('Betfair answers "complete" for zero, which contradicts itself: what is known stays, not a change at every check', async () => {
    await save({ status: 'ACCEPTED' })
    h.order = { betId: '1', orderStatus: 'EXECUTABLE', sizeMatched: 5, sizeRemaining: 3, averagePriceMatched: 2 }
    await service.refreshUnmatchedBets(storage)
    vi.mocked(betfairApiExecutor.resolveBetOrder).mockResolvedValue({ lifecycle: 'MATCHED', matchedStake: 0, remainingStake: 0, betId: '1' } as never)
    const settled = vi.spyOn(storage, 'updateBetStatus')
    await service.refreshUnmatchedBets(storage)
    await service.refreshUnmatchedBets(storage)
    expect(settled).not.toHaveBeenCalled()
    expect(await quantities()).toMatchObject({ matchedStake: 5, remainingStake: 3 })
    await expectExposure(8)
  })

  it('Magic Markets, result from the score: on the matched stake and price of the order', async () => {
    await reopen('magicmarkets')
    await save()
    h.order = { ...(HOUSES.magicmarkets.closed as object), price: 2.2, event_info: { event_id: 'ev1', home_team: 'Home', away_team: 'Away', result: { ft_home: 1, ft_away: 0 } } }
    vi.spyOn(magicApi, 'getBetTypeWinlossGrid').mockResolvedValue(undefined as never)
    await service.refreshUnmatchedBets(storage)
    expect(await bet()).toMatchObject({ status: 'SETTLED', result: 6, stake: 8, matchedStake: 5, remainingStake: 0 })
  })

  it.each([
    ['partial_void with a fill', { status: 'partial_void', stake: ['USDT', 5] }, 'ACCEPTED', 'ACCEPTED'],
    ['partial_void without a readable fill', { status: 'partial_void', stake: null, close_reason: 'void' }, 'UNKNOWN', undefined],
    ['full_void with a fill', { status: 'full_void', stake: ['USDT', 5] }, 'VOIDED', 'VOIDED']
  ] as const)('Magic Markets %s: same answer for placement, refresh and recovery', (_name, order, classified, recovered) => {
    expect(classifyMagicOrder(order as never)).toBe(classified)
    expect(magicRecoveryStatus(order as never)).toBe(recovered)
  })

  it('Magic Markets partial_void without a readable fill: the refresh leaves the row as it is', async () => {
    await reopen('magicmarkets')
    await save({ status: 'ACCEPTED' })
    h.order = { order_id: 1, status: 'partial_void', closed: true, close_reason: 'void', price: null, stake: null }
    expect(await service.refreshUnmatchedBets(storage)).toBe(0)
    expect((await bet()).status).toBe('ACCEPTED')
    await expectExposure(8)
  })

  it.each([
    ['open: the aggregate proves nothing, the bets do', { status: 'open', stake: ['USDT', 8], bets: [{ got_stake: ['USDT', 2] }] }, { matchedStake: 2 }],
    ['open without bets', { status: 'open', stake: ['USDT', 8] }, { matchedStake: undefined }],
    ['closed, one bet without its stake', { status: 'done', stake: null, bets: [{ got_stake: ['USDT', 2] }, { got_stake: null }] }, {}],
    ['closed, every bet with its stake', { status: 'done', stake: null, bets: [{ got_stake: ['USDT', 2] }, { got_stake: ['USDT', 3] }] }, { matchedStake: 5, remainingStake: 0 }]
  ])('Magic Markets quantities, %s', (_name, order, expected) => {
    expect(magicOrderQuantities(order as never)).toEqual(expected)
  })
})

describe('T-C02-FU-03 — exposure: matched at its price, the rest at the price sent', () => {
  const update = (status: BetRecord['status'], fill?: OrderFill, odds?: number): Promise<void> => storage.updateBetStatus('b1', status, undefined, '1', odds, undefined, undefined, fill)

  it.each<[string, Partial<BetRecord>, BetRecord['status'], OrderFill | undefined, number]>([
    ['LAY 3 of 10 matched at a better price', { side: 'LAY', odds: 4, stake: 10 }, 'ACCEPTED', { matchedStake: 3, matchedOdds: 3, remainingStake: 7 }, 3 * 2 + 7 * 3],
    ['LAY, what is left not said', { side: 'LAY', odds: 4, stake: 10 }, 'UNMATCHED', { matchedStake: 3, matchedOdds: 3 }, 3 * 2 + 7 * 3],
    ['LAY, matched price not said', { side: 'LAY', odds: 4, stake: 10 }, 'ACCEPTED', { matchedStake: 3, remainingStake: 0 }, 9],
    ['LAY, matched stake not said', { side: 'LAY', odds: 4, stake: 10 }, 'ACCEPTED', { matchedOdds: 3 }, 30],
    ['BACK 3 matched, 2 open, 5 cancelled', { stake: 10 }, 'UNMATCHED', { matchedStake: 3, matchedOdds: 2.5, remainingStake: 2 }, 5],
    ['nothing matched, 4 open', { stake: 10 }, 'UNMATCHED', { matchedStake: 0, remainingStake: 4 }, 4],
    ['accepted for zero contradicts itself', { stake: 10 }, 'ACCEPTED', { matchedStake: 0, remainingStake: 0 }, 10],
    ['open with nothing matched and nothing left contradicts itself', { stake: 10 }, 'UNMATCHED', { matchedStake: 0, remainingStake: 0 }, 10],
    ['a quantity that is not a number', { stake: 10 }, 'ACCEPTED', { matchedStake: Number.NaN, remainingStake: 0 }, 10],
    ['a negative quantity', { stake: 10 }, 'ACCEPTED', { matchedStake: -1, remainingStake: 0 }, 10],
    ['uncertain: the whole stake', { side: 'LAY', odds: 4, stake: 10 }, 'UNKNOWN', { matchedStake: 3, matchedOdds: 3, remainingStake: 0 }, 30]
  ])('%s', async (_name, row, status, fill, expected) => {
    await save(row)
    await update(status, fill, fill?.matchedOdds)
    await expectExposure(expected)
    await reopen()
    await expectExposure(expected)
  })

  it('older quantities never survive a new answer or a new status without quantities', async () => {
    await save({ stake: 10 })
    await update('ACCEPTED', { matchedStake: 3, matchedOdds: 2, remainingStake: 7 })
    await update('ACCEPTED')
    expect(await quantities()).toMatchObject({ matchedStake: 3, remainingStake: 7 })
    await update('ACCEPTED', { matchedStake: 10 })
    expect(await quantities()).toEqual({ status: 'ACCEPTED', matchedStake: 10, matchedOdds: undefined, remainingStake: undefined })
    await update('LAPSED', { matchedStake: 0 })
    expect(await quantities()).toMatchObject({ matchedStake: 0, remainingStake: 0 })
    await expectExposure(0)
    // Found matched later, without saying how much, or for zero.
    await update('ACCEPTED', { matchedStake: 0, remainingStake: 0 })
    expect((await bet()).matchedStake).toBeUndefined()
    await expectExposure(10)
  })

  it('settled without a result yet: the matched part counts as lost today', async () => {
    await save({ side: 'LAY', odds: 4, stake: 10, status: 'ACCEPTED' })
    await update('ACCEPTED', { matchedStake: 3, matchedOdds: 3, remainingStake: 0 })
    await update('SETTLED')
    expect(storage.getRiskSnapshot('REAL', { strategyId: 's', eventId: 'e', marketId: 'm' }).resultToday).toBe(-6)
    expect(await quantities()).toMatchObject({ matchedStake: 3, remainingStake: 0 })
  })

  it.each<[string, PlaceBetResult | Error, number, string]>([
    ['the answer is lost', new Error('lost'), 10 * (5 - 1), 'UNKNOWN'],
    ['partly matched at a better price', { success: true, status: 'ACCEPTED', betId: '1', matchedStake: 4, matchedOdds: 3, remainingStake: 6 }, 4 * 2 + 6 * 4, 'ACCEPTED'],
    ['matched, quantity not said', { success: true, status: 'ACCEPTED', betId: '1', matchedOdds: 3 }, 40, 'ACCEPTED']
  ])('an adapter that sends a LAY at 5 for a signal at 4: %s', async (_name, answer, expected, status) => {
    await openRealGate(storage)
    const engine = new ExecutionEngine()
    engine.setMode('REAL')
    let atSend = 0
    const placeBet = async (request: PlaceBetRequest): Promise<PlaceBetResult> => {
      expect(await refuseAboveMaxLiability(request, 5)).toBeNull()
      atSend = await exposure()
      if (answer instanceof Error) throw answer
      return answer
    }
    const signal: Signal = {
      strategyId: 's', strategyName: 'S', gameId: 'e', eventId: 'e', marketId: 'm', marketName: 'M', selectionId: 'x', selectionName: 'X',
      side: 'LAY', odds: 4, orderOdds: 4, stake: 10, timestamp: '2026-12-22T10:00:00.000Z', reason: 't'
    }
    await engine.execute(signal, { placeBet, getMarketData: async () => ({ id: 'm', eventId: 'e', name: 'M', type: 'MATCH_ODDS', status: 'OPEN', selections: [{ id: 'x', name: 'X', layOdds: 4, layAvailable: 9, backOdds: 4, backAvailable: 9 }] }) } as unknown as BettingProvider, storage, 'A v B', 'M')
    // Stored before the order leaves: a crash after this point finds it.
    expect(atSend).toBe(40)
    expect((await bet()).status).toBe(status)
    await reopen()
    await expectExposure(expected)
  })

  it('the price cannot be stored: the adapter stops before sending', async () => {
    const recorder = { recordSentOdds: vi.fn().mockRejectedValue(new Error('disk full')), recordProviderRequest: vi.fn(), recordProviderResult: vi.fn() }
    await expect(orderAudit.forOrder('b1', 'EXECUTION', recorder, () => refuseAboveMaxLiability({ side: 'BACK', stake: 1 } as PlaceBetRequest, 2))).rejects.toThrow('disk full')
  })

  it('reconciliation of an uncertain order: quantities stored with the status, the sent price stays', async () => {
    await save({ side: 'LAY', odds: 4, stake: 10, status: 'UNKNOWN', externalBetId: undefined })
    expect(await storage.applyReconciliationResult('b1', 'REAL', 'ACCEPTED', '1', 3, 3, 'acct', 7)).toBe(true)
    expect(await bet()).toMatchObject({ odds: 4, stake: 10, limitOdds: 4, matchedStake: 3, matchedOdds: 3, remainingStake: 7 })
    await expectExposure(27)
  })

  it('SIMULATION rows keep their own ledger: no REAL quantity is written', async () => {
    await save({ mode: 'SIMULATION', status: 'UNKNOWN', externalBetId: undefined })
    await storage.applyReconciliationResult('b1', 'SIMULATION', 'ACCEPTED', '1', 5, 2.1)
    expect(await bet()).toMatchObject({ stake: 5, odds: 2.1 })
    expect(await quantities()).toEqual({ status: 'ACCEPTED', matchedStake: undefined, matchedOdds: undefined, remainingStake: undefined })
    expect((await bet()).limitOdds).toBeUndefined()
  })
})

describe('T-C02-FU-05 — closed at placement without a matched amount', () => {
  const sleep = async (): Promise<void> => {}
  // The gate of the temporary database only: the order goes to the fake sessions above.
  beforeEach(() => openRealGate(storage))
  const request = (over: Partial<PlaceBetRequest>): PlaceBetRequest => ({ marketId: 'm', selectionId: 'x', side: 'BACK', odds: 2, stake: 10, orderType: 'LIMIT', ...over }) as PlaceBetRequest

  const betional = (posted: object, read?: object, over: Partial<PlaceBetRequest> = {}): Promise<PlaceBetResult> => {
    h.posted = { id: '1', stake: 10, odds: 2, ...posted }
    h.order = read && { id: '1', stake: 10, odds: 2, ...read }
    return new BetionalProvider({ sleep }).placeBet(request({ marketId: 'ev1|mk1', selectionId: 'r1', ...over }))
  }
  it.each<[string, object, object | undefined, object, number]>([
    ['cancelled by the bookmaker, amount missing', { status: 'cancelled' }, undefined, { status: 'UNKNOWN', betId: '1' }, 0],
    ['cancelled by the bookmaker, nothing matched', { status: 'cancelled', stakeMatched: 0 }, undefined, { status: 'CANCELLED', matchedStake: 0 }, 0],
    ['cancelled by the bookmaker after a part', { status: 'cancelled', stakeMatched: 4 }, undefined, { status: 'ACCEPTED', matchedStake: 4, remainingStake: 0 }, 0],
    ['we cancel, nothing matched', { status: 'open', stakeMatched: 0 }, { status: 'cancelled', stakeMatched: 0 }, { status: 'CANCELLED', matchedStake: 0 }, 1],
    ['we cancel, matched in the meantime', { status: 'open', stakeMatched: 0 }, { status: 'cancelled', stakeMatched: 6 }, { status: 'ACCEPTED', matchedStake: 6, remainingStake: 0 }, 1],
    ['we cancel, more matched than before', { status: 'open', stakeMatched: 2 }, { status: 'cancelled', stakeMatched: 6 }, { status: 'ACCEPTED', matchedStake: 6, remainingStake: 0 }, 1],
    ['we cancel, amount missing', { status: 'open', stakeMatched: 0 }, { status: 'cancelled' }, { status: 'UNKNOWN' }, 1],
    ['we cancel, order not readable', { status: 'open', stakeMatched: 0 }, undefined, { status: 'UNKNOWN', success: false }, 1],
    ['we cancel, still listed as open', { status: 'open', stakeMatched: 0 }, { status: 'open', stakeMatched: 0 }, { status: 'UNMATCHED', remainingStake: 10 }, 1]
  ])('Betional, %s', async (_name, posted, read, expected, deletes) => {
    expect(await betional(posted, read)).toMatchObject(expected)
    expect(h.deletes).toBe(deletes)
  })
  it('Betional, a part was matched but the final amount is not readable: accepted, whole stake at risk', async () => {
    const result = await betional({ status: 'open', stakeMatched: 2 })
    expect(result).toMatchObject({ success: true, status: 'ACCEPTED' })
    expect(result).toMatchObject({ matchedStake: 2 })
    expect(result.remainingStake).toBeUndefined()
  })

  it.each<[string, object, string]>([
    ['timed out, nothing matched', { status: 'closed', close_reason: 'timed_out', stake: ['USDT', 0] }, 'LAPSED'],
    ['timed out, amount missing', { status: 'closed', close_reason: 'timed_out' }, 'UNKNOWN'],
    ['cancelled, no bets', { status: 'closed', close_reason: 'user', bets: [] }, 'CANCELLED'],
    ['cancelled, amount missing', { status: 'closed', close_reason: 'user' }, 'UNKNOWN'],
    ['partial_void, amount missing', { status: 'partial_void' }, 'UNKNOWN']
  ])('Magic Markets, %s', async (_name, order, expected) => {
    vi.spyOn(magicApi, 'createBetslip').mockResolvedValue({ ok: true, betslip: { betslip_id: 'bs' } } as never)
    vi.spyOn(magicApi, 'waitForQuote').mockResolvedValue({ price_list: [{ effective: { price: 2, min: '1', max: '100' } }] } as never)
    const create = vi.spyOn(magicApi, 'createOrder').mockResolvedValue({ ok: true, status: 201, order: { order_id: 7, ...order } } as never)
    const provider = Object.assign(new MagicMarketsProvider({ sleep }), { connected: true })
    const result = await provider.placeBet(request({ marketId: 'fb|ev1|for,ml,h', selectionId: 'for,ml,h', clientReference: '0f8fad5b-d9cb-469f-a165-70867728950e' }))
    expect(resolvePlacementStatus(result, 'magicmarkets')).toBe(expected)
    expect(result.betId).toBe('7')
    expect(create).toHaveBeenCalledTimes(1)
  })

  it.each((['fourcasters', 'golazo'] as const).flatMap((brand) => ([
    ['nothing said', {}, 'UNKNOWN'],
    ['matched without amounts', { matched: [{ odds: 100 }] }, 'UNKNOWN'],
    ['nothing matched', { matched: [] }, 'LAPSED'],
    ['matched', { matched: [{ amount: 10, odds: 100 }] }, 'ACCEPTED'],
    ['in the book', { unmatched: { orderID: 'o' } }, 'UNMATCHED']
  ] as Array<[string, object, string]>).map((item) => [brand, ...item] as const)))('%s, %s', async (brand, _name, data, expected) => {
    const placeOrder = vi.fn(async () => ({ ok: true, data }))
    const provider = Object.assign(new FourcastersProvider(brand, { sleep }), { connected: true, api: { placeOrder }, scheduleExpiry: () => {} })
    const result = await provider.placeBet(request({ marketId: 'm', selectionId: `${'a'.repeat(24)}|total|over||2.5`, clientReference: FC_REF, stake: 20 }))
    expect(resolvePlacementStatus(result, brand)).toBe(expected)
    expect(result.betId).toBe(FC_REF)
    expect(placeOrder).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['matched row without its amount', [{ userReference: 'c'.repeat(32), type: 'total', gameID: 'a'.repeat(24), odds: 100 }], 'UNKNOWN'],
    ['matched row with its amount', [{ userReference: 'c'.repeat(32), type: 'total', gameID: 'a'.repeat(24), odds: 100, bet: 20 }], 'ACCEPTED']
  ])('4casters, answer lost and order found: %s', async (_name, matched, expected) => {
    const placeOrder = vi.fn(async () => ({ ok: false, status: 0, error: 'timeout' }))
    const provider = Object.assign(new FourcastersProvider('fourcasters', { sleep }), { connected: true, api: { placeOrder, betsByReference: async () => ({ unmatched: [], matched, graded: [] }) } })
    const result = await provider.placeBet(request({ marketId: 'm', selectionId: `${'a'.repeat(24)}|total|over||2.5`, clientReference: FC_REF, stake: 20 }))
    expect(resolvePlacementStatus(result, 'fourcasters')).toBe(expected)
    expect(placeOrder).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['matched stake missing', { sizeRemaining: 3 }, {}],
    ['open stake missing', { sizeMatched: 5 }, { matchedStake: 5, remainingStake: undefined }],
    ['both given', { sizeMatched: 5, sizeRemaining: 3 }, { matchedStake: 5, remainingStake: 3 }]
  ])('96EX, %s: never a default zero', (_name, sizes, expected) => {
    const [offer] = parseCurrentBets([{ offerId: '1', side: 'BACK', price: 2, offerState: 'PLACED', sizePlaced: 8, ...sizes }])
    expect(ex96Quantities(offer)).toEqual(expected)
  })
})

describe('T-C02-01, T-C02-FU-01…05 — incomplete or contradictory quantities never lower the exposure', () => {
  const game: Game = { id: 'e', homeTeam: 'Home', awayTeam: 'Away', homeScore: 1, awayScore: 0, status: 'FINISHED', minute: 90 }
  const fc = (rows: object): object => ({ unmatched: [], matched: [], graded: [], ...rows })
  const bdx = (order: object, stakes: Array<number | undefined>): object => ({ orders: [{ id: '1', stake: 10, price: 2, ...order }], trades: stakes.map((stake, i) => ({ id: `t${i}`, price: 2, stake })), markets: [] })

  it.each<[string, string, Partial<BetRecord>, unknown, number]>([
    ['fourcasters', 'a matched row without its amount', {}, fc({ matched: [{ bet: 3, odds: 100 }, { odds: 100 }] }), 10],
    ['fourcasters', 'a matched row without its price', {}, fc({ matched: [{ bet: 3, odds: 100 }, { bet: 7 }] }), 10],
    ['fourcasters', 'a book row without its amount', {}, fc({ matched: [{ bet: 4, odds: 100 }], unmatched: [{ odds: 100 }] }), 10],
    ['fourcasters', 'the book row is missing', {}, fc({ matched: [{ bet: 3, odds: 100 }] }), 10],
    ['fourcasters', 'the book row is closed', {}, fc({ matched: [{ bet: 3, odds: 100 }], unmatched: [{ remaining: 7, odds: 100, closed: true }] }), 3],
    ['fourcasters', 'an explicit zero is an amount', {}, fc({ matched: [{ bet: 3, odds: 100 }, { bet: 0, odds: 100 }], unmatched: [{ remaining: 0, odds: 100 }] }), 3],
    ['betdex', 'Matched, trades for less', {}, bdx({ status: 'Matched', stakeUnmatched: 0 }, [3]), 10],
    ['betdex', 'Matched, open stake not said, trades for less', {}, bdx({ status: 'Matched' }, [3]), 10],
    ['betdex', 'Matched with a part still open', {}, bdx({ status: 'Matched', stakeUnmatched: 4 }, [6]), 10],
    ['betdex', 'PartiallyMatched, trades for less', {}, bdx({ status: 'PartiallyMatched', stakeUnmatched: 4 }, [3]), 10],
    ['betdex', 'a trade without its stake', {}, bdx({ status: 'Cancelled' }, [3, undefined]), 10],
    ['betdex', 'cancelled for the rest, open stake not said', {}, bdx({ status: 'Cancelled' }, [3]), 3],
    ['betdex', 'trades and order agree', {}, bdx({ status: 'Cancelled', stakeUnmatched: 0, stakeVoided: 7 }, [3]), 3],
    ['magicmarkets', 'status not recognized', { side: 'LAY', odds: 3 }, { order_id: 1, status: 'placing', closed: false, bets: [{ got_price: 2, got_stake: ['USDT', 3] }] }, 3 + 7 * 2],
    ['magicmarkets', 'LAY matched at two prices', { side: 'LAY', odds: 3 }, { order_id: 1, status: 'open', bets: [{ got_price: 2, got_stake: ['USDT', 1] }, { got_price: 3, got_stake: ['USDT', 9] }] }, 19],
    ['magicmarkets', 'LAY, one price missing', { side: 'LAY', odds: 3 }, { order_id: 1, status: 'open', bets: [{ got_stake: ['USDT', 1] }, { got_price: 2.5, got_stake: ['USDT', 9] }] }, 20],
    ['magicmarkets', 'LAY, the second price missing', { side: 'LAY', odds: 3 }, { order_id: 1, status: 'open', bets: [{ got_price: 2.5, got_stake: ['USDT', 9] }, { got_stake: ['USDT', 1] }] }, 20],
    ['magicmarkets', 'closed for less than its bets', {}, { order_id: 1, status: 'done', closed: true, stake: ['USDT', 3], bets: [{ got_price: 2, got_stake: ['USDT', 9] }] }, 10],
    ['betional', '"matched" for a part only', {}, { id: '1', status: 'matched', stake: 10, stakeMatched: 5, odds: 2 }, 10]
  ])('%s, %s', async (house, _name, row, order, expected) => {
    await reopen(house)
    await save({ stake: 10, ...row })
    h.order = order
    await service.refreshUnmatchedBets(storage)
    expect((await bet()).status).toBe('ACCEPTED')
    await expectExposure(expected)
    await reopen(house)
    await service.refreshUnmatchedBets(storage)
    await expectExposure(expected)
  })

  it('4casters: the rest known to be closed stays closed when the next answer only has the matched row', async () => {
    await reopen('fourcasters')
    await save({ stake: 10 })
    h.order = fc({ matched: [{ bet: 3, odds: 100 }], unmatched: [{ remaining: 7, closed: true }] })
    await service.refreshUnmatchedBets(storage)
    h.order = fc({ matched: [{ bet: 3, odds: 100 }] })
    await service.refreshUnmatchedBets(storage)
    await expectExposure(3)
    h.order = fc({ matched: [{ bet: 5, odds: 100 }] })
    await service.refreshUnmatchedBets(storage)
    await expectExposure(10)
  })

  it.each<[string, unknown]>([
    ['betfair', { betId: '1', orderStatus: 'LAPSED', sizeMatched: 0 }],
    ['betfair', { betId: '1', orderStatus: 'EXECUTABLE', sizeRemaining: 6 }],
    ['betional', { id: '1', status: 'cancelled', stake: 10, stakeMatched: 0, odds: 2 }],
    ['ex96', { offerId: '1', side: 'BACK', price: 2, offerState: 'CANCELLED', sizePlaced: 10, sizeMatched: 0, sizeRemaining: 0 }],
    ['betdex', bdx({ status: 'Cancelled', stakeUnmatched: 0, stakeVoided: 10 }, [])],
    ['fourcasters', fc({})],
    ['magicmarkets', { order_id: 1, status: 'closed', closed: true, close_reason: 'user', stake: ['USDT', 0], bets: [] }]
  ])('%s: 4 already matched, then "nothing matched": the row keeps its position', async (house, order) => {
    await reopen(house)
    await save({ stake: 10, status: 'ACCEPTED', placedAt: new Date(Date.now() - 3600_000).toISOString() })
    await storage.updateBetStatus('b1', 'ACCEPTED', undefined, undefined, undefined, undefined, undefined, { matchedStake: 4, matchedOdds: 2, remainingStake: 6 })
    h.order = order
    await service.refreshUnmatchedBets(storage)
    await service.settleOpenBets(storage, [])
    expect(await quantities()).toEqual({ status: 'ACCEPTED', matchedStake: 4, matchedOdds: 2, remainingStake: 6 })
    await expectExposure(10)
  })

  it.each([
    ['cancelled for nothing', { status: 'cancelled', stakeMatched: 0 }], ['open for nothing', { status: 'open', stakeMatched: 0 }], ['cancelled for less', { status: 'cancelled', stakeMatched: 3 }]
  ])('Betional placement, 4 matched, our cancellation, then %s: whole stake at risk, also after the next check', async (_name, read) => {
    await openRealGate(storage)
    h.posted = { id: '1', stake: 10, odds: 2, status: 'open', stakeMatched: 4 }
    h.order = { id: '1', stake: 10, odds: 2, ...read }
    const result = await new BetionalProvider({ sleep: async () => {} }).placeBet({ marketId: 'ev1|mk1', selectionId: 'r1', side: 'BACK', odds: 2, stake: 10, orderType: 'LIMIT' } as PlaceBetRequest)
    expect(result).toMatchObject({ success: true, status: 'ACCEPTED', matchedStake: 4 })
    expect(result.remainingStake).toBeUndefined()
    await reopen('betional')
    await save({ stake: 10, status: 'PENDING' })
    await storage.updateBetStatus('b1', 'ACCEPTED', undefined, '1', result.matchedOdds, undefined, undefined, result)
    await expectExposure(10)
    await service.refreshUnmatchedBets(storage)
    await expectExposure(10)
  })

  it.each(['fourcasters', 'golazo'] as const)('%s placement, one matched row without its amount: accepted, quantities not known', async (brand) => {
    await openRealGate(storage)
    const place = (data: object, over: object = {}): Promise<PlaceBetResult> => Object.assign(new FourcastersProvider(brand, { sleep: async () => {} }), { connected: true, api: { placeOrder: async () => ({ ok: true, data }) }, scheduleExpiry: () => {} })
      .placeBet({ marketId: 'm', selectionId: `${'a'.repeat(24)}|total|over||2.5`, side: 'BACK', odds: 2, orderType: 'LIMIT', clientReference: FC_REF, stake: 20, ...over } as PlaceBetRequest)
    const incomplete = await place({ matched: [{ amount: 3, odds: 100 }, { odds: 100 }], unmatched: null })
    expect(incomplete).toMatchObject({ success: true, status: 'ACCEPTED' })
    expect(incomplete.matchedStake).toBeUndefined()
    expect(await place({ matched: [{ amount: 3, odds: 100 }], unmatched: null })).toMatchObject({ matchedStake: 3, remainingStake: 0 })
    expect((await place({ matched: [{ amount: 3, odds: 100 }], unmatched: { orderID: 'o' } })).remainingStake).toBeUndefined()
  })

  it('Betfair, 5 already matched: a void closes the row, a smaller part is taken, an open part without the matched stake gives no result', async () => {
    const start = async (): Promise<void> => {
      runSql('DELETE FROM bets')
      await save({ status: 'ACCEPTED' })
      await storage.updateBetStatus('b1', 'ACCEPTED', undefined, undefined, undefined, undefined, undefined, { matchedStake: 5, matchedOdds: 2, remainingStake: 0 })
    }
    await start()
    h.order = { betId: '1', orderStatus: 'EXECUTABLE', averagePriceMatched: 2, sizeRemaining: 3 }
    expect(await service.settleOpenBets(storage, [game])).toBe(0)
    h.order = { betId: '1', orderStatus: 'LAPSED', sizeMatched: 3, averagePriceMatched: 2 }
    await service.refreshUnmatchedBets(storage)
    expect(await quantities()).toEqual({ status: 'ACCEPTED', matchedStake: 3, matchedOdds: 2, remainingStake: 0 })
    await start()
    h.order = { betId: '1', orderStatus: 'VOIDED', sizeMatched: 0 }
    await service.refreshUnmatchedBets(storage)
    expect(await bet()).toMatchObject({ status: 'VOIDED', result: 0 })
    await expectExposure(0)
  })

  it('a contradiction repeated at every check is logged once for each row', async () => {
    await reopen('betional')
    for (const id of ['log1', 'log2']) {
      await save({ id, clientReference: id, stake: 10 })
      await storage.updateBetStatus(id, 'ACCEPTED', undefined, undefined, undefined, undefined, undefined, { matchedStake: 4, matchedOdds: 2 })
    }
    h.order = { id: '1', status: 'cancelled', stake: 10, stakeMatched: 0, odds: 2 }
    vi.mocked(logger.warning).mockClear()
    await service.refreshUnmatchedBets(storage)
    await service.refreshUnmatchedBets(storage)
    expect(vi.mocked(logger.warning).mock.calls.filter(([text]) => text.includes('já constava'))).toHaveLength(2)
  })

  const placed = { offerId: '1', side: 'BACK', price: 2, averagePrice: 2, offerState: 'PLACED', sizePlaced: 8, sizeMatched: 5, sizeRemaining: 3 }
  it.each<[string, unknown, object, object | null]>([
    ['still in the book, listed as cancelled for nothing', placed, { offerState: 'CANCELLED', sizeMatched: 0, profit: 0 }, null],
    ['still in the book, listed with a result', placed, { offerState: 'SETTLED', sizeMatched: 5, profit: 5 }, null],
    ['cancelled for the rest, result missing', undefined, { offerState: 'CANCELLED', sizeMatched: 5 }, null],
    ['lapsed for the rest, result zero', undefined, { offerState: 'LAPSED', sizeMatched: 5, profit: 0 }, null],
    ['settled, result missing', undefined, { offerState: 'SETTLED', sizeMatched: 5 }, null],
    ['settled for nothing', undefined, { offerState: 'SETTLED', sizeMatched: 0, profit: 5 }, null],
    ['lapsed for the rest, with its result', undefined, { offerState: 'LAPSED', sizeMatched: 5, profit: 4.7 }, { result: 4.7, matchedStake: 5 }],
    ['settled, matched stake not said', undefined, { offerState: 'SETTLED', profit: 4.7 }, { result: 4.7 }],
    ['settled for zero', undefined, { offerState: 'SETTLED', sizeMatched: 5, profit: 0 }, { result: 0, matchedStake: 5 }],
    ['voided', undefined, { offerState: 'VOIDED', sizeMatched: 0 }, { result: 0 }]
  ])('96EX, 5 of 8 matched, %s', async (_name, current, entry, expected) => {
    for (const [status, remainingStake] of [['UNMATCHED', 3], ['ACCEPTED', 0]] as const) {
      if (current && status === 'ACCEPTED') continue
      runSql('DELETE FROM bets')
      await reopen('ex96')
      await save({ id: `b-${status}` })
      await storage.updateBetStatus(`b-${status}`, status, undefined, undefined, undefined, undefined, undefined, { matchedStake: 5, matchedOdds: 2, remainingStake })
      Object.assign(h, { order: current, listed: [{ offerId: '1', averagePrice: 2, ...entry }] })
      expect(await service.settleOpenBets(storage, [])).toBe(expected ? 1 : 0)
      if (expected) expect(await bet()).toMatchObject({ status: 'SETTLED', ...expected })
      else {
        expect(await quantities()).toEqual({ status, matchedStake: 5, matchedOdds: 2, remainingStake })
        await expectExposure(5 + remainingStake)
      }
    }
  })

  it.each([null, '', undefined])('a settled entry with the result %s is not a result of zero (Betional, 4casters)', async (missing) => {
    await reopen('betional')
    await save({ status: 'ACCEPTED' })
    h.listed = [{ id: '1', profit: missing }]
    expect(await service.settleOpenBets(storage, [])).toBe(0)
    runSql('DELETE FROM bets')
    await reopen('fourcasters')
    await save({ status: 'ACCEPTED' })
    h.order = fc({ graded: [{ bet: 5, odds: 100, result: 5 }, { bet: 3, odds: 100, result: missing }] })
    expect(await service.settleOpenBets(storage, [])).toBe(0)
    expect((await bet()).status).toBe('ACCEPTED')
    h.order = fc({ graded: [{ bet: 5, odds: 100, result: 5 }, { bet: 3, odds: 100, outcome: 'push' }] })
    expect(await service.settleOpenBets(storage, [])).toBe(1)
    expect((await bet()).result).toBe(5)
  })

  const magicWon = { order_id: 1, event_info: { event_id: 'ev1', home_team: 'Home', away_team: 'Away', result: { ft_home: 1, ft_away: 0 } } }
  const oneBetUnknown = [{ got_price: 2, got_stake: ['USDT', 4] }, { got_price: 2, got_stake: null }]
  it.each<[string, string, unknown]>([
    ['magicmarkets', 'open, one bet without its stake', { ...magicWon, status: 'open', bets: oneBetUnknown }],
    ['magicmarkets', 'done without a total, one bet without its stake', { ...magicWon, status: 'done', closed: true, bets: oneBetUnknown }],
    ['magicmarkets', 'status not recognized, one bet without its stake', { ...magicWon, status: 'placing', bets: oneBetUnknown }],
    ['magicmarkets', 'total for less than its bets', { ...magicWon, status: 'done', closed: true, price: 2, stake: ['USDT', 3], bets: [{ got_price: 2, got_stake: ['USDT', 9] }] }],
    ['magicmarkets', 'the price of a bet is missing', { ...magicWon, status: 'done', closed: true, stake: ['USDT', 10], bets: [{ got_price: 2, got_stake: ['USDT', 1] }, { got_stake: ['USDT', 9] }] }],
    ['betfair', 'open part declared, matched stake missing', { betId: '1', orderStatus: 'EXECUTABLE', averagePriceMatched: 2, sizeRemaining: 3 }],
    ['betfair', 'complete, matched stake missing', { betId: '1', orderStatus: 'EXECUTION_COMPLETE', averagePriceMatched: 2 }]
  ])('%s, %s: no result is computed, for new and older rows', async (house, _name, order) => {
    vi.spyOn(magicApi, 'getBetTypeWinlossGrid').mockResolvedValue(undefined as never)
    for (const older of [false, true]) {
      runSql('DELETE FROM bets')
      await reopen(house)
      await save({ stake: 10, status: 'ACCEPTED' })
      if (older) runSql('UPDATE bets SET limit_odds = NULL')
      h.order = order
      for (let i = 0; i < 2; i++) {
        await service.refreshUnmatchedBets(storage)
        expect(await service.settleOpenBets(storage, [game])).toBe(0)
      }
      await expectExposure(10)
      if (older) continue
      // The bookmaker stops answering: still no result on the requested stake.
      h.order = undefined
      expect(await service.settleOpenBets(storage, [game])).toBe(0)
    }
  })

  it.each([['full_void', 'VOIDED'], ['partial_void', 'ACCEPTED']])('Magic Markets %s without a total: the bets are the ones before the void, no result on them', async (status, expected) => {
    vi.spyOn(magicApi, 'getBetTypeWinlossGrid').mockResolvedValue(undefined as never)
    await reopen('magicmarkets')
    await save({ stake: 10, status: 'ACCEPTED' })
    h.order = { ...magicWon, status, closed: true, stake: null, bets: [{ got_price: 2, got_stake: ['USDT', 5] }] }
    expect(await service.settleOpenBets(storage, [game])).toBe(0)
    expect(await bet()).toMatchObject({ status: expected })
    await expectExposure(expected === 'VOIDED' ? 0 : 10)
  })

  // RC-D01, B-1 of the review of #108: `against` at 1.50 with stake 20 was stored as a LAY at 1.50 with stake 20.
  it.each([['with the grid', [['l', 'l'], ['w', 'l']]], ['without the grid', undefined]])('Magic Markets, a LAY sent by an earlier version, %s: no result of ours, only the one of the bookmaker', async (_name, grid) => {
    vi.spyOn(magicApi, 'getBetTypeWinlossGrid').mockResolvedValue(grid as never)
    await reopen('magicmarkets')
    await save({ side: 'LAY', marketId: 'fb|ev1|against,h', odds: 1.5, stake: 20, status: 'ACCEPTED' })
    const done = { ...magicWon, status: 'done', closed: true, price: 1.5, stake: ['USDT', 20], bets: [] }
    for (const order of [done, { ...done, event_info: { event_id: 'ev1' } }, undefined]) {
      h.order = order
      await service.refreshUnmatchedBets(storage)
      expect(await service.settleOpenBets(storage, [game])).toBe(0)
      expect((await bet()).status).toBe('ACCEPTED')
      expect((await bet()).result).toBeUndefined()
    }
    h.order = { ...done, status: 'reconciled', profit_loss: ['USDT', -20] }
    await service.refreshUnmatchedBets(storage)
    expect(await bet()).toMatchObject({ status: 'SETTLED', result: -20 })
  })

  it('Magic Markets, a simulated LAY: its result still comes from the grid', async () => {
    vi.spyOn(magicApi, 'getBetTypeWinlossGrid').mockResolvedValue([['l', 'l'], ['w', 'l']] as never)
    await reopen('magicmarkets')
    await storage.saveSettings({ commissionRatesByBookmaker: { magicmarkets: 0 } } as never)
    await save({ side: 'LAY', mode: 'SIMULATION', marketId: 'fb|ev1|against,h', odds: 3, stake: 10, status: 'ACCEPTED' })
    expect(await service.settleOpenBets(storage, [game])).toBe(1)
    expect((await bet()).result).toBe(-20)
  })

  it('an older row the bookmaker says nothing about: result on the requested stake, as before', async () => {
    await save({ stake: 10, status: 'ACCEPTED' })
    runSql('UPDATE bets SET limit_odds = NULL')
    expect(await service.settleOpenBets(storage, [game])).toBe(1)
    expect((await bet()).result).toBe(10)
  })

  it('Betfair, closed for the rest: the result given by the bookmaker is booked, a zero is not taken as one', async () => {
    await save({ status: 'ACCEPTED', selectionName: 'Ambas marcam' })
    h.order = { betId: '1', orderStatus: 'LAPSED', sizeMatched: 5, averagePriceMatched: 2, settledDate: '2026-12-22', settledProfit: 0 }
    await service.settleOpenBets(storage, [game])
    expect((await bet()).status).toBe('ACCEPTED')
    h.order = { betId: '1', orderStatus: 'LAPSED', sizeMatched: 5, averagePriceMatched: 2, profit: 4.7 }
    await service.settleOpenBets(storage, [game])
    expect((await bet()).status).toBe('ACCEPTED')
    h.order = { betId: '1', orderStatus: 'LAPSED', sizeMatched: 5, averagePriceMatched: 2, settledDate: '2026-12-22', settledProfit: 4.7 }
    expect(await service.settleOpenBets(storage, [game])).toBe(1)
    expect(await bet()).toMatchObject({ status: 'SETTLED', result: 4.7, matchedStake: 5, remainingStake: 0 })
  })

  it('Betfair, the same result read by the refresh of the orders', async () => {
    await save({ status: 'ACCEPTED' })
    h.order = { betId: '1', orderStatus: 'CANCELLED', sizeMatched: 5, averagePriceMatched: 2, settledDate: '2026-12-22', settledProfit: 4.7 }
    await service.refreshUnmatchedBets(storage)
    expect(await bet()).toMatchObject({ status: 'SETTLED', result: 4.7, matchedStake: 5 })
  })

  it('Betfair settled without a result: the quantity it gives is stored first, then the score', async () => {
    await save({ status: 'ACCEPTED' })
    h.order = { betId: '1', orderStatus: 'SETTLED', sizeMatched: 5, averagePriceMatched: 2 }
    expect(await service.settleOpenBets(storage, [game])).toBe(0)
    expect(await quantities()).toMatchObject({ status: 'ACCEPTED', matchedStake: 5, remainingStake: 0 })
    expect(await service.settleOpenBets(storage, [game])).toBe(1)
    expect(await bet()).toMatchObject({ status: 'SETTLED', result: 5, matchedStake: 5 })
  })

  it('Betfair refresh: a change of the quantity alone is stored', async () => {
    await save({ status: 'ACCEPTED' })
    for (const sizeMatched of [5, 6]) {
      h.order = { betId: '1', orderStatus: 'EXECUTABLE', sizeMatched, sizeRemaining: 8 - sizeMatched }
      expect(await service.refreshUnmatchedBets(storage)).toBe(1)
      expect(await quantities()).toMatchObject({ matchedStake: sizeMatched, remainingStake: 8 - sizeMatched })
    }
    expect(await service.refreshUnmatchedBets(storage)).toBe(0)
  })

  it.each([
    ['the placement gives the matched stake: the other answer is not used', { matchedStake: 5 }, { matchedStake: 5, remainingStake: undefined }],
    ['the placement does not: both from the other answer', { remainingStake: 1 }, { matchedStake: 8, remainingStake: 0 }]
  ])('Betfair, quantities of two answers are never mixed: %s', async (_name, parsed, expected) => {
    const executor = betfairApiExecutor as unknown as Record<string, (...args: unknown[]) => Promise<PlaceBetResult>>
    vi.spyOn(executor, 'resolvePlacedOrderFromMarket').mockResolvedValue({ betId: '1', matchedOdds: 2, matchedStake: 8, remainingStake: 0, matched: true } as never)
    const { matchedStake, remainingStake } = await executor.acceptedPlacement(null, { marketId: 'm', selectionId: 'x' }, { success: true, betId: '1', ...parsed }, 'test', '')
    expect({ matchedStake, remainingStake }).toEqual(expected)
  })

  it.each<[string, BetRecord['status'], unknown, unknown, object]>([
    ['ex96', 'ACCEPTED', undefined, [{ offerId: '1', offerState: 'SETTLED', profit: 2.4, averagePrice: 2, sizeMatched: 5 }], { result: 2.4, matchedStake: 5 }],
    // Partly matched when last read, then settled while the application was closed.
    ['ex96', 'UNMATCHED', undefined, [{ offerId: '1', offerState: 'SETTLED', profit: 2.4, averagePrice: 2, sizeMatched: 6 }], { result: 2.4, matchedStake: 6 }],
    ['ex96', 'UNKNOWN', undefined, [{ offerId: '1', offerState: 'SETTLED', profit: 2.4, averagePrice: 2, sizeMatched: 6 }], { result: 2.4, matchedStake: 6 }],
    ['betional', 'ACCEPTED', { id: '1', status: 'cancelled', stake: 8, stakeMatched: 5, odds: 2 }, [{ id: '1', profit: 2.4 }], { result: 2.4, matchedStake: 5 }]
  ])('%s, %s: the final quantity is stored with the result', async (house, status, order, listed, expected) => {
    await reopen(house)
    await save()
    await storage.updateBetStatus('b1', status, undefined, undefined, undefined, undefined, undefined, { matchedStake: 3, matchedOdds: 2, remainingStake: 5 })
    Object.assign(h, { order, listed })
    expect(await service.settleOpenBets(storage, [])).toBe(1)
    expect(await bet()).toMatchObject({ status: 'SETTLED', remainingStake: 0, ...expected })
  })
})

describe('T-C02-03 — migration 025', () => {
  const path = (): string => join(dir, 'openbot.db')
  /** The file as the version before RC-C02 leaves it: older columns and the history triggers of 023. */
  async function asBefore025(): Promise<Buffer> {
    const { MIGRATION_023 } = await import('../../src/storage/migrations')
    const trigger = (name: string): string => `CREATE TRIGGER ${name}${MIGRATION_023.split(`CREATE TRIGGER ${name}`)[1].split('\nEND;')[0]}\nEND;`
    await storage.close()
    const db = new (await initSqlJs()).Database(readFileSync(path()))
    db.exec(`DROP TRIGGER order_events_bet_insert; DROP TRIGGER order_events_bet_update;
      ALTER TABLE bets DROP COLUMN limit_odds; ALTER TABLE bets DROP COLUMN matched_stake; ALTER TABLE bets DROP COLUMN matched_odds; ALTER TABLE bets DROP COLUMN remaining_stake;
      ${trigger('order_events_bet_insert')} ${trigger('order_events_bet_update')} DELETE FROM migrations WHERE id = '025';`)
    writeFileSync(path(), Buffer.from(db.export()))
    db.close()
    return readFileSync(path())
  }

  it('backed up, every older row and event as it was, quantities unknown, whole stake at risk', async () => {
    await save({ side: 'LAY', odds: 3, stake: 10, status: 'ACCEPTED' })
    await save({ id: 'b2', clientReference: 'ref-2', externalBetId: '2', status: 'SETTLED', result: 4 })
    const original = await asBefore025()
    const before = new (await initSqlJs()).Database(original)
    const rows = before.exec('SELECT * FROM bets ORDER BY id')
    const events = before.exec('SELECT * FROM order_events ORDER BY id')
    before.close()
    storage = await open()
    expect(readFileSync(`${path()}.pre-025.bak`).equals(original)).toBe(true)
    const columns = rows[0].columns.join(', ')
    expect(queryAll<Record<string, unknown>>(`SELECT ${columns} FROM bets ORDER BY id`).map((row) => Object.values(row))).toEqual(rows[0].values)
    expect(queryAll<Record<string, unknown>>('SELECT * FROM order_events ORDER BY id').map((row) => Object.values(row))).toEqual(events[0].values)
    expect(queryAll('SELECT DISTINCT limit_odds, matched_stake, matched_odds, remaining_stake FROM bets')).toEqual([{ limit_odds: null, matched_stake: null, matched_odds: null, remaining_stake: null }])
    await expectExposure(20)
    expect(betTotals(await storage.getBets())).toEqual([{ mode: 'REAL', staked: 0, result: 0, unknown: 1 }])
    await reopen()
    expect(readdirSync(dir).filter((name) => name.includes('pre-025'))).toHaveLength(1)
  })

  it('every change of a quantity is in the history of the order', async () => {
    await save({ stake: 10 })
    const last = (): Record<string, unknown> => {
      const [row] = queryAll<{ event_type: string; payload_sanitized: string }>('SELECT event_type, payload_sanitized FROM order_events JOIN order_event_payloads ON event_id = id ORDER BY id DESC LIMIT 1')
      return { type: row.event_type, ...JSON.parse(row.payload_sanitized) }
    }
    expect(last()).toMatchObject({ type: 'STATUS', limitOdds: 2, matchedStake: null })
    await storage.recordSentOdds('b1', 2.1)
    expect(last()).toMatchObject({ type: 'DATA', limitOdds: 2.1 })
    for (const fill of [{ matchedStake: 3 }, { matchedStake: 3, matchedOdds: 2.2 }, { matchedStake: 3, matchedOdds: 2.2, remainingStake: 1 }]) {
      await storage.updateBetStatus('b1', 'UNMATCHED', undefined, undefined, undefined, undefined, undefined, fill)
      expect(last()).toMatchObject({ type: 'DATA', ...fill })
    }
  })

  it('a row the earlier version accepted after an answer "nothing matched, nothing left" counts whole', async () => {
    await save({ stake: 10 })
    await storage.updateBetStatus('b1', 'LAPSED', 0, undefined, undefined, undefined, undefined, { matchedStake: 0 })
    runSql("UPDATE bets SET status = 'ACCEPTED', result = NULL WHERE id = 'b1'")
    await expectExposure(10)
  })
})

describe('T-C02-01 — totals on the matched stake', () => {
  const settled = (over: Partial<BetRecord>): BetRecord => ({ mode: 'REAL', status: 'SETTLED', stake: 8, odds: 2, side: 'BACK', ...over }) as BetRecord

  it('ROI on 5, not on 8; SIMULATION and REAL apart; unknown quantities left out and counted', () => {
    expect(betTotals([
      settled({ matchedStake: 5, remainingStake: 0, result: 2.5 }), settled({ result: 100 }), settled({ matchedStake: 5, remainingStake: 0 }), settled({ status: 'ACCEPTED', matchedStake: 5, result: 9 }),
      settled({ mode: 'SIMULATION', stake: 4, result: -4 })
    ])).toEqual([{ mode: 'SIMULATION', staked: 4, result: -4, roi: -1, unknown: 0 }, { mode: 'REAL', staked: 5, result: 2.5, roi: 0.5, unknown: 2 }])
    expect(betTotals([])).toEqual([])
    // Settled on 8 by an earlier version, next to quantities it does not know.
    expect(betTotals([settled({ matchedStake: 5, remainingStake: 3, result: 8 })])).toEqual([{ mode: 'REAL', staked: 0, result: 0, unknown: 1 }])
  })

  it('split of the requested stake', () => {
    expect(stakeSplit(settled({ matchedStake: 5, remainingStake: 1 }))).toEqual({ matched: 5, open: 1, cancelled: 2 })
    expect(stakeSplit(settled({ matchedStake: 5 }))).toEqual({ matched: 5 })
    expect(stakeSplit(settled({}))).toBeNull()
    expect(stakeSplit(settled({ mode: 'SIMULATION', matchedStake: 5 }))).toBeNull()
  })
})
