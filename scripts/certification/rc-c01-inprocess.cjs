// RC-C01 in-process check on the COMPILED main bundle (same technique as rc-g02-inprocess.cjs): the real
// compiled storage and execution engine write the append-only history. With the bundle of an earlier version as second
// argument, that version creates the database, the new one upgrades it and the earlier one opens it again.
// Temporary databases only: never the database of the user. No network, no account.
// Evidence level 1 on the artifact (the provider is a stub), not SIM.
// Usage: node rc-c01-inprocess.cjs <out/main/index.js> [<out/main/index.js of an earlier version> [<file to keep a copy of the earlier database>]]
// (or, on an installed package: ELECTRON_RUN_AS_NODE=1 <openbot binary> rc-c01-inprocess.cjs <app.asar>/out/main/index.js ...)
'use strict'
const fs = require('fs'), os = require('os'), path = require('path'), Module = require('module')
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'c01-'))
globalThis.fetch = async () => { throw new Error('network blocked by the harness') }

const deep = () => new Proxy(function () {}, {
  get: (_t, p) => (p === 'then' ? undefined : p === Symbol.toPrimitive ? () => '' : deep()), apply: () => deep(), construct: () => deep()
})
const app = new Proxy({}, { get: (_t, p) => p === 'whenReady' ? () => new Promise(() => {}) : p === 'getPath' ? () => path.join(root, 'ud') : p === 'requestSingleInstanceLock' ? () => true : p === 'getVersion' ? () => '0.0.0' : deep() })
const electronStub = new Proxy({}, { get: (_t, p) => (p === 'app' ? app : deep()) })
function load(file) {
  const bundle = path.resolve(file), req = Module.createRequire(bundle), m = { exports: {} }
  const names = ['StorageManager', 'ExecutionEngine', 'realGate', 'killSwitch']
  new Function('require', 'module', 'exports', '__dirname', '__filename', fs.readFileSync(bundle, 'utf8') +
    `\n;module.exports.__c01 = { ${names.map((n) => `${n}: typeof ${n} === "undefined" ? undefined : ${n}`).join(', ')} };\n`)(
    (id) => (id === 'electron' ? electronStub : req(id)), m, m.exports, path.dirname(bundle), bundle)
  return Object.assign(m.exports.__c01, { req })
}

