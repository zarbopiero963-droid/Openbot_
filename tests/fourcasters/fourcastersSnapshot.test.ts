import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BetRecord, BetSide, PlaceBetRequest } from '@bolt-types/index'

/**
 * RC-D03: executable snapshot of 4casters and Golazo, on answers shaped as in the official OpenAPI 1.0.0
 * (OrderbookOrder, GameOrderbookFlat, GameOrderbookNested). No request leaves the test.
 */
type Json = Record<string, unknown>
const h = vi.hoisted(() => ({
  root: {} as Record<string, unknown>,
  flat: {} as Record<string, Record<string, unknown> | undefined>,
  games: undefined as unknown,
  rootStatus: 200,
  flatStatus: 200,
  requests: [] as { url: URL; key: string }[],
  known: [] as object[]
}))
vi.mock('../../src/fourcasters/FourcastersCredentialStore', () => {
  const store = (apiKey: string) => ({ hasStoredCredentials: () => true, retrieve: () => ({ apiKey }), saveToken: vi.fn() })
  return { fourcastersCredentialStores: { fourcasters: store('placeholder-4c'), golazo: store('placeholder-golazo') } }
})
vi.mock('../../src/futodds/index', () => ({
  futoddsClient: { getKnownGames: () => h.known, getFourcastersLink: (fixture?: string) => (fixture === 'fx1' ? { eventId: 'a'.repeat(24) } : undefined), enrichHouseLinks: vi.fn() }
}))

import { FourcastersProvider } from '../../src/fourcasters/FourcastersProvider'
import { flatLevels, isFlatGameOpen, parseFourcastersScope } from '../../src/fourcasters/fourcastersMarkets'
import type { FcFlatGame } from '../../src/fourcasters/types'
import { StorageBackedSimulationProvider } from '../../src/execution/SimulationOrderAdapter'
import { StorageManager } from '../../src/storage/index'

const oid = (letter: string): string => letter.repeat(24)
const ROOT = oid('a'), LIVE = oid('b'), HALF = oid('c'), BTTS = oid('d'), TT_HOME = oid('e'), TT_AWAY = oid('f')
const HOME = '1'.repeat(24), AWAY = '2'.repeat(24), YES = '3'.repeat(24), NO = '4'.repeat(24)
const FUTURE = '2099-01-01T00:00:00.000Z', PAST = '2020-01-01T00:00:00.000Z'
const teams = [{ id: AWAY, longName: 'Levante UD', homeAway: 'away' }, { id: HOME, longName: 'Real Sociedad San Sebastian', homeAway: 'home' }]
const yesNo = [{ id: NO, longName: 'No', homeAway: 'away' }, { id: YES, longName: 'Yes', homeAway: 'home' }]

const game = (id: string, over: Json = {}): Json => ({ id, league: 'LA-LIGA', start: FUTURE, ended: false, live: false, periodName: 'Full Time', participants: teams, ...over })
const order = (gameID: string, type: string, odds: unknown, sumUntaken: unknown, over: Json = {}): Json => ({ id: 'o', type, odds, sumUntaken, bet: 1, gameID, takenRatio: 0, ...over })
const result = (market: string, side: string, odds: unknown, size: unknown, gameID = ROOT): Json => order(gameID, 'moneyline1x2', odds, size, { participantID: '', market, side })
const total = (OU: string, line: number, odds: number, size: number, gameID = ROOT): Json => order(gameID, 'total', odds, size, { OU, total: line })
const spread = (team: string, line: number, odds: number, size: number): Json => order(ROOT, 'spread', odds, size, { participantID: team, spread: line })
const money = (team: string, odds: number, size: number, gameID: string): Json => order(gameID, 'moneyline', odds, size, { participantID: team })

const FT = `4c|${ROOT}|result:FT`
const homeYes = (gameID = ROOT): string => `${gameID}|moneyline1x2|yes|${HOME}|`
const homeNo = (gameID = ROOT): string => `${gameID}|moneyline1x2|no|${HOME}|`

