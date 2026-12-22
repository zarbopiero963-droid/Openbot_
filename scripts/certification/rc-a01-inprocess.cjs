// RC-A01 in-process harness on the COMPILED main bundle (same technique as rc-b04-inprocess.cjs): the real compiled
// AuthManager, FutoddsApi, AppOrchestrator, BotEngine, ExecutionEngine and StorageManager (SQLite file in a temporary
// directory) run against a simulated Futodds endpoint on 127.0.0.1 with real HTTP requests. The betting provider and
// the strategy signals are fakes; orders are only simulated (mode SIMULATION, LIVE never enabled).
// Requests to any other address are refused by the harness. No account; the token is a placeholder.
// Evidence level 1 on the artifact. The clocks are moved only to reach the maximum suspension.
// Usage: node rc-a01-inprocess.cjs <path to out/main/index.js>
// (or, on an installed package: ELECTRON_RUN_AS_NODE=1 <openbot binary> rc-a01-inprocess.cjs <app.asar>/out/main/index.js)
'use strict'
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), Module = require('module')
const bundlePath = path.resolve(process.argv[2])
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'a01-ud-'))
const deep = () => new Proxy(function () {}, {
  get: (_t, p) => (p === 'then' ? undefined : p === Symbol.toPrimitive ? () => '' : deep()), apply: () => deep(), construct: () => deep()
})
const app = new Proxy({}, { get: (_t, p) => p === 'whenReady' ? () => new Promise(() => {}) : p === 'getPath' ? () => userData : p === 'requestSingleInstanceLock' ? () => true : p === 'getVersion' ? () => '0.0.0' : deep() })
const electronStub = new Proxy({}, {
  get: (_t, p) => p === 'app' ? app : p === 'BrowserWindow' ? { getAllWindows: () => [] }
    : p === 'safeStorage' ? { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(s), decryptString: (x) => x.toString() } : deep()
})
const req = Module.createRequire(bundlePath)
const m = { exports: {} }
const names = ['appOrchestrator', 'storageManager', 'executionEngine', 'authManager', 'futoddsApi', 'futoddsClient', 'botEngine', 'strategyEngine', 'betfairProvider', 'killSwitch', 'setActiveBookmaker']
const footer = `\n;module.exports.__a01 = { ${names.map((n) => `${n}: typeof ${n} === "undefined" ? undefined : ${n}`).join(', ')} };\n`
new Function('require', 'module', 'exports', '__dirname', '__filename', fs.readFileSync(bundlePath, 'utf8') + footer)(
  (id) => (id === 'electron' ? electronStub : req(id)), m, m.exports, path.dirname(bundlePath), bundlePath)
const b = m.exports.__a01

const realFetch = globalThis.fetch
let external = 0
globalThis.fetch = (input, init) => {
  if (new URL(String(input)).hostname !== '127.0.0.1') { external++; return Promise.reject(new Error('external address refused by the harness')) }
  return realFetch(input, init)
}
// `elapsed` moves the monotonic clock, `wall` the system clock.
const realNow = Date.now, realElapsed = performance.now.bind(performance)
let elapsed = 0, wall = 0
Date.now = () => realNow() + wall
performance.now = () => realElapsed() + elapsed
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

