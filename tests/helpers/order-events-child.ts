import { StorageManager } from '@storage/index'

// Changes one order for as long as it lives; the parent kills it at an arbitrary moment (T-C01-02).
const storage = new StorageManager()
storage.setBookmaker('betfair')
const status = await storage.initialize(process.argv[process.argv.length - 1])
if (!status.initialized) throw new Error(status.error)
process.stdout.write('READY\n')
for (let n = 0; ; n++) {
  await storage.updateBetStatus('b1', n % 2 ? 'ACCEPTED' : 'UNMATCHED', undefined, 'ext-1', 2 + (n % 50) / 100)
  await new Promise((done) => setImmediate(done))
}
