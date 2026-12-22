// RC-D05 in-process check on the COMPILED main bundle (same technique as rc-d02-inprocess.cjs): the real compiled
// ExecutionEngine, SIM adapter, matching engine, SettlementService, StorageManager (SQLite file in a temporary
// directory) and BetdexProvider run on answers shaped as in the official documentation. `fetch` is replaced: no network,
// no account, no key. Evidence level 1 on the artifact (not SIM). LIVE and REAL are never enabled.
// Usage: node rc-d05-inprocess.cjs <path to out/main/index.js> [<main bundle of an earlier version> [<file>]]
// (or, on an installed package: ELECTRON_RUN_AS_NODE=1 <openbot binary> rc-d05-inprocess.cjs <app.asar>/out/main/index.js ...)
// With the second argument: orders of the earlier version, upgrade, reading, and return to the earlier version.
// With the third: a copy of the database of the earlier version is left there.
'use strict'
const fs = require('fs'), os = require('os'), path = require('path'), Module = require('module')
const { spawnSync } = require('child_process')
const bundlePath = path.resolve(process.argv[2])
const phase = (process.argv[3] || '').startsWith('--') ? process.argv[3] : ''
const earlier = !phase && process.argv[3] ? path.resolve(process.argv[3]) : ''
const userData = phase ? path.resolve(process.argv[4]) : fs.mkdtempSync(path.join(os.tmpdir(), 'd05-ud-'))
const deep = () => new Proxy(function () {}, {
  get: (_t, p) => (p === 'then' ? undefined : p === Symbol.toPrimitive ? () => '' : deep()), apply: () => deep(), construct: () => deep()
})
const app = new Proxy({}, { get: (_t, p) => p === 'whenReady' ? () => new Promise(() => {}) : p === 'getPath' ? () => userData : p === 'requestSingleInstanceLock' ? () => true : p === 'getVersion' ? () => '0.0.0' : deep() })
const electronStub = new Proxy({}, { get: (_t, p) => (p === 'app' ? app : deep()) })
const req = Module.createRequire(bundlePath)
const m = { exports: {} }
const names = ['storageManager', 'executionEngine', 'BetdexProvider', 'futoddsClient', 'betdexCredentialStore', 'authManager', 'SettlementService']
const footer = `\n;module.exports.__d05 = { ${names.map((n) => `${n}: typeof ${n} === "undefined" ? undefined : ${n}`).join(', ')} };\n`
new Function('require', 'module', 'exports', '__dirname', '__filename', fs.readFileSync(bundlePath, 'utf8') + footer)(
  (id) => (id === 'electron' ? electronStub : req(id)), m, m.exports, path.dirname(bundlePath), bundlePath
)
const b = m.exports.__d05

