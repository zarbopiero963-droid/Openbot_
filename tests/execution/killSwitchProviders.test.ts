import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// RC-B02, T-B02-01: every mutative provider path, with the REAL providers and API clients; only the
// browser sessions, `fetch`, credentials and logging are mocked (evidence level 1, no network, LIVE OFF).
// Each path is exercised with the kill switch OFF (the request IS sent: counter-proof of the harness)
// and ON (0 mutative requests).

const h = vi.hoisted(() => ({
  mutations: [] as string[],
  authStatus: 0,
  betfairBody: '{}',
  magicPrice: 2,
  magicStatus: 'open',
  onRequest: null as null | ((path: string) => void)
}))

vi.mock('@logging/index', () => ({
  logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() },
  formatEventLogPrefix: () => ''
}))
vi.mock('@auth/index', () => ({ authManager: {} }))
vi.mock('@futodds/index', () => ({ futoddsClient: { getKnownGames: () => [] } }))
vi.mock('electron', () => ({
  session: {
    fromPartition: () => ({
      fetch: async (url: string, init: { method?: string }) => {
        const mutative = (init.method ?? 'GET') === 'POST' && !url.includes('/imply')
        h.onRequest?.(url)
        if (mutative) h.mutations.push(`betfair ${new URL(url).pathname}`)
        const status = mutative && h.authStatus ? h.authStatus : 200
        return { ok: status === 200, status, text: async () => (mutative ? h.betfairBody : '{}') }
      }
    })
  }
}))
vi.mock('@browser/BrowserManager', () => ({ BETFAIR_PARTITION: 'persist:test', browserManager: { getWebContents: () => null } }))
vi.mock('@browser/externalChrome', () => ({ externalChromeSession: { hasOpenPage: () => false, fetchJson: vi.fn() } }))
vi.mock('@browser/index', () => ({ betfairBrowser: { isConnected: () => true, getWebContents: () => null } }))
vi.mock('../../src/ex96/Ex96Session', () => ({
  ex96Session: {
    isConnected: () => true,
    requestJson: async (path: string, options?: { method?: string }) => {
      h.onRequest?.(path)
      if (options?.method === 'POST') {
        h.mutations.push(`ex96 ${path}`)
        if (h.authStatus) return { ok: false, status: h.authStatus }
        if (path.endsWith('placeBets')) return { ok: false, status: 0, error: 'lost' }
        return { ok: true, status: 200, data: {} }
      }
      return {
        ok: true, status: 200,
        data: { content: [{ offerId: 'of1', marketId: '1.2', selectionId: '3', side: 'BACK', price: 2, averagePrice: 0, offerState: 'PLACED', sizePlaced: 10, sizeMatched: 0, sizeRemaining: 10 }], last: true, totalElements: 1 }
      }
    }
  }
}))
vi.mock('../../src/betional/BetionalSession', () => ({
  betionalSession: {
    isConnected: () => true,
    fetchJson: async (path: string, options?: { method?: string }) => {
      const method = options?.method ?? 'GET'
      h.onRequest?.(`${method} ${path}`)
      if (method === 'GET') return { ok: true, status: 200, data: [] }
      h.mutations.push(`betional ${method}`)
      if (h.authStatus) return { ok: false, status: h.authStatus }
      return method === 'POST'
        ? { ok: true, status: 200, data: [{ id: 'o1', eventId: 'ev1', marketId: 'mk1', runnerId: 'r1', side: 'back', odds: 2, stake: 10, stakeMatched: 0, status: 'open' }] }
        : { ok: true, status: 200 }
    }
  }
}))
vi.mock('../../src/magicmarkets/MagicApiKeyStore', () => ({ magicApiKeyStore: { retrieve: () => 'test-key-not-real' } }))
vi.mock('../../src/betdex/BetdexCredentialStore', async (original) => ({
  ...(await original<object>()),
  betdexCredentialStore: { retrieve: () => ({ walletId: 'app_wallet', apiKey: 'test-not-real' }), hasStoredCredentials: () => true }
}))
vi.mock('../../src/fourcasters/FourcastersCredentialStore', () => {
  const store = { retrieve: () => ({ apiKey: '4ck_TESTKEY1_synthetic-not-real' }), saveToken: () => {}, hasStoredCredentials: () => true }
  return { fourcastersCredentialStores: { fourcasters: store, golazo: store } }
})

