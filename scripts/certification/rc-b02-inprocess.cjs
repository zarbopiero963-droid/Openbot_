// RC-B02 in-process mock on the COMPILED main bundle: the bundle code is executed unmodified (only an
// export line is appended in memory) with an `electron` stub. The real compiled IPC handlers,
// AppOrchestrator, KillSwitch, StorageManager (real SQLite file in a temporary directory),
// ExecutionEngine and providers run; the browser sessions (only their page for the navigation cases), `fetch` and the credential stores are replaced
// by in-memory fakes that record every mutative request. Separate processes are used for the crash.
// No network, no account, placeholder credentials never sent anywhere.
// Evidence level 1 on the artifact (not SIM). LIVE OFF.
// Usage: node rc-b02-inprocess.cjs <path to out/main/index.js>
//        node rc-b02-inprocess.cjs <path to out/main/index.js> --activate <user data directory>
// (or, on an installed package: ELECTRON_RUN_AS_NODE=1 <openbot binary> rc-b02-inprocess.cjs <app.asar>/out/main/index.js)
'use strict'
const fs = require('fs'), os = require('os'), path = require('path'), Module = require('module')
const { spawnSync } = require('child_process')
const bundlePath = path.resolve(process.argv[2])
const phase = process.argv[3]
const userData = process.argv[4] ? path.resolve(process.argv[4]) : fs.mkdtempSync(path.join(os.tmpdir(), 'b02-ud-'))
const handlers = new Map()
// RC-B05: IPC answers only to the main frame of the main window, so the calls come from there.
const mainContents = { mainFrame: { url: require('url').pathToFileURL(path.join(path.dirname(bundlePath), '../renderer/index.html')).href }, on: () => {}, setWindowOpenHandler: () => {}, send: () => {} }
const ipcEvent = { sender: mainContents, senderFrame: mainContents.mainFrame }
class MainWindow { constructor() { this.webContents = mainContents } static getAllWindows() { return [] } on() {} isDestroyed() { return false } loadFile() {} loadURL() {} }
let mutations = [], authStatus = 0, onRequest = null
const res = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const deep = () => new Proxy(function () {}, {
  get: (_t, p) => (p === 'then' ? undefined : p === Symbol.toPrimitive ? () => '' : deep()), apply: () => deep(), construct: () => deep()
})
const app = new Proxy({}, { get: (_t, p) => p === 'whenReady' ? () => new Promise(() => {}) : p === 'getPath' ? () => userData : p === 'requestSingleInstanceLock' ? () => true : p === 'getVersion' ? () => '0.0.0' : deep() })
const betfairFetch = async (url, init) => {
  if (((init && init.method) || 'GET') === 'POST' && !String(url).includes('/imply')) mutations.push('betfair')
  // An order refused in words of the house: since RC-G04 an answer in an unknown format stops the next orders.
  const order = ((init && init.method) || 'GET') === 'POST' && !String(url).includes('/imply')
  return { ok: !authStatus, status: authStatus || 200, text: async () => order ? '{"error":{"message":"refused"}}' : '{}' }
}
const electronStub = new Proxy({}, {
  get: (_t, p) => p === 'app' ? app
    : p === 'ipcMain' ? { handle: (name, fn) => handlers.set(name, fn), on: () => {}, removeHandler: () => {} }
      : p === 'BrowserWindow' ? MainWindow
        : p === 'session' ? { fromPartition: () => ({ fetch: betfairFetch }) } : deep()
})
const req = Module.createRequire(bundlePath)
const fakeRequire = (id) => (id === 'electron' ? electronStub : req(id))
const m = { exports: {} }
const names = ['createMainWindow', 'registerIpcHandlers', 'appOrchestrator', 'storageManager', 'executionEngine', 'settlementService', 'killSwitch', 'realGate',
  'BetfairProvider', 'Ex96Provider', 'BetionalProvider', 'MagicMarketsProvider', 'BetdexProvider', 'FourcastersProvider',
  'betfairBrowser', 'externalChromeSession', 'ex96Session', 'betionalSession', 'magicApiKeyStore', 'betdexCredentialStore', 'fourcastersCredentialStores']
