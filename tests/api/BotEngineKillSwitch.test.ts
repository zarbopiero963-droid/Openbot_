import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppSettings, PlaceBetResult, Signal } from '@bolt-types/index'

// RC-B02, T-B02-02: the real BotEngine with the kill switch turned on before and during a cycle.
const h = vi.hoisted(() => ({
  signals: [] as Signal[],
  results: [] as PlaceBetResult[],
  execute: null as unknown as ReturnType<typeof import('vitest').vi.fn>
}))

vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))
vi.mock('@auth/index', () => ({ authManager: { isAuthorized: () => true } }))
vi.mock('../../src/api/activeProvider', () => ({
  getActiveBookmaker: () => 'betfair',
  getActiveProvider: () => ({ clearMarketCache: vi.fn(), getBalance: async () => 10_000, resolveMarketSelection: vi.fn() })
}))
vi.mock('@futodds/index', () => ({ futoddsClient: { getCachedUpcomingGames: () => [], stopPolling: vi.fn() } }))
vi.mock('@strategies/index', () => ({
  strategyEngine: { syncEntriesFromStats: vi.fn(), generateSignals: async () => h.signals, loadStrategies: vi.fn() }
}))
vi.mock('@tips/index', () => ({ tipsService: { disableTipsAlreadyUsedInBets: vi.fn(), disableTipAfterBet: vi.fn() } }))
vi.mock('@storage/index', () => ({
  storageManager: {
    upsertGames: vi.fn(), getTips: async () => [], getStrategyEntryStats: async () => [],
    getOpenExposure: async () => 0, getBetsTodayCount: async () => 0,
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
import { killSwitch } from '../../src/execution/killSwitch'

function signal(id: string, marketId: string): Signal {
  return {
    strategyId: 'g01-s', strategyName: 'G01', gameId: 'g1', eventId: 'e1', marketId, marketName: 'M',
    selectionId: id, selectionName: id, side: 'BACK', odds: 2, orderOdds: 2, stake: 60,
    timestamp: '2026-12-20T10:00:00.000Z', reason: 'test'
  }
}

const settings = {
  maxStake: 500, maxExposure: 10_000, dailyLimit: 100, maxBetsPerGame: 5, maxSimultaneousBets: 5
} as unknown as AppSettings

async function runCycle(): Promise<BotEngine> {
  const engine = new BotEngine() as unknown as { running: boolean; settings: AppSettings; runCycle(games: unknown[]): Promise<void> }
  engine.running = true
  engine.settings = settings
  await engine.runCycle([])
  return engine as unknown as BotEngine
}

beforeEach(() => {
  h.signals = [signal('home', 'm1'), signal('away', 'm2'), signal('draw', 'm3')]
  h.results = []
  h.execute.mockClear()
})

describe('T-B02-02 — BotEngine', () => {
  it('counter-proof: OFF → every signal is executed and the bot keeps running', async () => {
    const bot = await runCycle()
    expect(h.execute).toHaveBeenCalledTimes(3)
    expect(bot.isRunning()).toBe(true)
  })

  it('ON before the cycle → 0 orders, bot stopped', async () => {
    killSwitch.activate('MANUAL', 'x')
    const bot = await runCycle()
    expect(h.execute).not.toHaveBeenCalled()
    expect(bot.isRunning()).toBe(false)
  })

  it('ON with no signal at all → the bot is stopped all the same', async () => {
    h.signals = []
    killSwitch.activate('MANUAL', 'x')
    expect((await runCycle()).isRunning()).toBe(false)
  })

  it('ON during the cycle → no further order, bot stopped', async () => {
    h.execute.mockImplementationOnce(async () => {
      killSwitch.activate('MANUAL', 'x')
      return { success: true, status: 'ACCEPTED' }
    })
    const bot = await runCycle()
    expect(h.execute).toHaveBeenCalledTimes(1)
    expect(bot.isRunning()).toBe(false)
  })
})