function provider(brand: 'fourcasters' | 'golazo' = 'fourcasters', connected = true): FourcastersProvider {
  return Object.assign(new FourcastersProvider(brand) as object, { connected }) as FourcastersProvider
}
const nested = (over: Json = {}): Json => ({
  game: game(ROOT),
  childGames: [game(HALF, { periodName: '1H', league: '1H-LA-LIGA' }), game(LIVE, { league: 'LA-LIGA-LIVE', live: true, start: PAST })],
  propGames: [
    game(BTTS, { cheapDataUID: `YN-${ROOT}-BOTH_TEAMS_TO_SCORE`, participants: yesNo }), game(TT_HOME, { cheapDataUID: 'Bookmaker-TT-HOME-x' }), game(TT_AWAY, { cheapDataUID: 'Bookmaker-TT-AWAY-x' })
  ],
  ...over
})
const read = async (marketId: string) => {
  const market = await provider().getMarketData(marketId)
  return { ...market, byId: Object.fromEntries(market.selections.map(({ id, backOffers, layOffers }) => [id, { backOffers, layOffers }])) }
}

beforeEach(() => {
  h.root = nested()
  h.flat = {
    [ROOT]: game(ROOT, {
      homeMoneylines1x2: [result(HOME, 'yes', -200, 400), result(HOME, 'yes', 150, 500), result(HOME, 'no', -150, 300)],
      awayMoneylines1x2: [result(AWAY, 'yes', 450, 100)],
      draw1x2: [result('draw', 'no', -400, 80)]
    })
  }
  h.games = undefined
  h.rootStatus = h.flatStatus = 200
  h.requests = []
  h.known = [{ id: 'g0', fourcastersGameId: oid('9') }, { id: 'g1', fourcastersGameId: ROOT, homeTeam: 'Real Sociedad', awayTeam: 'Levante' }]
  vi.stubGlobal('fetch', vi.fn(async (input: URL | string, init: { method: string; headers: Record<string, string> }) => {
    const url = new URL(String(input))
    expect(init.method).toBe('GET')
    h.requests.push({ url, key: init.headers.Authorization })
    if (url.pathname === '/exchange/getSingleOrderbook') return new Response(JSON.stringify(h.rootStatus === 200 ? { data: h.root } : { error: 'x' }), { status: h.rootStatus })
    if (url.pathname === '/exchange/v2/getOrderbook') {
      const id = url.searchParams.get('gameID') ?? ''
      return new Response(JSON.stringify(h.flatStatus === 200 ? { data: { games: h.games ?? (h.flat[id] ? [h.flat[id]] : []) } } : { error: 'x' }), { status: h.flatStatus })
    }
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

describe('T-D03-01 — getMarketData reads prices and sizes', () => {
  it('every outcome of the market, best price first, for BACK and for LAY', async () => {
    const market = await read(FT)
    expect(market).toMatchObject({ id: FT, eventId: 'g1', status: 'OPEN' })
    expect(Object.keys(market.byId).sort()).toEqual([homeYes(), homeNo(), `${ROOT}|moneyline1x2|yes|${AWAY}|`, `${ROOT}|moneyline1x2|no|draw|`].sort())
    // +150 = 2.5, −200 = 1.5. As a LAY the same offer is D/(D−1), and its size is what it wins.
    expect(market.byId[homeYes()]).toEqual({
      backOffers: [{ odds: 2.5, available: 500 }, { odds: 1.5, available: 400 }], layOffers: [{ odds: 1.66666666667, available: 750 }, { odds: 3, available: 200 }]
    })
    expect(market.byId[homeNo()]).toEqual({ backOffers: [{ odds: 1.66666666667, available: 300 }], layOffers: [{ odds: 2.5, available: 200 }] })
    expect(h.requests.map(({ url }) => [url.origin, url.pathname, url.search])).toEqual([
      ['https://api.4casters.io', '/exchange/getSingleOrderbook', `?gameID=${ROOT}`], ['https://api.4casters.io', '/exchange/v2/getOrderbook', `?gameID=${ROOT}`]
    ])
  })

  it('example of the official documentation: +330, 1151.04 still to take', async () => {
    h.flat[BTTS] = game(BTTS, { participants: yesNo, awayMoneylines: [money(NO, 330, 1151.04, BTTS)] })
    expect((await read(`4c|${ROOT}|btts`)).byId).toEqual({
      [`${BTTS}|moneyline|${NO}||`]: { backOffers: [{ odds: 4.3, available: 1151.04 }], layOffers: [{ odds: 1.30303030303, available: 3798.432 }] }
    })
  })

  it('totals: only the line of the market', async () => {
    h.flat[ROOT] = game(ROOT, { over: [total('over', 2.5, 100, 10), total('over', 3.5, 200, 90)], under: [total('under', 2.5, -125, 20)] })
    const { byId } = await read(`4c|${ROOT}|total:FT:2.5`)
    expect(Object.entries(byId).map(([id, { backOffers }]) => [id, backOffers])).toEqual([
      [`${ROOT}|total|over||2.5`, [{ odds: 2, available: 10 }]], [`${ROOT}|total|under||2.5`, [{ odds: 1.8, available: 20 }]]
    ])
  })

  it('handicap: each line of each team is a selection', async () => {
    h.flat[ROOT] = game(ROOT, { homeSpreads: [spread(HOME, -1.5, 145, 300), spread(HOME, 0, -110, 5)], awaySpreads: [spread(AWAY, 1.5, -170, 250)] })
    expect(Object.keys((await read(`4c|${ROOT}|spread:FT`)).byId)).toEqual([`${ROOT}|spread|${HOME}||-1.5`, `${ROOT}|spread|${HOME}||0`, `${ROOT}|spread|${AWAY}||1.5`])
  })

  it('first half and goals of a team are other games; a list with the teams inverted is recognized', async () => {
    for (const id of [HALF, TT_HOME, TT_AWAY]) h.flat[id] = game(id, { over: [total('over', 0.5, 100, 10, id)] })
    const only = async (scope: string) => Object.keys((await read(`4c|${ROOT}|${scope}`)).byId)
    expect(await only('total:HT:0.5')).toEqual([`${HALF}|total|over||0.5`])
    expect(await only('teamtotal:h:0.5')).toEqual([`${TT_HOME}|total|over||0.5`])
    expect(await only('teamtotal:a:0.5')).toEqual([`${TT_AWAY}|total|over||0.5`])
    h.known = [{ id: 'g1', fourcastersGameId: ROOT, homeTeam: 'Levante', awayTeam: 'Real Sociedad' }]
    expect(await only('teamtotal:h:0.5')).toEqual([`${TT_AWAY}|total|over||0.5`])
  })

  it('after the start the market is the live game, and a handicap is not read', async () => {
    h.root = nested({ game: game(ROOT, { isMarketOpen: false, start: PAST }) })
    h.flat[LIVE] = game(LIVE, { live: true, start: PAST, homeMoneylines1x2: [result(HOME, 'yes', 100, 7, LIVE)] })
    const market = await read(FT)
    expect(market.status).toBe('OPEN')
    expect(Object.keys(market.byId)).toEqual([homeYes(LIVE)])
    await expect(provider().getMarketData(`4c|${ROOT}|spread:FT`)).rejects.toMatchObject({ kind: 'NOT_FOUND' })
  })

  it.each<[string, string, string, boolean]>([
    ['first half', 'spread:HT', HALF, true], ['first half', 'spread:HT', HALF, false], ['full time', 'spread:FT', ROOT, true], ['full time', 'spread:FT', ROOT, false]
  ])('handicap, %s (%s): refused when either answer does not say that the game is not live', async (_name, scope, id, inRoot) => {
    const offers = [{ ...spread(HOME, -0.5, 100, 9), gameID: id }]
    const arrange = (first: unknown, second: unknown) => {
      h.root = nested({ game: game(ROOT, id === ROOT ? { live: first } : {}), childGames: [game(HALF, { periodName: '1H', live: first })] })
      h.flat[id] = game(id, { live: second, isMarketOpen: true, homeSpreads: offers })
    }
    arrange(false, false)
    expect((await provider().getMarketData(`4c|${ROOT}|${scope}`)).selections).toHaveLength(1)
    for (const live of [true, undefined]) {
      arrange(inRoot ? live : false, inRoot ? false : live)
      await expect(provider().getMarketData(`4c|${ROOT}|${scope}`)).rejects.toMatchObject({ kind: 'NOT_FOUND' })
    }
  })

  it.each(['rootStatus', 'flatStatus'] as const)('an answer that is only "null" (%s) → error', async (which) => {
    const answer = globalThis.fetch
    vi.stubGlobal('fetch', vi.fn(async (input: URL, init: RequestInit) => (input.pathname.includes('v2') === (which === 'flatStatus') ? new Response('null') : answer(input, init))))
    await expect(provider().getMarketData(FT)).rejects.toMatchObject({ kind: 'DATA_UNAVAILABLE' })
  })

  it('every call reads again, and never from the cache of the orders', async () => {
    const fourcasters = provider()
    await fourcasters.getMarkets('g1')
    await fourcasters.getMarketData(FT)
    h.flat[ROOT] = game(ROOT, { isMarketOpen: false, homeMoneylines1x2: [result(HOME, 'yes', 100, 7)] })
    expect(await fourcasters.getMarketData(FT)).toMatchObject({ status: 'SUSPENDED', selections: [{ id: homeYes(), backOffers: [{ odds: 2, available: 7 }] }] })
    expect(h.requests).toHaveLength(5)
  })

  it('the price is not rounded: an offer just below the limit does not match, as in a real limit order', async () => {
    // −179 is 1.5587; the signal rounds it to 1.56, and the order for 1.56 goes out as −178, which −179 does not meet.
    h.flat[ROOT] = game(ROOT, { homeMoneylines1x2: [result(HOME, 'yes', -179, 500)] })
    expect((await read(FT)).byId[homeYes()].backOffers).toEqual([{ odds: 1.55865921788, available: 500 }])
  })

  it.each<[string, Json]>([
    ['ended', { ended: true }], ['end not known', { ended: undefined }], ['closed', { isMarketOpen: false }], ['closed, live', { isMarketOpen: false, live: true }],
    ['opening unreadable', { isMarketOpen: null }], ['started and not live', { start: PAST }], ['start not known', { start: undefined }], ['start unreadable', { start: 'soon' }],
    ['live not known', { live: undefined }]
  ])('%s: the market is not open', async (_name, over) => {
    h.flat[ROOT] = { ...h.flat[ROOT], ...over }
    expect((await read(FT)).status).toBe('SUSPENDED')
  })

  it('open: 4casters says so, or the game is live, or it has not started; the root game closed closes it too', async () => {
    const open = (over: Json) => isFlatGameOpen({ id: ROOT, ended: false, ...over } as FcFlatGame, 1000)
    expect([open({ isMarketOpen: true }), open({ live: true }), open({ live: false, start: new Date(1001).toISOString() })]).toEqual([true, true, true])
    expect(open({ live: false, start: new Date(1000).toISOString() })).toBe(false)
    h.root = nested({ game: game(ROOT, { isMarketOpen: false }), childGames: [] })
    expect((await read(FT)).status).toBe('SUSPENDED')
  })

  it.each<[string, () => void, string]>([
    ['another root game in the answer', () => { h.root = nested({ game: game(LIVE) }); h.flat[LIVE] = game(LIVE) }, 'DATA_UNAVAILABLE'],
    ['no root game', () => { h.root = {} }, 'DATA_UNAVAILABLE'],
    ['another game in the book', () => { h.games = [game(LIVE)] }, 'DATA_UNAVAILABLE'],
    ['two games in the book', () => { h.games = [h.flat[ROOT], game(LIVE)] }, 'DATA_UNAVAILABLE'],
    ['the same game twice', () => { h.games = [h.flat[ROOT], h.flat[ROOT]] }, 'DATA_UNAVAILABLE'],
    ['no game in the book', () => { h.games = [] }, 'DATA_UNAVAILABLE'],
    ['games not a list', () => { h.games = {} }, 'DATA_UNAVAILABLE'],
    ['failed read of the root game', () => { h.rootStatus = 400 }, 'DATA_UNAVAILABLE'],
    ['failed read of the book', () => { h.flatStatus = 400 }, 'DATA_UNAVAILABLE']
  ])('%s → error', async (_name, arrange, kind) => {
    arrange()
    await expect(provider().getMarketData(FT)).rejects.toMatchObject({ kind })
  })

  it('a market that 4casters does not list → error', async () => {
    h.root = nested({ propGames: [] })
    await expect(provider().getMarketData(`4c|${ROOT}|btts`)).rejects.toMatchObject({ kind: 'NOT_FOUND' })
  })

  it('one more attempt after a failed read, and no other: the simulator waits only 3 s', async () => {
    vi.useFakeTimers()
    try {
      for (const failing of ['flatStatus', 'rootStatus'] as const) {
        h.requests = []
        h[failing] = 503
        const refused = expect(provider().getMarketData(FT)).rejects.toMatchObject({ kind: 'DATA_UNAVAILABLE' })
        await vi.advanceTimersByTimeAsync(60_000)
        await refused
        expect(h.requests.filter(({ url }) => url.pathname.includes('v2') === (failing === 'flatStatus'))).toHaveLength(2)
      }
    } finally {
      vi.useRealTimers()
    }
  })

  it.each<[string, string, () => void]>([
    ['game of nobody', `4c|${oid('8')}|result:FT`, () => undefined],
    ['game of two', FT, () => { h.known.push({ id: 'g3', fixtureId: 'fx1' }) }],
    ...['4c', `4c|${ROOT}`, `4c|short|result:FT`, `${FT}|x`, `${FT}:1`, `4c|${ROOT}|result:ET`, `4c|${ROOT}|total:FT`, `4c|${ROOT}|total:FT:x`, `4c|${ROOT}|total:FT:NaN`, `4c|${ROOT}|teamtotal:d:1.5`,
      `4c|${ROOT}|btts:FT`, `4c|${ROOT}|correctScore`, `betdex|${ROOT}|result:FT`].map((id): [string, string, () => void] => [`invalid id ${id}`, id, () => undefined])
  ])('%s → error, and nothing is asked', async (_name, marketId, arrange) => {
    arrange()
    await expect(provider().getMarketData(marketId)).rejects.toMatchObject({ kind: 'NOT_FOUND' })
    expect(h.requests).toEqual([])
  })

  it('a game linked only through its fixture is recognized', async () => {
    h.known = [{ id: 'g3', fixtureId: 'fx1' }]
    expect((await read(FT)).eventId).toBe('g3')
  })

  it('disconnected: nothing is asked', async () => {
    await expect(provider('fourcasters', false).getMarketData(FT)).rejects.toMatchObject({ kind: 'NOT_CONNECTED' })
    expect(h.requests).toEqual([])
  })

  it('each house asks with its own key', async () => {
    await provider('fourcasters').getMarketData(FT)
    await provider('golazo').getMarketData(FT)
    expect(h.requests.map(({ key }) => key)).toEqual(['placeholder-4c', 'placeholder-4c', 'placeholder-golazo', 'placeholder-golazo'])
  })

  it('no price or size is invented; own orders and test orders cannot be taken', () => {
    const good = result(HOME, 'yes', 100, 3)
    const bad = [
      null, { ...good, odds: '100' }, { ...good, odds: 99 }, { ...good, odds: -99 }, { ...good, odds: 100.5 }, { ...good, odds: undefined },
      { ...good, sumUntaken: '5' }, { ...good, sumUntaken: 0 }, { ...good, sumUntaken: -1 }, { ...good, sumUntaken: null }, { ...good, sumUntaken: undefined }, { ...good, sumUntaken: Infinity },
      { ...good, createdBy: 'me' }, { ...good, mockOrder: true }, { ...good, mockOrder: 'yes' }, { ...good, gameID: LIVE }, { ...good, gameID: undefined }, { ...good, type: 'moneyline' },
      { ...good, market: AWAY }, { ...good, market: undefined }, { ...good, side: 'maybe' }, { ...good, side: undefined }
    ]
    const flat = (over: Json) => flatLevels({ id: ROOT, participants: teams, ...over } as unknown as FcFlatGame, { kind: 'result', period: 'FT' })
    expect([...flat({ homeMoneylines1x2: [...bad, { ...good, mockOrder: false }] })]).toEqual([[homeYes(), [{ odds: 100, risk: 3 }]]])
    expect(flat({ homeMoneylines1x2: { homeYes: [good] } }).size).toBe(0)
    expect(flat({ participants: [], homeMoneylines1x2: [{ ...good, market: undefined }] }).size).toBe(0)

    const wrongLists = {
      id: ROOT, participants: teams, over: [total('under', 2.5, 100, 1), { ...total('over', 2.5, 100, 1), total: undefined }], under: [total('over', 2.5, 100, 1)],
      homeSpreads: [spread(AWAY, 1, 100, 1), { ...spread(HOME, 1, 100, 1), spread: undefined }], awaySpreads: [spread(HOME, 1, 100, 1)], homeMoneylines: [money(AWAY, 100, 1, ROOT)], awayMoneylines: [money(HOME, 100, 1, ROOT)]
    } as unknown as FcFlatGame
    for (const scope of ['total:FT:2.5', 'spread:FT', 'btts']) expect(flatLevels(wrongLists, parseFourcastersScope(`4c|${ROOT}|${scope}`)!.scope).size, scope).toBe(0)
  })
})

describe('T-D03-02 — the signal and the paper order on the same book', () => {
  let dir: string
  let storage: StorageManager
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-d03-'))
    storage = new StorageManager()
    storage.setBookmaker('golazo')
    expect((await storage.initialize(dir)).initialized).toBe(true)
  })
  afterEach(async () => {
    await storage.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const place = (side: BetSide, odds: number, stake: number, selectionId: string, over: Partial<PlaceBetRequest> = {}, marketId = FT) => {
    const same = { eventId: 'g1', marketId, selectionId, side, odds, stake, clientReference: 'sim-d03' }
    return new StorageBackedSimulationProvider(storage).placeSimulatedOrder(
      { ...same, orderType: 'LIMIT', ...over } as PlaceBetRequest, { id: 'b1', mode: 'SIMULATION', bookmaker: 'golazo', ...same } as unknown as BetRecord, provider('golazo'))
  }
  const execution = async () => (await storage.findSimulatedProviderOrdersByReference('sim-d03'))[0]?.execution
  it.each<[string, Json, string, string]>([
    ['not a number', { liveDelayMs: '5000' }, 'REJECTED', 'not readable'], ['not known yet', { liveDelayMs: null }, 'REJECTED', 'not readable'],
    ['not in the answer', {}, 'ACCEPTED', 'not known, not simulated']
  ])('T-D05-FU-03 — in play, delay %s → %s', async (_name, over, status, text) => {
    h.flat[ROOT] = { ...(h.flat[ROOT] as Json), live: true, ...over }
    const placed = await place('BACK', 2, 10, homeYes())
    expect(placed.status).toBe(status)
    expect(placed.error ?? placed.message).toContain(text)
  })

  it.each<[string, string, BetSide, string]>([
    ['MATCH_ODDS', '{TEAM_A}', 'BACK', homeYes()], ['MATCH_ODDS', '{TEAM_A}', 'LAY', homeNo()], ['OVER_UNDER_2.5_GOALS', 'Mais de 2,5 gols', 'LAY', `${ROOT}|total|under||2.5`],
    ['ASIAN_HANDICAP', '{TEAM_A} -1.5', 'LAY', `${ROOT}|spread|${AWAY}||1.5`]
  ])('%s %s %s: the snapshot holds the market and the selection of the signal, at its price', async (marketKey, selection, side, selectionId) => {
    Object.assign(h.root.game as Json, {
      homeMoneylines1x2: { homeYes: [{ odds: 150, sumUntaken: 500 }], homeNo: [{ odds: -150, sumUntaken: 300 }] }, under: { '2.5': [{ odds: -125, sumUntaken: 20 }] }, awaySpreads: { '1.5': [{ odds: -200, sumUntaken: 40 }] }
    })
    Object.assign(h.flat[ROOT]!, { under: [total('under', 2.5, -125, 20)], awaySpreads: [spread(AWAY, 1.5, -200, 40)] })
    const signal = await provider().resolveMarketSelection('g1', marketKey, selection, side, { homeTeam: 'Real Sociedad', awayTeam: 'Levante', homeScore: 0, awayScore: 0 })
    expect(signal?.selectionId).toBe(selectionId)
    const found = (await provider().getMarketData(signal!.market.id)).selections.find((item) => item.id === selectionId)
    expect((side === 'BACK' ? found?.backOffers : found?.layOffers)?.[0].odds).toBeCloseTo(signal!.odds, 2)
  })

  it('BACK partially matched: every level down to the limit, the rest stays', async () => {
    h.flat[ROOT] = game(ROOT, { homeMoneylines1x2: [result(HOME, 'yes', -101, 500), result(HOME, 'yes', 100, 20), result(HOME, 'yes', 110, 10), result(HOME, 'no', 100, 900)] })
    expect(await place('BACK', 2, 80, homeYes())).toMatchObject({ success: true, status: 'UNMATCHED', matchedStake: 30 })
    expect((await execution())?.fills.map((f) => [f.odds, f.stake])).toEqual([[2.1, 10], [2, 20]])
    expect(await execution()).toMatchObject({ matchedStake: 30, remainingStake: 50 })
  })
  it('LAY: takes the offers of the opposite side; stake and price are those of the backer', async () => {
    // −150 on "no": 300 risked to win 200 → LAY at 2.5 for a stake of 200. +100 → 2.0 for 50.
    h.flat[ROOT] = game(ROOT, { homeMoneylines1x2: [result(HOME, 'no', -150, 300), result(HOME, 'no', 100, 50), result(HOME, 'yes', 150, 900)] })
    expect(await place('LAY', 2.5, 280, homeNo())).toMatchObject({ status: 'UNMATCHED', matchedStake: 250 })
    expect((await execution())?.fills.map((f) => [f.odds, f.stake])).toEqual([[2, 50], [2.5, 200]])
  })
  it('take_only: what is not matched is not left', async () => {
    h.flat[ROOT] = game(ROOT, { homeMoneylines1x2: [result(HOME, 'yes', 100, 50)] })
    expect(await place('BACK', 2, 80, homeYes(), { exchangeMode: 'take_only' })).toMatchObject({ status: 'ACCEPTED', matchedStake: 50 })
  })
  it('selection of the game before the start, market now live: REJECTED, no order', async () => {
    h.root = nested({ game: game(ROOT, { isMarketOpen: false }) })
    h.flat[LIVE] = game(LIVE, { live: true, homeMoneylines1x2: [result(HOME, 'yes', 100, 50, LIVE)] })
    expect(await place('BACK', 2, 10, homeYes())).toMatchObject({ success: false, status: 'REJECTED' })
    expect(await execution()).toBeUndefined()
  })
  it('no price, market not open or failed read: REJECTED, no order', async () => {
    const open = h.flat[ROOT]
    for (const arrange of [() => { h.flat[ROOT] = game(ROOT) }, () => { h.flat[ROOT] = { ...open, ended: true } }, () => { h.flat[ROOT] = open; h.flatStatus = 400 }]) {
      arrange()
      expect(await place('BACK', 2, 10, homeYes())).toMatchObject({ success: false, status: 'REJECTED' })
    }
    expect(await execution()).toBeUndefined()
  })
})

describe('T-D05-FU-03 — 4casters: delay in play and least amount to rest in the book', () => {
  it.each<[string, Json, object]>([
    ['in play with a delay', { live: true, liveDelayMs: 4000 }, { inPlay: true, orderDelayMs: 4000 }],
    ['in play, delay not known yet', { live: true, liveDelayMs: null }, { inPlay: true, orderDelayMs: NaN }],
    ['in play, delay not a number', { live: true, liveDelayMs: '5000' }, { inPlay: true, orderDelayMs: NaN }],
    ['in play, nothing said', { live: true }, { inPlay: true, orderDelayMs: undefined }],
    ['not in play', { live: false, liveDelayMs: null }, { inPlay: false, orderDelayMs: undefined }],
    ['not in play, delay given anyway', { live: false, liveDelayMs: 4000 }, { inPlay: false, orderDelayMs: undefined }]
  ])('%s', async (_name, over, expected) => {
    h.flat[ROOT] = { ...(h.flat[ROOT] as Json), ...over }
    const market = await provider().getMarketData(FT)
    expect({ inPlay: market.inPlay, orderDelayMs: market.orderDelayMs }).toEqual(expected)
    expect(market).toMatchObject({ minRestingCounterpart: 10, capturedAt: expect.any(String) })
  })
  it('in play when any of the answers says it', async () => {
    h.root = nested({ game: game(ROOT, { live: true }) })
    h.flat[ROOT] = { ...(h.flat[ROOT] as Json), live: false, liveDelayMs: 4000 }
    expect(await provider().getMarketData(FT)).toMatchObject({ inPlay: true, orderDelayMs: 4000 })
  })
  it('the time of the prices is the one before their request', async () => {
    const asked = slowAnswers(700)
    // The first answer (which games) takes 700 ms; the prices are asked for after it.
    expect(Date.parse((await provider().getMarketData(FT)).capturedAt!)).toBe(asked + 700)
  })
  it('the account of the commission is the one of the house', () => {
    expect(Object.assign(provider(), { accountIdentity: 'fc-user-7' }).commissionAccount).toBe('fc-user-7')
  })
})
