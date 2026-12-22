// RC-C03 in-process check on the COMPILED main bundle (same technique as rc-c02-inprocess.cjs): the real compiled
// storage, settlement, recovery and resolution services work on the same rows at the same time. With the bundle of an earlier
// version as second argument, that version creates the database, the new one upgrades it and the earlier one opens it again.
// Temporary databases only: never the database of the user. No network, no account.
// Evidence level 1 on the artifact (the bookmaker is a stub), not SIM.
// Usage: node rc-c03-inprocess.cjs <out/main/index.js> [<out/main/index.js of an earlier version> [<file to keep a copy of the earlier database>]]
// (or, on an installed package: ELECTRON_RUN_AS_NODE=1 <openbot binary> rc-c03-inprocess.cjs <app.asar>/out/main/index.js ...)
'use strict'
const fs = require('fs'), os = require('os'), path = require('path'), Module = require('module')
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'c03-'))
globalThis.fetch = async () => { throw new Error('network blocked by the harness') }

const deep = () => new Proxy(function () {}, {
  get: (_t, p) => (p === 'then' ? undefined : p === Symbol.toPrimitive ? () => '' : deep()), apply: () => deep(), construct: () => deep()
})
const app = new Proxy({}, { get: (_t, p) => p === 'whenReady' ? () => new Promise(() => {}) : p === 'getPath' ? () => path.join(root, 'ud') : p === 'requestSingleInstanceLock' ? () => true : p === 'getVersion' ? () => '0.0.0' : deep() })
const electronStub = new Proxy({}, { get: (_t, p) => (p === 'app' ? app : deep()) })
function load(file) {
  const bundle = path.resolve(file), req = Module.createRequire(bundle), m = { exports: {} }
  const names = ['StorageManager', 'ExecutionEngine', 'realGate', 'killSwitch', 'SettlementService', 'orderAudit', 'OrderResolutionService', 'classifyBetfairOrder', 'betfairApiExecutor', 'betfairBrowser']
  new Function('require', 'module', 'exports', '__dirname', '__filename', fs.readFileSync(bundle, 'utf8') +
    `\n;module.exports.__c03 = { ${names.map((n) => `${n}: typeof ${n} === "undefined" ? undefined : ${n}`).join(', ')} };\n`)(
    (id) => (id === 'electron' ? electronStub : req(id)), m, m.exports, path.dirname(bundle), bundle)
  return Object.assign(m.exports.__c03, { req })
}

