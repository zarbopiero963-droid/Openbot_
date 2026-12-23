// RC-H03 in-process mock on the COMPILED main bundle: the bundle code is executed unmodified (only an
// export line is appended in memory) with an `electron` stub. The real compiled MagicApi and
// MagicMarketsProvider run; only `fetch` is replaced by an in-memory router that records every request,
// and the key store returns a placeholder that is not a key. No network, no API key, no account.
// Usage: node rc-h03-inprocess.cjs <path to out/main/index.js>
// (or, on an installed package: ELECTRON_RUN_AS_NODE=1 <openbot binary> rc-h03-inprocess.cjs <app.asar>/out/main/index.js)
'use strict'
const fs = require('fs'), os = require('os'), path = require('path'), Module = require('module')
const bundlePath = path.resolve(process.argv[2])
const src = fs.readFileSync(bundlePath, 'utf8')
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'h03-ud-'))
const deep = () => new Proxy(function () {}, {
  get: (_t, p) => (p === 'then' ? undefined : p === 'whenReady' ? () => new Promise(() => {}) : p === 'getPath' ? () => tmpRoot : p === 'requestSingleInstanceLock' ? () => true : deep()),
  apply: () => deep()
})
const electronStub = new Proxy({}, { get: () => deep() })
const req = Module.createRequire(bundlePath)
const fakeRequire = (id) => (id === 'electron' ? electronStub : req(id))
const m = { exports: {} }
const footer = '\n;module.exports.__h03 = { MagicMarketsProvider, magicApiKeyStore, realGate };\n'
new Function('require', 'module', 'exports', '__dirname', '__filename', src + footer)(fakeRequire, m, m.exports, path.dirname(bundlePath), bundlePath)
const { MagicMarketsProvider, magicApiKeyStore, realGate } = m.exports.__h03
// RC-G05 (FU-G02-C): since RC-B03 no order leaves while LIVE is off. Opened in the memory of this process only:
// no database is read or written, and every transport below is replaced.
realGate.setLive(true); realGate.setMode('REAL', true)

magicApiKeyStore.retrieve = () => 'harness-placeholder-not-a-key'
const REF = '0f8fad5b-d9cb-469f-a165-70867728950e'
const ORDER = { order_id: 5001, status: 'done', closed: true, close_reason: 'order_filled', price: 2.1, stake: ['USDT', 10] }
const reply = (status, body) => ({ status, ok: status >= 200 && status < 300, headers: { get: () => null }, json: async () => body })
const ok = (data) => reply(200, { status: 'ok', data })
const err = (status, code, data) => reply(status, { status: 'error', code, data })

let calls = [], postReplies = [], trackedReplies = []
globalThis.fetch = async (url, init) => {
  const u = new URL(String(url))
  const method = (init && init.method) || 'GET'
  const body = init && init.body ? JSON.parse(init.body) : undefined
  calls.push({ method, path: u.pathname, body })
  if (u.hostname !== 'magicmarkets.com') throw new Error('unexpected host ' + u.hostname)
  if (method === 'POST' && u.pathname === '/v2/betslips/') return ok({ betslip_id: 'bs1' })
  if (method === 'GET' && u.pathname === '/v2/betslips/bs1/') return ok({ betslip_id: 'bs1', price_list: [{ effective: { price: 2.1, min: '1', max: '100' } }] })
  if (method === 'POST' && u.pathname === '/v2/orders/') {
    const r = postReplies.length > 1 ? postReplies.shift() : postReplies[0]
    if (r instanceof Error) throw r
    return r
  }
  if (method === 'GET' && u.pathname.startsWith('/v2/orders/tracked/')) return trackedReplies.length > 1 ? trackedReplies.shift() : trackedReplies[0]
  if (method === 'GET' && u.pathname === '/v2/orders/5001/') return ok(ORDER)
  return err(404, 'not_found')
}

