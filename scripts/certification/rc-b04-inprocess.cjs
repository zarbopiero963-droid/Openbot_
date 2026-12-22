// RC-B04 in-process mock on the COMPILED main bundle (same technique as rc-b03-inprocess.cjs): the real compiled
// ExecutionEngine, RiskManager, StorageManager (real SQLite file in a temporary directory), IPC handlers and
// providers run; browser sessions, `fetch` and credential stores are in-memory fakes that record every mutative
// request. Separate processes are used for the restart and for two concurrent orders.
// No network, no account, placeholder credentials never sent anywhere.
// Evidence level 1 on the artifact (not SIM). LIVE is enabled only on the temporary databases of this run.
// Usage: node rc-b04-inprocess.cjs <path to out/main/index.js>
// (or, on an installed package: ELECTRON_RUN_AS_NODE=1 <openbot binary> rc-b04-inprocess.cjs <app.asar>/out/main/index.js)
'use strict'
const fs = require('fs'), os = require('os'), path = require('path'), Module = require('module')
const { spawn } = require('child_process')
const bundlePath = path.resolve(process.argv[2])
const phase = process.argv[3]
const userData = process.argv[4] ? path.resolve(process.argv[4]) : fs.mkdtempSync(path.join(os.tmpdir(), 'b04-ud-'))
const handlers = new Map()
// RC-B05: IPC answers only to the main frame of the main window, so the calls come from there.
const mainContents = { mainFrame: { url: require('url').pathToFileURL(path.join(path.dirname(bundlePath), '../renderer/index.html')).href }, on: () => {}, setWindowOpenHandler: () => {}, send: () => {} }
const ipcEvent = { sender: mainContents, senderFrame: mainContents.mainFrame }
class MainWindow { constructor() { this.webContents = mainContents } static getAllWindows() { return [] } on() {} isDestroyed() { return false } loadFile() {} loadURL() {} }
let mutations = [], authStatus = 0, onRequest = null, magicPrice = 2, magicStatus = 'open'
const res = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const deep = () => new Proxy(function () {}, {
  get: (_t, p) => (p === 'then' ? undefined : p === Symbol.toPrimitive ? () => '' : deep()), apply: () => deep(), construct: () => deep()
})
const app = new Proxy({}, { get: (_t, p) => p === 'whenReady' ? () => new Promise(() => {}) : p === 'getPath' ? () => userData : p === 'requestSingleInstanceLock' ? () => true : p === 'getVersion' ? () => '0.0.0' : deep() })
const betfairFetch = async (url, init) => {
  if (((init && init.method) || 'GET') === 'POST' && !String(url).includes('/imply')) mutations.push('betfair')
  return { ok: !authStatus, status: authStatus || 200, text: async () => '{}' }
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
  'betfairBrowser', 'authManager', 'externalChromeSession', 'ex96Session', 'betionalSession', 'magicApiKeyStore', 'betdexCredentialStore', 'fourcastersCredentialStores', 'runSql']
const footer = `\n;module.exports.__b04 = { ${names.map((n) => `${n}: typeof ${n} === "undefined" ? undefined : ${n}`).join(', ')} };\n`
new Function('require', 'module', 'exports', '__dirname', '__filename', fs.readFileSync(bundlePath, 'utf8') + footer)(fakeRequire, m, m.exports, path.dirname(bundlePath), bundlePath)
const b = m.exports.__b04

