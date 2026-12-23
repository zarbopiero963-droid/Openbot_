// RC-B03 in-process mock on the COMPILED main bundle (same harness technique as rc-b02-inprocess.cjs): the
// real compiled IPC handlers, AppOrchestrator, RealGate, StorageManager (real SQLite file in a temporary
// directory), ExecutionEngine, SettlementService and providers run; browser sessions, `fetch` and credential
// stores are in-memory fakes that record every mutative request. A separate process is used for the restart.
// No network, no account, placeholder credentials never sent anywhere.
// Evidence level 1 on the artifact (not SIM). LIVE is enabled only on the temporary database of this run.
// Usage: node rc-b03-inprocess.cjs <path to out/main/index.js>
// (or, on an installed package: ELECTRON_RUN_AS_NODE=1 <openbot binary> rc-b03-inprocess.cjs <app.asar>/out/main/index.js)
'use strict'
const fs = require('fs'), os = require('os'), path = require('path'), Module = require('module')
const { spawnSync } = require('child_process')
const bundlePath = path.resolve(process.argv[2])
const phase = process.argv[3]
const userData = process.argv[4] ? path.resolve(process.argv[4]) : fs.mkdtempSync(path.join(os.tmpdir(), 'b03-ud-'))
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
        : p === 'session' ? { fromPartition: () => new Proxy({}, { get: (_o, key) => (key === 'fetch' ? betfairFetch : deep()) }) } : deep()
})
const req = Module.createRequire(bundlePath)
const fakeRequire = (id) => (id === 'electron' ? electronStub : req(id))
const m = { exports: {} }
const names = ['createMainWindow', 'registerIpcHandlers', 'appOrchestrator', 'storageManager', 'executionEngine', 'settlementService', 'killSwitch', 'realGate',
  'BetfairProvider', 'Ex96Provider', 'BetionalProvider', 'MagicMarketsProvider', 'BetdexProvider', 'FourcastersProvider',
  'betfairBrowser', 'authManager', 'externalChromeSession', 'ex96Session', 'betionalSession', 'magicApiKeyStore', 'betdexCredentialStore', 'fourcastersCredentialStores']
// realGate only exists from RC-B03 on: on an older bundle it is reported as missing, not a crash.
const footer = `\n;module.exports.__b03 = { ${names.map((n) => `${n}: typeof ${n} === "undefined" ? undefined : ${n}`).join(', ')} };\n`
new Function('require', 'module', 'exports', '__dirname', '__filename', fs.readFileSync(bundlePath, 'utf8') + footer)(fakeRequire, m, m.exports, path.dirname(bundlePath), bundlePath)
const b = m.exports.__b03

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
const quiet = () => {
  const print = console.log
  console.info = console.warn = console.error = () => {}
  console.log = (line) => { if (/^(PASS|FAIL|IN-PROCESS)/.test(line)) print(line) }
}

// An authorised Futodds session is a precondition of REAL and of the bot, not what is tested here.
Object.assign(b.authManager, { isAuthorized: () => true, restoreSession: async () => ({ valid: false }), setBookmaker: () => {}, startPeriodicRefresh: () => {}, getStoredToken: async () => null })

async function start() {
  b.createMainWindow()
  b.registerIpcHandlers()
  b.storageManager.setBookmaker('betfair')
  const status = await b.storageManager.initialize(userData)
  if (!status.initialized) throw new Error('storage: ' + status.error)
}

const PHRASE = 'ATIVAR LIVE'
const gate = () => ipc('app:get-real-gate').catch(() => ({}))
const saveSettings = async (o) => b.storageManager.saveSettings({ ...(await b.storageManager.getSettings()), ...o })

/** First process: the user enables LIVE, confirms REAL and saves it as the default, then the process ends. */
async function confirmAndExit() {
  await start()
  await ipc('app:set-live', true, PHRASE).catch(() => {}) // missing on an older bundle
  const mode = await ipc('app:set-mode', 'REAL', true)
  await saveSettings({ defaultMode: 'REAL', autoStartBot: true })
  fs.writeSync(1, `CONFIRMED ${mode} ${(await gate()).operative}\n`)
  await b.storageManager.close()
  process.exit(0)
}