const EVENT = '28282', MARKET = '898792', HOME = 'o1', AWAY = 'o2'
let market = {}, later = null, prices = [], requests = [], lag = 0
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
  if (method === 'GET' && url.pathname === '/markets') { const now = market; if (later) { [market, prices] = later; later = null } return json({ markets: [now], marketOutcomes: outcomes }) }
  if (method === 'GET' && url.pathname === '/market-prices') { const now = prices; if (lag) await new Promise((done) => setTimeout(done, lag)); return json({ prices: now }) }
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
  market = openMarket()
  prices = ladder(level('Against', 2, 50), level('For', 2.16, 50))
  const wait = async (run) => { const from = Date.now(); const result = await run(); return { ...result, waited: Date.now() - from } }
  const kept = async (result) => (await b.storageManager.findSimulatedProviderOrdersByReference(((result.row || {}).clientReference) || ''))[0]
  const refused = (name, result) => check(`${name} -> REJECTED, no order`, result.success === false && result.status === 'REJECTED' && !(result.row && result.row.externalBetId), result)
  /** BetDEX, with the time of its prices moved back (or replaced). */
  const aged = (change) => { const house = betdex(); return { getMarketData: async (marketId) => { const read = await house.getMarketData(marketId); return { ...read, capturedAt: change(read.capturedAt) } } } }
  const back = (ms) => (at) => at === undefined ? undefined : new Date(Date.parse(at) - ms).toISOString()

  const plain = await wait(() => execute(signal('BACK', 2, 10)))
  check('before the game: matched at once', plain.status === 'ACCEPTED' && plain.waited < 900, plain)
  const first = await kept(plain)
  check('the order keeps the time of the prices and the account, without the wallet id', first && /^wallet-sha256:[0-9a-f]{16}$/.test(first.execution.bookSnapshot.account) && Date.parse(first.execution.bookSnapshot.capturedAt) <= Date.parse(first.execution.snapshotAt), first && first.execution.bookSnapshot)
  check('T-D05-03: prices of 4 s ago accepted', (await execute(signal('BACK', 2, 10), aged(back(4000)))).status === 'ACCEPTED')
  refused('T-D05-02: prices of 6 s ago', await execute(signal('BACK', 2, 10), aged(back(6000))))
  refused('T-D05-05: no time', await execute(signal('BACK', 2, 10), aged(() => undefined)))
  refused('T-D05-05: time in the future', await execute(signal('BACK', 2, 10), aged(() => new Date(Date.now() + 60000).toISOString())))
  refused('T-D05-05: time not readable', await execute(signal('BACK', 2, 10), aged(() => 'today')))
  lag = 5200
  refused('answer slower than the 3 s the simulator waits', await execute(signal('BACK', 2, 10)))
  lag = 2000
  refused('prices of 3.5 s ago, answer after 2 s: 5.5 s', await execute(signal('BACK', 2, 10), aged(back(3500))))
  lag = 0

  const live = (over) => openMarket({ inPlayStatus: 'InPlay', inPlayDelay: 1, ...over })
  market = live(); later = [live(), ladder(level('Against', 2, 4))]
  const inPlay = await wait(() => execute(signal('BACK', 2, 10)))
  check('T-D05-FU-02: in play, 1 s of delay -> the prices of after the delay', inPlay.status === 'UNMATCHED' && inPlay.matchedStake === 4 && inPlay.waited >= 1000, inPlay)
  market = live(); prices = ladder(level('Against', 2, 50)); later = [live({ suspended: true }), prices]
  refused('market suspended during the delay', await execute(signal('BACK', 2, 10)))
  market = live({ inPlayDelay: '1' })
  refused('in play, delay not readable', await execute(signal('BACK', 2, 10)))
  market = openMarket(); prices = ladder(level('Against', 2, 50))
  await b.storageManager.saveSettings({ ...(await b.storageManager.getSettings()), simulationLatencyMs: 400 })
  const slow = await wait(() => execute(signal('BACK', 2, 10)))
  check('latency of the user: 400 ms', slow.status === 'ACCEPTED' && slow.waited >= 400, slow)

  // The result of the game is replaced; the commission is the one of the compiled SettlementService.
  const net = async (rates) => {
    await b.storageManager.saveSettings({ ...(await b.storageManager.getSettings()), ...rates })
    const service = new b.SettlementService()
    service.resolveFromGameScore = () => 10
    const result = await attempt(() => service.resolveProfit(plain.row, { id: 'g1', homeTeam: 'A', awayTeam: 'B', homeScore: 1, awayScore: 0, status: 'FT' }, b.storageManager, 'betdex'))
    return result && result.profit
  }
  const wallet = first ? first.execution.bookSnapshot.account || 'none' : 'none'
  const house = await net({ commissionRatesByBookmaker: { betdex: 0.05 } })
  check('T-D05-01: 5% of the bookmaker, 10.00 won -> 9.50', house === 9.5, house)
  const account = await net({ commissionRatesByAccount: { betdex: { [wallet]: 0.02, other: 0.5 } } })
  check('T-D05-01: 2% of the account -> 9.80, not the rate of another account', account === 9.8, account)
  check('nothing but reads of markets and prices was asked', requests.length > 0 && requests.every((r) => /^GET \/(markets|market-prices)$/.test(r)), requests)

  const before = (await b.storageManager.getBets()).length
  await b.storageManager.close()
  await start('betdex')
  check('restart: every order still there', before > 0 && (await b.storageManager.getBets()).length === before)
  const settings = await b.storageManager.getSettings()
  check('restart: latency and commission of the account still there', settings.simulationLatencyMs === 400 && settings.commissionRatesByAccount && settings.commissionRatesByAccount.betdex[wallet] === 0.02, settings)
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