import { readdirSync, readFileSync } from 'fs'
import { join, relative } from 'path'
import type { PlaceBetRequest, PlaceBetResult } from '@bolt-types/index'
import { killSwitch } from '../../src/execution/killSwitch'
import { orderAudit } from '../../src/execution/orderAudit'
import { realGate } from '../../src/execution/realGate'
import { resolvePlacementStatus } from '../../src/execution/placeResultStatus'
import { BetfairProvider } from '../../src/betfair/BetfairProvider'
import { Ex96Provider } from '../../src/ex96/Ex96Provider'
import { BetionalProvider } from '../../src/betional/BetionalProvider'
import { MagicMarketsProvider } from '../../src/magicmarkets/MagicMarketsProvider'
import { BetdexProvider } from '../../src/betdex/BetdexProvider'
import { betdexApi } from '../../src/betdex/BetdexApi'
import { FourcastersProvider } from '../../src/fourcasters/FourcastersProvider'
import { schemaGuard } from '../../src/schema/SchemaGuard'

// RC-G04: a format that changed in one test must not stop the orders of the next.
beforeEach(() => schemaGuard.reset())

const GAME = 'a'.repeat(24)
const UREF = 'c'.repeat(32)
const FC_TOTAL = `${GAME}|total|over||2.5`
const UUID = '0f8fad5b-d9cb-469f-a165-70867728950e'
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const BDX_ORDER = { id: 'bo1', reference: 'r', walletId: 'app_wallet', stake: 10, remainingStake: 10, price: 2, status: 'Unmatched', side: 'For' }

