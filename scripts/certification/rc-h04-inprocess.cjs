// RC-H04 in-process mock on the COMPILED main bundle: the bundle code is executed unmodified (only an
// export line is appended in memory) with an `electron` stub. The real compiled FourcastersApi and
// FourcastersProvider run; only `fetch` is replaced by an in-memory router that records every request,
// and the credential store returns a placeholder that is not a key. No network, no API key, no account.
// Evidence level 1 on the artifact (not SIM). LIVE OFF.
// Usage: node rc-h04-inprocess.cjs <path to out/main/index.js>
// (or, on an installed package: ELECTRON_RUN_AS_NODE=1 <openbot binary> rc-h04-inprocess.cjs <app.asar>/out/main/index.js)
'use strict'
const fs = require('fs'), os = require('os'), path = require('path'), Module = require('module')
const bundlePath = path.resolve(process.argv[2])
const src = fs.readFileSync(bundlePath, 'utf8')
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'h04-ud-'))
const deep = () => new Proxy(function () {}, {
  get: (_t, p) => (p === 'then' ? undefined : p === 'whenReady' ? () => new Promise(() => {}) : p === 'getPath' ? () => tmpRoot : p === 'requestSingleInstanceLock' ? () => true : deep()),
  apply: () => deep()
})
const electronStub = new Proxy({}, { get: () => deep() })
const req = Module.createRequire(bundlePath)
const fakeRequire = (id) => (id === 'electron' ? electronStub : req(id))
const m = { exports: {} }
const footer = '\n;module.exports.__h04 = { FourcastersProvider, fourcastersCredentialStores, fourcastersApis, realGate };\n'
new Function('require', 'module', 'exports', '__dirname', '__filename', src + footer)(fakeRequire, m, m.exports, path.dirname(bundlePath), bundlePath)
const { FourcastersProvider, fourcastersCredentialStores, fourcastersApis, realGate } = m.exports.__h04
// RC-G05 (FU-G02-C): since RC-B03 no order leaves while LIVE is off. Opened in the memory of this process only:
// no database is read or written, and every transport below is replaced.
realGate.setLive(true); realGate.setMode('REAL', true)

let creds = { apiKey: 'harness-placeholder-not-a-key' }
for (const brand of ['fourcasters', 'golazo']) {
  fourcastersCredentialStores[brand].retrieve = () => creds
  fourcastersCredentialStores[brand].saveToken = () => {}
}
const GAME = 'a'.repeat(24)
const UREF = 'c'.repeat(32)
const REF = `${GAME}/${UREF}`
const reply = (status, body) => new Response(typeof body === 'string' ? body : JSON.stringify(body ?? {}), { status, headers: { 'Content-Type': 'application/json' } })
const EMPTY = { data: { unmatched: [], matched: [], graded: [] } }

let calls = [], placeReplies = [], lookupReplies = []
const take = (list) => (list.length > 1 ? list.shift() : list[0])
globalThis.fetch = async (url, init) => {
  const u = new URL(String(url))
  const method = (init && init.method) || 'GET'
  const body = init && init.body ? JSON.parse(init.body) : undefined
  calls.push({ method, path: u.pathname, body, query: Object.fromEntries(u.searchParams) })
  if (u.hostname !== 'api.4casters.io') throw new Error('unexpected host ' + u.hostname)
  const r = u.pathname === '/session/v3/place' ? take(placeReplies)
    : u.pathname === '/user/getBetByUserReference' ? take(lookupReplies)
    : [404, {}]
  if (r instanceof Error) throw r
  return reply(r[0], r[1])
}

const providers = []
const request = (o = {}) => ({ marketId: '4c', selectionId: `${GAME}|moneyline|home||`, side: 'BACK', odds: 2, stake: 20, orderType: 'LIMIT', clientReference: REF, ...o })
async function run(place, lookups, brand = 'fourcasters', o) {
  calls = []; placeReplies = place; lookupReplies = lookups
  for (const api of Object.values(fourcastersApis)) api.resetSession()
  const p = new FourcastersProvider(brand, { sleep: async () => {} })
  p.connected = true
  providers.push(p)
  return p.placeBet(request(o))
}
const posts = () => calls.filter((c) => c.method === 'POST' && c.path === '/session/v3/place')
const gets = () => calls.filter((c) => c.method === 'GET' && c.path === '/user/getBetByUserReference')
const allPosts = () => calls.filter((c) => c.method === 'POST')

