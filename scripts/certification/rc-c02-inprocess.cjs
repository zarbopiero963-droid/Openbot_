// RC-C02 in-process check on the COMPILED main bundle (same technique as rc-r02-inprocess.cjs): the real compiled
// storage, engine and settlement service keep requested, matched and open stake of a REAL order apart. With the bundle of an earlier version as
// second argument, that version creates the database, the new one upgrades it and the earlier one opens it again.
// Temporary databases only: never the database of the user. No network, no account.
// Evidence level 1 on the artifact (the provider is a stub), not SIM.
// Usage: node rc-c02-inprocess.cjs <out/main/index.js> [<out/main/index.js of an earlier version> [<file to keep a copy of the earlier database>]]
// (or, on an installed package: ELECTRON_RUN_AS_NODE=1 <openbot binary> rc-c02-inprocess.cjs <app.asar>/out/main/index.js ...)
'use strict'
const fs = require('fs'), os = require('os'), path = require('path'), Module = require('module')
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'c02-'))
globalThis.fetch = async () => { throw new Error('network blocked by the harness') }

const deep = () => new Proxy(function () {}, {
  get: (_t, p) => (p === 'then' ? undefined : p === Symbol.toPrimitive ? () => '' : deep()), apply: () => deep(), construct: () => deep()
})
const app = new Proxy({}, { get: (_t, p) => p === 'whenReady' ? () => new Promise(() => {}) : p === 'getPath' ? () => path.join(root, 'ud') : p === 'requestSingleInstanceLock' ? () => true : p === 'getVersion' ? () => '0.0.0' : deep() })
const electronStub = new Proxy({}, { get: (_t, p) => (p === 'app' ? app : deep()) })
function load(file) {
  const bundle = path.resolve(file), req = Module.createRequire(bundle), m = { exports: {} }
  const names = ['StorageManager', 'ExecutionEngine', 'realGate', 'killSwitch', 'SettlementService', 'orderAudit', 'refuseAboveMaxLiability', 'classifyBetfairOrder', 'betfairApiExecutor', 'betfairBrowser']
  new Function('require', 'module', 'exports', '__dirname', '__filename', fs.readFileSync(bundle, 'utf8') +
    `\n;module.exports.__c02 = { ${names.map((n) => `${n}: typeof ${n} === "undefined" ? undefined : ${n}`).join(', ')} };\n`)(
    (id) => (id === 'electron' ? electronStub : req(id)), m, m.exports, path.dirname(bundle), bundle)
  return Object.assign(m.exports.__c02, { req })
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

  await attempt('new database', async () => {
    const dir = path.join(root, 'new'); fs.mkdirSync(dir)
    let storage = await open(current, dir)
    await storage.setLiveEnabled(true)
    current.realGate.setMode('REAL', true)
    const engine = new current.ExecutionEngine(); engine.setMode('REAL')
    const signal = (n, side, odds, stake) => ({ strategyId: `s${n}`, strategyName: 'S', gameId: `e${n}`, eventId: `e${n}`, marketId: `m${n}`, marketName: 'MO', selectionId: 'home', selectionName: 'Home',
      side, odds, orderOdds: odds, stake, timestamp: new Date().toISOString(), reason: 'RC-C02' })
    const place = (n, side, odds, stake, placeBet) => engine.execute(signal(n, side, odds, stake), { gatesEveryCreate: true, createClientReference: () => `ref-${n}`, placeBet }, storage, 'A v B', 'MO')

    await place(1, 'BACK', 2, 8, async () => ({ success: true, status: 'ACCEPTED', betId: '1', matchedStake: 5, matchedOdds: 2, remainingStake: 3 }))
    let row = (await storage.getBets())[0]
    check('5 of 8 matched: requested, matched and open apart', row.stake === 8 && row.matchedStake === 5 && row.remainingStake === 3, JSON.stringify(row))
    check('exposure: matched plus open', (await exposure(storage)) === 8)

    const order = (data) => { current.betfairApiExecutor.resolveBetOrder = async () => current.classifyBetfairOrder(data) }
    current.betfairBrowser.isConnected = () => true
    current.betfairBrowser.getWebContents = () => null
    const settlement = new current.SettlementService()
    order({ betId: '1', orderStatus: 'LAPSED', sizeMatched: 5, averagePriceMatched: 2 })
    await settlement.refreshUnmatchedBets(storage)
    row = await find(storage, row.id)
    check('the rest lapsed: still accepted, for 5', row.status === 'ACCEPTED' && row.matchedStake === 5 && row.remainingStake === 0, JSON.stringify(row))
    check('exposure: matched only', (await exposure(storage)) === 5)
    await storage.close(); storage = await open(current, dir)
    check('same after a restart', (await exposure(storage)) === 5)
    const first = row.id
    // Settled by the score of the game: no page of the bookmaker is open here.
    const { homeTeam, awayTeam } = { homeTeam: 'Home', awayTeam: 'Away' }
    await settlement.settleOpenBets(storage, [{ id: 'e1', homeTeam, awayTeam, homeScore: 1, awayScore: 0, status: 'FINISHED', minute: 90 }])
    row = await find(storage, first)
    check('result on 5, not on 8', row.status === 'SETTLED' && row.result === 5 && row.stake === 8 && row.matchedStake === 5, JSON.stringify(row))

    let atSend = 0
    const lost = await place(2, 'LAY', 4, 10, async (request) => {
      await current.refuseAboveMaxLiability(request, 5)
      atSend = await exposure(storage)
      current.realGate.blockMutation('POST')
      throw new Error('answer lost')
    })
    check('price really sent stored before the order leaves', atSend === 40, String(atSend))
    check('answer lost: uncertain, at the price sent, also after a restart', lost.status === 'UNKNOWN' && (await exposure(storage)) === 40)
    await storage.close(); storage = await open(current, dir)
    check('uncertain order after a restart: price sent', (await exposure(storage)) === 40)
    const uncertain = (await storage.getBets()).find((item) => item.status === 'UNKNOWN')
    await storage.applyReconciliationResult(uncertain.id, 'REAL', 'ACCEPTED', '2', 3, 3, 'acct', 7)
    check('found partly matched: 3 at its price, 7 at the price sent', (await exposure(storage)) === 3 * 2 + 7 * 4)
    await storage.setLiveEnabled(false)
    await storage.close()
    inspect(dir, (rows) => {
      check('quantities in the history of the order', rows("SELECT count(*) FROM order_events e JOIN order_event_payloads p ON p.event_id = e.id WHERE json_extract(payload_sanitized, '$.matchedStake') = 5 AND json_extract(payload_sanitized, '$.remainingStake') = 0")[0][0] > 0)
      check('integrity', rows('PRAGMA integrity_check')[0][0] === 'ok')
    })
  })

  if (process.argv[3]) await attempt('upgrade and return to the earlier version', async () => {
    const earlier = load(process.argv[3])
    const dir = path.join(root, 'upgrade'); fs.mkdirSync(dir)
    let storage = await open(earlier, dir)
    await storage.saveBet(bet('old-1', { status: 'ACCEPTED', side: 'LAY', odds: 3, externalBetId: '1' }))
    await storage.saveBet(bet('old-2', { status: 'SETTLED', result: 4, externalBetId: '2' }))
    await storage.saveBet(bet('old-3', { status: 'ACCEPTED', mode: 'SIMULATION', externalBetId: '3' }))
    await storage.close()
    const original = fs.readFileSync(dbFile(dir))
    if (process.argv[4]) fs.writeFileSync(process.argv[4], original)
    inspect(dir, (rows) => {
      console.log(`earlier version: last migration ${rows('SELECT max(id) FROM migrations')[0][0]}`)
      check('the earlier version has no quantities', rows("SELECT count(*) FROM pragma_table_info('bets') WHERE name = 'matched_stake'")[0][0] === 0)
    })
    const ORDERS = 'SELECT id, status, stake, odds, result FROM bets ORDER BY id'
    const before = inspect(dir, (rows) => JSON.stringify(rows(ORDERS)))

    storage = await open(current, dir)
    check('upgrade: older rows count whole', (await exposure(storage)) === 20)
    check('upgrade: their quantities are not known', (await storage.getBets()).every((item) => item.matchedStake === undefined && item.remainingStake === undefined))
    await storage.updateBetStatus('old-1', 'ACCEPTED', undefined, '1', 2.5, undefined, undefined, { matchedStake: 4, matchedOdds: 2.5, remainingStake: 0 })
    check('upgrade: the bookmaker says 4 at 2.5: exposure 6', (await exposure(storage)) === 6)
    await storage.close()
    const backups = fs.readdirSync(dir).filter((name) => name.endsWith('.bak')).sort()
    check('upgrade: the first backup is the original file', backups.length > 0 && fs.readFileSync(path.join(dir, backups[0])).equals(original), backups.join())
    inspect(dir, (rows) => check('upgrade: requested stakes, statuses and results unchanged', JSON.stringify(rows(ORDERS)) === before.replace('10,3,null', '10,2.5,null'), JSON.stringify(rows(ORDERS))))

    storage = await open(earlier, dir)
    const seen = await storage.getBets()
    await storage.saveBet(bet('old-4', { status: 'ACCEPTED', externalBetId: '4' }))
    await storage.close()
    check('earlier version on the upgraded database: starts and reads every order', seen.map((b) => `${b.id}${b.status}`).sort().join() === 'old-1ACCEPTED,old-2SETTLED,old-3ACCEPTED')
    storage = await open(current, dir)
    check('order written by the earlier version counts whole', (await exposure(storage)) === 16)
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
