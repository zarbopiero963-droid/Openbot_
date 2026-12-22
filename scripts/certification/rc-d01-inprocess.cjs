// RC-D01 in-process check on the COMPILED main bundle (same technique as rc-b04-inprocess.cjs): the real compiled
// ExecutionEngine, SIM adapter, matching engine, StorageManager (SQLite file in a temporary directory) and
// MagicMarketsProvider run on answers shaped as in the official documentation. `fetch` is replaced: no network,
// no account, no key. Evidence level 1 on the artifact (not SIM). LIVE and REAL are never enabled.
// Usage: node rc-d01-inprocess.cjs <path to out/main/index.js> [<main bundle of an earlier version> [<file>]]
// (or, on an installed package: ELECTRON_RUN_AS_NODE=1 <openbot binary> rc-d01-inprocess.cjs <app.asar>/out/main/index.js ...)
// With the second argument: orders of the earlier version, upgrade, reading, and return to the earlier version.
// With the third: a copy of the database of the earlier version is left there.
'use strict'
const fs = require('fs'), os = require('os'), path = require('path'), Module = require('module')
const { spawnSync } = require('child_process')
const bundlePath = path.resolve(process.argv[2])
const phase = (process.argv[3] || '').startsWith('--') ? process.argv[3] : ''
const earlier = !phase && process.argv[3] ? path.resolve(process.argv[3]) : ''
const userData = phase ? path.resolve(process.argv[4]) : fs.mkdtempSync(path.join(os.tmpdir(), 'd01-ud-'))
const deep = () => new Proxy(function () {}, {
  get: (_t, p) => (p === 'then' ? undefined : p === Symbol.toPrimitive ? () => '' : deep()), apply: () => deep(), construct: () => deep()
})
const app = new Proxy({}, { get: (_t, p) => p === 'whenReady' ? () => new Promise(() => {}) : p === 'getPath' ? () => userData : p === 'requestSingleInstanceLock' ? () => true : p === 'getVersion' ? () => '0.0.0' : deep() })
const electronStub = new Proxy({}, { get: (_t, p) => (p === 'app' ? app : deep()) })
const req = Module.createRequire(bundlePath)
const m = { exports: {} }
const names = ['storageManager', 'executionEngine', 'MagicMarketsProvider', 'futoddsClient', 'magicApiKeyStore', 'authManager', 'setActiveBookmaker']
const footer = `\n;module.exports.__d01 = { ${names.map((n) => `${n}: typeof ${n} === "undefined" ? undefined : ${n}`).join(', ')} };\n`
new Function('require', 'module', 'exports', '__dirname', '__filename', fs.readFileSync(bundlePath, 'utf8') + footer)(
  (id) => (id === 'electron' ? electronStub : req(id)), m, m.exports, path.dirname(bundlePath), bundlePath
)
const b = m.exports.__d01

const EVENT = '2026-06-15,1001,2002'
let offers = [], status = 200, requests = []
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input)), method = (init && init.method) || 'GET'
  requests.push(`${method} ${url.pathname}`)
  if (url.pathname.endsWith('/offers/') && method === 'GET') return new Response(JSON.stringify(status === 200 ? { status: 'ok', data: offers } : { status: 'error', code: 'x' }), { status })
  return new Response('{}', { status: 503 })
}
b.magicApiKeyStore.retrieve = () => 'harness-placeholder-not-a-key'
Object.assign(b.authManager, { isAuthorized: () => true, getStoredToken: async () => null })
const level = (price, max, min = null) => ({ effective: { price, min: min && ['USDT', min], max: ['USDT', max] }, updated_ts: 1781524800 })
const offer = (betType, list, over) => ({ sport: 'fb', event_id: EVENT, bet_type: betType, market_type: 'wdw', in_running: false, price_list: list, ...over })
const magic = () => Object.assign(new b.MagicMarketsProvider({ sleep: async () => {} }), { connected: true })
const id = (betType) => `fb|${EVENT}|${betType}`

