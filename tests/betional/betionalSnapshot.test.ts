import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BetRecord, BetSide, PlaceBetRequest } from '@bolt-types/index'

/** RC-D04: every published level of Betional, on the game of the order. `fetch` is replaced: no request leaves the test. */
const h = vi.hoisted(() => ({ event: null as unknown, requests: [] as string[], games: [] as object[], live: [] as object[], session: vi.fn() }))
vi.mock('../../src/betional/BetionalSession', () => ({
  betionalSession: { isConnected: () => true, getStatus: () => ({ status: 'connected', opened: true }), fetchJson: h.session }
}))
vi.mock('@futodds/index', () => ({
  futoddsClient: { getKnownGames: () => h.games, getCachedGames: () => h.live, getBetionalLink: (fixture?: string) => (fixture === 'fx2' ? { eventId: 'linked' } : undefined), enrichHouseLinks: vi.fn() }
}))
vi.mock('@auth/index', () => ({ authManager: { getStoredToken: async () => null } }))
vi.mock('@config/index', async (importActual) => ({ ...(await importActual<object>()), deriveLinksEndpoint: vi.fn(), loadConfig: vi.fn(() => ({})) }))

import { BetionalProvider } from '../../src/betional/BetionalProvider'
import { StorageBackedSimulationProvider } from '../../src/execution/SimulationOrderAdapter'
import { StorageManager } from '../../src/storage/index'

const GAME = '1234567', ID = 'rezc|mo1'
const level = (odds: unknown, availableAmount: unknown) => ({ decimalOdds: odds, odds, availableAmount })
const runner = (over: object = {}) => ({
  id: 'home1', name: 'Marseille',
  backPrices: { '2.06': level(2.06, 500), '2.1': level(2.1, 10), '2.08': level(2.08, 20) },
  layPrices: { '2.14': level(2.14, 15), '2.12': level(2.12, 5) },
  ...over
})
const market = (over: object = {}) => ({ id: 'mo1', name: 'Match Odds', marketType: 'MATCH_ODDS', status: 'open', runners: { h: runner() }, ...over })
const event = (over: object = {}, id = 'rezc') => ({ id, name: 'Marseille v Celta Vigo', markets: { mo: market(over) } })

