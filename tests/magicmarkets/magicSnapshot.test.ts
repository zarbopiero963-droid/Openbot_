import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BetRecord, BetSide, PlaceBetRequest } from '@bolt-types/index'

/** RC-D01: executable snapshot of Magic Markets, on answers shaped as in the official documentation. No request leaves the test. */
const h = vi.hoisted(() => ({
  offers: [] as unknown[],
  status: 200,
  requests: [] as URL[],
  games: [] as object[]
}))
vi.mock('../../src/magicmarkets/MagicApiKeyStore', () => ({ magicApiKeyStore: { hasStoredKey: () => true, retrieve: () => 'test-key' } }))
vi.mock('../../src/futodds/index', () => ({
  futoddsClient: { getKnownGames: () => h.games, getMagicLink: (fixture?: string) => (fixture === 'fx2' ? { eventId: 'linked' } : undefined), enrichHouseLinks: vi.fn() }
}))

import { MagicMarketsProvider } from '../../src/magicmarkets/MagicMarketsProvider'
import { layOddsFromAgainst, magicOfferLevels } from '../../src/magicmarkets/magicOffers'
import { StorageBackedSimulationProvider } from '../../src/execution/SimulationOrderAdapter'
import { snapToOddsLadder } from '../../src/betfair/betfairOddsLadder'
import { StorageManager } from '../../src/storage/index'
import { logger } from '../../src/logging/index'
import { magicApi } from '../../src/magicmarkets/MagicApi'
import { outcomeFromWinlossGrid, profitFromWinlossCell } from '../../src/magicmarkets/magicSettlement'

const EVENT = '2026-06-15,1001,2002'
const level = (price: unknown, max: unknown, min: unknown = null) => ({ effective: { price, min, max }, updated_ts: 1781524800 })
/** What `updated_ts` of these offers becomes: the price stands for months, and is still a valid one. */
const SINCE = { unchangedSince: '2026-06-15T12:00:00.000Z' }
const offer = (bet_type: string, price_list: unknown[], over: object = {}) => ({ sport: 'fb', event_id: EVENT, bet_type, market_type: 'wdw', in_running: false, price_list, ...over })
const id = (betType: string, event = EVENT) => `fb|${event}|${betType}`

function provider(connected = true): MagicMarketsProvider {
  const magic = new MagicMarketsProvider({ sleep: async () => undefined })
  ;(magic as unknown as { connected: boolean }).connected = connected
  return magic
}

beforeEach(() => {
  h.offers = []
  h.status = 200
  h.requests = []
  h.games = [{ id: 'g0', magicEventId: 'other' }, { id: 'g1', magicEventId: EVENT }, { id: 'g2', fixtureId: 'fx2' }]
  vi.stubGlobal('fetch', vi.fn(async (url: URL, init: { method: string }) => {
    expect(init.method).toBe('GET')
    h.requests.push(new URL(String(url)))
    return new Response(JSON.stringify(h.status === 200 ? { status: 'ok', data: h.offers } : { status: 'error', code: 'x' }), { status: h.status })
  }))
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
/** The answers arrive `ms` later, on a clock moved by the test. */
function slowAnswers(ms: number): number {
  vi.useFakeTimers({ toFake: ['Date'] })
  const answer = globalThis.fetch
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const response = await answer(url, init)
    vi.setSystemTime(Date.now() + ms)
    return response
  })
  return Date.now()
}