let passed = 0, failed = 0
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : ` — ${detail}`}`) }
const attempt = async (name, run) => { try { await run() } catch (error) { check(name, false, error.stack) } }
const bet = (id, extra = {}) => ({
  id, strategyId: 's', strategyName: 'S', eventId: 'e', eventName: 'A v B', marketId: 'm', marketName: 'MO', selectionId: 'x', selectionName: 'A', side: 'BACK',
  odds: 2, stake: 10, status: 'PENDING', mode: 'SIMULATION', placedAt: '2026-12-22T10:00:00.000Z', clientReference: `ref-${id}`, ...extra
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
  const refused = (db, sql) => { try { db.exec(sql); return false } catch (error) { return /append-only|cannot be/.test(error.message) } }

  await attempt('new database', async () => {
    const dir = path.join(root, 'new'); fs.mkdirSync(dir)
    const storage = await open(current, dir)
    await storage.setLiveEnabled(true)
    current.realGate.setMode('REAL', true)
    const engine = new current.ExecutionEngine()
    engine.setMode('REAL')
    let sent = 0
    const answers = [
      async () => ({ success: true, status: 'ACCEPTED', betId: 'ext-1', matchedOdds: 2 }),
      async () => { throw new Error('refused, Authorization: Bearer c01-example-value-000111') }
    ]
    const provider = { accountKey: 'acc-1', createClientReference: () => `ref-${sent}`, placeBet: async () => answers[sent++]() }
    const signal = (n) => ({ strategyId: `s${n}`, strategyName: 'S', gameId: `e${n}`, eventId: `e${n}`, marketId: `m${n}`, marketName: 'MO', selectionId: 'home', selectionName: 'Home',
      side: 'BACK', odds: 2, orderOdds: 2, stake: 5, timestamp: new Date().toISOString(), reason: 'RC-C01' })
    await engine.execute(signal(1), provider, storage, 'A v B', 'MO')
    await engine.execute(signal(2), provider, storage, 'C v D', 'MO')
    await storage.setLiveEnabled(false)
    await storage.close()
    inspect(dir, (rows, db) => {
      const history = (status) => rows(`SELECT event_type, from_status, to_status, outcome FROM order_events WHERE bet_id = (SELECT id FROM bets WHERE status = '${status}') ORDER BY id`).map((r) => r.map((v) => v ?? '').join(':')).join(' ')
      check('two orders sent to the stub provider', sent === 2, String(sent))
      check('accepted order: complete history', history('ACCEPTED') === 'STATUS::PENDING: PROVIDER_REQUEST:PENDING:PENDING:PLACE PROVIDER_RESULT:PENDING:PENDING:ACCEPTED STATUS:PENDING:ACCEPTED:', history('ACCEPTED'))
      check('lost answer: complete history up to UNKNOWN', history('UNKNOWN') === 'STATUS::PENDING: PROVIDER_REQUEST:PENDING:PENDING:PLACE PROVIDER_RESULT:PENDING:PENDING:EXCEPTION STATUS:PENDING:UNKNOWN:', history('UNKNOWN'))
      check('account of the order recorded', rows("SELECT count(*) FROM order_events WHERE bet_id IS NOT NULL AND account_key IS NOT 'acc-1'")[0][0] === 0)
      check('LIVE changes recorded', rows("SELECT group_concat(to_status) FROM order_events WHERE event_type = 'LIVE'")[0][0] === 'ON,OFF')
      check('no credential in the database', !fs.readFileSync(dbFile(dir)).includes('c01-example-value'))
      for (const sql of ["UPDATE order_events SET to_status = 'x'", 'DELETE FROM order_events', "INSERT OR REPLACE INTO order_events (id, event_type, source) VALUES (1, 'STATUS', 'x')",
        "UPDATE order_event_payloads SET payload_sanitized = 'x'", 'DELETE FROM order_event_payloads']) check(`refused: ${sql.split(' ').slice(0, 5).join(' ')}`, refused(db, sql))
      check('integrity', rows('PRAGMA integrity_check')[0][0] === 'ok')
    })
  })

  if (process.argv[3]) await attempt('upgrade and return to the earlier version', async () => {
    const earlier = load(process.argv[3])
    const dir = path.join(root, 'upgrade'); fs.mkdirSync(dir)
    let storage = await open(earlier, dir)
    await storage.saveBet(bet('old-1', { status: 'SETTLED', result: 4 }))
    await storage.saveBet(bet('old-2', { status: 'ACCEPTED' }))
    await storage.close()
    const original = fs.readFileSync(dbFile(dir))
    if (process.argv[4]) fs.writeFileSync(process.argv[4], original)
    inspect(dir, (rows) => {
      console.log(`earlier version: last migration ${rows('SELECT max(id) FROM migrations')[0][0]}`)
      check('the earlier version has no history', rows("SELECT count(*) FROM sqlite_master WHERE name = 'order_events'")[0][0] === 0)
    })

    storage = await open(current, dir)
    await storage.close()
    const backups = fs.readdirSync(dir).filter((name) => name.endsWith('.bak')).sort()
    check('upgrade: the first backup is the original file', backups.length > 0 && fs.readFileSync(path.join(dir, backups[0])).equals(original), backups.join())
    inspect(dir, (rows) => {
      check('upgrade: one BASELINE for each order', rows("SELECT group_concat(event_type || ':' || bet_id || ':' || to_status) FROM (SELECT * FROM order_events ORDER BY bet_id)")[0][0] === 'BASELINE:old-1:SETTLED,BASELINE:old-2:ACCEPTED')
      check('upgrade: orders unchanged', JSON.stringify(rows('SELECT id, status, stake, result FROM bets ORDER BY id')) === '[["old-1","SETTLED",10,4],["old-2","ACCEPTED",10,null]]')
      check('upgrade: integrity', rows('PRAGMA integrity_check')[0][0] === 'ok')
    })

    storage = await open(earlier, dir)
    const seen = await storage.getBets()
    await storage.updateBetStatus('old-2', 'SETTLED', -10)
    await storage.saveBet(bet('old-3'))
    await storage.close()
    check('earlier version on the upgraded database: starts and reads every order', seen.map((b) => b.id).sort().join() === 'old-1,old-2')
    storage = await open(current, dir)
    await storage.close()
    inspect(dir, (rows) => {
      check('orders written by the earlier version have their events', rows("SELECT group_concat(bet_id || ':' || ifnull(from_status, '') || ':' || to_status) FROM (SELECT * FROM order_events WHERE event_type = 'STATUS' ORDER BY id)")[0][0] === 'old-2:ACCEPTED:SETTLED,old-3::PENDING')
      check('no order lost', rows('SELECT count(*) FROM bets')[0][0] === 3)
      check('integrity after the return', rows('PRAGMA integrity_check')[0][0] === 'ok')
    })
  })
  fs.rmSync(root, { recursive: true, force: true })
  console.log(`IN-PROCESS TOTAL PASS=${passed} FAIL=${failed}`)
  process.exit(failed ? 1 : 0)
})().catch((error) => { console.error(error); process.exit(1) })
