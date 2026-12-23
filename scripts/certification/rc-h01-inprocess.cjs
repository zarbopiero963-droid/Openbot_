// RC-H01 in-process network mock on the COMPILED main bundle: the bundle code is executed unmodified
// (only an export line is appended in memory) with an `electron` stub whose session.fetch records every
// request. No network, no real account. Usage: node rc-h01-inprocess.cjs <path to out/main/index.js>
// (or, on an installed package: ELECTRON_RUN_AS_NODE=1 <openbot binary> rc-h01-inprocess.cjs <app.asar>/out/main/index.js)
'use strict'
const fs = require('fs'), os = require('os'), path = require('path'), Module = require('module')
const bundlePath = path.resolve(process.argv[2])
const src = fs.readFileSync(bundlePath, 'utf8')
const calls = []
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'h01-ud-'))
let respond = () => ({ ok: false, error: 'unset' })
const noop = () => undefined
const deep = () => new Proxy(function () {}, {
  get: (_t, p) => (p === 'then' ? undefined : p === 'whenReady' ? () => new Promise(() => {}) : p === 'getPath' ? () => tmpRoot : p === 'requestSingleInstanceLock' ? () => true : deep()),
  apply: () => deep()
})
const electronStub = new Proxy({}, {
  get: (_t, p) => {
    if (p === 'session') return { fromPartition: () => ({
      fetch: async (url, init) => {
        const method = (init && init.method) || 'GET'
        const body = init && init.body ? JSON.parse(init.body) : undefined
        calls.push({ transport: 'partition', url, method, body })
        const r = respond('partition', url, method, body)
        if (!r.status && r.error) throw new Error(r.error)
        return { ok: r.ok, status: r.status || 200, text: async () => (typeof r.data === 'string' ? r.data : JSON.stringify(r.data === undefined ? '' : r.data)) }
      },
      cookies: deep(), on: noop, setPermissionRequestHandler: noop, setPermissionCheckHandler: noop
    }) }
    return deep()
  }
})
const req = Module.createRequire(bundlePath)
const fakeRequire = (id) => (id === 'electron' ? electronStub : req(id))
const m = { exports: {} }
const footer = '\n;module.exports.__h01 = { BetfairApiExecutor, externalChromeSession, browserManager, realGate, schemaGuard };\n'
new Function('require', 'module', 'exports', '__dirname', '__filename', src + footer)(fakeRequire, m, m.exports, path.dirname(bundlePath), bundlePath)
const { BetfairApiExecutor, externalChromeSession, browserManager, realGate, schemaGuard } = m.exports.__h01
// RC-G05 (FU-G02-C): since RC-B03 no order leaves while LIVE is off. Opened in the memory of this process only:
// no database is read or written, and every transport below is replaced.
realGate.setLive(true); realGate.setMode('REAL', true)
externalChromeSession.hasOpenPage = () => false
browserManager.getWebContents = () => null

let pass = 0, fail = 0
const check = (name, cond) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`); cond ? pass++ : fail++ }
const placements = () => calls.filter((c) => c.method === 'POST' && !c.url.includes('/imply'))
const REF = 'a1b2c3d4e5f60718293a4b5c6d7e8f90'
const request = { marketId: '1.234', selectionId: '5678', side: 'BACK', odds: 2, stake: 10, orderType: 'LIMIT', clientReference: REF }
const notExecuted = { ok: true, status: 200, data: [{ jsonrpc: '2.0', id: '1.234', error: { code: -32601, message: 'Method not found' } }] }
const ok200 = { ok: true, status: 200, data: {} }
async function run(site, responder, req2 = request) {
  // RC-G04: an accepted order without its number stops the next ones; each scenario starts from nothing.
  schemaGuard.reset()
  calls.length = 0; respond = responder
  const ex = new BetfairApiExecutor(); ex.setSiteUrl(site)
  return ex.placeBet(null, req2)
}
;(async () => {
  const BR = 'https://www.betfair.bet.br/exchange/plus/', INTL = 'https://www.betfair.com/exchange/plus/'
  let r = await run(BR, (_t, url) => (url.includes('/imply') ? ok200 : { ok: false, error: 'net::ERR_TIMED_OUT' }))
  check('compiled: lost response on first BR endpoint -> UNKNOWN', r.status === 'UNKNOWN')
  check('compiled: exactly 1 placement POST (was up to 15)', placements().length === 1)
  r = await run(BR, (_t, url) => (url.includes('/imply') ? ok200 : { ok: false, status: 503, data: { e: 1 } }))
  check('compiled: HTTP 503 -> UNKNOWN, 1 POST', r.status === 'UNKNOWN' && placements().length === 1)
  r = await run(INTL, (_t, url, method) => (method === 'POST' && !url.includes('/imply') ? { ok: true, status: 200, data: { status: 'SUCCESS' } } : ok200))
  check('compiled: SUCCESS without betId -> PENDING, never ACCEPTED/UNMATCHED, 1 POST', r.status === 'PENDING' && !r.success && placements().length === 1)
  r = await run(BR, (_t, url) => (url.includes('/imply') ? ok200 : notExecuted))
  check('compiled: JSON-RPC -32601 on json-rpc endpoints continues, REST endpoint never treated as proven -> UNKNOWN, exactly 3 POST', r.status === 'UNKNOWN' && placements().length === 3)
  const refs = placements().map((c) => (JSON.stringify(c.body).match(/"customerRef":"([^"]+)"/) || [])[1])
  check('compiled: same customerRef on every attempt', refs.length === 3 && refs.every((x) => x === REF))
  r = await run(BR, () => ok200, { ...request, clientReference: undefined })
  check('compiled: missing client reference -> NOT_SENT, 0 requests', r.status === 'REJECTED' && r.rejectionEvidence && r.rejectionEvidence.reason === 'CLIENT_REFERENCE_INVALID' && calls.length === 0)
  console.log(`IN-PROCESS TOTAL PASS=${pass} FAIL=${fail}`)
  process.exit(fail === 0 ? 0 : 1)
})().catch((e) => { console.log('FAIL  harness error ' + e.message); process.exit(2) })
