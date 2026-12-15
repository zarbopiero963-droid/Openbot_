import type { BettingProvider, Signal } from '@bolt-types/index'
import { StorageManager } from '@storage/index'
import { ExecutionEngine } from '../../src/execution/ExecutionEngine'

const dataDirectory = process.argv[process.argv.length - 1]
if (!dataDirectory) throw new Error('Expected the shared OpenBot data directory')

const signal: Signal = {
  strategyId: 'cross-process-strategy', strategyName: 'Cross-process SIM', gameId: 'cross-process-event',
  eventId: 'cross-process-event', marketId: 'cross-process-market', marketName: 'Match Odds',
  selectionId: 'home', selectionName: 'Home', side: 'BACK', odds: 2, orderOdds: 2, stake: 5,
  timestamp: '2026-12-15T10:00:00.000Z', reason: 'Cross-process idempotency test'
}

const storage = new StorageManager()
storage.setBookmaker('betfair')
const initialized = await storage.initialize(dataDirectory)
if (!initialized.initialized) throw new Error(initialized.error ?? 'Storage initialization failed')

const engine = new ExecutionEngine()
engine.setMode('SIMULATION')
const exchangeProvider = { placeBet: async () => { throw new Error('Exchange provider must never be called in SIM') } } as unknown as BettingProvider
const result = await engine.execute(signal, exchangeProvider, storage, 'Home v Away', 'Match Odds')
const bets = await storage.getBets({ mode: 'SIMULATION' })
await storage.close()
process.stdout.write(JSON.stringify({ result, bets: bets.map((bet) => ({ id: bet.id, status: bet.status, clientReference: bet.clientReference, externalBetId: bet.externalBetId })) }) + '\\n')