// killSwitch only exists from RC-B02 on: on an older bundle it is reported as missing, not a crash.
const footer = `\n;module.exports.__b02 = { ${names.map((n) => `${n}: typeof ${n} === "undefined" ? undefined : ${n}`).join(', ')} };\n`
new Function('require', 'module', 'exports', '__dirname', '__filename', fs.readFileSync(bundlePath, 'utf8') + footer)(fakeRequire, m, m.exports, path.dirname(bundlePath), bundlePath)
const b = m.exports.__b02

const GAME = 'a'.repeat(24), UREF = 'c'.repeat(32), UUID = '0f8fad5b-d9cb-469f-a165-70867728950e'
globalThis.fetch = async (input, init) => {
  const u = new URL(String(input)), p = u.pathname
  const mutative = ((init && init.method) || 'GET') === 'POST' && !/\/(sessions|betslips\/|user\/login)$/.test(p)
  if (onRequest) onRequest(p)
  if (mutative) { mutations.push(u.hostname + p); if (authStatus) return res(authStatus, { title: 'denied' }) }
  if (p.endsWith('/sessions')) return res(200, { sessions: [{ accessToken: 't', accessExpiresAt: '2099-01-01T00:00:00Z' }] })
  if (p.endsWith('/betslips/')) return res(200, { status: 'ok', data: { betslip_id: 'bs1' } })
  if (p.includes('/betslips/')) return res(200, { status: 'ok', data: { betslip_id: 'bs1', price_list: [{ effective: { price: 2, min: '1', max: '100' } }] } })
  if (p.includes('/v2/orders/')) return res(200, { status: 'ok', data: { order_id: 7, status: 'open' } })
  if (p.includes('getBetByUserReference')) return res(200, { data: { unmatched: [{ userReference: UREF, gameID: GAME, bet: 10, odds: 100 }], matched: [], graded: [] } })
  if (p.includes('/orders')) return res(200, { orders: [{ id: 'bo1', reference: 'r', walletId: 'app_wallet', stake: 10, remainingStake: 10, price: 2, status: 'Unmatched', side: 'For' }], trades: [], markets: [] })
  return res(200, {})
}
b.magicApiKeyStore.retrieve = () => 'harness-placeholder-not-a-key'
b.betdexCredentialStore.retrieve = () => ({ walletId: 'app_wallet', apiKey: 'harness-placeholder' })
for (const store of Object.values(b.fourcastersCredentialStores)) store.retrieve = () => ({ apiKey: '4ck_TESTKEY1_harness-placeholder' })
b.betfairBrowser.isConnected = () => true
b.betfairBrowser.getWebContents = () => null
b.externalChromeSession.hasOpenPage = () => false
b.ex96Session.isConnected = () => true
b.ex96Session.requestJson = async (p, o) => {
  if (onRequest) onRequest(p)
  if (o && o.method === 'POST') {
    mutations.push('ex96' + p)
    if (authStatus) return { ok: false, status: authStatus }
    return p.endsWith('placeBets') ? { ok: false, status: 0, error: 'lost' } : { ok: true, status: 200, data: { '1.2': { status: 'OK' } } }
  }
  return { ok: true, status: 200, data: { content: [{ offerId: 'of1', marketId: '1.2', selectionId: '3', side: 'BACK', price: 2, averagePrice: 0, offerState: 'PLACED', sizePlaced: 10, sizeMatched: 0, sizeRemaining: 10 }], last: true, totalElements: 1 } }
}
b.betionalSession.isConnected = () => true
b.betionalSession.fetchJson = async (p, o) => {
  const method = (o && o.method) || 'GET'
  if (method === 'GET') return { ok: true, status: 200, data: [] }
  mutations.push('betional ' + method)
  if (authStatus) return { ok: false, status: authStatus }
  return method === 'POST'
    ? { ok: true, status: 200, data: [{ id: 'o1', eventId: 'ev1', marketId: 'mk1', runnerId: 'r1', side: 'back', odds: 2, stake: 10, stakeMatched: 0, status: 'open' }] }
    : { ok: true, status: 200 }
}
const sleep = async () => {}
const on = (p) => Object.assign(p, { connected: true })
const order = (o) => ({ marketId: '1.2', selectionId: '3', eventId: 'e', side: 'BACK', odds: 2, stake: 10, orderType: 'LIMIT', ...o })
const magic = () => on(new b.MagicMarketsProvider({ sleep })), bdx = () => on(new b.BetdexProvider()), fc = () => on(new b.FourcastersProvider('fourcasters', { sleep }))
const paths = {
  'Betfair place': () => new b.BetfairProvider().placeBet(order({ clientReference: 'a'.repeat(32) })),
  '96EX place': () => new b.Ex96Provider({ sleep }).placeBet(order({})),
  '96EX cancel': () => new b.Ex96Provider({ sleep }).cancelBet('of1'),
  'Betional place': () => new b.BetionalProvider({ sleep }).placeBet(order({ marketId: 'ev1|mk1', selectionId: 'r1', persistenceType: 'PERSIST' })),
  'Betional cancel': () => new b.BetionalProvider({ sleep }).cancelBet('o1'),
  'Magic place': () => magic().placeBet(order({ marketId: 'fb|ev1|for,ml,h', selectionId: 'for,ml,h', clientReference: UUID })),
  'Magic cancel': () => magic().cancelBet('7'),
  'BetDEX place': () => bdx().placeBet(order({ marketId: 'betdex|ev|mk|oc', selectionId: 'oc', clientReference: 'ref' })),
  'BetDEX cancel': () => bdx().cancelBet('bo1'),
  'BetDEX cancelIfOpen': () => bdx().cancelIfOpen('bo1', 'test'),
  '4casters place': () => fc().placeBet(order({ selectionId: `${GAME}|moneyline|home`, clientReference: `${GAME}/${UREF}` })),
  '4casters cancel': () => fc().cancelBet(`${GAME}/${UREF}`),
  '4casters cancelIfOpen': () => fc().cancelIfOpen(`${GAME}/${UREF}`, 'test')
}
/** Runs every path; returns the names of those that sent at least one mutative request. */
async function sentBy() {
  const sent = []
  for (const [name, run] of Object.entries(paths)) {
    mutations = []
    try { await run() } catch (e) { sent.push(`${name} threw ${e.message}`) }
    if (mutations.length) sent.push(name)
  }
  return sent
}
const ipc = (name, ...args) => Promise.resolve().then(() => {
  const fn = handlers.get(name)
  if (!fn) throw new Error('missing IPC handler ' + name)
  return fn(ipcEvent, ...args)
})
const refused = (promise) => promise.then(() => false, (e) => !/missing IPC/.test(e.message))
const signal = (id) => ({ strategyId: 's', strategyName: 'S', gameId: id, eventId: id, marketId: 'm', marketName: 'M', selectionId: 'x', selectionName: 'X', side: 'BACK', odds: 2, orderOdds: 2, stake: 5, timestamp: '2026-12-21T10:00:00.000Z', reason: 't' })

