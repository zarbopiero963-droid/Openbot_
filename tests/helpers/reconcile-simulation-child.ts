import { StorageManager } from '@storage/index'
import { OrderReconciliationService } from '../../src/execution/OrderReconciliationService'
import { StorageBackedSimulationProvider } from '../../src/execution/SimulationOrderAdapter'

const dataDirectory = process.argv[process.argv.length - 1]
if (!dataDirectory) throw new Error('Expected the OpenBot data directory as the final argument')

const storage = new StorageManager()
storage.setBookmaker('betfair')
const initialized = await storage.initialize(dataDirectory)
if (!initialized.initialized) throw new Error(initialized.error ?? 'Could not open simulation database')

const provider = new StorageBackedSimulationProvider(storage)
const report = await new OrderReconciliationService().reconcile(
  storage, provider, 'SIMULATION', provider.accountKey
)
await storage.close()
process.stdout.write(`${JSON.stringify(report)}\n`)
