// RC-R01 in-process mock on the COMPILED main bundle: the bundle code is executed unmodified (only an
// export line is appended in memory) with an `electron` stub. The real compiled MagicMarketsProvider,
// MagicApi, OrderReconciliationService and selectRealReconciliationLookup run; only `fetch` is replaced by
// an in-memory Magic Markets that records every request, and the reconciliation storage is an in-memory
// table of persisted rows. No network, no account, no credentials (a placeholder key, never sent anywhere).
// Evidence level 1 on the artifact (not SIM). LIVE OFF.
// Usage: node rc-r01-inprocess.cjs <path to out/main/index.js>
// (or, on an installed package: ELECTRON_RUN_AS_NODE=1 <openbot binary> rc-r01-inprocess.cjs <app.asar>/out/main/index.js)
'use strict'
const fs = require('fs'), os = require('os'), path = require('path'), Module = require('module')
const bundlePath = path.resolve(process.argv[2])
const src = fs.readFileSync(bundlePath, 'utf8')
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'r01-ud-'))
const deep = () => new Proxy(function () {}, {
  get: (_t, p) => (p === 'then' ? undefined : p === 'whenReady' ? () => new Promise(() => {}) : p === 'getPath' ? () => tmpRoot : p === 'requestSingleInstanceLock' ? () => true : deep()),
  apply: () => deep()
})
const electronStub = new Proxy({}, { get: () => deep() })
const req = Module.createRequire(bundlePath)
const fakeRequire = (id) => (id === 'electron' ? electronStub : req(id))
const m = { exports: {} }
// The selector only exists from RC-R01 on: on an older bundle it is reported as missing, not a crash.
const footer = '\n;module.exports.__r01 = { MagicMarketsProvider, magicApiKeyStore, OrderReconciliationService,' +
  ' select: typeof selectRealReconciliationLookup === "function" ? selectRealReconciliationLookup : undefined };\n'
new Function('require', 'module', 'exports', '__dirname', '__filename', src + footer)(fakeRequire, m, m.exports, path.dirname(bundlePath), bundlePath)
const { MagicMarketsProvider, magicApiKeyStore, OrderReconciliationService, select } = m.exports.__r01

magicApiKeyStore.retrieve = () => 'harness-placeholder-not-a-key'
const REF = '0f8fad5b-d9cb-469f-a165-70867728950e'
const ORDER = {
  order_id: 5001, order_type: 'normal', bet_type: 'for,ml,h', sport: 'fb', want_price: 2.1, want_stake: ['USDT', 10],
  status: 'done', closed: true, close_reason: 'order_filled', price: 2.1, stake: ['USDT', 10],
  event_info: { event_id: 'mev1' }, bets: [{ event_id: 'mev1', got_price: 2.1, got_stake: ['USDT', 10] }]
}
const reply = (status, body) => ({ status, ok: status >= 200 && status < 300, headers: { get: () => null }, json: async () => body })
const ok = (data) => reply(200, { status: 'ok', data })
const err = (status, code) => reply(status, code ? { status: 'error', code } : undefined)

let calls = [], tracked = () => err(404, 'not_found')
globalThis.fetch = async (url, init) => {
  const u = new URL(String(url))
  const method = (init && init.method) || 'GET'
  calls.push({ method, host: u.hostname, path: u.pathname })
  if (u.hostname !== 'magicmarkets.com') throw new Error('unexpected host ' + u.hostname)
  if (method === 'GET' && u.pathname.startsWith('/v2/orders/tracked/')) return tracked()
  return err(404, 'not_found')
}