let passed = 0, failed = 0
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : ` — ${detail}`}`) }
const attempt = async (name, run) => { try { await run() } catch (error) { check(name, false, error.stack) } }
const bet = (id, extra = {}) => ({
  id, strategyId: 's', strategyName: 'S', eventId: 'e', eventName: 'A v B', marketId: 'm', marketName: 'MO', selectionId: 'x', selectionName: 'A', side: 'BACK',
  odds: 2, stake: 10, status: 'UNKNOWN', mode: 'REAL', placedAt: '2026-12-01T10:00:00.000Z', clientReference: `ref-${id}`, ...extra
})
const dbFile = (dir) => path.join(dir, 'openbot.db')
async function open(version, dir) {
  const storage = new version.StorageManager()
  storage.setBookmaker('betfair')
  const status = await storage.initialize(dir)
  if (!status.initialized) throw new Error(status.error)
  return storage
}

;(async () => {
  const current = load(process.argv[2])
  const SQL = await current.req('sql.js')()
  /** Opens a copy in memory, so the checks never write to the file. */
  const inspect = (dir, run) => {
    const db = new SQL.Database(fs.readFileSync(dbFile(dir)))
    const rows = (sql) => (db.exec(sql)[0] || { values: [] }).values
    try { return run(rows, db) } finally { db.close() }
  }
  const exposure = (storage) => storage.getOpenExposure('REAL')
  const find = async (storage, id) => (await storage.getBets()).find((item) => item.id === id)
  const pause = (ms) => new Promise((done) => setTimeout(done, ms))
  const settlement = new current.SettlementService()
  let answer = null
  current.betfairApiExecutor.resolveBetOrder = async () => (answer ? current.classifyBetfairOrder(answer) : null)
  current.betfairBrowser.isConnected = () => true
  current.betfairBrowser.getWebContents = () => null
  const recent = (id, extra = {}) => bet(id, { placedAt: new Date().toISOString(), ...extra })
  const history = (dir, id) => inspect(dir, (rows) => rows(`SELECT to_status FROM order_events WHERE bet_id = '${id}' AND event_type IN ('BASELINE', 'STATUS') ORDER BY id`).map((row) => row[0]).join(' '))

  const ROUNDS = 1000
  await attempt(`settlement and recovery at the same time, ${ROUNDS} rounds`, async () => {
    const count = { 'UNKNOWN SETTLED': 0, 'UNKNOWN ACCEPTED SETTLED': 0, other: 0 }
    let wrong = 0, slowest = 0, storage, dir
    const started = Date.now()
    answer = { betId: '1', orderStatus: 'SETTLED', sizeMatched: 10, averagePriceMatched: 2, settledProfit: 10 }
    for (let n = 0; n < ROUNDS; n++) {
      if (n % 50 === 0) { if (storage) await storage.close(); dir = path.join(root, `rounds-${n}`); fs.mkdirSync(dir); storage = await open(current, dir) }
      const id = `b${n}`
      await storage.saveBet(recent(id, { externalBetId: '1' }))
      const settle = async () => { if (n % 4 === 1) await pause(8); await settlement.settleOpenBets(storage, []) }
      const recover = async () => { if (n % 4 === 3) await pause(8); await storage.withOrderExecutionLock(() => storage.applyReconciliationResult(id, 'REAL', 'ACCEPTED', '1', 10, 2, 'acct', 0)) }
      const from = Date.now()
      await Promise.all([settle(), recover()])
      slowest = Math.max(slowest, Date.now() - from)
      await settlement.settleOpenBets(storage, [])
      const row = await find(storage, id), steps = history(dir, id)
      if (steps in count) count[steps]++; else count.other++
      if (row.status !== 'SETTLED' || row.result !== 10 || row.matchedStake !== 10) wrong++
    }
    await storage.close()
    console.log(`rounds: ${JSON.stringify(count)}; slowest pair ${slowest} ms; total ${Date.now() - started} ms`)
    check(`${ROUNDS} rounds: every state once, in one of the two orders`, count.other === 0 && count['UNKNOWN SETTLED'] > 0 && count['UNKNOWN ACCEPTED SETTLED'] > 0, JSON.stringify(count))
    check(`${ROUNDS} rounds: always the same end, no change lost`, wrong === 0, String(wrong))
  })

  await attempt('lock', async () => {
    const dir = path.join(root, 'lock'); fs.mkdirSync(dir)
    const storage = await open(current, dir)
    await storage.setLiveEnabled(true)
    current.realGate.setMode('REAL', true)
    await storage.saveBet(recent('b1', { status: 'ACCEPTED', externalBetId: '1' }))
    let free
    await new Promise((taken) => { void storage.withOrderExecutionLock(() => new Promise((done) => { free = done; taken() })) })
    let sentAfter = -1
    const started = Date.now()
    const cancelling = current.orderAudit.forOrder('b1', 'EXECUTION', storage, () => current.orderAudit.cancel('test', async () => { sentAfter = Date.now() - started; return { ok: true } }))
    const settling = settlement.settleOpenBets(storage, [])
    await pause(1500)
    check('cancellation sent while the lock is busy', sentAfter >= 0 && sentAfter < 1200, String(sentAfter))
    check('settlement not applied while the lock is busy', (await find(storage, 'b1')).status === 'ACCEPTED')
    free()
    await Promise.all([cancelling, settling])
    check('settlement applied after it', (await find(storage, 'b1')).status === 'SETTLED')
    const seen = (await storage.getOrderEvents('b1')).filter((event) => event.type.startsWith('PROVIDER'))
    check('request and outcome of the cancellation in order', seen.map((event) => event.outcome).join() === 'CANCEL,CANCEL_CONFIRMED' && /sentAt/.test(seen[1].payload), JSON.stringify(seen))

    // The other application saved an order after this one last read the file.
    const stale = fs.readFileSync(dbFile(dir))
    await storage.saveBet(recent('b2', { status: 'ACCEPTED', externalBetId: '2', selectionId: 'y' }))
    const newer = fs.readFileSync(dbFile(dir))
    fs.writeFileSync(dbFile(dir), stale)
    await storage.withOrderExecutionLock(async () => undefined)
    fs.writeFileSync(dbFile(dir), newer)
    await current.orderAudit.forOrder('b1', 'EXECUTION', storage, () => current.orderAudit.cancel('test', async () => ({ ok: false, error: 'late' })))
    check('an order stored by another process survives a cancellation', inspect(dir, (rows) => rows('SELECT count(*) FROM bets')[0][0]) === 2)

    answer = { betId: '2', orderStatus: 'LAPSED' }
    await settlement.refreshUnmatchedBets(storage)
    check('closed without saying how much was matched: unchanged', (await find(storage, 'b2')).status === 'ACCEPTED' && (await exposure(storage)) === 10)
    answer = { betId: '2', orderStatus: 'LAPSED', sizeMatched: 0 }
    await settlement.refreshUnmatchedBets(storage)
    check('closed for zero: out of the exposure', (await find(storage, 'b2')).status === 'LAPSED' && (await exposure(storage)) === 0)
    await storage.setLiveEnabled(false)
    await storage.close()
    inspect(dir, (rows) => check('integrity', rows('PRAGMA integrity_check')[0][0] === 'ok'))
  })

  if (process.argv[3]) await attempt('upgrade and return to the earlier version', async () => {
    const earlier = load(process.argv[3])
    const dir = path.join(root, 'upgrade'); fs.mkdirSync(dir)
    let storage = await open(earlier, dir)
    await storage.saveBet(bet('old-1', { status: 'ACCEPTED', externalBetId: '1' }))
    await storage.saveBet(bet('old-2', { status: 'SETTLED', result: 4, externalBetId: '2' }))
    await storage.saveBet(bet('old-3', { status: 'ACCEPTED', mode: 'SIMULATION', externalBetId: '3' }))
    await storage.close()
    const original = fs.readFileSync(dbFile(dir))
    if (process.argv[4]) fs.writeFileSync(process.argv[4], original)
    console.log(`earlier version: last migration ${inspect(dir, (rows) => rows('SELECT max(id) FROM migrations')[0][0])}`)

    storage = await open(current, dir)
    answer = null
    const operator = new current.OrderResolutionService({ storage, mode: () => 'REAL', source: () => null })
    const listed = operator.list()
    check('upgrade: an old open REAL order is shown to the operator, the others are not', listed.map((item) => `${item.bet.id} ${item.kind}`).join() === 'old-1 OVERDUE', JSON.stringify(listed))
    await settlement.settleOpenBets(storage, [])
    check('upgrade: nothing decided by itself, still in the exposure', (await find(storage, 'old-1')).status === 'ACCEPTED' && (await exposure(storage)) === 10)
    const request = { betId: 'old-1', reason: 'conferido em Minhas apostas' }
    check('a decision that says nothing about its end is refused', (await operator.prepare({ ...request, decision: 'ACCEPTED' })).ok === false)
    const first = await operator.prepare({ ...request, decision: 'SETTLED', result: -10 })
    const done = await operator.confirm(first.token)
    check('the operator says how it ended', done.ok && (await find(storage, 'old-1')).result === -10 && (await exposure(storage)) === 0, JSON.stringify([first, done]))
    await storage.close()
    const backups = fs.readdirSync(dir).filter((name) => name.endsWith('.bak')).sort()
    // From the version just before this one there is no new migration, hence no backup.
    const migrated = inspect(dir, (rows) => rows('SELECT max(id) FROM migrations')[0][0]) !== new SQL.Database(original).exec('SELECT max(id) FROM migrations')[0].values[0][0]
    check('upgrade: the first backup is the original file', migrated ? fs.readFileSync(path.join(dir, backups[0])).equals(original) : backups.length === 0, backups.join())

    storage = await open(earlier, dir)
    const seen = await storage.getBets()
    await storage.saveBet(bet('old-4', { status: 'ACCEPTED', externalBetId: '4' }))
    await storage.close()
    check('earlier version on the upgraded database: starts and reads every order', seen.map((b) => `${b.id}${b.status}`).sort().join() === 'old-1SETTLED,old-2SETTLED,old-3ACCEPTED')
    storage = await open(current, dir)
    check('order written by the earlier version: listed, in the exposure', new current.OrderResolutionService({ storage, mode: () => 'REAL', source: () => null }).list().some((item) => item.bet.id === 'old-4' && item.kind === 'OVERDUE') && (await exposure(storage)) === 10)
    await storage.close()
    inspect(dir, (rows) => {
      check('no order lost', rows('SELECT count(*) FROM bets')[0][0] === 4)
      check('integrity after the return', rows('PRAGMA integrity_check')[0][0] === 'ok')
    })
  })
  fs.rmSync(root, { recursive: true, force: true })
  console.log(`IN-PROCESS TOTAL PASS=${passed} FAIL=${failed}`)
  process.exit(failed ? 1 : 0)
})().catch((error) => { console.error(error); process.exit(1) })
