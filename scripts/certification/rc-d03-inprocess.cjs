// RC-D03 in-process check on the COMPILED main bundle (same technique as rc-b04-inprocess.cjs): the real compiled
// ExecutionEngine, SIM adapter, matching engine, StorageManager (SQLite file in a temporary directory) and
// FourcastersProvider (4casters and Golazo) run on answers shaped as in the official documentation. `fetch` is replaced: no network,
// no account, no key. Evidence level 1 on the artifact (not SIM). LIVE and REAL are never enabled.
// Usage: node rc-d03-inprocess.cjs <path to out/main/index.js> [<main bundle of an earlier version> [<file>]]
// (or, on an installed package: ELECTRON_RUN_AS_NODE=1 <openbot binary> rc-d03-inprocess.cjs <app.asar>/out/main/index.js ...)
// With the second argument: orders of the earlier version, upgrade, reading, and return to the earlier version.
// With the third: a copy of the database of the earlier version is left there.
'use strict'
const fs = require('fs'), os = require('os'), path = require('path'), Module = require('module')
const { spawnSync } = require('child_process')
const bundlePath = path.resolve(process.argv[2])
const phase = (process.argv[3] || '').startsWith('--') ? process.argv[3] : ''
const earlier = !phase && process.argv[3] ? path.resolve(process.argv[3]) : ''
const userData = phase ? path.resolve(process.argv[4]) : fs.mkdtempSync(path.join(os.tmpdir(), 'd03-ud-'))
const deep = () => new Proxy(function () {}, {
  get: (_t, p) => (p === 'then' ? undefined : p === Symbol.toPrimitive ? () => '' : deep()), apply: () => deep(), construct: () => deep()
})
const app = new Proxy({}, { get: (_t, p) => p === 'whenReady' ? () => new Promise(() => {}) : p === 'getPath' ? () => userData : p === 'requestSingleInstanceLock' ? () => true : p === 'getVersion' ? () => '0.0.0' : deep() })
const electronStub = new Proxy({}, { get: (_t, p) => (p === 'app' ? app : deep()) })
const req = Module.createRequire(bundlePath)
const m = { exports: {} }
const names = ['storageManager', 'executionEngine', 'FourcastersProvider', 'futoddsClient', 'fourcastersCredentialStores', 'authManager', 'setActiveBookmaker']
const footer = `\n;module.exports.__d03 = { ${names.map((n) => `${n}: typeof ${n} === "undefined" ? undefined : ${n}`).join(', ')} };\n`
new Function('require', 'module', 'exports', '__dirname', '__filename', fs.readFileSync(bundlePath, 'utf8') + footer)(
  (id) => (id === 'electron' ? electronStub : req(id)), m, m.exports, path.dirname(bundlePath), bundlePath
)
const b = m.exports.__d03