beforeEach(() => {
  h.mutations = []
  h.authStatus = 0
  h.betfairBody = '{}'
  h.magicPrice = 2
  h.magicStatus = 'open'
  h.onRequest = null
  vi.stubGlobal('fetch', vi.fn(async (input: URL | string, init: { method: string }) => {
    const url = new URL(String(input))
    const path = url.pathname
    h.onRequest?.(path)
    const mutative = init.method === 'POST' && !/\/(sessions|betslips\/|user\/login)$/.test(path)
    if (mutative) {
      h.mutations.push(`${url.hostname} ${path}`)
      if (h.authStatus) return json(h.authStatus, { title: 'denied' })
    }
    if (path.endsWith('/sessions')) return json(200, { sessions: [{ accessToken: 't', accessExpiresAt: '2099-01-01T00:00:00Z' }] })
    if (path.endsWith('/betslips/')) return json(200, { status: 'ok', data: { betslip_id: 'bs1' } })
    if (path.includes('/betslips/')) return json(200, { status: 'ok', data: { betslip_id: 'bs1', price_list: [{ effective: { price: h.magicPrice, min: '1', max: '100' } }] } })
    if (path.endsWith('/v2/orders/') || path.includes('/v2/orders/')) return json(200, { status: 'ok', data: { order_id: 7, status: h.magicStatus } })
    if (path.includes('getBetByUserReference')) {
      return json(200, { data: { unmatched: [{ userReference: UREF, gameID: GAME, bet: 10, odds: 100 }], matched: [], graded: [] } })
    }
    if (path.includes('/orders')) return json(200, { orders: [BDX_ORDER], trades: [], markets: [] })
    return json(200, {})
  }))
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const sleep = async () => {}
const connected = <T extends object>(provider: T): T => Object.assign(provider, { connected: true })
const order = (over: Partial<PlaceBetRequest>): PlaceBetRequest =>
  ({ marketId: '1.2', selectionId: '3', eventId: 'e', side: 'BACK', odds: 2, stake: 10, orderType: 'LIMIT', ...over }) as PlaceBetRequest

const fc = () => connected(new FourcastersProvider('fourcasters', { sleep }))
type Place = (over?: Partial<PlaceBetRequest>) => Promise<PlaceBetResult>
const placing: Array<[string, Place]> = [
  ['Betfair placeBet', (over) => new BetfairProvider().placeBet(order({ clientReference: 'a'.repeat(32), ...over }))],
  ['96EX placeBet', (over) => new Ex96Provider({ sleep }).placeBet(order({ ...over }))],
  ['Betional placeBet', (over) => new BetionalProvider({ sleep }).placeBet(order({ marketId: 'ev1|mk1', selectionId: 'r1', persistenceType: 'PERSIST', ...over }))],
  ['Magic Markets placeBet', (over) => connected(new MagicMarketsProvider({ sleep })).placeBet(order({ marketId: 'fb|ev1|for,ml,h', selectionId: 'for,ml,h', clientReference: UUID, ...over }))],
  ['BetDEX placeBet', (over) => connected(new BetdexProvider()).placeBet(order({ marketId: 'betdex|ev|mk|oc', selectionId: 'oc', clientReference: 'ref', ...over }))],
  ['4casters placeBet', (over) => fc().placeBet(order({ selectionId: `${GAME}|moneyline|home`, clientReference: `${GAME}/${UREF}`, ...over }))]
]
const placements: Array<[string, () => Promise<unknown>]> = placing.map(([name, place]) => [name, () => place()])
const cancellations: Array<[string, () => Promise<unknown>]> = [
  ['96EX cancelBet', () => new Ex96Provider({ sleep }).cancelBet('of1')],
  ['Betional cancelBet', () => new BetionalProvider({ sleep }).cancelBet('o1')],
  ['Magic Markets cancelBet', () => connected(new MagicMarketsProvider({ sleep })).cancelBet('7')],
  ['BetDEX cancelBet', () => connected(new BetdexProvider()).cancelBet('bo1')],
  ['BetDEX cancelIfOpen', () => connected(new BetdexProvider()).cancelIfOpen('bo1', 'test')],
  ['4casters cancelBet', () => fc().cancelBet(`${GAME}/${UREF}`)],
  ['4casters cancelIfOpen', () => fc().cancelIfOpen(`${GAME}/${UREF}`, 'test')]
]

describe('T-B02-01 — provider mutations with the kill switch', () => {
  it.each([...placements, ...cancellations])('%s: sent when OFF (counter-proof), 0 mutative requests when ON', async (_name, run) => {
    await run()
    expect(h.mutations.length).toBeGreaterThan(0)
    h.mutations = []
    killSwitch.activate('MANUAL', 'test')
    await run()
    expect(h.mutations).toEqual([])
  })

  it.each(placements)('%s: blocked placement is a certain "not sent" rejection', async (_name, run) => {
    killSwitch.activate('MANUAL', 'test')
    const result = (await run()) as Awaited<ReturnType<BetfairProvider['placeBet']>>
    expect(result).toMatchObject({ success: false, status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'KILL_SWITCH' } })
    expect(resolvePlacementStatus(result, 'betfair')).toBe('REJECTED')
  })

  it.each(cancellations)('%s: a blocked cancellation is reported as not done', async (_name, run) => {
    killSwitch.activate('MANUAL', 'test')
    expect(await run()).toBe(false)
  })

  it('Betfair cancelBet sends nothing (not implemented)', async () => {
    await expect(new BetfairProvider().cancelBet('1')).rejects.toMatchObject({ kind: 'UNSUPPORTED_CAPABILITY' })
    expect(h.mutations).toEqual([])
  })

  it('an activation during the preliminary reads of a placement still prevents the request', async () => {
    h.onRequest = (path) => { if (path.startsWith('/customer/api/myBets')) killSwitch.activate('MANUAL', 'mid-flight') }
    const result = await new Ex96Provider({ sleep }).placeBet(order({}))
    expect(result.rejectionEvidence).toEqual({ kind: 'NOT_SENT', reason: 'KILL_SWITCH' })
    expect(h.mutations).toEqual([])
  })

  it('BetDEX: an activation while the session token is being obtained prevents the request', async () => {
    ;(betdexApi as unknown as { session?: unknown }).session = undefined
    h.onRequest = (path) => { if (path.endsWith('/sessions')) killSwitch.activate('MANUAL', 'mid-flight') }
    const result = await connected(new BetdexProvider()).placeBet(order({ marketId: 'betdex|ev|mk|oc', selectionId: 'oc', clientReference: 'ref' }))
    expect(result.rejectionEvidence).toEqual({ kind: 'NOT_SENT', reason: 'KILL_SWITCH' })
    expect(h.mutations).toEqual([])
  })

  it('the expiry timer of a provider does not cancel while the switch is ON', async () => {
    vi.useFakeTimers()
    const provider = connected(new BetdexProvider())
    ;(provider as unknown as { scheduleExpiry(id: string, seconds: number): void }).scheduleExpiry('bo1', 5)
    killSwitch.activate('MANUAL', 'test')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(h.mutations).toEqual([])
  })

  it('Betional: a remainder whose cancellation is blocked stays tracked, never CANCELLED', async () => {
    h.onRequest = (path) => { if (path === 'POST /api/orders') killSwitch.activate('MANUAL', 'after send') }
    const result = await new BetionalProvider({ sleep }).placeBet(order({ marketId: 'ev1|mk1', selectionId: 'r1' }))
    expect(h.mutations).toEqual(['betional POST'])
    expect(result).toMatchObject({ success: true, status: 'UNMATCHED', betId: 'o1' })
  })
})

// RC-B03: the same paths with the kill switch OFF and the REAL gate closed for each possible reason.
const closedStates: Array<[string, () => void]> = [
  ['LIVE off', () => realGate.setLive(false)],
  ['SIMULATION', () => realGate.setMode('SIMULATION', true)],
  ['REAL restored, not confirmed', () => realGate.setMode('REAL', false)]
]
describe('RC-B03 — provider mutations × REAL gate', () => {
  const matrix = <T,>(rows: Array<[string, T]>) => closedStates.flatMap(([state, close]) => rows.map(([name, run]) => [name, state, run, close] as const))

  it.each(matrix(placements))('%s, %s: 0 mutative requests, certain "not sent" rejection', async (_name, _state, run, close) => {
    close()
    const result = (await run()) as Awaited<ReturnType<BetfairProvider['placeBet']>>
    expect(h.mutations).toEqual([])
    expect(result).toMatchObject({ success: false, status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'REAL_DISABLED' } })
    expect(resolvePlacementStatus(result, 'betfair')).toBe('REJECTED')
  })

  it.each(matrix(cancellations))('%s, %s: 0 mutative requests, reported as not done', async (_name, _state, run, close) => {
    close()
    expect(await run()).toBe(false)
    expect(h.mutations).toEqual([])
  })

  const placeBetional = () => realGate.runPlacement(() =>
    new BetionalProvider({ sleep }).placeBet(order({ marketId: 'ev1|mk1', selectionId: 'r1' })))

  it('REAL left while an order is in flight: the order still cancels its own remainder', async () => {
    h.onRequest = (path) => { if (path === 'POST /api/orders') realGate.setMode('SIMULATION', false) }
    await placeBetional()
    expect(h.mutations).toEqual(['betional POST', 'betional DELETE'])
  })

  // Review round 1 of #97, B-1: preparing an order takes seconds, and REAL may be left meanwhile.
  it.each(placements)('%s: REAL left before the request that creates the order → not sent', async (_name, run) => {
    const result = (await realGate.runPlacement(async () => {
      realGate.setMode('SIMULATION', false)
      return run()
    })) as Awaited<ReturnType<BetfairProvider['placeBet']>>
    expect(h.mutations).toEqual([])
    expect(result).toMatchObject({ success: false, status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'REAL_DISABLED' } })
  })

  // 4casters with an API key reads nothing before the order.
  it.each(placements.filter(([name]) => !name.startsWith('4casters')))('%s: REAL left during its preliminary reads → not sent', async (_name, run) => {
    ;(betdexApi as unknown as { session?: unknown }).session = undefined
    let left = 0
    h.onRequest = () => { if (!left++) realGate.setMode('SIMULATION', false) }
    const result = await realGate.runPlacement(run)
    expect(left).toBeGreaterThan(0)
    expect(h.mutations).toEqual([])
    expect(result).toMatchObject({ status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'REAL_DISABLED' } })
  })

  it.each([['kept', false], ['left', true]] as const)('Betfair: REAL %s between an endpoint that proves non-execution and the next', async (_name, leave) => {
    h.betfairBody = JSON.stringify({ jsonrpc: '2.0', error: { code: -32601, message: 'Method not found' }, id: 1 })
    h.onRequest = () => { if (leave && h.mutations.length === 0) queueMicrotask(() => { if (h.mutations.length) realGate.setMode('SIMULATION', false) }) }
    const result = (await realGate.runPlacement(placements[0][1])) as Awaited<ReturnType<BetfairProvider['placeBet']>>
    if (leave) {
      expect(h.mutations).toHaveLength(1)
      expect(result.rejectionEvidence).toEqual({ kind: 'NOT_SENT', reason: 'REAL_DISABLED' })
    } else expect(h.mutations.length).toBeGreaterThan(1)
  })

  it('LIVE turned off while an order is in flight: nothing more is sent, the remainder stays tracked', async () => {
    h.onRequest = (path) => { if (path === 'POST /api/orders') realGate.setLive(false) }
    expect(await placeBetional()).toMatchObject({ success: true, status: 'UNMATCHED', betId: 'o1' })
    expect(h.mutations).toEqual(['betional POST'])
  })

  it.each([['SIMULATION', 0], ['REAL', 1]] as const)('expiry timer left by a REAL placement, firing in %s: %i cancellations', async (mode, count) => {
    // Real timers: faked ones would not carry the async context of the placement.
    const provider = connected(new BetdexProvider())
    const fired = vi.spyOn(provider, 'cancelIfOpen')
    await realGate.runPlacement(async () => (provider as unknown as { scheduleExpiry(id: string, seconds: number): void }).scheduleExpiry('bo1', 0.02))
    realGate.setMode(mode, true)
    await vi.waitFor(() => expect(fired).toHaveBeenCalledTimes(1))
    await fired.mock.results[0].value
    expect(h.mutations).toHaveLength(count)
  })
})

