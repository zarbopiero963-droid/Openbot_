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
vi.mock('../../src/ex96/Ex96Session', () => ({ ex96Session: { isConnected: () => true, requestJson: async () => ({ ok: true, status: 200, data: h.order ? [h.order] : [] }) } }))
vi.mock('../../src/betional/BetionalSession', () => ({
  betionalSession: {
    isConnected: () => true,
    fetchJson: async (path: string, options?: { method?: string }) => {
      if (options?.method === 'POST') return { ok: true, status: 200, data: { offers: [h.posted] } }
      if (options?.method === 'DELETE') { h.deletes++; return { ok: true, status: 200 } }
      if (path.startsWith('/api/orders?ids=')) return h.order ? { ok: true, status: 200, data: { offers: [h.order] } } : { ok: false, status: 500 }
      return { ok: true, status: 200, data: [] }
    }
  }
}))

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
    partial: { unmatched: [{ remaining: 3, odds: 100 }], matched: [{ bet: 5, odds: 100 }], graded: [] }, closed: { unmatched: [], matched: [{ bet: 5, odds: 100 }], graded: [] },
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
    ['closed, one bet without its stake', { status: 'done', stake: null, bets: [{ got_stake: ['USDT', 2] }, { got_stake: null }] }, { matchedStake: undefined, remainingStake: 0 }],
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
    expect(result.matchedStake).toBeUndefined()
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
      settled({ matchedStake: 5, result: 2.5 }), settled({ result: 100 }), settled({ matchedStake: 5 }), settled({ status: 'ACCEPTED', matchedStake: 5, result: 9 }),
      settled({ mode: 'SIMULATION', stake: 4, result: -4 })
    ])).toEqual([{ mode: 'SIMULATION', staked: 4, result: -4, roi: -1, unknown: 0 }, { mode: 'REAL', staked: 5, result: 2.5, roi: 0.5, unknown: 2 }])
    expect(betTotals([])).toEqual([])
  })

  it('split of the requested stake', () => {
    expect(stakeSplit(settled({ matchedStake: 5, remainingStake: 1 }))).toEqual({ matched: 5, open: 1, cancelled: 2 })
    expect(stakeSplit(settled({ matchedStake: 5 }))).toEqual({ matched: 5 })
    expect(stakeSplit(settled({}))).toBeNull()
    expect(stakeSplit(settled({ mode: 'SIMULATION', matchedStake: 5 }))).toBeNull()
  })
})
