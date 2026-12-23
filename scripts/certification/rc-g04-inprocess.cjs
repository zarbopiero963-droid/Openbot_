// RC-G04 in-process check on the COMPILED main bundle (same technique as rc-d05-inprocess.cjs): the real compiled adapters of
// 96EX, Betional and Betfair receive synthetic answers, good and with a field removed. The sessions of the browser are
// replaced: no network, no account. REAL is never enabled: an order that would go on stops at the REAL gate, so no request
// that creates an order is ever made. Evidence level 1 on the artifact (not SIM).
// Usage: node rc-g04-inprocess.cjs <path to out/main/index.js> [<main bundle of an earlier version>]
// (or, on an installed package: ELECTRON_RUN_AS_NODE=1 <openbot binary> rc-g04-inprocess.cjs <app.asar>/out/main/index.js ...)
// With the second argument: the earlier version does not notice the same answers (the checks are not vacuous).
'use strict'
const fs = require('fs'), os = require('os'), path = require('path'), Module = require('module')
const { spawnSync } = require('child_process')
const bundlePath = path.resolve(process.argv[2])
const earlier = process.argv[3] && process.argv[3] !== '--old' ? path.resolve(process.argv[3]) : ''
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'g04-ud-'))
const deep = () => new Proxy(function () {}, {
  get: (_t, p) => (p === 'then' ? undefined : p === Symbol.toPrimitive ? () => '' : deep()), apply: () => deep(), construct: () => deep()
})
const app = new Proxy({}, { get: (_t, p) => p === 'whenReady' ? () => new Promise(() => {}) : p === 'getPath' ? () => userData : p === 'requestSingleInstanceLock' ? () => true : p === 'getVersion' ? () => '0.0.0' : deep() })
const electronStub = new Proxy({}, { get: (_t, p) => (p === 'app' ? app : deep()) })
const req = Module.createRequire(bundlePath)
const m = { exports: {} }
const names = ['Ex96Provider', 'ex96Session', 'BetionalProvider', 'betionalSession', 'BetfairProvider', 'betfairApiExecutor', 'betfairBrowser', 'realGate']
const footer = `\n;module.exports.__g04 = { ${names.map((n) => `${n}: typeof ${n} === "undefined" ? undefined : ${n}`).join(', ')} };\n`
new Function('require', 'module', 'exports', '__dirname', '__filename', fs.readFileSync(bundlePath, 'utf8') + footer)(
  (id) => (id === 'electron' ? electronStub : req(id)), m, m.exports, path.dirname(bundlePath), bundlePath
)
const b = m.exports.__g04
globalThis.fetch = async () => { throw new Error('no network in this harness') }

const written = []
let answers = {}
const reply = async (url, options) => {
  // Betfair asks for a calculation before the order; it creates nothing.
  if (String(url).includes('/imply')) return { ok: false, status: 404 }
  // The catalogue of Betfair is a reading made with a POST.
  if (options && options.method && options.method !== 'GET' && !String(url).includes('/navigation/facet/v1/search')) { written.push(url); throw new Error('write reached the session') }
  const key = Object.keys(answers).find((part) => String(url).includes(part))
  return key ? { ok: true, status: 200, data: answers[key] } : { ok: false, status: 404 }
}
for (const session of [b.ex96Session, b.betionalSession]) Object.assign(session, { isConnected: () => true, getStatus: () => ({ status: 'connected', opened: true }), requestJson: reply, fetchJson: reply })
Object.assign(b.betfairBrowser, { isConnected: () => true, getWebContents: () => null, getStatus: () => ({ status: 'connected' }) })
b.betfairApiExecutor.fetchWithSession = reply
b.betfairApiExecutor.sendMutationOnce = async (url) => { written.push(url); throw new Error('write reached the session') }

