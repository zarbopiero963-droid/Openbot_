// RC-D04 in-process check on the COMPILED main bundle (same technique as rc-d02-inprocess.cjs): the real compiled
// ExecutionEngine, SIM adapter, matching engine, StorageManager (SQLite file in a temporary directory), Ex96Provider and
// BetionalProvider run on simulated answers. `fetch`, the page of 96EX and the session of Betional are replaced:
// no network, no account. Evidence level 1 on the artifact (not SIM). LIVE and REAL are never enabled.
// Usage: node rc-d04-inprocess.cjs <path to out/main/index.js> [<main bundle of an earlier version> [<file>]]
// (or, on an installed package: ELECTRON_RUN_AS_NODE=1 <openbot binary> rc-d04-inprocess.cjs <app.asar>/out/main/index.js ...)
// With the second argument: orders of the earlier version, upgrade, reading, and return to the earlier version.
// With the third: a copy of the database of the earlier version is left there.
'use strict'
const fs = require('fs'), os = require('os'), path = require('path'), Module = require('module')
const { spawnSync } = require('child_process')
const bundlePath = path.resolve(process.argv[2])
const phase = (process.argv[3] || '').startsWith('--') ? process.argv[3] : ''
const earlier = !phase && process.argv[3] ? path.resolve(process.argv[3]) : ''
const userData = phase ? path.resolve(process.argv[4]) : fs.mkdtempSync(path.join(os.tmpdir(), 'd04-ud-'))
const deep = () => new Proxy(function () {}, {
  get: (_t, p) => (p === 'then' ? undefined : p === Symbol.toPrimitive ? () => '' : deep()), apply: () => deep(), construct: () => deep()
})
const app = new Proxy({}, { get: (_t, p) => p === 'whenReady' ? () => new Promise(() => {}) : p === 'getPath' ? () => userData : p === 'requestSingleInstanceLock' ? () => true : p === 'getVersion' ? () => '0.0.0' : deep() })
const electronStub = new Proxy({}, { get: (_t, p) => (p === 'app' ? app : deep()) })
const req = Module.createRequire(bundlePath)
const m = { exports: {} }
const names = ['storageManager', 'executionEngine', 'Ex96Provider', 'BetionalProvider', 'futoddsClient', 'ex96Session', 'betionalSession', 'authManager']
const footer = `\n;module.exports.__d04 = { ${names.map((n) => `${n}: typeof ${n} === "undefined" ? undefined : ${n}`).join(', ')} };\n`
new Function('require', 'module', 'exports', '__dirname', '__filename', fs.readFileSync(bundlePath, 'utf8') + footer)(
  (id) => (id === 'electron' ? electronStub : req(id)), m, m.exports, path.dirname(bundlePath), bundlePath
)
const b = m.exports.__d04

const GAME = '1234567', HOME = '10'
const IDS = { ex96: '1.9', betional: 'rezc|mo1' }
// The same book for both houses, not in order: two levels on each side.
const BOOK = { back: [[2.08, 20], [2.1, 10]], lay: [[2.14, 15], [2.12, 5]] }
let book = BOOK, state = 'OPEN', event = 'rezc', failed = false, requests = []
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input))
  requests.push(`${(init && init.method) || 'GET'} ${url.pathname}`)
  if (failed) return new Response('', { status: 503 })
  const prices = (levels) => Object.fromEntries(levels.map(([odds, amount]) => [String(odds), { decimalOdds: odds, odds, availableAmount: amount }]))
  return new Response(JSON.stringify({ id: event, name: 'Marseille v Celta Vigo', markets: { m: { id: 'mo1', name: 'Match Odds', marketType: 'MATCH_ODDS', ...(state && { status: state.toLowerCase() }),
    runners: { h: { id: HOME, name: 'Marseille', backPrices: prices(book.back), layPrices: prices(book.lay) } } } } }))
}
b.betionalSession.isConnected = b.ex96Session.isConnected = () => true
b.betionalSession.fetchJson = async (path) => { requests.push('SESSION ' + path); return { ok: false } }
b.ex96Session.requestJson = async (path, init) => {
  requests.push(`${(init && init.method) || 'GET'} ${path}`)
  return { ok: true, status: 200, data: { marketCatalogues: [{ marketId: '1.9', marketName: 'Match Odds', description: { marketType: 'MATCH_ODDS' }, event: { id: GAME },
    runners: [{ selectionId: HOME, runnerName: 'Marseille', sortPriority: 1 }] }] } }
}
b.ex96Session.evaluateInExchange = async () => {
  if (failed) throw new Error('Target closed')
  const levels = (side) => side.map(([odds, amount], index) => ({ index: side.length - 1 - index, odds, amount }))
  const raw = { id: '1.9', ...(state && { marketDefinition: { status: state } }), rc: [{ id: HOME, bdatb: levels(book.back), bdatl: levels(book.lay) }] }
  return { fresh: [{ raw: JSON.stringify(raw), at: Date.now() }], missing: [], stale: [], alive: false, open: true }
}
Object.assign(b.authManager, { isAuthorized: () => true, getStoredToken: async () => null })
const create = { ex96: () => new b.Ex96Provider({ sleep: async () => {} }), betional: () => new b.BetionalProvider({ sleep: async () => {} }) }

