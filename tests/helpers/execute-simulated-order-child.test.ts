import { afterAll, test, vi } from 'vitest'
import type { BettingProvider, Signal } from '@bolt-types/index'

vi.mock('electron', () => ({
  app: { getPath: () => process.env.OPENBOT_CROSS_PROCESS_TEST_DIR ?? '/tmp/openbot-cross-process' },
  BrowserWindow: { getAllWindows: () => [] },
  shell: { openExternal: vi.fn() }
}))
vi.mock('@api/activeProvider', () => ({ getActiveBookmaker: () => 'betfair' }))
vi.mock('@telegram/index', () => ({ telegramNotifier: { notifyBetPlaced: vi.fn() } }))
vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))

import { StorageManager } from '@storage/index'
import { ExecutionEngine } from '../../src/execution/ExecutionEngine'

const dataDirectory = process.env.OPENBOT_CROSS_PROCESS_TEST_DIR
const childTest = test.skipIf(!dataDirectory)
const storage = new StorageManager()
let initialized = false

afterAll(async () => {
  if (initialized) await storage.close()
})

childTest('execute one shared SIM order under the database file lock', async () => {
  storage.setBookmaker('betfair')
  const status = await storage.initialize(dataDirectory!)
  if (!status.initialized) throw new Error(status.error ?? 'Storage initialization failed')
  initialized = true

  const signal: Signal = {
    strategyId: 'cross-process-strategy', strategyName: 'Cross-process SIM', gameId: 'cross-process-event',
    eventId: 'cross-process-event', marketId: 'cross-process-market', marketName: 'Match Odds',
    selectionId: 'home', selectionName: 'Home', side: 'BACK', odds: 2, orderOdds: 2, stake: 5,
    timestamp: '2026-12-15T10:00:00.000Z', reason: 'Cross-process idempotency test'
  }
  // RC-B04: two different orders that only together exceed the limit.
  if (process.env.OPENBOT_CROSS_PROCESS_TEST_MARKET) signal.marketId = process.env.OPENBOT_CROSS_PROCESS_TEST_MARKET
  const engine = new ExecutionEngine()
  engine.setMode('SIMULATION')
  const exchangeProvider = {
    getMarketData: async (marketId: string) => ({
      id: marketId, eventId: signal.eventId, name: 'Match Odds', type: 'MATCH_ODDS', status: 'OPEN', capturedAt: new Date().toISOString(),
      selections: [{ id: signal.selectionId, name: signal.selectionName, backOdds: 2, backAvailable: 5, layOdds: 2.02, layAvailable: 5 }]
    }),
    placeBet: async () => { throw new Error('Exchange provider must never be called in SIM') }
  } as unknown as BettingProvider
  if (process.env.OPENBOT_CROSS_PROCESS_TEST_ACTION === 'reconcile') {
    const report = await engine.reconcileSimulationOrders(storage)
    const bets = await storage.getBets({ mode: 'SIMULATION' })
    console.log('CROSS_PROCESS_RECONCILE_RESULT:' + JSON.stringify({
      report,
      bets: bets.map((bet) => ({ id: bet.id, status: bet.status, clientReference: bet.clientReference, externalBetId: bet.externalBetId }))
    }))
    return
  }

  const result = await engine.execute(signal, exchangeProvider, storage, 'Home v Away', 'Match Odds')
  const bets = await storage.getBets({ mode: 'SIMULATION' })
  console.log('CROSS_PROCESS_RESULT:' + JSON.stringify({
    result: { success: result.success, status: result.status, evidence: result.rejectionEvidence },
    bets: bets.map((bet) => ({ id: bet.id, status: bet.status, clientReference: bet.clientReference, externalBetId: bet.externalBetId }))
  }))
}, 25_000) // RC-N03: waits for the sibling's cross-process lock (start-up and order); below the parent's 30 s child timeout.
