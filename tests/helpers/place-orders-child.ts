import { StorageManager } from '@storage/index'

// Another application on the same database: stores `count` new orders, each under the order lock like the engine (T-C03-FU-01).
const [dir, count] = process.argv.slice(-2)
const storage = new StorageManager()
storage.setBookmaker('betdex')
const status = await storage.initialize(dir)
if (!status.initialized) throw new Error(status.error)
process.stdout.write('READY\n')
for (let n = 0; n < Number(count); n++) {
  await storage.withOrderExecutionLock(async () => storage.saveBet({
    id: `child-${n}`, strategyId: 's', strategyName: 'S', eventId: 'e', eventName: 'A x B', marketId: 'm', marketName: 'M', selectionId: `c${n}`, selectionName: 'A',
    side: 'BACK', odds: 2, stake: 1, status: 'PENDING', mode: 'REAL', placedAt: new Date().toISOString(), clientReference: `child-ref-${n}`
  }))
  // The lock does not serve its waiters in turn: leave room for the other process.
  await new Promise((done) => setTimeout(done, 40))
}
process.exit(0)