let pass = 0, fail = 0
const check = (name, cond) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`); cond ? pass++ : fail++ }
;(async () => {
  let r = await run([[503, { error: 'timeout' }]], [[200, EMPTY]])
  check('compiled: HTTP 503 after the POST, every lookup empty -> UNKNOWN (was REJECTED), betId = reference', r.status === 'UNKNOWN' && !r.rejectionEvidence && r.betId === REF)
  check('compiled: exactly 1 POST carrying userReference; 4 read-only lookups by the same userReference and gameID', allPosts().length === 1 && posts()[0].body.orders[0].userReference === UREF && gets().length === 4 && gets().every((c) => c.query.userReference === UREF && c.query.gameID === GAME))
  r = await run([new Error('fetch failed')], [[200, EMPTY]])
  check('compiled: transport failure -> UNKNOWN, exactly 1 POST (never retried), 4 lookups', r.status === 'UNKNOWN' && allPosts().length === 1 && gets().length === 4)
  r = await run([[429, { error: 'rate limit' }]], [[200, EMPTY]])
  check('compiled: HTTP 429 -> UNKNOWN, 1 POST (no client retry)', r.status === 'UNKNOWN' && allPosts().length === 1)
  r = await run([[200, 'not json']], [[200, EMPTY]])
  check('compiled: 200 without createdSessions -> UNKNOWN (was REJECTED), 1 POST', r.status === 'UNKNOWN' && allPosts().length === 1)
  r = await run([[502, {}]], [[200, EMPTY], [200, { data: { matched: [{ bet: 20, odds: 100, userReference: UREF, type: 'moneyline' }] } }]])
  check('compiled: lost response, order found on the 2nd lookup -> ACCEPTED with the reference, 1 POST', r.success === true && r.status === 'ACCEPTED' && r.betId === REF && allPosts().length === 1 && gets().length === 2)
  r = await run([[502, {}]], [[200, { data: { matched: [{ bet: 20, odds: 100, userReference: 'd'.repeat(32), type: 'moneyline' }] } }]])
  check('compiled: lookup row with another userReference -> not adopted, UNKNOWN, 1 POST', r.status === 'UNKNOWN' && allPosts().length === 1)
  r = await run([[500, {}]], [[500, {}]], 'golazo')
  check('compiled: Golazo, 500 and lookup failing -> UNKNOWN, 1 POST', r.status === 'UNKNOWN' && allPosts().length === 1)
  r = await run([[200, { data: { createdSessions: [{ matched: [{ amount: 20, odds: 100 }], unmatched: {} }] } }]], [[200, EMPTY]])
  check('compiled: confirmed response -> ACCEPTED unchanged, 1 POST, 0 lookups', r.success === true && r.status === 'ACCEPTED' && allPosts().length === 1 && gets().length === 0)
  r = await run([[200, { data: { createdSessions: [{ error: 'other side less than 10', errorType: 'rejected_order_too_small' }] } }], [200, { data: { createdSessions: [{ matched: [{ amount: 20, odds: 100 }], unmatched: {} }] } }]], [[200, EMPTY]])
  check('compiled: rejected_order_too_small -> no fill-and-kill resend, exactly 1 POST, 0 lookups, REJECTED without evidence (engine: UNKNOWN)', r.status === 'REJECTED' && !r.rejectionEvidence && allPosts().length === 1 && posts()[0].body.orders[0].orderType === 'limit' && gets().length === 0)
  creds = null
  r = await run([[200, {}]], [[200, EMPTY]])
  check('compiled: no credentials -> NOT_SENT SESSION_UNAVAILABLE, 0 requests', r.status === 'REJECTED' && r.rejectionEvidence && r.rejectionEvidence.reason === 'SESSION_UNAVAILABLE' && calls.length === 0)
  creds = { apiKey: 'harness-placeholder-not-a-key' }
  for (const p of providers) await p.disconnect()
  console.log(`IN-PROCESS TOTAL PASS=${pass} FAIL=${fail}`)
  fs.rmSync(tmpRoot, { recursive: true, force: true })
  process.exit(fail === 0 ? 0 : 1)
})().catch((e) => { console.log('FAIL  harness error ' + e.message); process.exit(2) })