// RC-R02 (FU-G01-C): what lets the engine call a failed placement "not sent".
describe('RC-R02 — every adapter asks the gate before each request that makes an order', () => {
  it('declared by every provider', () => {
    const all = [new BetfairProvider(), new Ex96Provider(), new BetionalProvider(), new MagicMarketsProvider(), new BetdexProvider(), new FourcastersProvider('golazo')]
    for (const provider of all) expect(provider.gatesEveryCreate).toBe(true)
  })

  it.each(placements)('%s: no order leaves without being counted first', async (_name, run) => {
    ;(betdexApi as unknown as { session?: unknown }).session = undefined
    const before = realGate.createCount()
    const counted: number[] = []
    h.mutations.push = function (...items: string[]) {
      counted.push(realGate.createCount() - before)
      return Array.prototype.push.apply(this, items)
    }
    await run()
    expect(counted.length).toBeGreaterThan(0)
    expect(Math.min(...counted)).toBeGreaterThan(0)
  })

  it.each(placements.filter(([name]) => !name.startsWith('4casters')))('%s: its first read fails → no order left, nothing counted, or a certain answer', async (_name, run) => {
    ;(betdexApi as unknown as { session?: unknown }).session = undefined
    const before = realGate.createCount()
    let first = true
    h.onRequest = () => { if (first) { first = false; throw new Error('read failed') } }
    const outcome = await run().then(() => 'returned', () => 'thrown')
    // An adapter may survive the failure and place the order: then it is counted.
    expect(realGate.createCount() > before).toBe(h.mutations.length > 0)
    if (outcome === 'thrown') expect(h.mutations).toEqual([])
  })
})