describe('T-D01-01 — getMarketData reads the market it is asked for', () => {
  it('event, bet type and sizes from the offer; the event of the market is the one of the game', async () => {
    h.offers = [
      offer('for,a', [level(5, ['USDT', 1])]),
      offer('for,h', [level(9, ['USDT', 9])], { event_id: 'another' }),
      offer('for,h', [level(8, ['USDT', 8])], { sport: 'fb_ht' }),
      offer('for,h', [level(2, ['USDT', 150], ['USDT', 5]), level(1.99, ['USDT', 80])])
    ]
    expect(await provider().getMarketData(id('for,h'))).toEqual({
      id: id('for,h'), eventId: 'g1', name: 'for,h', type: 'wdw', status: 'OPEN', inPlay: false, capturedAt: expect.any(String),
      selections: [{ id: 'for,h', name: 'for,h', backOffers: [{ odds: 2, available: 150, minStake: 5, ...SINCE }, { odds: 1.99, available: 80, ...SINCE }], layOffers: [] }]
    })
    expect(h.requests).toHaveLength(1)
    const query = h.requests[0].searchParams
    expect([query.get('sport'), query.getAll('event_id'), query.getAll('bet_type')]).toEqual(['fb', [EVENT], ['for,h']])
  })

  it('a game linked only through its fixture is recognized', async () => {
    h.offers = [offer('for,h', [level(2, ['USDT', 1])], { event_id: 'linked' })]
    expect((await provider().getMarketData(id('for,h', 'linked'))).eventId).toBe('g2')
  })

  it('every read is a new one: the prices used to choose the bet are not used to match it', async () => {
    const magic = provider()
    h.offers = [offer('for,h', [level(2, ['USDT', 150])])]
    await magic.resolveMarketSelection('g1', 'MATCH_ODDS', 'Casa', 'BACK')
    h.offers = [offer('for,h', [level(1.5, ['USDT', 7])])]
    expect((await magic.getMarketData(id('for,h'))).selections[0].backOffers).toEqual([{ odds: 1.5, available: 7, ...SINCE }])
  })

  it.each<[string, string, () => void, string]>([
    ['no offer for the market', id('for,h'), () => { h.offers = [offer('against,h', [level(2, ['USDT', 1])])] }, 'NOT_FOUND'],
    ['offers of another event', id('for,h'), () => { h.offers = [offer('for,h', [level(2, ['USDT', 1])], { event_id: 'other' })] }, 'NOT_FOUND'],
    ['failed read', id('for,h'), () => { h.status = 503 }, 'DATA_UNAVAILABLE'],
    ['answer without a list', id('for,h'), () => { h.offers = {} as never }, 'DATA_UNAVAILABLE']
  ])('%s → error, never another market', async (_name, marketId, arrange, kind) => {
    arrange()
    await expect(provider().getMarketData(marketId)).rejects.toMatchObject({ kind })
  })

  it.each<[string, string, () => void]>([
    ['event of no game', id('for,h', 'unknown'), () => { h.offers = [offer('for,h', [level(2, ['USDT', 1])], { event_id: 'unknown' })] }],
    ['event of two games', id('for,h'), () => { h.games.push({ id: 'g3', magicEventId: EVENT }); h.offers = [offer('for,h', [level(2, ['USDT', 1])])] }],
    ['bet type without a side', id('ml'), () => { h.offers = [offer('ml', [level(2, ['USDT', 1])])] }],
    ['malformed id', 'fb', () => undefined]
  ])('%s → error, and nothing is asked', async (_name, marketId, arrange) => {
    arrange()
    await expect(provider().getMarketData(marketId)).rejects.toMatchObject({ kind: 'NOT_FOUND' })
    expect(h.requests).toEqual([])
  })

  it('disconnected: nothing is asked', async () => {
    await expect(provider(false).getMarketData(id('for,h'))).rejects.toMatchObject({ kind: 'NOT_CONNECTED' })
    expect(h.requests).toEqual([])
  })

  it('a failed read is not kept as "no price"', async () => {
    const magic = provider()
    h.status = 503
    const warning = vi.spyOn(logger, 'warning').mockImplementation(() => undefined as never)
    expect(await magic.resolveMarketSelection('g1', 'MATCH_ODDS', 'Casa', 'BACK')).toBeNull()
    expect(await magic.getMarkets('g1')).toEqual([])
    expect(warning.mock.calls.map(([message]) => message)).toEqual(Array(2).fill(expect.stringContaining('falhou')))
    warning.mockRestore()
    h.status = 200
    h.offers = [offer('for,h', [level(2, ['USDT', 1])])]
    expect(await magic.resolveMarketSelection('g1', 'MATCH_ODDS', 'Casa', 'BACK')).toMatchObject({ odds: 2 })
  })
})

