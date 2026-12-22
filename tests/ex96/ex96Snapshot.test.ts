import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BetRecord, BetSide, PlaceBetRequest } from '@bolt-types/index'

/** RC-D04: every published level of 96EX reaches the simulator. The page of the house is replaced: no request leaves the test. */
const h = vi.hoisted(() => ({ message: {} as Record<string, unknown>, reads: 0, writes: 0, age: 0, scripts: [] as string[] }))
vi.mock('../../src/ex96/Ex96Session', () => ({
  EX96_HOST: 'test.invalid',
  ex96Session: {
    isConnected: () => true,
    getStatus: () => ({ status: 'connected', opened: true }),
    requestJson: async (_path: string, init?: { method?: string }) => {
      if (init?.method && init.method !== 'GET') h.writes += 1
      return {
        ok: true,
        status: 200,
        data: {
          marketCatalogues: [{ marketId: '1.7', marketName: 'Other', description: { marketType: 'BOTH_TEAMS_TO_SCORE' }, event: { id: 'g1' }, runners: [{ selectionId: '30', runnerName: 'Yes' }] }, {
            marketId: '1.9', marketName: 'Match Odds', description: { marketType: 'MATCH_ODDS' }, event: { id: 'g1' },
            runners: [{ selectionId: '10', runnerName: 'Home', sortPriority: 1 }, { selectionId: '11', runnerName: 'Away', sortPriority: 2 }]
          }]
        }
      }
    },
    evaluateInExchange: async (script: string) => {
      h.reads += 1
      h.scripts.push(script)
      return { fresh: [{ raw: JSON.stringify(h.message), at: Date.now() - h.age }], missing: [], stale: [], alive: true, open: true }
    }
  }
}))

import { Ex96Provider } from '../../src/ex96/Ex96Provider'
import { StorageBackedSimulationProvider } from '../../src/execution/SimulationOrderAdapter'
import { StorageManager } from '../../src/storage/index'

const level = (index: number, odds: unknown, amount: unknown) => ({ index, odds, amount })
const runner = (over: object = {}) => ({
  id: 10, locked: false,
  bdatb: [level(0, 2.1, 10), level(1, 2.08, 20), level(2, 2.06, 500)],
  bdatl: [level(0, 2.12, 5), level(1, 2.14, 15)],
  ...over
})
const message = (rc: unknown[], over: object = {}) => ({ id: '1.9', marketDefinition: { status: 'OPEN' }, rc, ...over })

let provider: Ex96Provider
beforeEach(async () => {
  h.message = message([runner()])
  h.writes = 0
  h.age = 0
  h.scripts = []
  provider = new Ex96Provider({ sleep: async () => {} })
  await provider.getMarkets('g1')
})
const home = async () => (await provider.getMarketData('1.9')).selections[0]