async function main() {
  await start()
  const total = Object.keys(paths).length
  let placed = 0
  const fake = { placeBet: async () => { placed++; return { success: true, status: 'ACCEPTED', betId: 'x' } }, getMarketData: async () => null }
  const execute = (id) => b.executionEngine.execute(signal(id), fake, b.storageManager, 'A v B', 'M').catch((e) => ({ error: e.message }))
  const blocked = (r) => r.status === 'REJECTED' && Boolean(r.rejectionEvidence) && r.rejectionEvidence.reason === 'REAL_DISABLED' && r.placementMode === 'REAL'
  const guard = () => b.settlementService.mayAutoMutateOrder({ id: 'none' }, { getAutoMutationGuard: () => ({ exists: true, recovered: false, uncertain: false }) }, false)
  const closed = async (name) => {
    const sent = await sentBy()
    check(`compiled: ${name} -> 0 mutative requests on ${total} provider paths${sent.length ? ' - sent: ' + sent.join(', ') : ''}`, sent.length === 0)
    check(`compiled: ${name} -> automatic settlement cancellation not allowed`, guard() === false)
  }

  check('compiled: new database -> LIVE off', (await gate()).live === false)
  await closed('LIVE off, SIMULATION')
  check('compiled: set-mode REAL confirmed with LIVE off -> refused', (await ipc('app:set-mode', 'REAL', true)) === 'SIMULATION')
  b.executionEngine.setMode('REAL', { restore: true })
  const off = await execute('off')
  check('compiled: saved REAL with LIVE off -> order REJECTED in the engine, provider not called', blocked(off) && placed === 0)
  await closed('LIVE off, saved REAL')
  b.executionEngine.setMode('SIMULATION')

  check('compiled: set-live without the exact phrase -> refused', await refused(ipc('app:set-live', true, 'ativar live')) && (await gate()).live === false)
  const on = await ipc('app:set-live', true, PHRASE).catch(() => ({}))
  check('compiled: set-live with the phrase -> LIVE on, still SIMULATION and not operative', on.live === true && on.mode === 'SIMULATION' && on.operative === false)
  await closed('LIVE on, SIMULATION')
  b.executionEngine.setMode('REAL', { restore: true })
  const restored = await execute('restored')
  check('compiled: LIVE on, REAL only restored -> order REJECTED, provider not called', blocked(restored) && placed === 0)
  await closed('LIVE on, REAL not confirmed')
  b.executionEngine.setMode('SIMULATION')
  check('compiled: set-mode REAL without confirmation -> refused', (await ipc('app:set-mode', 'REAL')) === 'SIMULATION')
  check('compiled: REAL as saved default without confirmation -> refused', await refused(ipc('app:save-settings', { defaultMode: 'REAL' })))

  const real = await ipc('app:set-mode', 'REAL', true)
  check('compiled: counter-proof, confirmed REAL -> operative', real === 'REAL' && (await gate()).operative === true)
  const sent = await sentBy()
  check(`compiled: counter-proof, confirmed REAL -> every path sends (${sent.length}/${total})`, sent.length === total)
  const ok = await execute('ok')
  check('compiled: counter-proof, confirmed REAL -> the engine calls the provider, placementMode REAL', ok.success === true && placed === 1 && ok.placementMode === 'REAL')

  const leaving = { ...fake, placeBet: async () => { b.executionEngine.setMode('SIMULATION'); return { success: true, status: 'ACCEPTED', betId: 'y' } } }
  const kept = await b.executionEngine.execute(signal('leaving'), leaving, b.storageManager, 'A v B', 'M')
  check('compiled: mode changed during the placement -> the result keeps placementMode REAL', kept.placementMode === 'REAL' && b.executionEngine.getMode() === 'SIMULATION')

  const late = []
  for (const [name, run] of Object.entries(paths).filter(([key]) => key.endsWith(' place'))) {
    await ipc('app:set-mode', 'REAL', true)
    mutations = []
    const inPlacement = b.realGate ? b.realGate.runPlacement.bind(b.realGate) : (place) => place()
    const result = await inPlacement(async () => { b.executionEngine.setMode('SIMULATION'); return run() }).catch((e) => ({ error: e.message }))
    if (mutations.length || !result.rejectionEvidence || result.rejectionEvidence.reason !== 'REAL_DISABLED') late.push(name)
  }
  check(`compiled: REAL left while an order is being prepared -> not sent on 6 providers${late.length ? ' - sent: ' + late.join(', ') : ''}`, late.length === 0)

  await ipc('app:set-mode', 'REAL', true)
  await ipc('app:set-live', false).catch(() => {})
  await closed('LIVE turned off again')
  await b.storageManager.close()

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'b03-restart-'))
  const first = spawnSync(process.execPath, [__filename, bundlePath, '--confirm-and-exit', dir], { encoding: 'utf8', timeout: 60000 })
  await b.storageManager.initialize(dir)
  let starts = 0
  b.appOrchestrator.startBot = async () => { starts++ }
  b.appOrchestrator.startUnmatchedRefresh = () => {}
  b.betfairBrowser.checkSession = async () => ({ status: 'connected' })
  const select = async () => { try { return await b.appOrchestrator.selectBookmaker('betfair') } finally { await new Promise((r) => setTimeout(r, 300)) } }
  const mode = await select()
  const after = await gate()
  check('compiled: LIVE and REAL confirmed in process A, restart -> REAL kept but not operative', /CONFIRMED REAL true/.test(first.stdout) && mode === 'REAL' && after.live === true && after.operative === false)
  check('compiled: bookmaker chosen with defaultMode REAL and autoStartBot -> bot not started', starts === 0)
  await closed('after the restart')
  await saveSettings({ defaultMode: 'SIMULATION' })
  await select()
  check('compiled: counter-proof, defaultMode SIMULATION and autoStartBot -> bot started', starts === 1)
  await b.storageManager.close()
  fs.rmSync(dir, { recursive: true, force: true })

  console.log(`IN-PROCESS TOTAL PASS=${pass} FAIL=${fail}`)
  fs.rmSync(userData, { recursive: true, force: true })
  process.exit(fail === 0 ? 0 : 1)
}
quiet()
;(phase === '--confirm-and-exit' ? confirmAndExit() : main()).catch((e) => { console.log('FAIL  harness error ' + e.message); process.exit(2) })