const ROOT = 'a'.repeat(24), LIVE = 'b'.repeat(24), HOME = '1'.repeat(24), AWAY = '2'.repeat(24)
let state = {}, flat = {}, status = 200, requests = []
const participants = [{ id: AWAY, longName: 'Levante UD', homeAway: 'away' }, { id: HOME, longName: 'Real Sociedad', homeAway: 'home' }]
const game = (over) => ({ id: ROOT, league: 'LA-LIGA', periodName: 'Full Time', start: '2099-01-01T00:00:00.000Z', ended: false, live: false, participants, ...over })
const offer = (side, odds, sumUntaken, over) => ({ type: 'moneyline1x2', gameID: ROOT, market: HOME, side, odds, sumUntaken, ...over })
const live = () => game({ id: LIVE, league: 'LA-LIGA-LIVE', live: true })
const json = (body, code = 200) => new Response(JSON.stringify(body), { status: code })
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input)), method = (init && init.method) || 'GET', id = url.searchParams.get('gameID')
  requests.push(`${method} ${url.pathname} ${init && init.headers && init.headers.Authorization}`)
  if (method === 'GET' && url.pathname === '/exchange/getSingleOrderbook') {
    const of = (side) => (flat.homeMoneylines1x2 || []).filter((o) => o.side === side && !o.createdBy && !o.mockOrder)
    const nested = { homeMoneylines1x2: { homeYes: of('yes'), homeNo: of('no') } }
    return json({ data: { game: game({ ...state, ...nested }), childGames: [live()], propGames: [] } })
  }
  if (method === 'GET' && url.pathname === '/exchange/v2/getOrderbook') return status === 200 ? json({ data: { games: [{ ...(id === LIVE ? live() : game(state)), ...flat }] } }) : json({ error: 'x' }, status)
  return json({}, 400)
}
for (const house of ['fourcasters', 'golazo']) b.fourcastersCredentialStores[house].retrieve = () => ({ apiKey: `harness-placeholder-${house}` })
Object.assign(b.authManager, { isAuthorized: () => true, getStoredToken: async () => null })
const house = (brand = 'fourcasters') => Object.assign(new b.FourcastersProvider(brand), { connected: true })
const id = `4c|${ROOT}|result:FT`, YES = `${ROOT}|moneyline1x2|yes|${HOME}|`, NO = `${ROOT}|moneyline1x2|no|${HOME}|`

