// RC-D02 in-process check on the COMPILED main bundle (same technique as rc-b04-inprocess.cjs): the real compiled
// ExecutionEngine, SIM adapter, matching engine, StorageManager (SQLite file in a temporary directory) and
// BetdexProvider run on answers shaped as in the official documentation. `fetch` is replaced: no network,
// no account, no key. Evidence level 1 on the artifact (not SIM). LIVE and REAL are never enabled.
// Usage: node rc-d02-inprocess.cjs <path to out/main/index.js> [<main bundle of an earlier version> [<file>]]
// (or, on an installed package: ELECTRON_RUN_AS_NODE=1 <openbot binary> rc-d02-inprocess.cjs <app.asar>/out/main/index.js ...)
// With the second argument: orders of the earlier version, upgrade, reading, and return to the earlier version.
// With the third: a copy of the database of the earlier version is left there.
'use strict'
const fs = require('fs'), os = require('os'), path = require('path'), Module = require('module')
const { spawnSync } = require('child_process')
const bundlePath = path.resolve(process.argv[2])
const phase = (process.argv[3] || '').startsWith('--') ? process.argv[3] : ''
const earlier = !phase && process.argv[3] ? path.resolve(process.argv[3]) : ''
const userData = phase ? path.resolve(process.argv[4]) : fs.mkdtempSync(path.join(os.tmpdir(), 'd02-ud-'))
const deep = () => new Proxy(function () {}, {
  get: (_t, p) => (p === 'then' ? undefined : p === Symbol.toPrimitive ? () => '' : deep()), apply: () => deep(), construct: () => deep()
})
const app = new Proxy({}, { get: (_t, p) => p === 'whenReady' ? () => new Promise(() => {}) : p === 'getPath' ? () => userData : p === 'requestSingleInstanceLock' ? () => true : p === 'getVersion' ? () => '0.0.0' : deep() })
const electronStub = new Proxy({}, { get: (_t, p) => (p === 'app' ? app : deep()) })
const req = Module.createRequire(bundlePath)
const m = { exports: {} }
const names = ['storageManager', 'executionEngine', 'BetdexProvider', 'futoddsClient', 'betdexCredentialStore', 'authManager', 'setActiveBookmaker']
const footer = `\n;module.exports.__d02 = { ${names.map((n) => `${n}: typeof ${n} === "undefined" ? undefined : ${n}`).join(', ')} };\n`
new Function('require', 'module', 'exports', '__dirname', '__filename', fs.readFileSync(bundlePath, 'utf8') + footer)(
  (id) => (id === 'electron' ? electronStub : req(id)), m, m.exports, path.dirname(bundlePath), bundlePath
)
const b = m.exports.__d02

const EVENT = '28282', MARKET = '898792', HOME = 'o1', AWAY = 'o2'
let market = {}, prices = [], pricesStatus = 200, requests = []
const ref = (...ids) => ({ _ref: 'x', _ids: ids })
const openMarket = (over) => ({ id: MARKET, name: 'Full Time Result', event: ref(EVENT), marketType: ref('FOOTBALL_FULL_TIME_RESULT'), marketOutcomes: ref(HOME, 'x', AWAY),
  currencyId: 'USDC', published: true, suspended: false, status: 'Open', ...over })
const outcomes = [HOME, 'x', AWAY].map((outcome, ordering) => ({ id: outcome, title: outcome === 'x' ? 'Draw' : outcome, ordering }))
const level = (side, price, amount, outcomeId = HOME) => ({ side, outcomeId, price, amount })
const ladder = (...levels) => [{ marketId: MARKET, prices: levels }]
const json = (body, status = 200) => new Response(JSON.stringify(body), { status })
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input)), method = (init && init.method) || 'GET'
  if (url.pathname === '/sessions') return json({ sessions: [{ accessToken: 't', accessExpiresAt: '2099-01-01T00:00:00Z' }] })
  requests.push(`${method} ${url.pathname}`)
  if (method === 'GET' && url.pathname === '/markets') return json({ markets: [market], marketOutcomes: outcomes })
  if (method === 'GET' && url.pathname === '/market-prices') return pricesStatus === 200 ? json({ prices }) : json({ title: 'x' }, pricesStatus)
  return json({}, 400)
}
b.betdexCredentialStore.retrieve = () => ({ walletId: 'APP-wallet', apiKey: 'harness-placeholder-not-a-key' })
Object.assign(b.authManager, { isAuthorized: () => true, getStoredToken: async () => null })
const betdex = () => Object.assign(new b.BetdexProvider(), { connected: true })
const id = `betdex|${EVENT}|${MARKET}|${HOME}`