let pass = 0, fail = 0
const print = console.log
const check = (name, ok, detail) => { print(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : ` - ${JSON.stringify(detail)}`}`); ok ? pass++ : fail++ }
console.log = console.info = console.warn = console.error = () => {}
const attempt = async (run) => { try { return await run() } catch (error) { return { threw: error.kind || error.message } } }

async function start(house) {
  b.storageManager.setBookmaker(house)
  const state = await b.storageManager.initialize(userData)
  if (!state.initialized) throw new Error('storage: ' + state.error)
  b.futoddsClient.setCachedGames([{ id: 'g0', magicEventId: 'other' }, { id: 'g1', magicEventId: EVENT }].map((g) => ({ homeTeam: 'A', awayTeam: 'B', status: 'LIVE', ...g })))
}
let orders = 0
const signal = (side, odds, stake, over) => {
  const betType = side === 'BACK' ? 'for,h' : 'against,h'
  return { strategyId: 's' + ++orders, strategyName: 'S', gameId: 'g1', eventId: 'g1', marketId: id(betType), marketName: 'M', selectionId: betType, selectionName: 'A', side, odds, orderOdds: odds, stake, timestamp: new Date().toISOString(), reason: 't', ...over }
}
const execute = async (given, provider = magic()) => {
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

  await start('magicmarkets')
  check('precondition: SIMULATION', b.executionEngine.getMode() === 'SIMULATION')
  offers = [offer('for,a', [level(5, 1)]), offer('for,h', [level(9, 9)], { event_id: 'other' }), offer('for,h', [level(2, 150, 5), level(1.99, 80)])]
  const market = await attempt(() => magic().getMarketData(id('for,h')))
  check('snapshot: the market asked for, its game, its sizes', market.id === id('for,h') && market.eventId === 'g1' &&
    JSON.stringify(market.selections[0].backOffers.map(({ unchangedSince, ...level }) => level)) === JSON.stringify([{ odds: 2, available: 150, minStake: 5 }, { odds: 1.99, available: 80 }]), market)

  offers = [offer('for,h', [level(2, 50)])]
  const partial = await execute(signal('BACK', 2, 80))
  const [kept] = await b.storageManager.findSimulatedProviderOrdersByReference(partial.row.clientReference)
  check('T-D01-04: size 50, stake 80 -> 50 matched, 30 left', partial.success === true && partial.status === 'UNMATCHED' && partial.matchedStake === 50 && kept.execution.remainingStake === 30, partial)
  offers = [offer('for,h', [level(2.1, 10), level(2, 20), level(1.9, 500)])]
  const deepOrder = await execute(signal('BACK', 2, 80))
  check('several levels down to the limit', deepOrder.matchedStake === 30, deepOrder)
  offers = [offer('for,h', [level(2, 100, 20)])]
  check('stake below the minimum of the price -> not matched', (await execute(signal('BACK', 2, 10))).matchedStake === 0)

  offers = [offer('against,h', [level(1.5, 100)])]
  const resolved = await attempt(() => magic().resolveMarketSelection('g1', 'MATCH_ODDS', 'Casa', 'LAY'))
  check('LAY: the price 1.50 of `against` is the odds 3.00', resolved && resolved.odds === 3, resolved)
  const lay = await execute(signal('LAY', 3, 80))
  check('LAY: no more risk than the offer accepts (50 at 3.00 = 100)', lay.matchedStake === 50 && lay.matchedOdds === 3, lay)
  check('LAY: the offer of the other side is never a price', (await attempt(() => magic().resolveMarketSelection('g1', 'MATCH_ODDS', 'Casa', 'BACK'))) === null)

  const refused = []
  for (const [name, list, code] of [['empty price list', [offer('for,h', [])], 200], ['size not known', [offer('for,h', [{ effective: { price: 2, min: null, max: null } }])], 200], ['no offer', [], 200], ['failed read', [], 503]]) {
    offers = list; status = code
    const result = await execute(signal('BACK', 2, 10))
    if (result.success !== false || result.status !== 'REJECTED' || (result.row && result.row.externalBetId)) refused.push(name)
  }
  status = 200
  check('T-D01-02: no known size -> REJECTED, no order', refused.length === 0, refused)
  check('nothing but reads of the offers was asked', requests.every((r) => /^GET \/v2\/(offers|sports)\//.test(r)), requests)
  requests = []
  const real = await magic().placeBet({ marketId: id('against,h'), selectionId: 'against,h', eventId: 'g1', side: 'LAY', odds: 3, stake: 10, orderType: 'LIMIT', clientReference: '0f8fad5b-d9cb-469f-a165-70867728950e' })
  check('REAL adapter: a LAY is not sent, nothing is asked', requests.length === 0 && real.rejectionEvidence && real.rejectionEvidence.reason === 'ORDER_NOT_SUPPORTED', real)

  const back = await execute(signal('BACK', 2, 10, { marketId: 'm1', selectionId: 'x' }), book)
  check('house with both sides: a BACK takes the back prices (2.00), not the lay ones (2.02)', back.matchedOdds === 2 && back.matchedStake === 5, back)
  const against = await execute(signal('LAY', 2.02, 10, { marketId: 'm1', selectionId: 'x' }), book)
  check('house with both sides: a LAY takes the lay prices (2.02)', against.matchedOdds === 2.02 && against.matchedStake === 10, against)
  const before = (await b.storageManager.getBets()).length
  await b.storageManager.close()
  await start('magicmarkets')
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
