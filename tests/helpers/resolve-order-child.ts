import { OrderResolutionService } from '../../src/execution/OrderResolutionService'
import { StorageManager } from '@storage/index'

// Prepares one resolution, then waits for the parent before confirming it: two of these race on the same row (T-R02-07).
const [dir, betId, decision] = process.argv.slice(-3)
const storage = new StorageManager()
storage.setBookmaker('betfair')
const status = await storage.initialize(dir)
if (!status.initialized) throw new Error(status.error)
const service = new OrderResolutionService({ storage, mode: () => 'REAL', source: () => null })
const proposal = await service.prepare({ betId, decision: decision as 'NOT_PLACED', reason: `verificado por ${decision}` })
if (!proposal.ok) throw new Error(proposal.error)
process.stdout.write('READY\n')
await new Promise((go) => process.stdin.once('data', go))
process.stdout.write(`RESULT ${JSON.stringify(await service.confirm(proposal.token))}\n`)
await storage.close()
process.exit(0)
