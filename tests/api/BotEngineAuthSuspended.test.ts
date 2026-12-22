import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppSettings, PlaceBetResult, Signal } from '@bolt-types/index'

// RC-A01 (scheda §26): the real BotEngine places nothing while the Futodds verification is suspended.
const h = vi.hoisted(() => ({
  mode: 'SIMULATION',
  signals: [] as Signal[],
  results: [] as PlaceBetResult[],
  session: { authorized: true } as { authorized: boolean; suspended?: boolean },
  execute: null as unknown as ReturnType<typeof import('vitest').vi.fn>
}))

vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))
vi.mock('@auth/index', () => ({ authManager: { isAuthorized: () => h.session.authorized, getSession: () => h.session } }))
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
    executionEngine: { execute: h.execute, getMode: () => h.mode },
    riskManager: new RiskManager(),
    settlementService: { settleOpenBets: async () => 0 }
  }
})

import { logger } from '@logging/index'
import { BotEngine } from '../../src/api/BotEngine'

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
  h.session = { authorized: true }
  h.mode = 'SIMULATION'
  h.execute.mockClear()
})

describe('RC-A01 — BotEngine', () => {
  it('counter-proof: authorized → every signal is executed', async () => {
    await runCycle()
    expect(h.execute).toHaveBeenCalledTimes(3)
  })

  it('suspended before the cycle → 0 orders, the bot stays on and resumes', async () => {
    h.session = { authorized: false, suspended: true }
    const bot = await runCycle()
    expect(h.execute).not.toHaveBeenCalled()
    // Skipped as a whole: no request to the bookmaker either.
    expect(logger.warning).toHaveBeenCalledWith('Ciclo ignorado — verificação Futodds suspensa', 'BotEngine')
    expect(bot.isRunning()).toBe(true)
    h.session = { authorized: true }
    await bot.runCycle([])
    expect(h.execute).toHaveBeenCalledTimes(3)
  })

  it.each([[{ authorized: false, suspended: true }, 'suspensa'], [{ authorized: false }, 'inválida']] as const)('lost during the cycle (%o) → the next signals are not executed, the engine is told why', async (session, reason) => {
    h.execute.mockImplementationOnce(async (...args: unknown[]) => {
      const notAuthorized = args[6] as () => string | null
      expect(notAuthorized()).toBeNull()
      h.session = session
      expect(notAuthorized()).toContain(reason)
      return { success: true, status: 'ACCEPTED' } as PlaceBetResult
    })
    await runCycle()
    expect(h.execute).toHaveBeenCalledTimes(1)
  })
})

describe('RC-D05 — a row of paper orders, each with a delay', () => {
  it('bot stopped during an order → the next signals are not executed', async () => {
    const engine = new BotEngine() as unknown as { running: boolean; settings: AppSettings; stop(): void; runCycle(games: unknown[]): Promise<void> }
    engine.running = true
    engine.settings = settings
    h.execute.mockImplementationOnce(async () => { engine.stop(); return { success: true, status: 'ACCEPTED' } })
    await engine.runCycle([])
    expect(h.execute).toHaveBeenCalledTimes(1)
  })
  it.each([[30_000, 3], [30_001, 1]])('%d ms after the evaluation: %d order(s), the rest at the next cycle', async (ms, orders) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      h.execute.mockImplementationOnce(async () => { vi.setSystemTime(Date.now() + ms); return { success: true, status: 'ACCEPTED' } })
      const bot = await runCycle()
      expect(h.execute).toHaveBeenCalledTimes(orders)
      expect(bot.isRunning()).toBe(true)
      await bot.runCycle([])
      expect(h.execute).toHaveBeenCalledTimes(orders + 3)
    } finally {
      vi.useRealTimers()
    }
  })
  it.each([['stopped', false], ['stopped and started again', true]])('bot %s while the order waits for its turn → the engine is told not to send it', async (_name, again) => {
    const engine = new BotEngine() as unknown as { running: boolean; settings: AppSettings; stop(): void; runCycle(games: unknown[]): Promise<void> }
    engine.running = true
    engine.settings = settings
    h.execute.mockImplementationOnce(async (...args: unknown[]) => {
      const mayNotSend = args[6] as () => string | null
      expect(mayNotSend()).toBeNull()
      engine.stop()
      engine.running = again
      expect(mayNotSend()).toBe('bot parado')
      return { success: false, status: 'REJECTED' }
    })
    await engine.runCycle([])
    expect(h.execute).toHaveBeenCalledTimes(1)
  })
  it.each([['SIMULATION', ['home', 'away', 'draw', 'home', 'away']], ['REAL', ['home', 'away', 'draw']]] as const)('%s: every signal has its turn, although each order takes longer than the limit', async (mode, expected) => {
    h.mode = mode
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      h.execute.mockImplementation(async () => { vi.setSystemTime(Date.now() + 30_001); return { success: false, status: 'REJECTED' } })
      const bot = await runCycle()
      while (h.execute.mock.calls.length < expected.length) await bot.runCycle([])
      expect(h.execute.mock.calls.map(([item]) => (item as Signal).selectionId)).toEqual(expected)
    } finally {
      h.execute.mockImplementation(async () => h.results.shift() ?? { success: true, status: 'ACCEPTED' })
      vi.useRealTimers()
    }
  })
})
