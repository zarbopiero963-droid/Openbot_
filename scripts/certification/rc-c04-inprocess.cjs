// RC-C04 in-process check on the COMPILED main bundle (same technique as rc-c03-inprocess.cjs): copies and restore of the
// database, file of the database lost, log on disk with rotation (100 MB written), old credentials removed from a database
// of an earlier version. With the bundle of an earlier version as second argument, that version creates the database, the new
// one upgrades it and the earlier one opens it again. Temporary folders and fake values only. No network, no account.
// Evidence level 1 on the artifact, not SIM.
// Usage: node rc-c04-inprocess.cjs <out/main/index.js> [<out/main/index.js of an earlier version> [<file to keep a copy of the earlier database>]]
// (or, on an installed package: ELECTRON_RUN_AS_NODE=1 <openbot binary> rc-c04-inprocess.cjs <app.asar>/out/main/index.js ...)
'use strict'
const fs = require('fs'), os = require('os'), path = require('path'), Module = require('module')
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'c04-'))
globalThis.fetch = async () => { throw new Error('network blocked by the harness') }

const deep = () => new Proxy(function () {}, {
  get: (_t, p) => (p === 'then' ? undefined : p === Symbol.toPrimitive ? () => '' : deep()), apply: () => deep(), construct: () => deep()
})
const app = new Proxy({}, { get: (_t, p) => p === 'whenReady' ? () => new Promise(() => {}) : p === 'getPath' ? () => path.join(root, 'ud') : p === 'requestSingleInstanceLock' ? () => true : p === 'getVersion' ? () => '0.0.0' : deep() })
const electronStub = new Proxy({}, { get: (_t, p) => (p === 'app' ? app : deep()) })
function load(file) {
  const bundle = path.resolve(file), req = Module.createRequire(bundle), m = { exports: {} }
  const names = ['StorageManager', 'realGate', 'killSwitch', 'FileLog', 'Logger', 'registerSecret', 'tipUrlVault', 'registerStoredSecrets']
  new Function('require', 'module', 'exports', '__dirname', '__filename', fs.readFileSync(bundle, 'utf8') +
    `\n;module.exports.__c04 = { ${names.map((n) => `${n}: typeof ${n} === "undefined" ? undefined : ${n}`).join(', ')} };\n`)(
    (id) => (id === 'electron' ? electronStub : req(id)), m, m.exports, path.dirname(bundle), bundle)
  return Object.assign(m.exports.__c04, { req })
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
  const ids = async (storage) => (await storage.getBets()).map((item) => item.id).sort().join()
  const holding = (dir, text) => fs.readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && fs.readFileSync(path.join(entry.parentPath, entry.name)).includes(text)).map((entry) => entry.name)
  const folder = (name) => { const dir = path.join(root, name); fs.mkdirSync(dir); return dir }

  await attempt('log on disk', async () => {
    const dir = path.join(folder('log'), 'logs')
    const file = new current.FileLog(dir)
    const LINES = 100000, line = 'x'.repeat(992)
    let most = 0, largest = 0, total = 0
    const measure = () => {
      const sizes = fs.readdirSync(dir).map((name) => fs.statSync(path.join(dir, name)).size)
      most = Math.max(most, sizes.length); largest = Math.max(largest, ...sizes); total = Math.max(total, sizes.reduce((a, b) => a + b))
    }
    const started = Date.now()
    for (let n = 0; n < LINES; n++) {
      file.write(`${String(n).padStart(6, '0')} ${line}`)
      if (n % 1000 === 999) measure()
    }
    console.log(`log: ${LINES * 1000} bytes written in ${Date.now() - started} ms; at most ${most} files, largest ${largest}, total ${total}`)
    check('100 MB written: never more than 5 files, 10 MB each, 50 MB in all', most === 5 && largest <= 10e6 && total <= 50e6, `${most} ${largest} ${total}`)
    check('the last line is the last written', fs.readFileSync(path.join(dir, 'openbot.log'), 'utf8').trimEnd().split('\n').pop().startsWith('099999 '))
    const SECRET = 'harness-synthetic-secret'
    const logs = path.join(root, 'log', 'redacted')
    const log = new current.Logger()
    current.registerSecret(SECRET)
    log.info(`before ${SECRET}`)
    log.writeTo(logs)
    for (const write of ['log', 'warn', 'error']) console[`_${write}`] = console[write]
    console.warn = console.error = () => {}
    log.error(`Authorization: Bearer other-synthetic-value and ${SECRET}`, SECRET)
    console.warn = console._warn; console.error = console._error
    const text = fs.readFileSync(path.join(logs, 'openbot.log'), 'utf8')
    check('no secret in the file', text.split('\n').length === 3 && !/synthetic/.test(text), text)
  })

  await attempt('copy, corruption, restore', async () => {
    const dir = folder('restore')
    let storage = await open(current, dir)
    await storage.saveBet(bet('a', { status: 'ACCEPTED' }))
    await storage.setLiveEnabled(true)
    const { name } = await storage.createBackup('manual')
    const copy = fs.readFileSync(path.join(dir, 'backups', name))
    check('the copy is the exact file', copy.equals(fs.readFileSync(dbFile(dir))))
    await storage.saveBet(bet('b', { status: 'ACCEPTED' }))
    await storage.close()
    const damaged = Buffer.from(copy); damaged.fill(0x5a, 100, 9000)
    fs.writeFileSync(dbFile(dir), damaged)
    storage = new current.StorageManager(); storage.setBookmaker('betfair')
    check('damaged database: not opened, kill switch on', !(await storage.initialize(dir)).initialized && current.killSwitch.isActive())
    await storage.requestRestore(name)
    check('nothing replaced before the next start', fs.readFileSync(dbFile(dir)).equals(damaged))
    await storage.close()
    let atOnce = null
    const redactDetail = current.killSwitch.redactDetail
    current.killSwitch.redactDetail = () => { atOnce = inspect(dir, (rows) => JSON.stringify([rows('SELECT * FROM bets'), rows('SELECT * FROM order_events WHERE bet_id IS NOT NULL')])) }
    storage = await open(current, dir)
    current.killSwitch.redactDetail = redactDetail
    const expected = new SQL.Database(copy)
    const values = (sql) => (expected.exec(sql)[0] || { values: [] }).values
    check('the restored orders and their history are the ones of the copy', atOnce === JSON.stringify([values('SELECT * FROM bets'), values('SELECT * FROM order_events WHERE bet_id IS NOT NULL')]))
    expected.close()
    check('restored: orders of the copy, kill switch on, LIVE off', (await ids(storage)) === 'a' && current.killSwitch.isActive() && !current.realGate.getState().live)
    check('the replaced file is kept', fs.readdirSync(path.join(dir, 'backups')).some((file) => file.includes('pre-restore') && fs.readFileSync(path.join(dir, 'backups', file)).equals(damaged)))
    await storage.close()
    inspect(dir, (rows) => check('integrity after the restore', rows('PRAGMA integrity_check')[0][0] === 'ok'))
  })

  await attempt('file of the database lost', async () => {
    const dir = folder('lost')
    let storage = await open(current, dir)
    await storage.saveBet(bet('a', { status: 'ACCEPTED' }))
    fs.rmSync(dbFile(dir))
    await storage.withOrderExecutionLock(async () => undefined).catch(() => undefined)
    check('lost while open: kill switch on, exposure kept, orders saved', current.killSwitch.isActive() && (await storage.getOpenExposure('REAL')) === 10 && storage.getBackupStatus().backups.map((item) => item.kind).join() === 'rescue')
    await storage.close()
    storage = await open(current, dir)
    check('restart: never an empty history without a warning', (await ids(storage)) === '' && current.killSwitch.isActive())
    await storage.requestRestore(storage.getBackupStatus().backups[0].name)
    await storage.close()
    storage = await open(current, dir)
    check('restored from memory: order and exposure are back', (await ids(storage)) === 'a' && (await storage.getOpenExposure('REAL')) === 10)
    await storage.close()
  })

  if (process.argv[3]) await attempt('upgrade and return to the earlier version', async () => {
    const earlier = load(process.argv[3])
    const dir = folder('upgrade'), TOKEN = 'harness-tip-synthetic-token', url = `https://csv.invalid/feed.csv?token=${TOKEN}`
    let storage = await open(earlier, dir)
    await storage.saveBet(bet('old-1', { status: 'ACCEPTED', externalBetId: '1' }))
    await storage.saveBet(bet('old-2', { status: 'SETTLED', result: 4, externalBetId: '2' }))
    await storage.saveBet(bet('old-3', { status: 'ACCEPTED', mode: 'SIMULATION', externalBetId: '3' }))
    await storage.saveTipSource({ id: 'tip', label: 'Feed', url, enabled: false, pollIntervalSeconds: 60, lastTipCount: 0, createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z' })
    await storage.close()
    // As a version before RC-B06 wrote it.
    const raw = new SQL.Database(fs.readFileSync(dbFile(dir)))
    raw.run('UPDATE bets SET status_message = ? WHERE id = ?', [`HTTP 400 Authorization: Bearer ${TOKEN}`, 'old-1'])
    raw.run('UPDATE tip_sources SET url = ?', [url])
    fs.writeFileSync(dbFile(dir), Buffer.from(raw.export())); raw.close()
    const original = fs.readFileSync(dbFile(dir))
    if (process.argv[4]) fs.writeFileSync(process.argv[4], original)
    console.log(`earlier version: last migration ${inspect(dir, (rows) => rows('SELECT max(id) FROM migrations')[0][0])}`)

    storage = new current.StorageManager(); storage.setBookmaker('betfair')
    current.tipUrlVault.initialize(dir)
    storage.useSecrets(current.tipUrlVault, current.registerStoredSecrets)
    check('upgrade', (await storage.initialize(dir)).initialized)
    await storage.createBackup('manual')
    const backups = fs.readdirSync(dir).filter((name) => name.endsWith('.bak')).sort()
    check('upgrade: the first backup is the original file', fs.readFileSync(path.join(dir, backups[0])).equals(original), backups.join())
    check('upgrade: the token is in no file, except the copies made before the upgrade', holding(dir, TOKEN).sort().join() === backups.join(), holding(dir, TOKEN).join())
    check('upgrade: the source can still be read', (await storage.getTipSource('tip')).url === url)
    await storage.close()

    storage = await open(earlier, dir)
    check('earlier version on the upgraded database: starts and reads every order', (await ids(storage)) === 'old-1,old-2,old-3')
    await storage.close()
    inspect(dir, (rows) => check('integrity after the return', rows('PRAGMA integrity_check')[0][0] === 'ok'))
  })
  fs.rmSync(root, { recursive: true, force: true })
  console.log(`IN-PROCESS TOTAL PASS=${passed} FAIL=${failed}`)
  process.exit(failed ? 1 : 0)
})().catch((error) => { console.error(error); process.exit(1) })
