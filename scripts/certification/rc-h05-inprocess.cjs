// RC-H05 in-process mock on the COMPILED main bundle: the bundle code is executed unmodified (only an
// export line is appended in memory) with an `electron` stub. The real compiled Ex96Provider runs; only
// the methods of the 96EX browser session singleton (isConnected, requestJson) are replaced by an
// in-memory router that records every request. No browser, no network, no account, no credentials.
// Evidence level 1 on the artifact (not SIM). LIVE OFF.
// Usage: node rc-h05-inprocess.cjs <path to out/main/index.js>
// (or, on an installed package: ELECTRON_RUN_AS_NODE=1 <openbot binary> rc-h05-inprocess.cjs <app.asar>/out/main/index.js)
'use strict'
const fs = require('fs'), os = require('os'), path = require('path'), Module = require('module')
const bundlePath = path.resolve(process.argv[2])
const src = fs.readFileSync(bundlePath, 'utf8')
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'h05-ud-'))
const deep = () => new Proxy(function () {}, {
  get: (_t, p) => (p === 'then' ? undefined : p === 'whenReady' ? () => new Promise(() => {}) : p === 'getPath' ? () => tmpRoot : p === 'requestSingleInstanceLock' ? () => true : deep()),
  apply: () => deep()
})
const electronStub = new Proxy({}, { get: () => deep() })
const req = Module.createRequire(bundlePath)
const fakeRequire = (id) => (id === 'electron' ? electronStub : req(id))
const m = { exports: {} }
const footer = '\n;module.exports.__h05 = { Ex96Provider, ex96Session, realGate };\n'
new Function('require', 'module', 'exports', '__dirname', '__filename', src + footer)(fakeRequire, m, m.exports, path.dirname(bundlePath), bundlePath)
const { Ex96Provider, ex96Session, realGate } = m.exports.__h05
// RC-G05 (FU-G02-C): since RC-B03 no order leaves while LIVE is off. Opened in the memory of this process only:
// no database is read or written, and every transport below is replaced.
realGate.setLive(true); realGate.setMode('REAL', true)

const MARKET = '1.234', SEL = '58805'
const LIST = '/customer/api/myBets?page=0&size=50&betsType=unmatched&betsType=matched'
const row = (o = {}) => ({ offerId: 'new-1', marketId: MARKET, eventId: '99', selectionId: SEL, side: 'BACK', price: 2, averagePrice: 0, offerState: 'PLACED', sizePlaced: 10, sizeMatched: 0, sizeRemaining: 10, ...o })
const list = (...rows) => ({ ok: true, status: 200, data: { content: rows, last: true, totalElements: rows.length } })
const EMPTY = list()

let calls = [], placeReply, listReplies = [], connected = true
const take = (l) => (l.length > 1 ? l.shift() : l[0])
ex96Session.isConnected = () => connected
ex96Session.getStatus = () => ({ status: 'connected', opened: true })
ex96Session.requestJson = async (p, options) => {
  calls.push({ path: p, method: (options && options.method) || 'GET' })
  const r = p === '/customer/api/placeBets' ? placeReply : p === LIST ? take(listReplies) : p === '/customer/api/cancelBets' ? { ok: true, status: 200, data: {} } : { ok: false, status: 404 }
  if (r instanceof Error) throw r
  return r
}

const request = (o = {}) => ({ marketId: MARKET, selectionId: SEL, side: 'BACK', odds: 2, stake: 10, orderType: 'LIMIT', ...o })
async function run(place, lists) {
  calls = []; placeReply = place; listReplies = lists
  const p = new Ex96Provider({ sleep: async () => {} })
  p.connected = true
  try {
    return await p.placeBet(request())
  } catch (e) {
    return { success: false, status: 'THREW', error: String(e && e.message) } // an exception is never a valid outcome here
  }
}
const posts = () => calls.filter((c) => c.path === '/customer/api/placeBets')
const lookups = () => calls.filter((c) => c.path === LIST)
const cancels = () => calls.filter((c) => c.path === '/customer/api/cancelBets')
const unknown1 = (r) => r.status === 'UNKNOWN' && !r.rejectionEvidence && posts().length === 1 && cancels().length === 0

let pass = 0, fail = 0
const check = (name, cond) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`); cond ? pass++ : fail++ }
;(async () => {
  let r = await run({ ok: false, status: 0, error: 'TypeError: Failed to fetch' }, [EMPTY])
  check('compiled: transport error after the POST, every lookup empty -> UNKNOWN (was REJECTED), 1 POST', unknown1(r))
  check('compiled: snapshot before the POST + 4 read-only lookups after it, no cancel', calls[0].path === LIST && lookups().length === 5 && lookups().every((c) => c.method === 'GET'))
  r = await run({ ok: false, status: 503, data: 'Service Unavailable' }, [EMPTY])
  check('compiled: HTTP 503 -> UNKNOWN (was REJECTED), 1 POST', unknown1(r))
  r = await run({ ok: false, status: 400, data: { message: 'bad request' } }, [EMPTY])
  check('compiled: HTTP 400 -> UNKNOWN (was REJECTED), 1 POST', unknown1(r))
  r = await run({ ok: true, status: 200, data: { [MARKET]: { status: 'FAIL', error: 'X' } } }, [EMPTY])
  check('compiled: 200 without offerId -> UNKNOWN (was REJECTED), 1 POST', unknown1(r))
  r = await run(new Error('ECONNRESET'), [EMPTY])
  check('compiled: requestJson throws -> UNKNOWN (was an exception), 1 POST', unknown1(r))
  r = await run({ ok: false, status: 0, error: 'TypeError: Failed to fetch' }, [EMPTY, EMPTY, list(row())])
  check('compiled: lost response, fresh offer on the 2nd lookup -> adopted UNMATCHED with its offerId, never cancelled', r.success === true && r.status === 'UNMATCHED' && r.betId === 'new-1' && posts().length === 1 && cancels().length === 0)
  r = await run({ ok: false, status: 0, error: 'x' }, [list(row({ offerId: 'old-1' })), list(row({ offerId: 'old-1' }))])
  check('compiled: identical offer already in the snapshot -> not adopted, UNKNOWN', unknown1(r))
  r = await run({ ok: false, status: 0, error: 'x' }, [{ ok: true, status: 200, data: { content: [], last: false } }, list(row())])
  check('compiled: incomplete snapshot -> UNKNOWN without adoption and without lookups', unknown1(r) && lookups().length === 1)
  r = await run({ ok: false, error: 'no frame', notSent: true }, [EMPTY])
  check('compiled: no exchange frame (notSent) -> NOT_SENT SESSION_UNAVAILABLE, never asked again', r.status === 'REJECTED' && r.rejectionEvidence && r.rejectionEvidence.reason === 'SESSION_UNAVAILABLE' && posts().length === 1)
  r = await run({ ok: true, status: 200, data: { [MARKET]: { status: 'OK', offerIds: { a: 'off-9' }, betDelay: 0 } } }, [EMPTY, list(row({ offerId: 'off-9', offerState: 'MATCHED', sizeMatched: 10, sizeRemaining: 0, averagePrice: 2 }))])
  check('compiled: confirmed response -> ACCEPTED unchanged, 1 POST', r.success === true && r.status === 'ACCEPTED' && r.betId === 'off-9' && posts().length === 1)
  console.log(`IN-PROCESS TOTAL PASS=${pass} FAIL=${fail}`)
  fs.rmSync(tmpRoot, { recursive: true, force: true })
  process.exit(fail === 0 ? 0 : 1)
})().catch((e) => { console.log('FAIL  harness error ' + e.message); process.exit(2) })
