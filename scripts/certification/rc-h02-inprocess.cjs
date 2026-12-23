// RC-H02 in-process mock on the COMPILED main bundle: the bundle code is executed unmodified (only an
// export line is appended in memory) with an `electron` stub; the authenticated Betional browser session
// is replaced by a router on fetchJson that records every request. No browser, no network, no account.
// Usage: node rc-h02-inprocess.cjs <path to out/main/index.js>
// (or, on an installed package: ELECTRON_RUN_AS_NODE=1 <openbot binary> rc-h02-inprocess.cjs <app.asar>/out/main/index.js)
'use strict'
const fs = require('fs'), os = require('os'), path = require('path'), Module = require('module')
const bundlePath = path.resolve(process.argv[2])
const src = fs.readFileSync(bundlePath, 'utf8')
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'h02-ud-'))
const noop = () => undefined
const deep = () => new Proxy(function () {}, {
  get: (_t, p) => (p === 'then' ? undefined : p === 'whenReady' ? () => new Promise(() => {}) : p === 'getPath' ? () => tmpRoot : p === 'requestSingleInstanceLock' ? () => true : deep()),
  apply: () => deep()
})
const electronStub = new Proxy({}, { get: () => deep() })
const req = Module.createRequire(bundlePath)
const fakeRequire = (id) => (id === 'electron' ? electronStub : req(id))
const m = { exports: {} }
const footer = '\n;module.exports.__h02 = { BetionalProvider, betionalSession, realGate };\n'
new Function('require', 'module', 'exports', '__dirname', '__filename', src + footer)(fakeRequire, m, m.exports, path.dirname(bundlePath), bundlePath)
const { BetionalProvider, betionalSession, realGate } = m.exports.__h02
// RC-G05 (FU-G02-C): since RC-B03 no order leaves while LIVE is off. Opened in the memory of this process only:
// no database is read or written, and every transport below is replaced.
realGate.setLive(true); realGate.setMode('REAL', true)

const LIST = '/api/orders?limit=30'
let calls = [], post = null, lists = [], connected = true
betionalSession.isConnected = () => connected
betionalSession.fetchJson = async (url, options) => {
  const method = (options && options.method) || (options && options.body !== undefined ? 'POST' : 'GET')
  calls.push({ url, method })
  if (method === 'POST') return post
  if (method === 'GET' && url === LIST) return lists.length > 1 ? lists.shift() : lists[0] || { ok: true, status: 200, data: [] }
  if (method === 'DELETE') return { ok: true, status: 200 }
  return { ok: false, status: 404 }
}
const row = (o = {}) => ({ id: 'o-new', eventId: 'ev1', marketId: 'mk1', runnerId: 'r1', side: 'back', odds: 2, stake: 10, stakeMatched: 10, status: 'matched', ...o })
const request = { marketId: 'ev1|mk1', selectionId: 'r1', side: 'BACK', odds: 2, stake: 10, orderType: 'LIMIT' }
async function run(p, l) {
  calls = []; post = p; lists = l
  return new BetionalProvider({ sleep: async () => {} }).placeBet(request)
}
const posts = () => calls.filter((c) => c.method === 'POST').length
const gets = () => calls.filter((c) => c.method === 'GET' && c.url === LIST).length

let pass = 0, fail = 0
const check = (name, cond) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`); cond ? pass++ : fail++ }
;(async () => {
  let r = await run({ ok: false, status: 0, error: 'timeout' }, [{ ok: true, status: 200, data: [] }])
  check('compiled: lost response, empty lookup -> UNKNOWN (was REJECTED)', r.status === 'UNKNOWN' && !r.rejectionEvidence)
  check('compiled: exactly 1 POST, 1 snapshot + 3 lookup GETs', posts() === 1 && gets() === 4)
  r = await run({ ok: false, status: 400, data: 'stake' }, [{ ok: true, status: 200, data: [] }])
  check('compiled: HTTP 400 after the POST -> UNKNOWN, never REJECTED, 1 POST', r.status === 'UNKNOWN' && posts() === 1)
  r = await run({ ok: false, status: 0, error: 'timeout' }, [{ ok: true, status: 200, data: [] }, { ok: true, status: 200, data: [row()] }])
  check('compiled: lost response, new strictly matching order -> ACCEPTED with its id, 1 POST', r.status === 'ACCEPTED' && r.betId === 'o-new' && posts() === 1)
  r = await run({ ok: false, status: 0, error: 'timeout' }, [{ ok: true, status: 200, data: [] }, { ok: true, status: 200, data: [row({ status: 'open', stakeMatched: 0 })] }])
  check('compiled: order adopted by the lookup and still open is never cancelled automatically (0 DELETE), 1 POST', r.status === 'UNMATCHED' && r.betId === 'o-new' && calls.filter((c) => c.method === 'DELETE').length === 0 && posts() === 1)
  r = await run({ ok: false, status: 0, error: 'timeout' }, [{ ok: true, status: 200, data: [row({ id: 'o-old' })] }])
  check('compiled: identical order already existing before the POST is not adopted -> UNKNOWN, 1 POST', r.status === 'UNKNOWN' && !r.betId && posts() === 1)
  r = await run({ ok: false, status: 503 }, [{ ok: true, status: 200, data: [] }, { ok: true, status: 200, data: [row({ id: 'a' }), row({ id: 'b' })] }])
  check('compiled: two candidates -> UNKNOWN (ambiguous), 1 POST', r.status === 'UNKNOWN' && !r.betId && posts() === 1)
  r = await run({ ok: false, status: 0, error: 'timeout' }, [{ ok: true, status: 200, data: [] }, { ok: true, status: 200, data: [row({ odds: 2.02 })] }])
  check('compiled: near-miss odds not adopted -> UNKNOWN, 1 POST', r.status === 'UNKNOWN' && posts() === 1)
  r = await run({ ok: true, status: 200, data: { offers: [row({ id: 'o1' })] } }, [])
  check('compiled: ok response with id -> ACCEPTED unchanged, 1 POST', r.status === 'ACCEPTED' && r.betId === 'o1' && posts() === 1)
  connected = false
  r = await run({ ok: true, status: 200, data: {} }, [])
  connected = true
  check('compiled: session absent -> NOT_SENT SESSION_UNAVAILABLE, 0 requests', r.status === 'REJECTED' && r.rejectionEvidence && r.rejectionEvidence.reason === 'SESSION_UNAVAILABLE' && calls.length === 0)
  console.log(`IN-PROCESS TOTAL PASS=${pass} FAIL=${fail}`)
  fs.rmSync(tmpRoot, { recursive: true, force: true })
  process.exit(fail === 0 ? 0 : 1)
})().catch((e) => { console.log('FAIL  harness error ' + e.message); process.exit(2) })
