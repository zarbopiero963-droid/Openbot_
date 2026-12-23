// RC-G02 in-process check on the COMPILED main bundle (same technique as rc-b03-inprocess.cjs): the real
// compiled adapters declare their capabilities; what is not available must throw UnsupportedCapability and
// make no request. Browser sessions and `fetch` are replaced, so nothing can reach a provider.
// No network, no account. Evidence level 1 on the artifact (not SIM).
// Usage: node rc-g02-inprocess.cjs <path to out/main/index.js>
// (or, on an installed package: ELECTRON_RUN_AS_NODE=1 <openbot binary> rc-g02-inprocess.cjs <app.asar>/out/main/index.js)
'use strict'
const fs = require('fs'), os = require('os'), path = require('path'), Module = require('module')
const bundlePath = path.resolve(process.argv[2])
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'g02-ud-'))
const requests = []

const deep = () => new Proxy(function () {}, {
  get: (_t, p) => (p === 'then' ? undefined : p === Symbol.toPrimitive ? () => '' : deep()), apply: () => deep(), construct: () => deep()
})
const app = new Proxy({}, { get: (_t, p) => p === 'whenReady' ? () => new Promise(() => {}) : p === 'getPath' ? () => userData : p === 'requestSingleInstanceLock' ? () => true : p === 'getVersion' ? () => '0.0.0' : deep() })
const electronStub = new Proxy({}, { get: (_t, p) => (p === 'app' ? app : deep()) })
const req = Module.createRequire(bundlePath)
const m = { exports: {} }
const names = ['BetfairProvider', 'BetionalProvider', 'Ex96Provider', 'BetdexProvider', 'MagicMarketsProvider', 'FourcastersProvider', 'StorageBackedSimulationProvider',
  'betfairBrowser', 'ex96Session', 'betionalSession', 'betfairApiExecutor', 'futoddsClient']
const footer = `\n;module.exports.__g02 = { ${names.map((n) => `${n}: typeof ${n} === "undefined" ? undefined : ${n}`).join(', ')} };\n`
new Function('require', 'module', 'exports', '__dirname', '__filename', fs.readFileSync(bundlePath, 'utf8') + footer)(
  (id) => (id === 'electron' ? electronStub : req(id)), m, m.exports, path.dirname(bundlePath), bundlePath
)
const b = m.exports.__g02

const record = (name) => async () => { requests.push(name); return { ok: false, status: 503 } }
globalThis.fetch = async (input) => { requests.push(String(input)); return new Response('', { status: 503 }) }
b.betfairBrowser.isConnected = () => true
b.betfairBrowser.getWebContents = () => null
b.ex96Session.isConnected = () => true
b.ex96Session.requestJson = record('96EX')
b.betionalSession.isConnected = () => true
b.betionalSession.fetchJson = record('Betional')
b.betfairApiExecutor.getMarketBook = record('Betfair')

const CAPABILITIES = ['balance', 'markets', 'executableSnapshot', 'placeOrder', 'cancelOrder', 'openOrders', 'orderHistory', 'orderStatus', 'referenceLookup', 'settledResult']
const METHODS = { executableSnapshot: (p) => p.getMarketData('mk'), cancelOrder: (p) => p.cancelBet('1'), openOrders: (p) => p.getOpenBets(), orderHistory: (p) => p.getBetHistory() }
const UNAVAILABLE = {
  betfair: ['cancelOrder', 'openOrders', 'orderHistory', 'referenceLookup'],
  betional: ['openOrders', 'orderHistory', 'referenceLookup'],
  ex96: ['openOrders', 'orderHistory', 'referenceLookup'],
  betdex: ['openOrders', 'orderHistory'], // RC-D02: executable snapshot implemented
  magicmarkets: ['openOrders', 'orderHistory'], // RC-D01: executable snapshot implemented
  fourcasters: ['openOrders', 'orderHistory'], // RC-D03: executable snapshot implemented
  golazo: ['openOrders', 'orderHistory'] // RC-D03
}
const create = {
  betfair: () => new b.BetfairProvider(), betional: () => new b.BetionalProvider(), ex96: () => new b.Ex96Provider(), betdex: () => new b.BetdexProvider(),
  magicmarkets: () => new b.MagicMarketsProvider(), fourcasters: () => new b.FourcastersProvider('fourcasters'), golazo: () => new b.FourcastersProvider('golazo')
}

let failed = 0, passed = 0
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : ` — ${detail}`}`) }
const outcome = async (run) => { try { return { returned: await run() } } catch (error) { return error } }

;(async () => {
  for (const [name, unavailable] of Object.entries(UNAVAILABLE)) {
    const provider = Object.assign(create[name](), { connected: true })
    const declared = typeof provider.capabilities === 'function' ? provider.capabilities() : {}
    const missing = CAPABILITIES.filter((c) => (declared[c] || {}).status !== 'SUPPORTED')
    check(`${name}: capabilities declared`, Object.keys(declared).length === CAPABILITIES.length && missing.join() === unavailable.join(), missing.join())
    const wrong = []
    for (const capability of unavailable.filter((c) => METHODS[c])) {
      const error = await outcome(() => METHODS[capability](provider))
      if (error.kind !== 'UNSUPPORTED_CAPABILITY' || error.capability !== capability || error.provider !== name) wrong.push(`${capability}: ${JSON.stringify(error.returned) || error.message}`)
    }
    check(`${name}: what is not available throws, never an empty result`, wrong.length === 0, wrong.join('; '))
  }
  check('no request was made', requests.length === 0, requests.join())
  const sim = new b.StorageBackedSimulationProvider({ getBookmaker: () => 'betfair' })
  const simDeclared = typeof sim.capabilities === 'function' ? sim.capabilities() : {}
  check('SIM: places and finds by reference, nothing else', CAPABILITIES.filter((c) => (simDeclared[c] || {}).status === 'SUPPORTED').join() === 'placeOrder,referenceLookup')
  // Betional reads a market only for a game it can identify (RC-D04).
  b.futoddsClient.setCachedGames([{ id: 'g1', homeTeam: 'A', awayTeam: 'B', status: 'LIVE', betionalEventId: 'ev1' }])
  for (const [name, id] of [['betfair', '1.9'], ['betional', 'ev1|mk1']]) {
    const error = await outcome(() => create[name]().getMarketData(id))
    check(`${name}: a failed read is DATA_UNAVAILABLE`, error.kind === 'DATA_UNAVAILABLE', JSON.stringify(error.returned) || error.message)
  }
  fs.rmSync(userData, { recursive: true, force: true })
  console.log(`IN-PROCESS TOTAL PASS=${passed} FAIL=${failed}`)
  console.log(`RC-G02 in-process: ${failed} failed`)
  process.exit(failed ? 1 : 0)
})()