let pass = 0, fail = 0
const print = console.log
const check = (name, ok, detail) => { print(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : ` - ${JSON.stringify(detail)}`}`); ok ? pass++ : fail++ }
console.log = console.info = console.warn = console.error = () => {}
const attempt = async (run) => { try { return await run() } catch (error) { return { threw: error.kind || error.message } } }

async function start(house) {
  b.storageManager.setBookmaker(house)
  const state = await b.storageManager.initialize(userData)
  if (!state.initialized) throw new Error('storage: ' + state.error)
  b.futoddsClient.setCachedGames([{ id: 'g0', betdexEventId: 'other' }, { id: 'g1', betdexEventId: EVENT }].map((g) => ({ homeTeam: 'A', awayTeam: 'B', status: 'LIVE', ...g })))
}
let orders = 0
const signal = (side, odds, stake, over) => {
  return { strategyId: 's' + ++orders, strategyName: 'S', gameId: 'g1', eventId: 'g1', marketId: id, marketName: 'M', selectionId: HOME, selectionName: 'A', side, odds, orderOdds: odds, stake, timestamp: new Date().toISOString(), reason: 't', ...over }
}
const execute = async (given, provider = betdex()) => {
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

  await start('betdex')
  check('precondition: SIMULATION', b.executionEngine.getMode() === 'SIMULATION')
  // Prices of the example of the official Stream API.
  market = openMarket()
  prices = ladder(level('Against', 1.97, 40.61), level('Against', 2.08, 47.64), level('Against', 1.86, 53.7, AWAY), level('For', 2.22, 81.39), level('For', 2.16, 46.3))
  const snapshot = await attempt(() => betdex().getMarketData(id))
  check('T-D02-01: the market asked for, its game, both sides with their sizes, best price first', snapshot.id === id && snapshot.eventId === 'g1' && snapshot.status === 'OPEN' &&
    JSON.stringify([snapshot.selections[0].backOffers, snapshot.selections[0].layOffers]) ===
    JSON.stringify([[{ odds: 2.08, available: 47.64 }, { odds: 1.97, available: 40.61 }], [{ odds: 2.16, available: 46.3 }, { odds: 2.22, available: 81.39 }]]), snapshot)
  for (const [side, odds] of [['BACK', 2.08], ['LAY', 2.16]]) {
    const resolved = await attempt(() => betdex().resolveMarketSelection('g1', 'MATCH_ODDS', 'Casa', side))
    check(`${side}: the signal has the same market id and the same best price`, resolved && resolved.odds === odds && resolved.market.id === id && resolved.selectionId === HOME, resolved)
  }

  prices = ladder(level('Against', 1.99, 500), level('Against', 2, 20), level('Against', 2.1, 10), level('For', 2.12, 900))
  const partial = await execute(signal('BACK', 2, 80))
  const [kept] = await b.storageManager.findSimulatedProviderOrdersByReference(((partial.row || {}).clientReference) || '')
  check('T-D02-02: BACK 80 at 2.00 -> 30 matched on two levels, 50 left', partial.success === true && partial.status === 'UNMATCHED' && partial.matchedStake === 30 && kept.execution.remainingStake === 50, partial)
  prices = ladder(level('For', 2.2, 900), level('For', 2.16, 46.3), level('Against', 2.08, 900))
  const lay = await execute(signal('LAY', 2.16, 80))
  check('LAY 80 at 2.16 -> 46.30 matched', lay.matchedStake === 46.3 && lay.matchedOdds === 2.16, lay)

  const refused = async (name, arrange) => {
    market = openMarket(); prices = ladder(level('Against', 2, 50)); pricesStatus = 200
    arrange()
    const result = await execute(signal('BACK', 2, 10))
    check(`${name} -> REJECTED, no order`, result.success === false && result.status === 'REJECTED' && !(result.row && result.row.externalBetId), result)
  }
  await refused('no price', () => { prices = [] })
  await refused('size not known', () => { prices = ladder(level('Against', 2, null)) })
  await refused('suspended market', () => { market = openMarket({ suspended: true }) })
  await refused('market of another event', () => { market = openMarket({ event: ref('other') }) })
  await refused('another currency', () => { market = openMarket({ currencyId: 'EUR' }) })
  await refused('failed read of the prices', () => { pricesStatus = 400 })
  check('nothing but reads of markets and prices was asked', requests.length > 0 && requests.every((r) => /^GET \/(markets|market-prices)$/.test(r)), requests)

  const before = (await b.storageManager.getBets()).length
  await b.storageManager.close()
  await start('betdex')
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