let pass = 0, fail = 0
const check = (name, cond) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`); cond ? pass++ : fail++ }
const print = console.log
console.info = console.warn = console.error = () => {}
console.log = (line) => { if (/^(PASS|FAIL|IN-PROCESS)/.test(line)) print(line) }

let answer = 'valid', requests = 0
const server = http.createServer((_req, res) => {
  requests++
  if (answer === 'network') return res.destroy()
  const status = answer === 'valid' ? 200 : answer.status
  res.writeHead(status, { 'Content-Type': 'application/json', Connection: 'close', ...(answer.retryAfter ? { 'Retry-After': String(answer.retryAfter) } : {}) })
  res.end(JSON.stringify(answer === 'valid' ? { success: true, data: [] } : { success: false, error: 'x' }))
})

async function main() {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const endpoint = `http://127.0.0.1:${server.address().port}/live`
  b.storageManager.setBookmaker('betfair')
  await b.appOrchestrator.initialize()
  clearInterval(b.appOrchestrator.killSwitchTimer)
  clearInterval(b.appOrchestrator.unmatchedRefreshTimer)
  b.appOrchestrator.bookmaker = 'betfair'
  b.setActiveBookmaker('betfair')
  b.authManager.setBookmaker('betfair')
  await b.authManager.storeTokenSecurely('harness-placeholder-not-a-token')

  let market = 0
  Object.assign(b.betfairProvider, {
    connect: async () => {}, clearMarketCache: () => {}, getBalance: async () => 10000,
    placeBet: async () => { throw new Error('the provider must never be called') },
    getMarketData: async (id) => ({ capturedAt: new Date().toISOString(), id, eventId: 'e', name: 'M', type: 'MATCH_ODDS', status: 'OPEN', selections: [{ id: 'x', name: 'X', layOdds: 2, layAvailable: 100, backOdds: 2, backAvailable: 100 }] })
  })
  b.strategyEngine.generateSignals = async () => [{ strategyId: 's' + ++market, strategyName: 'S', gameId: 'e', eventId: 'e', marketId: 'm' + market, marketName: 'M', selectionId: 'x', selectionName: 'X', side: 'BACK', odds: 2, orderOdds: 2, stake: 10, timestamp: new Date().toISOString(), reason: 't' }]
  /** One bot cycle; returns the number of simulated orders stored by it. */
  const cycle = async () => {
    const before = (await b.storageManager.getBets()).length
    await b.botEngine.runCycle([])
    return (await b.storageManager.getBets()).length - before
  }
  const settings = await b.storageManager.getSettings()
  const authorize = async () => {
    answer = 'valid'; b.futoddsApi.pause = null
    await b.authManager.refreshAuthorization(endpoint)
    await b.botEngine.start(endpoint, settings)
    b.futoddsClient.stopPolling() // the cycles are started by the harness
  }
  const session = () => b.authManager.getSession()
  const isSuspended = () => session().suspended === true && !session().authorized && session().tokenStored

  await authorize()
  check('counter-proof: authorized, bot running, simulated order stored', b.authManager.isAuthorized() && b.botEngine.isRunning() && (await cycle()) === 1)

  answer = 'network'
  await b.authManager.refreshAuthorization(endpoint)
  check('T-A01-01 connection lost: suspended, token kept, bot not stopped', isSuspended() && b.botEngine.isRunning())
  check('SIM: the bot places nothing during the suspension', (await cycle()) === 0 && b.botEngine.isRunning())
  answer = 'valid'
  await wait(5600)
  check('verified again by itself: authorized, and the running bot places again', b.authManager.isAuthorized() && b.botEngine.isRunning() && (await cycle()) === 1)

  for (const status of [429, 500, 503]) {
    await authorize()
    answer = { status }
    await b.authManager.refreshAuthorization(endpoint)
    check(`HTTP ${status}: suspended, bot not stopped, no order`, isSuspended() && b.botEngine.isRunning() && (await cycle()) === 0)
  }

  await authorize()
  answer = { status: 429, retryAfter: 8 }; requests = 0
  await b.authManager.refreshAuthorization(endpoint)
  answer = 'valid'; wall -= 3600000
  await b.authManager.refreshAuthorization(endpoint)
  await b.futoddsClient.fetchLiveGames(endpoint, 'harness-placeholder-not-a-token')
  await wait(6000)
  check('T-A01-02 429 with Retry-After 8: no request before the time, manual check and polling included', requests === 1 && isSuspended())
  await wait(2700)
  check('T-A01-02 after the time: one request, authorized', requests === 2 && b.authManager.isAuthorized())

  await authorize()
  answer = { status: 429 }
  await b.authManager.refreshAuthorization(endpoint)
  const wasSuspended = isSuspended()
  elapsed += 15 * 60000; wall -= 2 * 3600000
  await b.authManager.refreshAuthorization(endpoint)
  check('T-A01-04 temporary failure for 15 minutes, system clock moved back 2 hours: revoked, bot stopped, kill switch not involved',
    wasSuspended && !session().authorized && !session().suspended && !b.botEngine.isRunning() && !b.killSwitch.isActive())

  await authorize()
  answer = { status: 401 }
  await b.authManager.refreshAuthorization(endpoint)
  check('T-A01-03 401: revoked at once, bot stopped, kill switch AUTH_INVALID',
    !session().authorized && !session().suspended && session().tokenRejected === true && !b.botEngine.isRunning() && b.killSwitch.getState().record?.reason === 'AUTH_INVALID')
  check('no request to other addresses', external === 0)

  console.log(`IN-PROCESS TOTAL PASS=${pass} FAIL=${fail}`)
  b.authManager.stopPeriodicRefresh()
  await b.storageManager.close()
  fs.rmSync(userData, { recursive: true, force: true })
  process.exit(fail === 0 ? 0 : 1)
}
main().catch((e) => { console.log('FAIL  harness error ' + e.message); process.exit(2) })