let pass = 0, fail = 0
const check = (name, cond) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`); cond ? pass++ : fail++ }
const quiet = () => { console.info = console.warn = console.error = () => {} }

async function start() {
  b.createMainWindow()
  b.registerIpcHandlers()
  b.storageManager.setBookmaker('betfair')
  const status = await b.storageManager.initialize(userData)
  if (!status.initialized) throw new Error('storage: ' + status.error)
}

async function activateAndDie() {
  await start()
  const state = await ipc('app:activate-kill-switch')
  fs.writeSync(1, `ACTIVATED ${state.active} ${state.record && state.record.reason}\n`)
  process.kill(process.pid, 'SIGKILL')
  await new Promise(() => {})
}

/** A REAL placement whose process dies while the provider is being called. */
async function placeAndDie() {
  await start()
  b.executionEngine.setMode('REAL', { restore: true })
  await openGate()
  const dying = { placeBet: async () => { fs.writeSync(1, 'PLACING\n'); process.kill(process.pid, 'SIGKILL'); await new Promise(() => {}) } }
  await b.executionEngine.execute(signal('lost'), dying, b.storageManager, 'A v B', 'M')
}
const inChild = (option, dir) => spawnSync(process.execPath, [__filename, bundlePath, option, dir], { encoding: 'utf8', timeout: 60000 })
const isOn = (reason) => Boolean(b.killSwitch && b.killSwitch.getState().active && (!reason || b.killSwitch.getState().record.reason === reason))
// Since RC-B03 an order also needs LIVE enabled and REAL confirmed: opened here, in the temporary database only.
const openGate = async () => { if (!b.realGate) return; await b.storageManager.setLiveEnabled(true); b.realGate.setLive(true); b.realGate.setMode('REAL', true) }
const turnOff = () => { if (isOn()) b.killSwitch.clear(b.killSwitch.getState().record.id) }

/** Real compiled session, simulated page: `activate` runs while the page navigates before the write. */
async function whileNavigating(session, home, frameUrl, run, activate, navigation) {
  const own = { ensurePage: session.ensurePage, fetchJson: session.fetchJson, requestJson: session.requestJson }
  let url = 'about:blank', navigations = 0
  const sent = []
  const evaluate = async (_fn, ...args) => {
    const [target, method] = frameUrl ? args.slice(1) : args
    if (method === 'GET') {
      url = 'about:blank'
      return frameUrl
        ? { status: 200, text: JSON.stringify({ content: [{ offerId: 'of1', marketId: '1.2', selectionId: '3', side: 'BACK', price: 2, averagePrice: 0, offerState: 'PLACED', sizePlaced: 10, sizeMatched: 0, sizeRemaining: 10 }], last: true, totalElements: 1 }) }
        : { ok: true, status: 200, data: [] }
    }
    sent.push(method + ' ' + target)
    // Not confirmed: the counter-proof ends here, without following the order.
    return frameUrl ? { status: 500, text: '' } : { ok: false, status: 500 }
  }
  const page = { isClosed: () => false, url: () => url, evaluate, goto: async () => { if (++navigations === navigation && activate && b.killSwitch) b.killSwitch.activate('MANUAL', 'navigation'); url = home }, frames: () => (url === home ? [{ url: () => frameUrl, evaluate }] : []) }
  delete session.fetchJson
  delete session.requestJson
  session.ensurePage = async () => page
  try { await run() } catch (e) { sent.push('threw ' + e.message) }
  delete session.ensurePage
  for (const [key, value] of Object.entries(own)) if (key !== 'ensurePage' && value) session[key] = value
  return sent
}

async function main() {
  const child = spawnSync(process.execPath, [__filename, bundlePath, '--activate', userData], { encoding: 'utf8', timeout: 60000 })
  check('compiled: IPC activation in process A, then SIGKILL', /ACTIVATED true MANUAL/.test(child.stdout) && child.signal === 'SIGKILL')
  if (!b.killSwitch) { console.log('  no kill switch in this bundle') }
  await start()
  const state = await ipc('app:get-kill-switch').catch(() => ({}))
  check('compiled: after the crash and a restart the switch is still ON (flag file and database row)', state.active === true && state.record.reason === 'MANUAL')

  let sent = await sentBy()
  check(`compiled: ON -> 0 mutative requests on ${Object.keys(paths).length} provider paths${sent.length ? ' — sent: ' + sent.join(', ') : ''}`, sent.length === 0)

  let placed = 0
  const fake = { placeBet: async () => { placed++; return { success: true, status: 'ACCEPTED', betId: 'x' } }, getMarketData: async () => null }
  const sim = await b.executionEngine.execute(signal('sim'), fake, b.storageManager, 'A v B', 'M').catch((e) => ({ error: e.message }))
  b.executionEngine.setMode('REAL')
  const mode = b.executionEngine.getMode()
  b.executionEngine.setMode('REAL', { restore: true })
  const real = await b.executionEngine.execute(signal('real'), fake, b.storageManager, 'A v B', 'M').catch((e) => ({ error: e.message }))
  b.executionEngine.setMode('SIMULATION')
  const blocked = (r) => r.status === 'REJECTED' && r.rejectionEvidence && r.rejectionEvidence.reason === 'KILL_SWITCH'
  check('compiled: ON -> SIM order blocked in the execution engine', blocked(sim))
  check('compiled: ON -> REAL order blocked in the execution engine, provider not called', blocked(real) && placed === 0)
  check('compiled: ON -> switching to REAL refused', mode === 'SIMULATION')
  const guard = b.settlementService.mayAutoMutateOrder({ id: 'none' }, { getAutoMutationGuard: () => ({ exists: true, recovered: false, uncertain: false }) }, false)
  check('compiled: ON -> automatic settlement cancellation not allowed', guard === false)

  const id = state.record && state.record.id
  const noConfirm = await refused(ipc('app:deactivate-kill-switch', id, false))
  const wrongId = await refused(ipc('app:deactivate-kill-switch', 'other', true))
  const still = (await ipc('app:get-kill-switch').catch(() => ({}))).active
  check('compiled: deactivation refused without confirmation or for another activation', noConfirm && wrongId && still === true)
  const off = await ipc('app:deactivate-kill-switch', id, true).catch(() => ({}))
  check('compiled: explicit confirmed deactivation -> OFF', off.active === false)

  await openGate()
  sent = await sentBy()
  check(`compiled: counter-proof, OFF -> every path sends (${sent.length}/${Object.keys(paths).length})`, sent.length === Object.keys(paths).length)

  let mid = null
  onRequest = (p) => { if (p.startsWith('/customer/api/myBets') && b.killSwitch) b.killSwitch.activate('MANUAL', 'mid-flight') }
  mutations = []
  mid = await paths['96EX place']()
  onRequest = null
  check('compiled: activation during the preliminary reads of a placement -> not sent', blocked(mid) && mutations.length === 0)
  if (b.killSwitch) b.killSwitch.clear(b.killSwitch.getState().record.id)

  await openGate()
  authStatus = 403
  mutations = []
  await paths['Magic place']()
  authStatus = 0
  const auto = await ipc('app:get-kill-switch').catch(() => ({}))
  check('compiled: HTTP 403 on an order -> automatic activation (AUTH_INVALID), 1 request', mutations.length === 1 && auto.active === true && auto.record.reason === 'AUTH_INVALID')

  turnOff()

  const betional = [b.betionalSession, 'https://betional.com/', null], ex96 = [b.ex96Session, 'https://96ex.one/game_play2/Exchange', 'https://ex.96ex.one/']
  await openGate()
  for (const [name, args, navigation] of [['Betional place', betional, 2], ['Betional cancel', betional, 1], ['96EX place', ex96, 2], ['96EX cancel', ex96, 2]]) {
    const off = await whileNavigating(...args, paths[name], false, navigation)
    turnOff()
    await openGate()
    const during = await whileNavigating(...args, paths[name], true, navigation)
    check(`compiled: real session, ${name}: sent with OFF (${off.length}), activation during the navigation -> ${during.length} requests`, off.length > 0 && during.length === 0 && isOn('MANUAL'))
    turnOff()
    await openGate()
  }

  const other = inChild('--activate', userData)
  sent = await sentBy()
  check('compiled: activation by a second process -> this running process sends nothing', /ACTIVATED true/.test(other.stdout) && sent.length === 0 && isOn('MANUAL'))
  await b.storageManager.close()

  const flag = path.join(userData, 'openbot.db.kill-switch.json')
  fs.rmSync(flag, { force: true })
  await b.storageManager.initialize(userData)
  check('compiled: flag file removed, database row ON -> still ON after a restart', isOn())
  await b.storageManager.close()
  fs.writeFileSync(flag, '{ damaged')
  check('compiled: damaged flag file -> ON', isOn('STATE_UNREADABLE'))

  const lost = fs.mkdtempSync(path.join(os.tmpdir(), 'b02-lost-'))
  const died = inChild('--place-and-die', lost)
  placed = 0
  await b.storageManager.initialize(lost)
  b.executionEngine.setMode('REAL', { restore: true })
  await openGate()
  const next = await b.executionEngine.execute(signal('next'), fake, b.storageManager, 'C v D', 'M').catch((e) => ({ error: e.message }))
  b.executionEngine.setMode('SIMULATION')
  check('compiled: SIGKILL during a REAL placement (fake provider), restart -> next order not sent, automatic activation',
    /PLACING/.test(died.stdout) && died.signal === 'SIGKILL' && blocked(next) && placed === 0 && isOn('AMBIGUOUS_UNRESOLVED'))
  turnOff()
  await b.storageManager.close()

  const db = path.join(lost, 'openbot.db'), bytes = fs.readFileSync(db), size = bytes.readUInt16BE(16)
  bytes.fill(0, size * 2, size * 3)
  fs.writeFileSync(db, bytes)
  fs.rmSync(db + '.kill-switch.json', { force: true })
  await b.storageManager.initialize(lost)
  check('compiled: damaged database at start-up -> automatic activation', isOn('DB_INTEGRITY'))
  await b.storageManager.close().catch(() => {})
  fs.rmSync(lost, { recursive: true, force: true })

  console.log(`IN-PROCESS TOTAL PASS=${pass} FAIL=${fail}`)
  fs.rmSync(userData, { recursive: true, force: true })
  process.exit(fail === 0 ? 0 : 1)
}
quiet()
;(phase === '--activate' ? activateAndDie() : phase === '--place-and-die' ? placeAndDie() : main()).catch((e) => { console.log('FAIL  harness error ' + e.message); process.exit(2) })