const GAME = 'a'.repeat(24), UREF = 'c'.repeat(32), UUID = '0f8fad5b-d9cb-469f-a165-70867728950e'
globalThis.fetch = async (input, init) => {
  const u = new URL(String(input)), p = u.pathname
  const mutative = ((init && init.method) || 'GET') === 'POST' && !/\/(sessions|betslips\/|user\/login)$/.test(p)
  if (onRequest) onRequest(p)
  if (mutative) { mutations.push(u.hostname + p); if (authStatus) return res(authStatus, { title: 'denied' }) }
  if (p.endsWith('/sessions')) return res(200, { sessions: [{ accessToken: 't', accessExpiresAt: '2099-01-01T00:00:00Z' }] })
  if (p.endsWith('/betslips/')) return res(200, { status: 'ok', data: { betslip_id: 'bs1' } })
  if (p.includes('/betslips/')) return res(200, { status: 'ok', data: { betslip_id: 'bs1', price_list: [{ effective: { price: magicPrice, min: '1', max: '100' } }] } })
  if (p.includes('/v2/orders/')) return res(200, { status: 'ok', data: { order_id: 7, status: magicStatus } })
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
    return p.endsWith('placeBets') ? { ok: false, status: 0, error: 'lost' } : { ok: true, status: 200, data: {} }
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
const ipc = (name, ...args) => Promise.resolve().then(() => {
  const fn = handlers.get(name)
  if (!fn) throw new Error('missing IPC handler ' + name)
  return fn(ipcEvent, ...args)
})
const signal = (o) => ({ strategyId: 's', strategyName: 'S', gameId: 'e', eventId: 'e', marketId: 'm', marketName: 'M', selectionId: 'x', selectionName: 'X', side: 'BACK', odds: 2, orderOdds: 2, stake: 10, timestamp: '2026-12-22T10:00:00.000Z', reason: 't', ...o })
const places = {
  Betfair: (o) => new b.BetfairProvider().placeBet(order({ clientReference: 'a'.repeat(32), ...o })),
  '96EX': (o) => new b.Ex96Provider({ sleep }).placeBet(order(o)),
  Betional: (o) => new b.BetionalProvider({ sleep }).placeBet(order({ marketId: 'ev1|mk1', selectionId: 'r1', persistenceType: 'PERSIST', ...o })),
  Magic: (o) => magic().placeBet(order({ marketId: 'fb|ev1|for,ml,h', selectionId: 'for,ml,h', clientReference: UUID, ...o })),
  BetDEX: (o) => bdx().placeBet(order({ marketId: 'betdex|ev|mk|oc', selectionId: 'oc', clientReference: 'ref', ...o })),
  '4casters': (o) => fc().placeBet(order({ selectionId: `${GAME}|moneyline|home`, clientReference: `${GAME}/${UREF}`, ...o }))
}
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


let calls = []
const market = { get capturedAt() { return new Date().toISOString() }, id: 'm', eventId: 'e', name: 'M', type: 'MATCH_ODDS', status: 'OPEN', selections: [{ id: 'x', name: 'X', layOdds: 2, layAvailable: 100, backOdds: 2, backAvailable: 100 }] }
const fake = { placeBet: async (request) => { calls.push(request); return { success: true, status: 'ACCEPTED', betId: 'p' + calls.length } }, getMarketData: async (id) => ({ ...market, id }) }
const execute = async (o) => {
  calls = []
  const result = await b.executionEngine.execute(signal(o), fake, b.storageManager, 'A v B', 'M').catch((e) => ({ error: e.message }))
  return { calls: calls.length, request: calls[0], ok: result.success === true, limited: Boolean(result.rejectionEvidence) && result.rejectionEvidence.reason === 'RISK_LIMIT' }
}
const refusedByLimit = (r) => r.limited && r.calls === 0
const defaults = { maxStake: 500, maxExposure: 1000, maxDailyLoss: 1000, dailyLimit: 100, maxBetsPerGame: 1, maxSimultaneousBets: 5 }
const limits = (o) => b.storageManager.saveSettings({ ...defaults, ...o })
let row = 0
const store = (o) => b.storageManager.saveBet({ id: 'r' + ++row, strategyId: 'other', strategyName: 'O', eventId: 'e2', eventName: 'C v D', marketId: 'm' + row, marketName: 'M', selectionId: 'x', selectionName: 'X', side: 'BACK', odds: 2, stake: 10, status: 'ACCEPTED', mode: 'REAL', placedAt: new Date().toISOString(), externalBetId: 'p' + row, ...o }, 'key-' + row)
const clear = async () => b.runSql('DELETE FROM bets') // direct: clearing the history keeps the rows the limits need
const real = async () => { await ipc('app:set-live', true, 'ATIVAR LIVE').catch(() => {}); return ipc('app:set-mode', 'REAL', true) }

/** Separate process: one order of 10 on the given market, then exit. An optional maxExposure is saved first. */
async function orderAndExit() {
  await start()
  await real()
  if (process.argv[6]) await limits({ maxExposure: Number(process.argv[6]) })
  const result = await execute({ marketId: process.argv[5] })
  fs.writeSync(1, `ORDER ${result.ok ? 'SENT' : result.limited ? 'LIMITED' : 'OTHER'}\n`)
  await b.storageManager.close()
  process.exit(0)
}
const child = (dir, marketId) => new Promise((resolve) => {
  const proc = spawn(process.execPath, [__filename, bundlePath, '--order', dir, marketId], { timeout: 60000 })
  let out = ''
  proc.stdout.on('data', (chunk) => { out += chunk })
  proc.on('close', () => resolve((out.match(/ORDER (\w+)/) || [])[1]))
  proc.on('error', () => resolve('ERROR'))
})

async function main() {
  await start()
  check('compiled: new database -> documented default for the daily loss', (await b.storageManager.getSettings()).maxDailyLoss === 1000)
  check('compiled: precondition, LIVE and REAL confirmed on the temporary database', (await real()) === 'REAL')

  await limits({ maxStake: 10 })
  const over = await execute({ stake: 10.01 })
  check('compiled: stake above the maximum -> refused, provider not called, nothing stored', refusedByLimit(over) && (await b.storageManager.getBets()).length === 0)
  check('compiled: counter-proof, stake at the maximum -> sent', (await execute({})).calls === 1)
  await clear()

  await limits({ maxExposure: 100 })
  await store({ side: 'LAY', odds: 5, stake: 15, status: 'UNMATCHED' })
  check('compiled: open LAY of 60 at risk plus 41 -> refused', refusedByLimit(await execute({ side: 'LAY', odds: 5.1, orderOdds: 5.1 })))
  const fits = await execute({ side: 'LAY', odds: 5, orderOdds: 5 })
  check('compiled: counter-proof, open LAY of 60 at risk plus 40 -> sent, the adapter may risk 40', fits.calls === 1 && Math.abs(fits.request.maxLiability - 40) < 1e-6)
  await clear()

  await limits({ maxExposure: 15 })
  await store({ status: 'UNKNOWN' })
  check('compiled: an uncertain order counts in the exposure', refusedByLimit(await execute({})))
  await clear()
  await store({ mode: 'SIMULATION' })
  check('compiled: SIM exposure does not limit REAL', (await execute({})).calls === 1)
  b.executionEngine.setMode('SIMULATION')
  check('compiled: SIM orders have the same limits', refusedByLimit(await execute({ marketId: 'sim' })))
  await clear()
  check('compiled: counter-proof, SIM order within the limits -> accepted, provider not called', await execute({ marketId: 'sim' }).then((r) => r.ok && r.calls === 0))
  await real()
  await clear()

  await limits({ maxDailyLoss: 100 })
  await store({ status: 'SETTLED', result: -95, settledAt: new Date().toISOString(), placedAt: '2026-01-02T10:00:00.000Z' })
  await store({ status: 'SETTLED', result: 500, settledAt: new Date().toISOString(), mode: 'SIMULATION' })
  check('compiled: loss of today plus the new risk above the daily maximum -> refused', refusedByLimit(await execute({})))
  check('compiled: counter-proof, within the daily maximum -> sent', (await execute({ stake: 5 })).calls === 1)
  await clear()

  await limits({ maxExposure: 15 })
  await store({ status: 'UNKNOWN' })
  await store({ status: 'SETTLED', result: -5, settledAt: '2026-01-02T12:00:00.000Z', placedAt: '2026-01-02T10:00:00.000Z' })
  const cleared = await ipc('bets:clear', (await b.storageManager.getBets()).map((bet) => bet.id))
  check('compiled: clearing the history deletes the old settled order, keeps the uncertain one and its exposure', cleared === 1 && refusedByLimit(await execute({})))
  await clear()

  await limits({ maxSimultaneousBets: 1 })
  await store({ strategyId: 's' })
  check('compiled: open orders per strategy -> refused', refusedByLimit(await execute({})))
  await clear()
  const open = []
  for (const key of Object.keys(defaults)) { await limits({ [key]: Number.NaN }); if (!refusedByLimit(await execute({}))) open.push(key); await clear() }
  check(`compiled: each limit invalid in the database -> refused${open.length ? ' - sent with: ' + open.join(', ') : ''}`, open.length === 0)
  await limits({})

  const sent = [], notSent = []
  for (const [name, place] of Object.entries(places)) {
    mutations = []
    // RC-D01: Magic Markets sends no LAY, so its limit is checked on a BACK of 20.
    const risky = name === 'Magic' ? { stake: 20 } : { side: 'LAY', odds: 3 }
    const result = await place({ ...risky, maxLiability: 19.99 })
    if (mutations.length || !result.rejectionEvidence || result.rejectionEvidence.reason !== 'RISK_LIMIT') sent.push(name)
    mutations = []
    await place({ ...risky, maxLiability: 20 })
    if (!mutations.length) notSent.push(name)
  }
  check(`compiled: order riskier than allowed -> not sent by the 6 adapters${sent.length ? ' - sent: ' + sent.join(', ') : ''}`, sent.length === 0)
  check(`compiled: counter-proof, order at the allowed risk -> sent by the 6 adapters${notSent.length ? ' - not sent: ' + notSent.join(', ') : ''}`, notSent.length === 0)
  magicPrice = 5; magicStatus = 'done'; mutations = []
  const lay = await places.Magic({ side: 'LAY', exchangeMode: 'take_only', maxLiability: 1000 })
  check('compiled: Magic Markets, LAY -> not sent (RC-D01)', mutations.length === 0 && lay.rejectionEvidence.reason === 'ORDER_NOT_SUPPORTED')
  await limits({ maxExposure: 15 })
  await b.storageManager.close()

  const first = await child(userData, 'restart-a'), second = await child(userData, 'restart-b')
  check(`compiled: order sent by process A, restart -> process B refused by the limit (${first}, ${second})`, first === 'SENT' && second === 'LIMITED')
  await b.storageManager.initialize(userData)
  await clear()
  await b.storageManager.close()
  const both = (await Promise.all([child(userData, 'same-a'), child(userData, 'same-b')])).sort()
  check(`compiled: two processes at the same time -> only one order sent (${both.join(', ')})`, both.join() === 'LIMITED,SENT')

  console.log(`IN-PROCESS TOTAL PASS=${pass} FAIL=${fail}`)
  fs.rmSync(userData, { recursive: true, force: true })
  process.exit(fail === 0 ? 0 : 1)
}
quiet()
;(phase === '--order' ? orderAndExit() : main()).catch((e) => { console.log('FAIL  harness error ' + e.message); process.exit(2) })