// In-memory ReconciliationStorage: one persisted REAL row left UNKNOWN after an uncertain POST.
function storageWith(o = {}) {
  const rows = [{
    id: 'bet-1', clientReference: REF, strategyId: 's', strategyName: 'R01', eventId: 'local-ev-1', eventName: 'Home v Away',
    marketId: 'fb|mev1|for,ml,h', marketName: 'Resultado', selectionId: 'for,ml,h', selectionName: 'Home', side: 'BACK',
    odds: 2.1, stake: 10, status: 'UNKNOWN', mode: 'REAL', placedAt: '2026-12-21T10:00:00.000Z', ...o
  }]
  return {
    rows,
    getBookmaker: () => 'magicmarkets',
    getOrdersAwaitingReconciliation: async (mode) => rows.filter((r) => r.mode === mode && (r.status === 'UNKNOWN' || r.status === 'PENDING')),
    applyReconciliationResult: async (id, mode, status, externalBetId) => {
      const r = rows.find((x) => x.id === id && x.mode === mode)
      if (!r || !['PENDING', 'UNKNOWN'].includes(r.status)) return false
      r.status = status; r.externalBetId = externalBetId
      return true
    }
  }
}
function provider(connected = true) {
  const p = new MagicMarketsProvider({ sleep: async () => {} })
  p.connected = connected
  return p
}
async function reconcile(reply, rowOverrides, connected = true) {
  calls = []; tracked = typeof reply === 'function' ? reply : () => reply
  const storage = storageWith(rowOverrides)
  const p = provider(connected)
  let report
  try {
    report = await new OrderReconciliationService().reconcile(storage, p, 'REAL', p.accountKey || 'none')
  } catch (e) {
    report = { outcomes: [{ outcome: 'THREW ' + String(e && e.message) }] }
  }
  return { row: storage.rows[0], outcome: report.outcomes[0] && report.outcomes[0].outcome }
}
const onlyTrackedGets = () => calls.every((c) => c.method === 'GET' && c.host === 'magicmarkets.com' && c.path === `/v2/orders/tracked/${REF}/`)
const posts = () => calls.filter((c) => c.method !== 'GET').length
const unchanged = (r) => r.row.status === 'UNKNOWN' && !r.row.externalBetId && posts() === 0 && onlyTrackedGets()

let pass = 0, fail = 0
const check = (name, cond) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`); cond ? pass++ : fail++ }
;(async () => {
  let r = await reconcile(ok(ORDER))
  check('compiled: UNKNOWN row + tracked 200 done -> ACCEPTED with order_id 5001, 1 GET, 0 POST (was unsupported)', r.outcome === 'reconciled' && r.row.status === 'ACCEPTED' && r.row.externalBetId === '5001' && calls.length === 1 && posts() === 0 && onlyTrackedGets())
  r = await reconcile(ok({ ...ORDER, status: 'open', closed: false, close_reason: null, price: null, stake: null, bets: [] }))
  check('compiled: tracked 200 open without fill -> UNMATCHED, never closed (0 POST)', r.outcome === 'reconciled' && r.row.status === 'UNMATCHED' && posts() === 0)
  r = await reconcile(err(404, 'not_found'))
  check('compiled: tracked 404 not_found -> UNKNOWN unchanged (404 is not a rejection proof)', r.outcome === 'not-found' && unchanged(r))
  r = await reconcile(err(404))
  check('compiled: 404 without the documented envelope -> UNKNOWN unchanged', r.outcome === 'error' && unchanged(r))
  r = await reconcile(err(401))
  check('compiled: tracked 401 -> UNKNOWN unchanged, never REJECTED', r.outcome === 'error' && unchanged(r))
  r = await reconcile(() => err(503))
  check('compiled: tracked 503 -> UNKNOWN unchanged, only read-only GETs', r.outcome === 'error' && unchanged(r))
  r = await reconcile(ok({ ...ORDER, want_stake: ['USDT', 25] }))
  check('compiled: order with another requested stake -> mismatch, UNKNOWN unchanged', r.outcome === 'mismatch' && unchanged(r))
  r = await reconcile(ok({ ...ORDER, order_type: 'parlay' }))
  check('compiled: parlay order -> not attributable, UNKNOWN unchanged', r.outcome === 'error' && unchanged(r))
  r = await reconcile(ok(ORDER), { clientReference: 'legacy-ref-123' })
  check('compiled: legacy non-UUID reference -> no request at all, UNKNOWN unchanged', r.row.status === 'UNKNOWN' && calls.length === 0)
  r = await reconcile(ok(ORDER), {}, false)
  check('compiled: disconnected provider -> no request, UNKNOWN unchanged', r.outcome === 'unsupported' && r.row.status === 'UNKNOWN' && calls.length === 0)
  const p = provider(), off = provider(false)
  check('compiled: REAL loop selects Magic Markets only in REAL mode, connected, for the active bookmaker',
    typeof select === 'function' && select('magicmarkets', 'REAL', { magicmarkets: p }) === p &&
    select('magicmarkets', 'SIMULATION', { magicmarkets: p }) === null && select('magicmarkets', 'REAL', { magicmarkets: off }) === null &&
    select('ex96', 'REAL', { ex96: p }) === null)
  console.log(`IN-PROCESS TOTAL PASS=${pass} FAIL=${fail}`)
  fs.rmSync(tmpRoot, { recursive: true, force: true })
  process.exit(fail === 0 ? 0 : 1)
})().catch((e) => { console.log('FAIL  harness error ' + e.message); process.exit(2) })
