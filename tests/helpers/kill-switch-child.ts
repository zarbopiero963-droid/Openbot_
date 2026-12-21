import { createInterface } from 'readline'
import { StorageManager } from '@storage/index'
import { killSwitch } from '../../src/execution/killSwitch'

/**
 * RC-B02: a second OpenBot process on the same data directory. Opens the storage, prints READY, and on
 * the line ACTIVATE turns the kill switch on. With `crash` it dies right after the activation, before
 * the database copy can be written.
 */
const dataDirectory = process.argv[process.argv.length - 2]
const scenario = process.argv[process.argv.length - 1]
if (!dataDirectory || !['normal', 'crash'].includes(scenario)) throw new Error('Expected data directory and scenario')

const storage = new StorageManager()
storage.setBookmaker('betfair')
const status = await storage.initialize(dataDirectory)
if (!status.initialized) throw new Error(status.error ?? 'storage not initialised')
process.stdout.write('READY\n')

for await (const line of createInterface({ input: process.stdin })) {
  if (line.trim() !== 'ACTIVATE') continue
  if (scenario === 'crash') {
    // The synchronous part only: the process dies before it even asks for the order lock.
    killSwitch.activate('MANUAL', 'attivato dal processo A')
    await new Promise<void>((done) => { process.stdout.write('ACTIVATED\n', () => done()) })
    process.kill(process.pid, 'SIGKILL')
  }
  const persisted = storage.activateKillSwitch('MANUAL', 'attivato dal processo A')
  process.stdout.write('ACTIVATED\n')
  await persisted
  process.stdout.write('PERSISTED\n')
  break
}
await storage.close()
process.exit(0)