describe('no size is invented', () => {
  it.each<[string, unknown]>([
    ['no maximum', level(2, null)], ['maximum missing', { effective: { price: 2, min: null } }], ['zero', level(2, ['USDT', 0])], ['negative', level(2, ['USDT', -5])],
    ['another currency', level(2, ['EUR', 50])], ['unreadable maximum', level(2, ['USDT', 'x'])], ['unreadable minimum', level(2, ['USDT', 50], ['EUR', 5])],
    ['price 1', level(1, ['USDT', 50])], ['price below the ladder', level(1.0005, ['USDT', 50])], ['no price', level(null, ['USDT', 50])], ['empty level', {}]
  ])('%s: the level is left out', (_name, bad) => {
    expect(magicOfferLevels(offer('for,h', [bad, level(1.9, ['USDT', 3])]) as never)).toEqual({ side: 'BACK', levels: [{ odds: 1.9, available: 3, ...SINCE }] })
  })
  it('a LAY too long for the ladder is not shortened to 1000', () => {
    expect(magicOfferLevels(offer('against,h', [level(1.0005, ['USDT', 50])]) as never)).toEqual({ side: 'LAY', levels: [] })
    expect(magicOfferLevels(offer('against,h', [level(1.01, ['USDT', 109])]) as never)!.levels).toEqual([{ odds: 110, available: 1, ...SINCE }])
  })
  it('no price list: no level', () => {
    expect(magicOfferLevels({ bet_type: 'for,h' })).toEqual({ side: 'BACK', levels: [] })
    expect(magicOfferLevels({ bet_type: 'h' })).toBeUndefined()
  })
})

describe('`against` in the convention of the app', () => {
  it.each([[2, 2], [1.5, 3], [3, 1.5], [1.25, 5], [2.26, 1.8], [1.8, 2.26], [1.01, 110]])('price %s = LAY at %s', (price, odds) => {
    expect(layOddsFromAgainst(price)).toBe(odds)
  })
  it('on the ladder, never better than the real price, at most one tick worse', () => {
    for (let cents = 101; cents <= 5000; cents++) {
      const price = cents / 100
      const odds = layOddsFromAgainst(price)
      const exact = price / (price - 1)
      expect(snapToOddsLadder(odds)).toBe(odds)
      expect(odds).toBeGreaterThanOrEqual(exact - 1e-9)
      expect(odds - exact).toBeLessThan(exact < 2 ? 0.0100001 : exact * 0.1)
    }
  })
  it('keeps the risk of each level, and the order of the prices is the one of a LAY', () => {
    const { side, levels } = magicOfferLevels(offer('against,h', [level(1.5, ['USDT', 100], ['USDT', 4]), level(1.4, ['USDT', 60])]) as never)!
    expect(side).toBe('LAY')
    expect(levels).toEqual([{ odds: 3, available: 50, minStake: 2, ...SINCE }, { odds: 3.5, available: 24, ...SINCE }])
    expect(levels.map((l) => l.available * (l.odds - 1))).toEqual([100, 60])
  })
  it('the signal and the list of markets give the LAY odds; the offer of the other side is never used', async () => {
    h.offers = [offer('against,h', [level(1.5, ['USDT', 100])]), offer('for,h', [level(3.1, ['USDT', 1])])]
    const magic = provider()
    expect(await magic.resolveMarketSelection('g1', 'MATCH_ODDS', 'Casa', 'LAY')).toMatchObject({ odds: 3, selectionId: 'against,h' })
    expect((await magic.getMarkets('g1')).map((m) => [m.selections[0].backOdds, m.selections[0].layOdds])).toEqual([[undefined, 3], [3.1, undefined]])
    h.offers = [offer('against,h', [level(1.5, ['USDT', 100])])]
    expect(await provider().resolveMarketSelection('g1', 'MATCH_ODDS', 'Casa', 'BACK')).toBeNull()
  })
})

it('the result of a LAY comes from the grid of the outcome, asked for the `for` side', async () => {
  h.offers = { winloss_grid: [['l', 'l'], ['w', 'l']] } as never
  const grid = await magicApi.getBetTypeWinlossGrid('fb', 'against,h')
  expect(decodeURIComponent(h.requests[0].pathname)).toBe('/v2/sports/fb/bet_types/for,h/')
  expect([[1, 0], [0, 0]].map(([home, away]) => profitFromWinlossCell(outcomeFromWinlossGrid(grid, home, away)!, 'LAY', 3, 50))).toEqual([-100, 50])
})