let pass = 0, fail = 0
const print = console.log
const check = (name, ok, detail) => { print(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : ` - ${JSON.stringify(detail)}`}`); ok ? pass++ : fail++ }
console.log = console.info = console.warn = console.error = () => {}
const attempt = async (run) => { try { return await run() } catch (error) { return { threw: error.kind || error.message } } }

async function start(bookmaker) {
  b.storageManager.setBookmaker(bookmaker)
  const opened = await b.storageManager.initialize(userData)
  if (!opened.initialized) throw new Error('storage: ' + opened.error)
  b.futoddsClient.setCachedGames([{ id: 'g0', fourcastersGameId: LIVE }, { id: 'g1', fourcastersGameId: ROOT }].map((g) => ({ homeTeam: 'Real Sociedad', awayTeam: 'Levante', status: 'LIVE', ...g })))
}
let orders = 0
const signal = (side, odds, stake, over) => {
  return { strategyId: 's' + ++orders, strategyName: 'S', gameId: 'g1', eventId: 'g1', marketId: id, marketName: 'M', selectionId: side === 'BACK' ? YES : NO, selectionName: 'A', side, odds, orderOdds: odds, stake, timestamp: new Date().toISOString(), reason: 't', ...over }
}
const execute = async (given, provider = house()) => {
  const result = await attempt(() => b.executionEngine.execute(given, provider, b.storageManager, 'A x B', 'M'))
  const row = (await b.storageManager.getBets()).find((bet) => bet.strategyId === given.strategyId)
  return { ...result, row }
}
/** A house that publishes both sides of the book, as Betfair does. */
const book = { getMarketData: async (marketId) => ({ capturedAt: new Date().toISOString(), id: marketId, eventId: 'g1', name: 'M', type: 'MATCH_ODDS', status: 'OPEN',
  selections: [{ id: 'x', name: 'X', backOdds: 2, backAvailable: 5, layOdds: 2.02, layAvailable: 100 }] }) }

async function old() {
  await start('betfair')
  const done = await execute(signal('BACK', 2, 5, { marketId: 'old', selectionId: 'x', strategyId: 'earlier' }), book)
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

  await start('fourcasters')
  check('precondition: SIMULATION', b.executionEngine.getMode() === 'SIMULATION')
  flat = { homeMoneylines1x2: [offer('yes', -200, 400), offer('yes', 150, 500), offer('no', -150, 300), offer('yes', 900, 5, { createdBy: 'me' }), offer('yes', 900, 5, { mockOrder: true })] }
  for (const brand of ['fourcasters', 'golazo']) {
    requests = []
    const snapshot = await attempt(() => house(brand).getMarketData(id))
    const levels = Object.fromEntries((snapshot.selections || []).map((s) => [s.id, [s.backOffers, s.layOffers]]))
    check(`T-D03-01 ${brand}: its game, sizes and decimal prices, best price first, no own or test order`, snapshot.id === id && snapshot.eventId === 'g1' && snapshot.status === 'OPEN' &&
      JSON.stringify([(levels[YES] || [])[0], (levels[NO] || [])[1]]) === JSON.stringify([[{ odds: 2.5, available: 500 }, { odds: 1.5, available: 400 }], [{ odds: 2.5, available: 200 }]]), snapshot)
    check(`${brand}: only its own key is used`, requests.length === 2 && requests.every((r) => r.endsWith(`harness-placeholder-${brand}`)), requests)
  }
  for (const [side, selectionId] of [['BACK', YES], ['LAY', NO]]) {
    const resolved = await attempt(() => house().resolveMarketSelection('g1', 'MATCH_ODDS', 'Casa', side, { homeTeam: 'Real Sociedad', awayTeam: 'Levante' }))
    check(`${side}: the signal has the same market id, selection and best price`, resolved && resolved.odds === 2.5 && resolved.market.id === id && resolved.selectionId === selectionId, resolved)
  }

  flat = { homeMoneylines1x2: [offer('yes', -101, 500), offer('yes', 100, 20), offer('yes', 110, 10), offer('no', 100, 900)] }
  const partial = await execute(signal('BACK', 2, 80))
  const [kept] = await b.storageManager.findSimulatedProviderOrdersByReference(((partial.row || {}).clientReference) || '')
  check('T-D03-02: BACK 80 at 2.00 -> 30 matched on two levels, 50 left', partial.success === true && partial.status === 'UNMATCHED' && partial.matchedStake === 30 && kept.execution.remainingStake === 50, partial)
  flat = { homeMoneylines1x2: [offer('no', -150, 300), offer('no', 100, 50), offer('yes', 150, 900)] }
  const lay = await execute(signal('LAY', 2.5, 280))
  check('LAY 280 at 2.50 -> 250 matched on the offers of the opposite side', lay.matchedStake === 250 && lay.matchedOdds === 2.4, lay)

  const refused = async (name, arrange) => {
    state = {}; flat = { homeMoneylines1x2: [offer('yes', 100, 50)] }; status = 200
    arrange()
    const result = await execute(signal('BACK', 2, 10))
    check(`${name} -> REJECTED, no order`, result.success === false && result.status === 'REJECTED' && !(result.row && result.row.externalBetId), result)
  }
  await refused('no price', () => { flat = {} })
  await refused('size not known', () => { flat = { homeMoneylines1x2: [offer('yes', 100, null)] } })
  await refused('market closed at the start, now on the live game', () => { state = { isMarketOpen: false } })
  await refused('game ended', () => { state = { ended: true } })
  await refused('failed read of the book', () => { status = 400 })
  check('nothing but reads of the books was asked', requests.length > 0 && requests.every((r) => /^GET \/exchange\/(getSingleOrderbook|v2\/getOrderbook) /.test(r)), requests)

  const before = (await b.storageManager.getBets()).length
  await b.storageManager.close()
  await start('fourcasters')
  check('restart: every order still there', before > 0 && (await b.storageManager.getBets()).length === before)
  await b.storageManager.close()

  if (earlier) {
    check('upgrade: the order of the earlier version and its book are read', /^ROWS 1 1$/m.test(child(bundlePath, '--again')))
    check('return to the earlier version: the order is read', /^ROWS 1 1$/m.test(child(earlier, '--again')))
  }
  fs.rmSync(userData, { recursive: true, force: true })
  print(`IN-PROCESS TOTAL PASS=${pass} FAIL=${fail}`)
  process.exit(fail === 0 ? 0 : 1)
}
;(phase === '--old' ? old() : phase === '--again' ? again() : main()).then(() => { if (phase) process.exit(0) }).catch((e) => { print('FAIL  harness error ' + e.stack); process.exit(2) })
