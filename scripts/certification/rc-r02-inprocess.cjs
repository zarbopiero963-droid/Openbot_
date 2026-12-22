// RC-R02 in-process check on the COMPILED main bundle (same technique as rc-c01-inprocess.cjs): the real compiled
// storage, engine and resolution service handle uncertain orders by hand. With the bundle of an earlier version as
// second argument, that version creates the database, the new one upgrades it and the earlier one opens it again.
// Temporary databases only: never the database of the user. No network, no account.
// Evidence level 1 on the artifact (the provider is a stub), not SIM.
// Usage: node rc-r02-inprocess.cjs <out/main/index.js> [<out/main/index.js of an earlier version> [<file to keep a copy of the earlier database>]]
// (or, on an installed package: ELECTRON_RUN_AS_NODE=1 <openbot binary> rc-r02-inprocess.cjs <app.asar>/out/main/index.js ...)
'use strict'
const fs = require('fs'), os = require('os'), path = require('path'), Module = require('module')
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'r02-'))
globalThis.fetch = async () => { throw new Error('network blocked by the harness') }

const deep = () => new Proxy(function () {}, {
  get: (_t, p) => (p === 'then' ? undefined : p === Symbol.toPrimitive ? () => '' : deep()), apply: () => deep(), construct: () => deep()
})
const app = new Proxy({}, { get: (_t, p) => p === 'whenReady' ? () => new Promise(() => {}) : p === 'getPath' ? () => path.join(root, 'ud') : p === 'requestSingleInstanceLock' ? () => true : p === 'getVersion' ? () => '0.0.0' : deep() })
const electronStub = new Proxy({}, { get: (_t, p) => (p === 'app' ? app : deep()) })
function load(file) {
  const bundle = path.resolve(file), req = Module.createRequire(bundle), m = { exports: {} }
  const names = ['StorageManager', 'ExecutionEngine', 'realGate', 'killSwitch', 'OrderResolutionService']
  new Function('require', 'module', 'exports', '__dirname', '__filename', fs.readFileSync(bundle, 'utf8') +
    `\n;module.exports.__r02 = { ${names.map((n) => `${n}: typeof ${n} === "undefined" ? undefined : ${n}`).join(', ')} };\n`)(
    (id) => (id === 'electron' ? electronStub : req(id)), m, m.exports, path.dirname(bundle), bundle)
  return Object.assign(m.exports.__r02, { req })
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
  const refused = (db, sql) => { try { db.exec(sql); return false } catch (error) { return /append-only|cannot be/.test(error.message) } }

  const REASON = 'verificado no site da casa'
  const serviceFor = (storage, mode = 'REAL', source = null) => new current.OrderResolutionService({ storage, mode: () => mode, source: () => source })
  const resolve = async (service, request) => { const p = await service.prepare({ decision: 'NOT_PLACED', reason: REASON, ...request }); return p.ok ? service.confirm(p.token) : p }

  await attempt('new database', async () => {
    const dir = path.join(root, 'new'); fs.mkdirSync(dir)
    const storage = await open(current, dir)
    for (const id of ['a', 'b', 'c', 'd']) await storage.saveBet(bet(id))
    await storage.saveBet(bet('sim', { mode: 'SIMULATION' }))
    const source = { evidenceBy: 'ORDER_ID', isConnected: () => true, order: null, readOrderEvidence: async () => source.order }
    const service = serviceFor(storage, 'REAL', source)
    check('five uncertain orders listed', service.list().length === 5)
    check('SIM order refused in REAL', !(await resolve(service, { betId: 'sim' })).ok)
    check('no reason: refused', !(await resolve(service, { betId: 'a', reason: '' })).ok)
    const proposal = await service.prepare({ betId: 'a', decision: 'NOT_PLACED', reason: REASON })
    check('first step changes nothing', proposal.ok && (await storage.getOpenExposure('REAL')) === 40)
    check('second step applies it', (await service.confirm(proposal.token)).status === 'VOIDED' && (await storage.getOpenExposure('REAL')) === 30)
    check('the same confirmation again: refused', !(await service.confirm(proposal.token)).ok)
    source.order = { externalBetId: '900', bookmaker: 'betfair', status: 'LAPSED', marketId: 'm', selectionId: 'x', side: 'BACK', requestedStake: 11 }
    check('evidence of another order: refused', !(await resolve(service, { betId: 'b', decision: 'EVIDENCE', externalBetId: '900' })).ok)
    source.order = { ...source.order, requestedStake: 10 }
    check('evidence of this order: applied', (await resolve(service, { betId: 'b', decision: 'EVIDENCE', externalBetId: '900' })).status === 'LAPSED')
    await resolve(service, { betId: 'c' })
    check('reopened: uncertain again, exposure back', (await resolve(service, { betId: 'c', decision: 'REOPEN' })).status === 'UNKNOWN' && (await storage.getOpenExposure('REAL')) === 20)
    const [p, q] = [await service.prepare({ betId: 'd', decision: 'NOT_PLACED', reason: REASON }), await serviceFor(storage).prepare({ betId: 'd', decision: 'CLOSED_UNMATCHED', reason: REASON })]
    const other = serviceFor(storage), r = await other.prepare({ betId: 'd', decision: 'CLOSED_UNMATCHED', reason: REASON })
    const both = await Promise.all([service.confirm(p.token), other.confirm(r.token)])
    check('two resolutions of one order: one applied', q.ok && both.filter((x) => x.ok).length === 1)
    check('resolved and uncertain orders cannot be deleted', (await storage.deleteBets(['a', 'b', 'c', 'd', 'sim'])) === 0)

    // An old uncertain order would activate the kill switch at the next REAL order.
    await resolve(service, { betId: 'c' })
    // An exception before / after the request that makes the order (FU-G01-C).
    await storage.setLiveEnabled(true)
    current.realGate.setMode('REAL', true)
    const engine = new current.ExecutionEngine(); engine.setMode('REAL')
    const signal = (n) => ({ strategyId: `s${n}`, strategyName: 'S', gameId: `e${n}`, eventId: `e${n}`, marketId: `m${n}`, marketName: 'MO', selectionId: 'home', selectionName: 'Home',
      side: 'BACK', odds: 2, orderOdds: 2, stake: 5, timestamp: new Date().toISOString(), reason: 'RC-R02' })
    const place = (n, placeBet) => engine.execute(signal(n), { gatesEveryCreate: true, createClientReference: () => `ref-${n}`, placeBet }, storage, 'A v B', 'MO')
    const before = await place(1, async () => { throw new Error('book not read') })
    check('exception before the order: not sent', before.status === 'REJECTED' && before.rejectionEvidence.reason === 'PRE_SEND_ERROR')
    const after = await place(2, async () => { current.realGate.blockMutation('POST'); throw new Error('socket hang up') })
    check('exception after the order: uncertain', after.status === 'UNKNOWN')
    await storage.setLiveEnabled(false)
    await storage.close()
    inspect(dir, (rows, db) => {
      check('every resolution and refusal recorded with author, reason and evidence', JSON.stringify(rows('SELECT outcome, count(*) FROM order_resolutions GROUP BY outcome')) === '[["APPLIED",6],["REFUSED",4]]' &&
        rows("SELECT count(*) FROM order_resolutions WHERE outcome = 'APPLIED' AND (author = '' OR reason = '' OR evidence = '')")[0][0] === 0, JSON.stringify(rows('SELECT bet_id, decision, outcome, refusal FROM order_resolutions')))
      check('and in the history of the order', rows("SELECT count(*) FROM order_events WHERE source = 'OPERATOR' AND event_type = 'RECONCILIATION'")[0][0] === 10)
      for (const sql of ["UPDATE order_resolutions SET reason = 'x'", 'DELETE FROM order_resolutions']) check(`refused: ${sql.split(' ').slice(0, 3).join(' ')}`, refused(db, sql))
      check('integrity', rows('PRAGMA integrity_check')[0][0] === 'ok')
    })
  })

  if (process.argv[3]) await attempt('upgrade and return to the earlier version', async () => {
    const earlier = load(process.argv[3])
    const dir = path.join(root, 'upgrade'); fs.mkdirSync(dir)
    let storage = await open(earlier, dir)
    await storage.saveBet(bet('old-1', { status: 'REJECTED' }))
    await storage.saveBet(bet('old-2', { status: 'UNKNOWN' }))
    await storage.saveBet(bet('old-3', { status: 'REJECTED', mode: 'SIMULATION' }))
    await storage.close()
    const original = fs.readFileSync(dbFile(dir))
    if (process.argv[4]) fs.writeFileSync(process.argv[4], original)
    // Rejections written with the evidence rule already in force (a version with the history) are not marked.
    const marked = inspect(dir, (rows) => {
      console.log(`earlier version: last migration ${rows('SELECT max(id) FROM migrations')[0][0]}`)
      check('the earlier version has no resolutions', rows("SELECT count(*) FROM sqlite_master WHERE name = 'order_resolutions'")[0][0] === 0)
      return rows("SELECT count(*) FROM sqlite_master WHERE name = 'order_events'")[0][0] === 0 ? '[["old-1","LEGACY_REJECTED"]]' : '[]'
    })

    storage = await open(current, dir)
    await storage.close()
    const backups = fs.readdirSync(dir).filter((name) => name.endsWith('.bak')).sort()
    check('upgrade: the first backup is the original file', backups.length > 0 && fs.readFileSync(path.join(dir, backups[0])).equals(original), backups.join())
    inspect(dir, (rows) => {
      check('upgrade: only the REAL rejection without evidence is marked', JSON.stringify(rows('SELECT id, review_mark FROM bets WHERE review_mark IS NOT NULL')) === marked, marked)
      check('upgrade: orders unchanged', JSON.stringify(rows('SELECT id, status, stake, result FROM bets ORDER BY id')) === '[["old-1","REJECTED",10,null],["old-2","UNKNOWN",10,null],["old-3","REJECTED",10,null]]')
    })
    storage = await open(current, dir)
    check('old uncertain order resolved', (await resolve(serviceFor(storage), { betId: 'old-2' })).status === 'VOIDED')
    await storage.close()

    storage = await open(earlier, dir)
    const seen = await storage.getBets()
    await storage.saveBet(bet('old-4'))
    await storage.close()
    check('earlier version on the upgraded database: starts and reads every order', seen.map((b) => `${b.id}${b.status}`).sort().join() === 'old-1REJECTED,old-2VOIDED,old-3REJECTED')
    storage = await open(current, dir)
    check('order written by the earlier version is listed', serviceFor(storage).list().some((item) => item.bet.id === 'old-4'))
    await storage.close()
    inspect(dir, (rows) => {
      check('no order and no resolution lost', rows('SELECT count(*) FROM bets')[0][0] === 4 && rows('SELECT count(*) FROM order_resolutions')[0][0] === 1)
      check('integrity after the return', rows('PRAGMA integrity_check')[0][0] === 'ok')
    })
  })
  fs.rmSync(root, { recursive: true, force: true })
  console.log(`IN-PROCESS TOTAL PASS=${passed} FAIL=${failed}`)
  process.exit(failed ? 1 : 0)
})().catch((error) => { console.error(error); process.exit(1) })
