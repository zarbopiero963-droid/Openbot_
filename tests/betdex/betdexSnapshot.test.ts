import { createHash } from 'crypto'
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BetRecord, BetSide, PlaceBetRequest } from '@bolt-types/index'

/** RC-D02: executable snapshot of BetDEX, on answers shaped as in the official OpenAPI 0.1. No request leaves the test. */
const h = vi.hoisted(() => ({
  market: {} as Record<string, unknown>,
  prices: [] as unknown[],
  marketStatus: 200,
  pricesStatus: 200,
  requests: [] as URL[],
  games: [] as object[]
}))
vi.mock('../../src/betdex/BetdexCredentialStore', () => ({
  betdexCredentialStore: { hasStoredCredentials: () => true, retrieve: () => ({ walletId: 'APP-wallet', apiKey: 'placeholder' }) },
  betdexAppIdFromWalletId: () => 'APP'
}))
vi.mock('../../src/futodds/index', () => ({
  futoddsClient: { getKnownGames: () => h.games, getBetdexLink: (fixture?: string) => (fixture === 'fx2' ? { eventId: 'linked' } : undefined), enrichHouseLinks: vi.fn() }
}))

import { BetdexProvider, buildBetdexMarketId } from '../../src/betdex/BetdexProvider'
import { StorageBackedSimulationProvider } from '../../src/execution/SimulationOrderAdapter'
import { StorageManager } from '../../src/storage/index'

const EVENT = '28282', MARKET = '898792', HOME = '2067060', AWAY = '2067061'
const id = buildBetdexMarketId(EVENT, MARKET, HOME)
const level = (side: string, price: unknown, amount: unknown, outcomeId = HOME) => ({ side, outcomeId, price, amount })
const book = (...prices: unknown[]) => [{ marketId: MARKET, liquidity: 1000, traded: 0, prices }]
const ref = (...ids: string[]) => ({ _ref: 'x', _ids: ids })
const openMarket = (over: object = {}) => ({
  id: MARKET, name: 'Full Time Result', event: ref(EVENT), marketType: ref('FOOTBALL_FULL_TIME_RESULT'), marketOutcomes: ref(HOME, AWAY),
  currencyId: 'USDC', inPlayStatus: 'PrePlay', published: true, suspended: false, status: 'Open', ...over
})
/** Prices of the example of the official Stream API (one market, two outcomes). */
const OFFICIAL = book(
  level('Against', 1.97, 40.61), level('Against', 2, 50), level('Against', 2.06, 38.76560013), level('Against', 2.08, 47.6476002),
  level('Against', 1.86, 53.70800015, AWAY), level('For', 2.16, 46.3), level('For', 2.22, 81.39119994), level('For', 1.91, 52.36, AWAY)
)

function provider(connected = true): BetdexProvider {
  return Object.assign(new BetdexProvider() as object, { connected }) as BetdexProvider
}