const request = (o = {}) => ({ marketId: 'fb|ev1|for,ml,h', selectionId: 'for,ml,h', side: 'BACK', odds: 2.1, stake: 10, orderType: 'LIMIT', clientReference: REF, ...o })
async function run(post, tracked, o) {
  calls = []; postReplies = post; trackedReplies = tracked
  const p = new MagicMarketsProvider({ sleep: async () => {} })
  p.connected = true
  return p.placeBet(request(o))
}
const posts = () => calls.filter((c) => c.method === 'POST' && c.path === '/v2/orders/')
const lookups = () => calls.filter((c) => c.method === 'GET' && c.path.startsWith('/v2/orders/tracked/'))
const notFound = () => err(404, 'not_found')

let pass = 0, fail = 0
const check = (name, cond) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`); cond ? pass++ : fail++ }
;(async () => {
  let r = await run([reply(503, undefined)], [notFound()])
  check('compiled: HTTP 503 after the POST, tracked 404 -> UNKNOWN (was REJECTED), no betId', r.status === 'UNKNOWN' && !r.rejectionEvidence && !r.betId)
  check('compiled: exactly 1 POST carrying request_uuid = client reference; 3 tracked lookups by the same uuid', posts().length === 1 && posts()[0].body.request_uuid === REF && lookups().length === 3 && lookups().every((c) => c.path === `/v2/orders/tracked/${REF}/`))
  r = await run([new Error('socket hang up')], [notFound()])
  check('compiled: transport failure -> UNKNOWN, exactly 1 POST (never retried, review #87 M-1), 3 tracked lookups', r.status === 'UNKNOWN' && posts().length === 1 && posts()[0].body.request_uuid === REF && lookups().length === 3)
  r = await run([err(400, 'validation_error')], [notFound()])
  check('compiled: documented refusal 400 validation_error + 404 on every lookup -> REJECTED with provider evidence, 1 POST', r.status === 'REJECTED' && r.rejectionEvidence && r.rejectionEvidence.kind === 'PROVIDER_REJECTED' && r.rejectionEvidence.code === 'validation_error' && posts().length === 1 && lookups().length === 3)
  r = await run([err(400, 'validation_error')], [reply(500, undefined)])
  check('compiled: documented refusal but lookup failing -> UNKNOWN (no proof), 1 POST', r.status === 'UNKNOWN' && !r.rejectionEvidence && posts().length === 1)
  r = await run([reply(502, undefined)], [notFound(), ok(ORDER)])
  check('compiled: lost response, order found by tracked lookup -> its id adopted, 1 POST', r.success === true && String(r.betId) === '5001' && posts().length === 1)
  r = await run([err(400, 'order_already_created', { order_id: 5001 })], [notFound()])
  check('compiled: 400 order_already_created -> existing order read, 1 POST, 0 lookups', r.success === true && String(r.betId) === '5001' && posts().length === 1 && lookups().length === 0)
  r = await run([err(409, 'order_already_created', { order_id: 5001 })], [notFound()])
  check('compiled: 409 order_already_created (compatibility) -> existing order read, 1 POST', r.success === true && String(r.betId) === '5001' && posts().length === 1)
  r = await run([reply(201, { status: 'ok', data: ORDER })], [notFound()])
  check('compiled: ok response with order_id -> unchanged, 1 POST, 0 lookups', r.success === true && String(r.betId) === '5001' && posts().length === 1 && lookups().length === 0)
  r = await run([reply(201, { status: 'ok', data: ORDER })], [notFound()], { clientReference: 'not-a-uuid' })
  check('compiled: invalid client reference -> NOT_SENT CLIENT_REFERENCE_INVALID, 0 requests', r.status === 'REJECTED' && r.rejectionEvidence && r.rejectionEvidence.reason === 'CLIENT_REFERENCE_INVALID' && calls.length === 0)
  console.log(`IN-PROCESS TOTAL PASS=${pass} FAIL=${fail}`)
  fs.rmSync(tmpRoot, { recursive: true, force: true })
  process.exit(fail === 0 ? 0 : 1)
})().catch((e) => { console.log('FAIL  harness error ' + e.message); process.exit(2) })
