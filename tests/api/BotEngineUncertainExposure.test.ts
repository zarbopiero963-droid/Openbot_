import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppSettings, PlaceBetResult, Signal } from '@bolt-types/index'

// RC-G01 M-1: an uncertain placement (PENDING/UNKNOWN) may have been accepted by the provider, so
// it must count toward this cycle's exposure and open-bet limits before the next signal is checked.
const h = vi.hoisted(() => ({
  signals: [] as Signal[],
  results: [] as PlaceBetResult[],
  exposure: { REAL: 0, SIMULATION: 0, any: 1_000_000 } as Record<string, number>,
  execute: null as unknown as ReturnType<typeof import('vitest').vi.fn>
}))

vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))
vi.mock('@auth/index', () => ({ authManager: { isAuthorized: () => true } }))
vi.mock('../../src/api/activeProvider', () => ({
  getActiveBookmaker: () => 'betfair',
  getActiveProvider: () => ({ clearMarketCache: vi.fn(), getBalance: async () => 10_000, resolveMarketSelection: vi.fn() })
}))
vi.mock('@futodds/index', () => ({ futoddsClient: { getCachedUpcomingGames: () => [] } }))
vi.mock('@strategies/index', () => ({
  strategyEngine: { syncEntriesFromStats: vi.fn(), generateSignals: async () => h.signals, loadStrategies: vi.fn() }
}))
vi.mock('@tips/index', () => ({ tipsService: { disableTipsAlreadyUsedInBets: vi.fn(), disableTipAfterBet: vi.fn() } }))
vi.mock('@storage/index', () => ({
  storageManager: {
    upsertGames: vi.fn(), getTips: async () => [], getStrategyEntryStats: async () => [],
    getOpenExposure: async (mode?: string) => h.exposure[mode ?? 'any'], getBetsTodayCount: async () => 0,
    getBetsCountByScope: async () => 0, getOpenBetsCount: async () => 0
  }
}))
vi.mock('@execution/index', async () => {
  const { RiskManager } = await import('../../src/execution/RiskManager')
  h.execute = vi.fn(async () => h.results.shift() ?? { success: true, status: 'ACCEPTED' })
  return {
    executionEngine: { execute: h.execute, getMode: () => 'REAL' },
    riskManager: new RiskManager(),
    settlementService: { settleOpenBets: async () => 0 }
  }
})

import { BotEngine } from '../../src/api/BotEngine'

function signal(id: string, marketId: string): Signal {
  return {
    strategyId: 'g01-s', strategyName: 'G01', gameId: 'g1', eventId: 'e1', marketId, marketName: 'M',
    selectionId: id, selectionName: id, side: 'BACK', odds: 2, orderOdds: 2, stake: 60,
    timestamp: '2026-12-20T10:00:00.000Z', reason: 'test'
  }
}

const settings = {
  maxStake: 500, maxExposure: 100, dailyLimit: 100, maxBetsPerGame: 5, maxSimultaneousBets: 5
} as unknown as AppSettings

async function runCycle() {
  const engine = new BotEngine() as unknown as { running: boolean; settings: AppSettings; runCycle(games: unknown[]): Promise<void> }
  engine.running = true
  engine.settings = settings
  await engine.runCycle([])
}

describe('RC-G01 M-1 — BotEngine counts uncertain placements conservatively within a cycle', () => {
  beforeEach(() => {
    h.signals = [signal('home', 'm1'), signal('away', 'm2')]
    h.execute.mockClear()
    h.exposure.SIMULATION = 0
  })

  it.each(['UNKNOWN', 'PENDING'] as const)('a %s first placement blocks a second signal that would exceed maxExposure', async (status) => {
    h.results = [{ success: false, status }]
    await runCycle()
    expect(h.execute).toHaveBeenCalledTimes(1)
  })

  // T-B03-02 (D-CR-1): getMode() says REAL throughout; only the result tells how the order was placed.
  it.each([['SIMULATION', 2], ['REAL', 1]] as const)('exposure follows placementMode %s, not the current mode', async (placementMode, calls) => {
    h.results = [{ success: true, status: 'PARTIALLY_MATCHED' as never, matchedStake: 1, placementMode }]
    await runCycle()
    expect(h.execute).toHaveBeenCalledTimes(calls)
    expect(h.execute.mock.calls[0][5]).toBe('REAL')
  })

  it('RC-B04: the early filter looks at the exposure of the current mode only', async () => {
    h.exposure.SIMULATION = 1_000_000
    h.results = [{ success: true, status: 'ACCEPTED' }]
    await runCycle()
    expect(h.execute).toHaveBeenCalledTimes(1)
  })

  it('a certain rejection does not consume exposure', async () => {
    h.results = [{ success: false, status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'INVALID_STAKE' } }]
    await runCycle()
    expect(h.execute).toHaveBeenCalledTimes(2)
  })

  it('an accepted placement still consumes exposure (unchanged)', async () => {
    h.results = [{ success: true, status: 'ACCEPTED' }]
    await runCycle()
    expect(h.execute).toHaveBeenCalledTimes(1)
  })
})