beforeEach(() => {
  h.event = event()
  h.requests = []
  h.live = []
  h.session.mockReset()
  h.games = [{ id: '1', betionalEventId: 'other' }, { id: GAME, betionalEventId: 'rezc' }, { id: '2', fixtureId: 'fx2' }]
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: { method?: string }) => {
    expect(init?.method ?? 'GET').toBe('GET')
    h.requests.push(url)
    return new Response(JSON.stringify(h.event))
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
const read = (id = ID) => new BetionalProvider().getMarketData(id)

describe('T-D04-01 — Betional: every level, best price first', () => {
  it('both sides, on the game of the order', async () => {
    expect(await read()).toEqual({
      id: ID, eventId: GAME, name: 'Match Odds', type: 'MATCH_ODDS', status: 'open', inPlay: true, minStake: 1, capturedAt: expect.any(String),
      selections: [{
        id: 'home1', name: 'Marseille',
        backOffers: [{ odds: 2.1, available: 10 }, { odds: 2.08, available: 20 }, { odds: 2.06, available: 500 }],
        layOffers: [{ odds: 2.12, available: 5 }, { odds: 2.14, available: 15 }]
      }]
    })
    expect(h.requests).toEqual(['https://exchange-api.betional.com/api/events/rezc?marketIds=mo1&priceDepth=10'])
  })
  it('lists instead of objects; levels without a price or a size are left out; a repeated price counts once', async () => {
    h.event = { id: 'rezc', markets: [market({ runners: [runner({ backPrices: [level(2.1, undefined), level(2.08, 0), level(2.06, 9), level(2.06, 7), level(1, 5), null], layPrices: undefined })] })] }
    expect((await read()).selections[0]).toMatchObject({ backOffers: [{ odds: 2.06, available: 7 }], layOffers: [] })
  })
  it('game found through the links of Futodds', async () => {
    h.event = event({}, 'linked')
    expect((await read('linked|mo1')).eventId).toBe('2')
  })
  it('read again at every call, never the cache; the signal has the same best price', async () => {
    const provider = new BetionalProvider()
    const signal = await provider.resolveMarketSelection(GAME, 'MATCH_ODDS', '{TEAM_A}', 'BACK', { homeTeam: 'Marseille', awayTeam: 'Celta Vigo' })
    expect(signal).toMatchObject({ odds: 2.1, selectionId: 'home1', market: { id: ID } })
    expect((await provider.getMarketData(ID)).selections[0].backOffers?.[0].odds).toBe(signal?.odds)
    h.event = event({ runners: { h: runner({ backPrices: { a: level(1.5, 3) } }) } })
    expect((await provider.getMarketData(ID)).selections[0].backOffers).toEqual([{ odds: 1.5, available: 3 }])
  })
  it('no state in the answer is not "open"; a closed runner has no offers', async () => {
    h.event = event({ status: undefined })
    expect((await read()).status).toBe('UNKNOWN')
    h.event = event({ status: 'suspended' })
    expect((await read()).status).toBe('suspended')
    h.event = event({ runners: { h: runner({ status: 'suspended' }) } })
    expect((await read()).selections[0]).toMatchObject({ backOffers: [], layOffers: [] })
    h.event = event({ runners: [runner({ backPrices: [level(9, 5)] }), runner()] })
    expect((await read()).selections.map((item) => item.backOffers)).toEqual([[], []])
    h.event = event({ runners: { h: runner({ status: 'ACTIVE' }) } })
    expect((await read()).selections[0].backOffers).toHaveLength(3)
  })
  it.each<[string, string, () => void, string]>([
    ['answer about another event', ID, () => { h.event = event({}, 'zzz') }, 'NOT_FOUND'],
    ['market twice', ID, () => { h.event = { id: 'rezc', markets: [market(), market()] } }, 'NOT_FOUND'],
    ['market not listed', 'rezc|other', () => {}, 'NOT_FOUND'],
    ['identifier with one part too many', `${ID}|x`, () => {}, 'NOT_FOUND'],
    ['no linked game', ID, () => { h.games = [{ id: '1', betionalEventId: 'other' }] }, 'NOT_FOUND'],
    ['two games linked to the same event', ID, () => { h.games = [{ id: '1', betionalEventId: 'rezc' }, { id: '2', betionalEventId: 'rezc' }] }, 'NOT_FOUND'],
    ['answer that is only "null"', ID, () => { h.event = null }, 'DATA_UNAVAILABLE']
  ])('%s → refused', async (_name, id, arrange, kind) => {
    arrange()
    await expect(read(id)).rejects.toMatchObject({ kind })
  })
})

describe('T-D04-02, T-D04-FU-01 — Betional: paper orders carry the Futodds game', () => {
  let dir: string
  let storage: StorageManager
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-d04b-'))
    storage = new StorageManager()
    storage.setBookmaker('betional')
    expect((await storage.initialize(dir)).initialized).toBe(true)
  })
  afterEach(async () => {
    await storage.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const place = (side: BetSide, odds: number, stake: number, eventId = GAME) => {
    const same = { eventId, marketId: ID, selectionId: 'home1', side, odds, stake, clientReference: 'sim-d04' }
    return new StorageBackedSimulationProvider(storage).placeSimulatedOrder(
      { ...same, orderType: 'LIMIT' } as PlaceBetRequest, { id: 'b1', mode: 'SIMULATION', bookmaker: 'betional', ...same } as unknown as BetRecord, new BetionalProvider())
  }
  const execution = async () => (await storage.findSimulatedProviderOrdersByReference('sim-d04'))[0]?.execution

  it('BACK 25 at 2.08: filled on two levels', async () => {
    expect(await place('BACK', 2.08, 25)).toMatchObject({ success: true, status: 'ACCEPTED', matchedStake: 25 })
    expect((await execution())?.fills.map((f) => [f.odds, f.stake])).toEqual([[2.1, 10], [2.08, 15]])
  })
  it('LAY 50 at 2.14: two levels, the rest stays', async () => {
    expect(await place('LAY', 2.14, 50)).toMatchObject({ status: 'UNMATCHED', matchedStake: 20 })
    expect(await execution()).toMatchObject({ remainingStake: 30, fills: [{ odds: 2.12, stake: 5 }, { odds: 2.14, stake: 15 }] })
  })
  it('order of another game, or state unknown → REJECTED, no order', async () => {
    expect(await place('BACK', 2.08, 25, '1')).toMatchObject({ success: false, status: 'REJECTED', error: expect.stringContaining('identity mismatch') })
    h.event = event({ status: undefined })
    expect(await place('BACK', 2.08, 25)).toMatchObject({ success: false, status: 'REJECTED' })
    expect(await execution()).toBeUndefined()
    expect(h.session).not.toHaveBeenCalled()
  })
})

describe('T-D05-FU-04 — Betional: delay and smallest stake', () => {
  it('the published delay counts unless the kick-off is still to come', async () => {
    h.event = event({ inPlayDelayMs: 5000 })
    expect(await read()).toMatchObject({ inPlay: true, orderDelayMs: 5000, minStake: 1 })
    const at = (kickoffAt: string) => { h.games = [{ id: GAME, betionalEventId: 'rezc', kickoffAt }] }
    at('2020-01-01T00:00:00Z')
    expect(await read()).toMatchObject({ inPlay: true, orderDelayMs: 5000 })
    at('2099-01-01T00:00:00Z')
    const early = await read()
    expect(early.inPlay).toBe(false)
    expect(early).not.toHaveProperty('orderDelayMs')
    h.live = [{ id: GAME }]
    expect(await read()).toMatchObject({ inPlay: true, orderDelayMs: 5000 })
    h.live = []
    for (const unclear of ['2099-01-01T00:00:00', '2099-01-01', 'soon']) {
      at(unclear)
      expect(await read(), unclear).toMatchObject({ inPlay: true, orderDelayMs: 5000 })
    }
    at('2099-01-01T00:00:00+02:00')
    expect((await read()).inPlay).toBe(false)
  })
  it('a delay that is not a number is not "no delay"', async () => {
    h.event = event({ inPlayDelayMs: '5000' })
    expect((await read()).orderDelayMs).toBeNaN()
  })
  it('the time of the prices is the one before the request', async () => {
    const asked = slowAnswers(700)
    expect(Date.parse((await read()).capturedAt!)).toBe(asked)
  })
})