describe('RC-B02 — automatic activation on refused authentication', () => {
  it.each([...placements, ...cancellations].flatMap(([name, run]) => [401, 403].map((status) => [name, status, run] as const)))(
    '%s refused with HTTP %i → kill switch ON (AUTH_INVALID)',
    async (_name, status, run) => {
      h.authStatus = status
      await run()
      expect(killSwitch.getState()).toMatchObject({ active: true, record: { reason: 'AUTH_INVALID' } })
    }
  )

  it.each(placements)('%s: other outcomes do not activate it', async (_name, run) => {
    await run()
    expect(killSwitch.isActive()).toBe(false)
  })
})

describe('RC-B02 — census of the HTTP write calls in src/ (a new one must be classified here)', () => {
  // file → number of POST/PUT/PATCH/DELETE literals and what they are. "gated": order mutations.
  const CENSUS: Record<string, { count: number; gates: number; note: string }> = {
    'betfair/BetfairApiExecutor.ts': { count: 6, gates: 1, note: 'sendMutationOnce (place, gated); balance, search, imply, 2 method defaults' },
    'betdex/BetdexApi.ts': { count: 4, gates: 1, note: 'orders + cancel (gated in request); session; signature' },
    'betional/BetionalProvider.ts': { count: 2, gates: 2, note: 'place POST, cancel DELETE' },
    'betional/BetionalSession.ts': { count: 2, gates: 1, note: 'gate on every write but sessionOnly; logout; method default' },
    'browser/betfairDomAutomation.ts': { count: 1, gates: 0, note: 'cookie consent' },
    'browser/externalChrome.ts': { count: 1, gates: 0, note: 'method default' },
    'browser/networkHouses.ts': { count: 1, gates: 0, note: 'RC-G03: label of a recorded request; sends nothing' },
    'ex96/Ex96Provider.ts': { count: 2, gates: 2, note: 'placeBets, cancelBets' },
    'ex96/Ex96Session.ts': { count: 1, gates: 1, note: 'gate on every write; method default' },
    'fourcasters/FourcastersApi.ts': { count: 4, gates: 1, note: 'place + cancel (gated in request); login; signature' },
    'magicmarkets/MagicApi.ts': { count: 2, gates: 1, note: 'orders (gated in request); betslip = quote, no order' },
    'magicmarkets/MagicMarketsProvider.ts': { count: 2, gates: 0, note: 'close ×2, passed as mutation to MagicApi.request' },
    'schema/registry.ts': { count: 13, gates: 0, note: 'RC-G04: known addresses; sends nothing' },
    'telegram/TelegramApi.ts': { count: 1, gates: 0, note: 'notification' }
  }
  const root = join(__dirname, '../../src')
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((name) => /\.tsx?$/.test(name))

  it('matches the source tree', () => {
    const found: Record<string, { count: number; gates: number }> = {}
    for (const name of files) {
      const text = readFileSync(join(root, name), 'utf8')
      const count = text.match(/'(?:POST|PUT|PATCH|DELETE)'/g)?.length ?? 0
      if (count) found[relative('.', name).replaceAll('\\', '/')] = { count, gates: text.match(/realGate\.blockMutation\(/g)?.length ?? 0 }
    }
    expect(found).toEqual(Object.fromEntries(Object.entries(CENSUS).map(([file, { count, gates }]) => [file, { count, gates }])))
  })

  it('every order endpoint of the API clients is declared as a mutation', () => {
    const read = (name: string) => readFileSync(join(root, name), 'utf8')
    expect(read('magicmarkets/MagicMarketsProvider.ts').match(/\/close\/`, \{ mutation: 'cancel' \}\)/g)).toHaveLength(2)
    expect(read('magicmarkets/MagicApi.ts').match(/mutation: 'create'/g)).toHaveLength(1)
    for (const file of ['betdex/BetdexApi.ts', 'fourcasters/FourcastersApi.ts']) {
      expect(read(file).match(/mutation: 'create'/g)).toHaveLength(1)
      expect(read(file).match(/mutation: 'cancel'/g)).toHaveLength(1)
    }
  })
})

// RC-B04: the engine gives each adapter the risk still allowed; the adapter compares the price it will send.
describe('RC-B04 — the adapter refuses an order riskier than the limits allow', () => {
  const refused = { success: false, status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'RISK_LIMIT' } }

  // RC-D01: Magic Markets sends no LAY yet, see below.
  it.each(placing.filter(([name]) => !name.startsWith('Magic')))('%s: LAY at the maximum risk is sent, one cent above is not', async (_name, place) => {
    ;(betdexApi as unknown as { session?: unknown }).session = undefined
    await place({ side: 'LAY', odds: 3, maxLiability: 20 })
    expect(h.mutations.length).toBeGreaterThan(0)
    h.mutations = []
    expect(await place({ side: 'LAY', odds: 3, maxLiability: 19.99 })).toMatchObject(refused)
    expect(h.mutations).toEqual([])
  })

  it.each(placing)('%s: BACK risks its stake', async (_name, place) => {
    expect(await place({ maxLiability: 9.99 })).toMatchObject(refused)
    expect(h.mutations).toEqual([])
    await place({ maxLiability: 10 })
    expect(h.mutations.length).toBeGreaterThan(0)
  })

  it.each(['Betfair placeBet', '96EX placeBet', 'Betional placeBet'])('%s: the risk is that of the price rounded to the ladder', async (name) => {
    const place = placing.find(([item]) => item === name)![1]
    // 3.04 is not a price of these ladders: 3.05 is sent, 20.50 at risk instead of 20.40.
    expect(await place({ side: 'LAY', odds: 3.04, maxLiability: 20.4 })).toMatchObject(refused)
    expect(h.mutations).toEqual([])
    await place({ side: 'LAY', odds: 3.04, maxLiability: 20.5 })
    expect(h.mutations.length).toBeGreaterThan(0)
  })

  it.each(['make_and_take', 'take_only'] as const)('Magic Markets, %s: a LAY is not sent, whatever the limit (RC-D01)', async (exchangeMode) => {
    const place = placing.find(([item]) => item === 'Magic Markets placeBet')![1]
    const notSent = { success: false, status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'ORDER_NOT_SUPPORTED' } }
    expect(await place({ side: 'LAY', odds: 3, exchangeMode })).toMatchObject(notSent)
    expect(await place({ side: 'LAY', odds: 3, exchangeMode, marketId: 'fb|ev1|against,ml,h', selectionId: 'against,ml,h' })).toMatchObject(notSent)
    // A side that does not agree with the market is not guessed.
    expect(await place({ side: 'BACK', odds: 3, exchangeMode, marketId: 'fb|ev1|against,ml,h', selectionId: 'against,ml,h' })).toMatchObject(notSent)
    expect(h.mutations).toEqual([])
  })

  it.each(['BetDEX placeBet', '4casters placeBet'])('%s, take_only: a live quote worse than the signal is checked, not the signal', async (name) => {
    const place = placing.find(([item]) => item === name)![1]
    vi.spyOn(betdexApi, 'prices').mockResolvedValue([{ prices: [{ outcomeId: 'oc', side: 'For', price: 5, amount: 100 }] }] as never)
    // -400 for who takes = 1.25 on the opposite side = LAY @ 5.
    vi.spyOn(FourcastersProvider.prototype as unknown as { loadBook(): Promise<unknown> }, 'loadBook').mockResolvedValue({
      game: { id: GAME, over: { '2.5': [{ odds: -400, sumUntaken: 1000 }] } }
    })
    const over = { side: 'LAY' as const, odds: 2, exchangeMode: 'take_only' as const, ...(name.startsWith('4casters') ? { selectionId: FC_TOTAL } : {}) }
    expect(await place({ ...over, maxLiability: 39.99 })).toMatchObject(refused)
    expect(h.mutations).toEqual([])
    await place({ ...over, maxLiability: 40 })
    expect(h.mutations.length).toBeGreaterThan(0)
  })
})

describe('RC-C01 — every automatic cancellation is in the history where it is sent', () => {
  const recorder = () => {
    const seen: string[] = []
    return {
      seen,
      recordSentOdds: vi.fn(async () => undefined),
      recordProviderRequest: vi.fn(async (_id: string, action: string) => { seen.push(`${action} after ${h.mutations.length}`) }),
      recordProviderResult: vi.fn(async (_id: string, outcome: string) => { seen.push(outcome) })
    }
  }
  const timer = (provider: object, id: string) => async () => {
    const fired = vi.spyOn(provider as { cancelIfOpen(): Promise<boolean> }, 'cancelIfOpen')
    ;(provider as { scheduleExpiry(id: string, seconds: number): void }).scheduleExpiry(id, 0.02)
    return fired
  }
  /** Placements that cancel their own remainder, and expiry timers left by a placement. */
  const sending: Array<[string, number, () => Promise<unknown>]> = [
    ['Betional, remainder of a placement', 1, () => new BetionalProvider({ sleep }).placeBet(order({ marketId: 'ev1|mk1', selectionId: 'r1' }))],
    ['Magic Markets, remainder of a take_only placement', 1, () => {
      let now = Date.now()
      vi.spyOn(Date, 'now').mockImplementation(() => (now += 5_000))
      return connected(new MagicMarketsProvider({ sleep })).placeBet(order({ marketId: 'fb|ev1|for,ml,h', selectionId: 'for,ml,h', clientReference: UUID, exchangeMode: 'take_only' }))
    }],
    ['96EX', 0, () => new Ex96Provider({ sleep }).cancelBet('of1')],
    ['BetDEX timer', 0, timer(connected(new BetdexProvider()), 'bo1')],
    ['4casters timer', 0, timer(fc(), `${GAME}/${UREF}`)]
  ]

  it.each(sending)('%s: request recorded before it is sent, then its outcome', async (_name, before, run) => {
    const log = recorder()
    await orderAudit.forOrder('b1', 'EXECUTION', log, run)
    // 96EX answers without a proof of the cancellation.
    await vi.waitFor(() => expect(log.seen).toEqual([`CANCEL after ${before}`, expect.stringMatching(_name === '96EX' ? /^CANCEL_NOT_CONFIRMED$/ : /^CANCEL_CONFIRMED$/)]))
    expect(log.recordProviderRequest).toHaveBeenCalledWith('b1', 'CANCEL', 'EXECUTION', { operation: expect.any(String) })
    expect(h.mutations).toHaveLength(before + 1)
  })

  it.each(sending)('%s: request not recordable → sent anyway, the outcome says so', async (_name, before, run) => {
    const log = recorder()
    log.recordProviderRequest.mockRejectedValue(new Error('disk full'))
    await orderAudit.forOrder('b1', 'EXECUTION', log, run)
    await vi.waitFor(() => expect(log.recordProviderResult).toHaveBeenCalledWith('b1', expect.any(String), 'EXECUTION', expect.objectContaining({ requestNotRecorded: 'disk full' })))
    expect(log.recordProviderRequest).toHaveBeenCalledTimes(1)
    expect(h.mutations).toHaveLength(before + 1)
  })

  it.each([
    ['an order already closed', () => { vi.stubGlobal('fetch', vi.fn(async () => json(200, { orders: [{ ...BDX_ORDER, status: 'Cancelled', remainingStake: 0 }] }))) }],
    ['the kill switch', () => killSwitch.activate('MANUAL', 'test')]
  ])('%s: nothing sent, nothing recorded', async (_name, prepare) => {
    prepare()
    const log = recorder()
    expect(await orderAudit.forOrder('b1', 'SETTLEMENT', log, () => connected(new BetdexProvider()).cancelIfOpen('bo1', 'test'))).toBe(false)
    expect(log.seen).toEqual([])
    expect(h.mutations).toEqual([])
  })
})

describe('RC-C01 — account of 4casters', () => {
  it.each([
    ['its id', { id: 'fc-7', username: 'mario.rossi' }, /^fc-7$/],
    ['a fingerprint when there is no id, never the user name', { username: 'mario.rossi' }, /^user-sha256:[0-9a-f]{16}$/],
    ['empty when unknown', {}, /^$/]
  ])('%s', async (_name, me, expected) => {
    vi.stubGlobal('fetch', vi.fn(async () => json(200, { data: { user: me, ...me } })))
    const provider = new FourcastersProvider('fourcasters', { sleep })
    await provider.connect({ username: '', password: '' })
    expect(provider.accountKey).toMatch(expected)
  })
})