describe('paper orders on the Magic Markets snapshot', () => {
  let dir: string
  let storage: StorageManager
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-d01-'))
    storage = new StorageManager()
    storage.setBookmaker('magicmarkets')
    expect((await storage.initialize(dir)).initialized).toBe(true)
  })
  afterEach(async () => {
    await storage.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const place = (side: BetSide, odds: number, stake: number, over: Partial<PlaceBetRequest> = {}) => {
    const betType = side === 'BACK' ? 'for,h' : 'against,h'
    const same = { eventId: 'g1', marketId: id(betType), selectionId: betType, side, odds, stake, clientReference: 'sim-d01' }
    return new StorageBackedSimulationProvider(storage).placeSimulatedOrder(
      { ...same, orderType: 'LIMIT', ...over } as PlaceBetRequest, { id: 'b1', mode: 'SIMULATION', bookmaker: 'magicmarkets', ...same } as unknown as BetRecord, provider())
  }
  const execution = async () => (await storage.findSimulatedProviderOrdersByReference('sim-d01'))[0]?.execution

  it.each([[1000, 'ACCEPTED'], [1001, 'REJECTED']])('T-D05-FU-01 — answer after %d ms: with the 4 s of the house, at most 5 s → %s', async (ms, status) => {
    h.offers = [offer('for,h', [level(2, ['USDT', 50])])]
    slowAnswers(ms)
    expect((await place('BACK', 2, 10)).status).toBe(status)
  })
  it('T-D01-04 — size 50, stake 80: 50 matched, 30 left', async () => {
    h.offers = [offer('for,h', [level(2, ['USDT', 50])])]
    expect(await place('BACK', 2, 80)).toMatchObject({ success: true, status: 'UNMATCHED', matchedStake: 50, matchedOdds: 2 })
    expect(await execution()).toMatchObject({ matchedStake: 50, remainingStake: 30 })
  })
  it('several levels, best price first, down to the limit', async () => {
    h.offers = [offer('for,h', [level(2.1, ['USDT', 10]), level(2, ['USDT', 20]), level(1.9, ['USDT', 500])])]
    expect(await place('BACK', 2, 80)).toMatchObject({ matchedStake: 30 })
    expect((await execution())?.fills.map((f) => [f.odds, f.stake])).toEqual([[2.1, 10], [2, 20]])
  })
  it('LAY: at the limit of the signal, and no more risk than the offer accepts', async () => {
    h.offers = [offer('against,h', [level(1.5, ['USDT', 100]), level(1.4, ['USDT', 900])])]
    const signal = await provider().resolveMarketSelection('g1', 'MATCH_ODDS', 'Casa', 'LAY')
    expect(await place('LAY', signal!.odds, 80)).toMatchObject({ status: 'UNMATCHED', matchedStake: 50, matchedOdds: 3 })
  })
  it('T-D01-02 — empty price list, or sizes not known: REJECTED, no order', async () => {
    for (const list of [[], [level(2, null)]]) {
      h.offers = [offer('for,h', list)]
      expect(await place('BACK', 2, 10)).toMatchObject({ success: false, status: 'REJECTED' })
    }
    h.offers = []
    expect(await place('BACK', 2, 10)).toMatchObject({ success: false, status: 'REJECTED' })
    h.status = 503
    expect(await place('BACK', 2, 10)).toMatchObject({ success: false, status: 'REJECTED' })
    expect(await execution()).toBeUndefined()
  })
  it('a stake below the minimum of the price is not matched there', async () => {
    h.offers = [offer('for,h', [level(2.1, ['USDT', 100], ['USDT', 20]), level(2, ['USDT', 100], ['USDT', 5])])]
    expect(await place('BACK', 2, 10)).toMatchObject({ status: 'ACCEPTED', matchedStake: 10, matchedOdds: 2 })
  })
})

describe('T-D05-FU-01 — Magic Markets: age of the prices', () => {
  it('counted from the request, minus the 4 seconds the house declares; `updated_ts` is another thing', async () => {
    h.offers = [offer('for,h', [level(2, ['USDT', 150])], { in_running: true })]
    const asked = slowAnswers(700)
    const market = await provider().getMarketData(id('for,h'))
    expect(Date.parse(market.capturedAt!)).toBe(asked - 4000)
    expect(market.inPlay).toBe(true)
    expect(market.orderDelayMs).toBeUndefined()
  })
  it.each([undefined, null, '1781524800', 0, -1, NaN, 1781524800000])('updated_ts %s: the level stays, without a time', (updated_ts) => {
    expect(magicOfferLevels(offer('for,h', [{ ...level(2, ['USDT', 3]), updated_ts }]) as never)!.levels).toEqual([{ odds: 2, available: 3 }])
  })
})