const print = console.log
console.log = console.info = console.warn = console.error = () => {}
let pass = 0, fail = 0
const check = (name, ok, detail) => { print(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : ` - ${JSON.stringify(detail)}`}`); ok ? pass++ : fail++ }
const without = (row, name) => Object.fromEntries(Object.entries(row).filter(([key]) => key !== name))
const order = (over) => ({ eventId: 'e', marketId: '1.9', selectionId: '10', side: 'BACK', odds: 2, stake: 10, orderType: 'LIMIT', clientReference: 'ref-1', ...over })
const reason = async (provider, over) => { try { const r = await provider.placeBet(order(over)); return (r.rejectionEvidence && r.rejectionEvidence.reason) || r.status } catch (error) { return `threw ${error.message}` } }

const offer = { offerId: 'o1', marketId: '1.9', selectionId: 10, side: 'BACK', price: 2, averagePrice: 2, offerState: 'MATCHED', sizePlaced: 10, sizeMatched: 10, sizeRemaining: 0 }
const slip = { id: 'o1', eventId: 'ev1', marketId: 'mk1', runnerId: 'r1', side: 'back', odds: 2, stake: 10, stakeMatched: 10, status: 'matched' }
const bet = { betId: '1:7', orderStatus: 'EXECUTION_COMPLETE', sizeMatched: 5 }
const views = (row) => [{ marketId: '1.9', selections: [{ selectionId: 10, orders: [row] }] }]
const book = (runner) => ({ eventTypes: [{ eventNodes: [{ marketNodes: [{ marketId: '1.9', state: { status: 'OPEN', inplay: false }, runners: [runner] }] }] }] })
const levels = { availableToBack: [{ price: 2, size: 4 }], availableToLay: [{ price: 2.1, size: 5 }] }

async function main() {
  const ex96 = new b.Ex96Provider({ sleep: async () => {} }), betional = new b.BetionalProvider({ sleep: async () => {} }), betfair = new b.BetfairProvider()
  const target = { marketId: 'ev1|mk1', selectionId: 'r1' }
  const status = (provider, name) => provider.capabilities()[name].status

  if (process.argv[3] === '--old') {
    answers = { myBets: { content: [without(offer, 'sizeMatched')] } }
    // Before RC-B03 there is no REAL gate: the order reaches the (replaced) session.
    const goesOn = async (provider, over) => { const why = await reason(provider, over); return why === 'REAL_DISABLED' || written.length > 0 ? 'GOES ON' : why }
    print(`OLD ex96 ${await goesOn(ex96)}`)
    written.length = 0
    answers = { '/api/orders': { offers: [without(slip, 'status')] } }
    print(`OLD betional ${await goesOn(betional, target)}`)
    return
  }
  check('precondition: REAL not enabled', b.realGate.getState().mode === 'SIMULATION', b.realGate.getState())
  if (earlier) {
    const out = spawnSync(process.execPath, [__filename, earlier, '--old'], { encoding: 'utf8', timeout: 60000 }).stdout || ''
    check('earlier version: the same altered answers do not stop the order', /^OLD ex96 GOES ON$/m.test(out) && /^OLD betional GOES ON$/m.test(out), out)
  }

  answers = { myBets: { content: [offer] } }
  check('96EX, good list: the order goes on to the REAL gate', (await reason(ex96)) === 'REAL_DISABLED')
  for (const name of ['offerId', 'marketId', 'selectionId', 'side', 'price', 'offerState', 'sizePlaced', 'sizeMatched', 'sizeRemaining']) {
    answers = { myBets: { content: [offer, without(offer, name)] } }
    const refused = await reason(ex96)
    check(`96EX, one row without ${name}: not sent, capability BLOCKED with the name of the field`, refused === 'SCHEMA_CHANGED' && status(ex96, 'placeOrder') === 'BLOCKED' && ex96.capabilities().placeOrder.note.includes(name), refused)
  }
  check('96EX: cancelling is not blocked', status(ex96, 'cancelOrder') === 'SUPPORTED')
  check('the other houses are not blocked', status(betional, 'placeOrder') === 'SUPPORTED' && status(betfair, 'placeOrder') === 'SUPPORTED')
  answers = { myBets: '<html>login</html>' }
  check('96EX, a page in place of the data does not lift the block', (await reason(ex96)) === 'SCHEMA_CHANGED')
  answers = { myBets: { content: [] } }
  check('96EX, an empty list proves nothing: still blocked', (await reason(ex96)) === 'SCHEMA_CHANGED')
  answers = { myBets: { content: [offer] } }
  check('96EX, next good list: block lifted', (await reason(ex96)) === 'REAL_DISABLED' && status(ex96, 'placeOrder') === 'SUPPORTED')

  answers = { '/api/orders': { offers: [slip] } }
  check('Betional, good list: the order goes on to the REAL gate', (await reason(betional, target)) === 'REAL_DISABLED')
  for (const name of ['id', 'runnerId', 'side', 'stake', 'odds', 'status', 'stakeMatched']) {
    answers = { '/api/orders': { offers: [slip, without(slip, name)] } }
    const refused = await reason(betional, target)
    check(`Betional, one order without ${name}: not sent`, refused === 'SCHEMA_CHANGED' && status(betional, 'orderStatus') === 'BLOCKED', refused)
  }
  answers = { '/api/orders': { offers: [slip] }, '/api/positions': { settled: [{ offerId: 'o1', result: 5 }] } }
  const profit = await betional.readSettledProfit('o1')
  check('Betional, result without its amount: nothing read, not sent', profit === null && status(betional, 'settledResult') === 'BLOCKED' && (await reason(betional, target)) === 'SCHEMA_CHANGED', profit)

  answers = { getMarketPositionViews: views(bet), bymarket: book({ selectionId: 10, exchange: levels }) }
  await b.betfairApiExecutor.getMarketPositionViews(null, ['1.9'])
  const read = await betfair.getMarketData('1.9')
  check('Betfair, good answers: prices read, order on to the REAL gate', read.selections[0].backOdds === 2 && (await reason(betfair)) === 'REAL_DISABLED', read)
  answers.bymarket = book({ selectionId: 10, prices: levels })
  let error = ''
  try { await betfair.getMarketData('1.9') } catch (thrown) { error = `${thrown.kind} ${thrown.message}` }
  check('Betfair, open market without the field of the prices: an error, not "no offers"', /^DATA_UNAVAILABLE .*formato/.test(error), error)
  check('Betfair, one wrong book is not enough to block (three in a row)', status(betfair, 'placeOrder') === 'SUPPORTED')
  for (let i = 0; i < 2; i++) await betfair.getMarketData('1.9').catch(() => {})
  check('Betfair, the third one blocks', status(betfair, 'executableSnapshot') === 'BLOCKED' && (await reason(betfair)) === 'SCHEMA_CHANGED')
  answers.bymarket = book({ selectionId: 10, exchange: { back: [], lay: [{ price: 2, size: 1 }] } })
  error = ''
  try { await betfair.getMarketData('1.9') } catch (thrown) { error = `${thrown.kind} ${thrown.message}` }
  check('Betfair, both lists of prices renamed: an error, not "no offers"', /^DATA_UNAVAILABLE .*formato/.test(error), error)
  answers = { getMarketPositionViews: views({ betId: '1:7', orderStatus: 'EXECUTABLE', matched: 3 }), bymarket: book({ selectionId: 10, exchange: levels }) }
  await betfair.getMarketData('1.9')
  await b.betfairApiExecutor.getMarketPositionViews(null, ['1.9'])
  check('Betfair, an open order without its matched size: not sent', (await reason(betfair)) === 'SCHEMA_CHANGED')
  answers.getMarketPositionViews = []
  await b.betfairApiExecutor.getMarketPositionViews(null, ['1.8'])
  check('Betfair, another market without bets does not lift it', (await reason(betfair)) === 'SCHEMA_CHANGED')
  answers.getMarketPositionViews = views(bet)
  await b.betfairApiExecutor.getMarketPositionViews(null, ['1.9'])
  check('Betfair, the same field good again lifts it', (await reason(betfair)) === 'REAL_DISABLED')
  answers = { getMarketPositionViews: views(without(bet, 'betId')), bymarket: book({ selectionId: 10, exchange: levels }) }
  await betfair.getMarketData('1.9')
  await b.betfairApiExecutor.getMarketPositionViews(null, ['1.9'])
  check('Betfair, an order without its id: not sent', status(betfair, 'orderStatus') === 'BLOCKED' && (await reason(betfair)) === 'SCHEMA_CHANGED')

  let listed = 'marketsById'
  const market = (id, type) => ({ marketId: id, marketName: type, marketType: type, runners: [{ selectionId: 58805, runnerName: 'Empate' }] })
  const catalogue = () => ({ results: [{ marketId: '1.5' }, { marketId: '1.9' }], attachments: { [listed]: { '1.5': market('1.5', 'HALF_TIME'), '1.9': market('1.9', 'MATCH_ODDS') } } })
  answers = { facet: catalogue(), bymarket: { eventTypes: [] } }
  check('Betfair, container of the markets renamed: no market, not the wrong one', (await betfair.getMarkets('7')).length === 0)
  listed = 'markets'
  answers = { facet: catalogue(), bymarket: { eventTypes: [] } }
  const types = (await betfair.getMarkets('7')).map((item) => item.type).join()
  check('Betfair, good catalogue: every market with its own type', types === 'HALF_TIME,MATCH_ODDS', types)

  check('no request that creates an order was made', written.length === 0, written)
}
main().catch((error) => check('completed', false, String(error && error.stack))).finally(() => {
  if (process.argv[3] !== '--old') print(`IN-PROCESS TOTAL PASS=${pass} FAIL=${fail}`)
  fs.rmSync(userData, { recursive: true, force: true })
  process.exit(fail === 0 ? 0 : 1)
})