beforeEach(() => {
  h.market = openMarket()
  h.prices = OFFICIAL
  h.marketStatus = h.pricesStatus = 200
  h.requests = []
  h.games = [{ id: 'g0', betdexEventId: 'other' }, { id: 'g1', betdexEventId: EVENT }, { id: 'g2', fixtureId: 'fx2' }]
  vi.stubGlobal('fetch', vi.fn(async (input: URL | string, init: { method: string }) => {
    const url = new URL(String(input))
    if (url.pathname === '/sessions') return new Response(JSON.stringify({ sessions: [{ accessToken: 't', accessExpiresAt: '2099-01-01T00:00:00Z' }] }))
    expect(init.method).toBe('GET')
    h.requests.push(url)
    if (url.pathname === '/markets') return new Response(JSON.stringify(h.marketStatus === 200 ? { markets: [h.market] } : { title: 'x' }), { status: h.marketStatus })
    if (url.pathname === '/market-prices') return new Response(JSON.stringify(h.pricesStatus === 200 ? { prices: h.prices } : { title: 'x' }), { status: h.pricesStatus })
    throw new Error(`unexpected request ${url.pathname}`)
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

describe('T-D02-01 — getMarketData reads prices and sizes', () => {
  it('BACK takes the Against offers and LAY the For offers, best price first, of the outcome asked for', async () => {
    expect(await provider().getMarketData(id)).toEqual({
      id, eventId: 'g1', name: 'Full Time Result', type: 'FOOTBALL_FULL_TIME_RESULT', status: 'OPEN', inPlay: false, capturedAt: expect.any(String),
      selections: [{
        id: HOME, name: HOME,
        backOffers: [{ odds: 2.08, available: 47.6476002 }, { odds: 2.06, available: 38.76560013 }, { odds: 2, available: 50 }, { odds: 1.97, available: 40.61 }],
        layOffers: [{ odds: 2.16, available: 46.3 }, { odds: 2.22, available: 81.39119994 }]
      }]
    })
    expect(h.requests.map((url) => [url.pathname, url.search]).sort()).toEqual([['/market-prices', `?marketIds=${MARKET}`], ['/markets', `?ids=${MARKET}`]])
  })

  it('a game linked only through its fixture is recognized', async () => {
    h.market = openMarket({ event: ref('linked') })
    expect((await provider().getMarketData(buildBetdexMarketId('linked', MARKET, HOME))).eventId).toBe('g2')
  })

  it('every call reads market and prices again', async () => {
    const betdex = provider()
    await betdex.getMarketData(id)
    h.market = openMarket({ suspended: true })
    h.prices = book(level('Against', 1.5, 7))
    expect(await betdex.getMarketData(id)).toMatchObject({ status: 'SUSPENDED', selections: [{ backOffers: [{ odds: 1.5, available: 7 }], layOffers: [] }] })
  })

  it.each<[string, object]>([
    ['suspended', { suspended: true }], ['suspension not known', { suspended: undefined }], ['locked', { status: 'Locked' }], ['status not known', { status: undefined }],
    ['not published', { published: false }], ['publication not known', { published: undefined }]
  ])('%s: the market is not open', async (_name, over) => {
    h.market = openMarket(over)
    expect((await provider().getMarketData(id)).status).toBe('SUSPENDED')
  })

  it.each<[string, () => void, string]>([
    ['market of another event', () => { h.market = openMarket({ event: ref('other') }) }, 'NOT_FOUND'],
    ['market of two events', () => { h.market = openMarket({ event: ref(EVENT, 'other') }) }, 'NOT_FOUND'],
    ['event not known', () => { h.market = openMarket({ event: undefined }) }, 'NOT_FOUND'],
    ['outcome not of the market', () => { h.market = openMarket({ marketOutcomes: ref(AWAY) }) }, 'NOT_FOUND'],
    ['outcomes not known', () => { h.market = openMarket({ marketOutcomes: undefined }) }, 'NOT_FOUND'],
    ['another market in the answer', () => { h.market = openMarket({ id: 'zzz' }) }, 'NOT_FOUND'],
    ['another currency', () => { h.market = openMarket({ currencyId: 'EUR' }) }, 'DATA_UNAVAILABLE'],
    ['currency not known', () => { h.market = openMarket({ currencyId: undefined }) }, 'DATA_UNAVAILABLE'],
    ['two blocks of prices for the market', () => { h.prices = [...OFFICIAL, ...OFFICIAL] }, 'DATA_UNAVAILABLE'],
    ['block without a list of prices', () => { h.prices = [{ marketId: MARKET }] }, 'DATA_UNAVAILABLE'],
    ['failed read of the market', () => { h.marketStatus = 400 }, 'DATA_UNAVAILABLE'],
    ['failed read of the prices', () => { h.pricesStatus = 400 }, 'DATA_UNAVAILABLE']
  ])('%s → error', async (_name, arrange, kind) => {
    arrange()
    await expect(provider().getMarketData(id)).rejects.toMatchObject({ kind })
  })

  it('one more attempt after a failed read, and no other: the simulator waits only 3 s', async () => {
    vi.useFakeTimers()
    try {
      h.pricesStatus = 503
      const refused = expect(provider().getMarketData(id)).rejects.toMatchObject({ kind: 'DATA_UNAVAILABLE' })
      await vi.advanceTimersByTimeAsync(60_000)
      await refused
      expect(h.requests.filter((url) => url.pathname === '/market-prices')).toHaveLength(2)
      h.requests = []
      h.marketStatus = 503
      const again = expect(provider().getMarketData(id)).rejects.toMatchObject({ kind: 'DATA_UNAVAILABLE' })
      await vi.advanceTimersByTimeAsync(60_000)
      await again
      expect(h.requests.map((url) => url.pathname).sort()).toEqual(['/market-prices', '/market-prices', '/markets', '/markets'])
    } finally {
      vi.useRealTimers()
    }
  })

  it.each<[string, string, () => void]>([
    ['event of no game', buildBetdexMarketId('unknown', MARKET, HOME), () => undefined],
    ['event of two games', id, () => { h.games.push({ id: 'g3', betdexEventId: EVENT }) }],
    ['incomplete id', `betdex|${EVENT}|${MARKET}`, () => undefined],
    ['id with something more', `${id}|x`, () => undefined]
  ])('%s → error, and nothing is asked', async (_name, marketId, arrange) => {
    arrange()
    await expect(provider().getMarketData(marketId)).rejects.toMatchObject({ kind: 'NOT_FOUND' })
    expect(h.requests).toEqual([])
  })

  it('disconnected: nothing is asked', async () => {
    await expect(provider(false).getMarketData(id)).rejects.toMatchObject({ kind: 'NOT_CONNECTED' })
    expect(h.requests).toEqual([])
  })

  it('no price or size is invented', async () => {
    h.prices = [
      null, { marketId: 'zzz', prices: [level('Against', 9, 9)] },
      ...book(null, level('Against', 2, true), level('Against', '2', 5), level('Against', 2, '5'), level('Against', 2, 0), level('Against', 2, -1), level('Against', 2, null), level('Against', 2, 'x'), level('Against', undefined, 5),
        level('Against', 1.005, 5), level('Other', 2, 5), level('Against', 5, 5, AWAY), level('Against', 1.01, 3))
    ]
    expect((await provider().getMarketData(id)).selections).toEqual([{ id: HOME, name: HOME, backOffers: [{ odds: 1.01, available: 3 }], layOffers: [] }])
  })
})

describe('T-D02-02 — paper orders on the BetDEX snapshot', () => {
  let dir: string
  let storage: StorageManager
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-d02-'))
    storage = new StorageManager()
    storage.setBookmaker('betdex')
    expect((await storage.initialize(dir)).initialized).toBe(true)
  })
  afterEach(async () => {
    await storage.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const place = (side: BetSide, odds: number, stake: number, over: Partial<PlaceBetRequest> = {}) => {
    const same = { eventId: 'g1', marketId: id, selectionId: HOME, side, odds, stake, clientReference: 'sim-d02' }
    return new StorageBackedSimulationProvider(storage).placeSimulatedOrder(
      { ...same, orderType: 'LIMIT', ...over } as PlaceBetRequest, { id: 'b1', mode: 'SIMULATION', bookmaker: 'betdex', ...same } as unknown as BetRecord, provider())
  }
  const execution = async () => (await storage.findSimulatedProviderOrdersByReference('sim-d02'))[0]?.execution

  it('BACK partially matched: every level down to the limit, the rest stays', async () => {
    h.prices = book(level('Against', 1.99, 500), level('Against', 2, 20), level('Against', 2.1, 10), level('For', 2.12, 900))
    expect(await place('BACK', 2, 80)).toMatchObject({ success: true, status: 'UNMATCHED', matchedStake: 30 })
    expect((await execution())?.fills.map((f) => [f.odds, f.stake])).toEqual([[2.1, 10], [2, 20]])
    expect(await execution()).toMatchObject({ matchedStake: 30, remainingStake: 50 })
  })
  it('take_only: what is not matched is not left', async () => {
    h.prices = book(level('Against', 2, 50))
    expect(await place('BACK', 2, 80, { exchangeMode: 'take_only' })).toMatchObject({ status: 'ACCEPTED', matchedStake: 50 })
  })
  it('LAY: takes the For offers; the size is the stake of the backer', async () => {
    h.prices = book(level('For', 2.2, 900), level('For', 2.16, 46.3), level('Against', 2.08, 900))
    expect(await place('LAY', 2.16, 80)).toMatchObject({ status: 'UNMATCHED', matchedStake: 46.3, matchedOdds: 2.16 })
  })
  it('no price, market not open or failed read: REJECTED, no order', async () => {
    h.prices = []
    expect(await place('BACK', 2, 10)).toMatchObject({ success: false, status: 'REJECTED' })
    h.prices = OFFICIAL
    h.market = openMarket({ suspended: true })
    expect(await place('BACK', 2, 10)).toMatchObject({ success: false, status: 'REJECTED' })
    h.market = openMarket()
    h.pricesStatus = 400
    expect(await place('BACK', 2, 10)).toMatchObject({ success: false, status: 'REJECTED' })
    expect(await execution()).toBeUndefined()
  })
})

describe('T-D05-FU-02 — BetDEX: delay in play, in seconds', () => {
  it('only while the market is in play, and only when it is a number', async () => {
    h.market = openMarket({ inPlayStatus: 'InPlay', inPlayDelay: 5 })
    expect(await provider().getMarketData(id)).toMatchObject({ inPlay: true, orderDelayMs: 5000 })
    for (const inPlayDelay of [null, '5']) {
      h.market = openMarket({ inPlayStatus: 'InPlay', inPlayDelay })
      expect((await provider().getMarketData(id)).orderDelayMs).toBeNaN()
    }
    h.market = openMarket({ inPlayStatus: 'InPlay' })
    expect(await provider().getMarketData(id)).not.toHaveProperty('orderDelayMs')
    h.market = openMarket({ inPlayDelay: 5 })
    const early = await provider().getMarketData(id)
    expect(early.inPlay).toBe(false)
    expect(early).not.toHaveProperty('orderDelayMs')
  })
  it('the time of the prices is the one before the request', async () => {
    const asked = slowAnswers(700)
    expect(Date.parse((await provider().getMarketData(id)).capturedAt!)).toBe(asked)
  })
  it('the account of the commission is a fingerprint of the wallet, not the wallet', () => {
    const wallet = new BetdexProvider().accountKey
    expect(wallet).not.toBe('')
    expect(new BetdexProvider().commissionAccount).toBe(`wallet-sha256:${createHash('sha256').update(wallet).digest('hex').slice(0, 16)}`)
  })
})
