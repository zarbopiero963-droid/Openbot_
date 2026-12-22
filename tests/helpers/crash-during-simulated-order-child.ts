import { StorageManager } from '@storage/index'
import { StorageBackedSimulationProvider } from '../../src/execution/SimulationOrderAdapter'
import type { PlaceBetRequest } from '@bolt-types/index'

const dataDirectory = process.argv[process.argv.length - 2]
const scenario = process.argv[process.argv.length - 1]
if (!dataDirectory || !['before-submit', 'after-provider-persist'].includes(scenario)) {
  throw new Error('Expected data directory and crash scenario')
}

const storage = new StorageManager()
storage.setBookmaker('betfair')
const initialized = await storage.initialize(dataDirectory)
if (!initialized.initialized) throw new Error(initialized.error ?? 'Could not open legacy crash-test database')
const pending = await storage.getOrdersAwaitingReconciliation('SIMULATION')
if (pending.length !== 1) throw new Error(`Expected one pending order, got ${pending.length}`)

if (scenario === 'before-submit') {
  process.stdout.write('CRASH_BEFORE_PROVIDER_SUBMIT\n')
  process.exit(72)
}

const bet = pending[0]
if (!bet.clientReference) throw new Error('Pending order has no client reference')
const provider = new StorageBackedSimulationProvider(storage)
const request: PlaceBetRequest = {
  marketId: bet.marketId,
  selectionId: bet.selectionId,
  eventId: bet.eventId,
  side: bet.side,
  odds: bet.odds,
  stake: bet.stake,
  orderType: 'LIMIT',
  strategyId: bet.strategyId,
  clientReference: bet.clientReference
}
const result = await provider.placeSimulatedOrder(request, bet, {
  async getMarketData(marketId: string) {
    return { id: marketId, eventId: bet.eventId, name: bet.marketName, type: 'MATCH_ODDS', status: 'OPEN', capturedAt: new Date().toISOString(),
      selections: [{ id: bet.selectionId, name: bet.selectionName, backOdds: bet.odds, backAvailable: Math.min(bet.stake, 2), layOdds: bet.odds + 0.02, layAvailable: bet.stake }] }
  }
})
process.stdout.write(`CRASH_AFTER_PROVIDER_PERSISTED:${result.betId}\n`)
// Deliberately terminate without updating the local bet row or closing the process normally.
process.exit(73)