describe('T-D04-01 — 96EX: every level, best price first', () => {
  it('both sides, whatever the order of the answer; a runner without prices has no offers', async () => {
    h.message = message([runner({ bdatb: [level(2, 2.06, 500), level(0, 2.1, 10), level(1, '2.08', '20')], bdatl: [level(1, 2.14, 15), level(0, 2.12, 5)] })])
    expect(await provider.getMarketData('1.9')).toEqual({
      id: '1.9', eventId: 'g1', name: 'Match Odds', type: 'MATCH_ODDS', status: 'OPEN', minStake: expect.any(Number), capturedAt: expect.any(String),
      selections: [
        { id: '10', name: 'Home', backOffers: [{ odds: 2.1, available: 10 }, { odds: 2.08, available: 20 }, { odds: 2.06, available: 500 }], layOffers: [{ odds: 2.12, available: 5 }, { odds: 2.14, available: 15 }] },
        { id: '11', name: 'Away', backOffers: [], layOffers: [] }
      ]
    })
  })
  it('levels without a price or a size are left out; a repeated price counts once, with the smaller size', async () => {
    h.message = message([runner({ bdatb: [level(0, 2.1, null), level(1, 2.08, 0), level(2, 2.06, 7), level(3, 2.06, 9), level(4, 1, 50), level(5, undefined, 50), null], bdatl: 'x' })])
    expect(await home()).toMatchObject({ backOffers: [{ odds: 2.06, available: 7 }], layOffers: [] })
  })
  it('the signal keeps the best price only', async () => {
    const signal = await provider.resolveMarketSelection('g1', 'MATCH_ODDS', 'Home', 'BACK', { homeTeam: 'Home', awayTeam: 'Away' })
    expect(signal).toMatchObject({ odds: 2.1, selectionId: '10', market: { id: '1.9' } })
    expect((await home()).backOffers?.[0].odds).toBe(signal?.odds)
  })
  it('read again at every call', async () => {
    const before = h.reads
    await home()
    h.message = message([runner({ bdatb: [level(0, 1.5, 3)] })])
    expect((await home()).backOffers).toEqual([{ odds: 1.5, available: 3 }])
    expect(h.reads).toBe(before + 2)
  })
  it('no state in the answer is not "open"; a suspended market stays suspended', async () => {
    h.message = message([runner()], { marketDefinition: undefined })
    expect((await provider.getMarketData('1.9')).status).toBe('UNKNOWN')
    h.message = message([runner()], { marketDefinition: { status: 'SUSPENDED' } })
    expect((await provider.getMarketData('1.9')).status).toBe('SUSPENDED')
  })
  it.each<[string, () => void]>([
    ['runner locked', () => { h.message = message([runner({ locked: true })]) }],
    ['bets not enabled', () => { h.message = message([runner()], { bettingEnabled: false }) }],
    ['the same runner twice', () => { h.message = message([runner(), runner({ hc: 1 })]) }],
    ['prices of another market', () => { h.message = { ...message([runner()]), id: '1.8' } }],
    ['no level', () => { h.message = message([runner({ bdatb: [], bdatl: [] })]) }]
  ])('%s → DATA_UNAVAILABLE', async (_name, arrange) => {
    arrange()
    await expect(provider.getMarketData('1.9')).rejects.toMatchObject({ kind: 'DATA_UNAVAILABLE' })
  })
  it('only one side published is enough', async () => {
    h.message = message([runner({ bdatb: [] })])
    expect((await home()).layOffers).toHaveLength(2)
  })
})

describe('T-D04-02 — 96EX: paper orders on more than one level', () => {
  let dir: string
  let storage: StorageManager
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-d04x-'))
    storage = new StorageManager()
    storage.setBookmaker('ex96')
    expect((await storage.initialize(dir)).initialized).toBe(true)
  })
  afterEach(async () => {
    await storage.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const place = (side: BetSide, odds: number, stake: number) => {
    const same = { eventId: 'g1', marketId: '1.9', selectionId: '10', side, odds, stake, clientReference: 'sim-d04' }
    return new StorageBackedSimulationProvider(storage).placeSimulatedOrder(
      { ...same, orderType: 'LIMIT' } as PlaceBetRequest, { id: 'b1', mode: 'SIMULATION', bookmaker: 'ex96', ...same } as unknown as BetRecord, provider)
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
  it('state unknown → REJECTED, no order', async () => {
    h.message = message([runner()], { marketDefinition: {} })
    expect(await place('BACK', 2.08, 25)).toMatchObject({ success: false, status: 'REJECTED' })
    expect(await execution()).toBeUndefined()
    expect(h.writes).toBe(0)
  })
})

describe('T-D05-02, T-D05-FU-04 — 96EX: time of the prices and state of the game', () => {
  it('the time is the one of the message of the house; prices over 5 s are asked again', async () => {
    h.age = 3000
    const now = Date.now()
    const market = await provider.getMarketData('1.9')
    expect(now - Date.parse(market.capturedAt!)).toBeGreaterThanOrEqual(2900)
    expect(h.scripts.at(-1)).toContain('"maxAgeMs":5000')
  })
  it('in play: said, without a delay the house does not publish; smallest stake of the house', async () => {
    h.message = message([runner()], { marketDefinition: { status: 'OPEN', inPlay: true } })
    const market = await provider.getMarketData('1.9')
    expect(market).toMatchObject({ inPlay: true, minStake: provider.getMinBetSize() })
    expect(market).not.toHaveProperty('orderDelayMs')
  })
})