let pass = 0, fail = 0
const print = console.log
const check = (name, ok, detail) => { print(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : ` - ${JSON.stringify(detail)}`}`); ok ? pass++ : fail++ }
console.log = console.info = console.warn = console.error = () => {}
const attempt = async (run) => { try { return await run() } catch (error) { return { threw: error.kind || error.message } } }

async function start(house) {
  b.storageManager.setBookmaker(house)
  const state = await b.storageManager.initialize(userData)
  if (!state.initialized) throw new Error('storage: ' + state.error)
  b.futoddsClient.setCachedGames([{ id: '1', betionalEventId: 'other' }, { id: GAME, betionalEventId: 'rezc' }].map((g) => ({ homeTeam: 'Marseille', awayTeam: 'Celta Vigo', status: 'LIVE', ...g })))
}
let orders = 0
const signal = (side, odds, stake, over) => {
  return { strategyId: 's' + ++orders, strategyName: 'S', gameId: GAME, eventId: GAME, marketId: 'm', marketName: 'M', selectionId: HOME, selectionName: 'A', side, odds, orderOdds: odds, stake, timestamp: new Date().toISOString(), reason: 't', ...over }
}
const execute = async (given, provider) => {
  const result = await attempt(() => b.executionEngine.execute(given, provider, b.storageManager, 'A x B', 'M'))
  const row = (await b.storageManager.getBets()).find((bet) => bet.strategyId === given.strategyId)
  return { ...result, row }
}
/** A house that publishes both sides of the book, as Betfair does. */
const plain = { getMarketData: async (marketId) => ({ capturedAt: new Date().toISOString(), id: marketId, eventId: GAME, name: 'M', type: 'MATCH_ODDS', status: 'OPEN',
  selections: [{ id: 'x', name: 'X', backOdds: 2, backAvailable: 5, layOdds: 2.02, layAvailable: 100 }] }) }

async function old() {
  await start('betfair')
  const done = await execute(signal('BACK', 2, 5, { marketId: 'old', selectionId: 'x', strategyId: 'earlier' }), plain)
  print('ORDER ' + (done.row ? done.row.status : 'NONE'))
  await b.storageManager.close()
}
async function again() {
  await start('betfair')
  const rows = await b.storageManager.getBets()
  const kept = await b.storageManager.findSimulatedProviderOrdersByReference((rows.find((r) => r.strategyId === 'earlier') || {}).clientReference || '')
  print(`ROWS ${rows.length} ${kept.length}`)
  await b.storageManager.close()
}
const child = (bundle, what) => (spawnSync(process.execPath, [__filename, bundle, what, userData], { encoding: 'utf8', timeout: 60000 }).stdout || '').trim()

async function main() {
  if (earlier) check('earlier version: a SIM order is stored', /^ORDER (ACCEPTED|UNMATCHED)$/m.test(child(earlier, '--old')))
  if (earlier && process.argv[4]) fs.copyFileSync(path.join(userData, 'openbot.db'), path.resolve(process.argv[4]))

  for (const house of ['ex96', 'betional']) {
    const id = IDS[house], context = { homeTeam: 'Marseille', awayTeam: 'Celta Vigo' }
    book = BOOK; state = 'OPEN'; event = 'rezc'; failed = false; requests = []
    await start(house)
    check(`${house}: precondition: SIMULATION`, b.executionEngine.getMode() === 'SIMULATION')
    const provider = create[house]()
    // The app resolves the signal first, then places the order.
    const best = await attempt(() => provider.resolveMarketSelection(GAME, 'MATCH_ODDS', '{TEAM_A}', 'BACK', context))
    const snapshot = await attempt(() => provider.getMarketData(id))
    const row = (snapshot.selections || [{}])[0]
    check(`${house}: T-D04-01: the market, its game, every level with its size, best price first`, snapshot.id === id && snapshot.eventId === GAME && /^open$/i.test(snapshot.status) &&
      JSON.stringify([row.backOffers, row.layOffers]) === JSON.stringify([[{ odds: 2.1, available: 10 }, { odds: 2.08, available: 20 }], [{ odds: 2.12, available: 5 }, { odds: 2.14, available: 15 }]]), snapshot)
    check(`${house}: the signal has the same market id, selection and best price`, best && best.odds === 2.1 && best.market.id === id && best.selectionId === HOME, best)
    const order = (side, odds, stake) => execute(signal(side, odds, stake, { marketId: id }), provider)
    const back = await order('BACK', 2.08, 25)
    const [kept] = await b.storageManager.findSimulatedProviderOrdersByReference(((back.row || {}).clientReference) || '')
    check(`${house}: T-D04-02: BACK 25 at 2.08 -> 10 and 15 on two levels`, back.status === 'ACCEPTED' && JSON.stringify(((kept || {}).execution || { fills: [] }).fills.map((f) => [f.odds, f.stake])) === '[[2.1,10],[2.08,15]]', back)
    const lay = await order('LAY', 2.14, 50)
    check(`${house}: LAY 50 at 2.14 -> 20 matched on two levels, 30 left`, lay.status === 'UNMATCHED' && lay.matchedStake === 20, lay)
    const refused = async (name, arrange) => {
      book = BOOK; state = 'OPEN'; event = 'rezc'; failed = false
      arrange()
      const result = await order('BACK', 2.08, 10)
      check(`${house}: ${name} -> REJECTED, no order`, result.success === false && result.status === 'REJECTED' && !(result.row && result.row.externalBetId), result)
    }
    await refused('no price', () => { book = { back: [], lay: [] } })
    await refused('size not known', () => { book = { back: [[2.1, null]], lay: [] } })
    await refused('suspended market', () => { state = 'SUSPENDED' })
    await refused('state not in the answer', () => { state = '' })
    await refused('failed read', () => { failed = true })
    if (house === 'betional') await refused('answer about another event', () => { event = 'other' })
    check(`${house}: nothing but reads was asked`, requests.length > 0 && requests.every((r) => /^GET \/(api\/events|customer\/api\/event\/details)\//.test(r)), requests)
    const before = (await b.storageManager.getBets()).length
    await b.storageManager.close()
    await start(house)
    check(`${house}: restart: every order still there`, before > 0 && (await b.storageManager.getBets()).length === before)
    await b.storageManager.close()
  }

  if (earlier) {
    check('upgrade: the order of the earlier version and its book are read', /^ROWS 1 1$/m.test(child(bundlePath, '--again')))
    check('return to the earlier version: the order is read', /^ROWS 1 1$/m.test(child(earlier, '--again')))
  }
  fs.rmSync(userData, { recursive: true, force: true })
  print(`IN-PROCESS TOTAL PASS=${pass} FAIL=${fail}`)
  process.exit(fail === 0 ? 0 : 1)
}
;(phase === '--old' ? old() : phase === '--again' ? again() : main()).then(() => { if (phase) process.exit(0) }).catch((e) => { print('FAIL  harness error ' + e.stack); process.exit(2) })
