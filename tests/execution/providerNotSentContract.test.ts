import { beforeEach, describe, expect, it, vi } from 'vitest'

// RC-G01 M-2 (owner decision, option 1): every provider adapter marks NOT_SENT only on code paths
// that return before its order-submission call. Every failure at or after that call carries no
// NOT_SENT evidence, so ExecutionEngine stores it as UNKNOWN/PENDING (never REJECTED).
// Deterministic mocks only (evidence level 1): no network, no real account, LIVE OFF.

const m = vi.hoisted(() => ({
  ex96: { isConnected: vi.fn(), requestJson: vi.fn() },
  magic: { createBetslip: vi.fn(), waitForQuote: vi.fn(), createOrder: vi.fn(), getOrder: vi.fn(), request: vi.fn(), getTrackedOrder: vi.fn() },
  fc: { placeOrder: vi.fn(), betsByReference: vi.fn() },
  bdx: { createOrder: vi.fn(), prices: vi.fn(), findOrderByReference: vi.fn() },
  bf: { isConnected: vi.fn(), getWebContents: vi.fn(), placeBet: vi.fn() },
  bt: { isConnected: vi.fn(), fetchJson: vi.fn() }
}))

vi.mock('@logging/index', () => ({
  logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() },
  formatEventLogPrefix: () => ''
}))
vi.mock('@auth/index', () => ({ authManager: {} }))
vi.mock('@config/index', () => ({ deriveLinksEndpoint: vi.fn(), loadConfig: vi.fn(() => ({})) }))
vi.mock('@futodds/index', () => ({ futoddsClient: {} }))
vi.mock('../../src/ex96/Ex96Session', () => ({ ex96Session: m.ex96 }))
vi.mock('../../src/magicmarkets/MagicApi', async (importActual) => {
  const actual = await importActual<typeof import('../../src/magicmarkets/MagicApi')>()
  return { ...actual, magicApi: m.magic }
})
vi.mock('../../src/magicmarkets/MagicApiKeyStore', () => ({ magicApiKeyStore: {} }))
vi.mock('../../src/fourcasters/FourcastersApi', () => ({ fourcastersApis: { fourcasters: m.fc, golazo: m.fc } }))
vi.mock('../../src/fourcasters/FourcastersCredentialStore', () => ({ fourcastersCredentialStores: {} }))
vi.mock('../../src/betdex/BetdexApi', () => ({ betdexApi: { walletId: 'wallet-test', ...m.bdx } }))
vi.mock('../../src/betdex/BetdexCredentialStore', () => ({ betdexCredentialStore: {} }))
vi.mock('@browser/index', () => ({ betfairBrowser: { isConnected: m.bf.isConnected, getWebContents: m.bf.getWebContents } }))
vi.mock('../../src/betfair/BetfairApiExecutor', () => ({ betfairApiExecutor: { placeBet: m.bf.placeBet } }))
vi.mock('../../src/betional/BetionalSession', () => ({ betionalSession: m.bt }))

import type { Bookmaker, NotSentReason, PlaceBetRequest, PlaceBetResult } from '@bolt-types/index'
import { resolvePlacementStatus } from '../../src/execution/placeResultStatus'
import { Ex96Provider } from '../../src/ex96/Ex96Provider'
import { MagicMarketsProvider } from '../../src/magicmarkets/MagicMarketsProvider'
import { FourcastersProvider } from '../../src/fourcasters/FourcastersProvider'
import { BetdexProvider, buildBetdexMarketId } from '../../src/betdex/BetdexProvider'
import { BetfairProvider } from '../../src/betfair/BetfairProvider'
import { BetionalProvider } from '../../src/betional/BetionalProvider'
import { schemaGuard } from '../../src/schema/SchemaGuard'

// RC-G04: a format that changed in one test must not stop the orders of the next.
beforeEach(() => schemaGuard.reset())

const GAME = 'a'.repeat(24)

function req(over: Partial<PlaceBetRequest> = {}): PlaceBetRequest {
  return { marketId: 'mk', selectionId: 'sel', side: 'BACK', odds: 2, stake: 10, orderType: 'LIMIT', ...over } as PlaceBetRequest
}

function connect<T>(provider: T): T {
  ;(provider as unknown as { connected: boolean }).connected = true
  return provider
}

/** Never sent: typed NOT_SENT evidence, persisted as REJECTED, and the send call was not made. */
function expectNotSent(result: PlaceBetResult, reason: NotSentReason, bookmaker: Bookmaker, send: ReturnType<typeof vi.fn>) {
  expect(result).toMatchObject({ success: false, status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason } })
  expect(resolvePlacementStatus(result, bookmaker)).toBe('REJECTED')
  expect(send).not.toHaveBeenCalled()
}

/** After the send call: no NOT_SENT evidence, never persisted as REJECTED. */
function expectUncertain(result: PlaceBetResult, bookmaker: Bookmaker, send: ReturnType<typeof vi.fn>) {
  expect(send).toHaveBeenCalled()
  expect(result.rejectionEvidence).toBeUndefined()
  expect(['UNKNOWN', 'PENDING']).toContain(resolvePlacementStatus(result, bookmaker))
}

beforeEach(() => {
  for (const group of Object.values(m)) for (const fn of Object.values(group)) fn.mockReset()
})

describe('RC-G01 M-2 — 96EX', () => {
  const p = () => new Ex96Provider()
  beforeEach(() => m.ex96.isConnected.mockReturnValue(true))

  it('session absent → NOT_SENT SESSION_UNAVAILABLE', async () => {
    m.ex96.isConnected.mockReturnValue(false)
    expectNotSent(await p().placeBet(req()), 'SESSION_UNAVAILABLE', 'ex96', m.ex96.requestJson)
  })
  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, 0.001])('invalid/zero stake %s → NOT_SENT INVALID_STAKE', async (stake) => {
    expectNotSent(await p().placeBet(req({ stake })), 'INVALID_STAKE', 'ex96', m.ex96.requestJson)
  })
  it('HTTP 5xx on placeBets → UNKNOWN (sent, outcome uncertain)', async () => {
    m.ex96.requestJson.mockResolvedValue({ ok: false, status: 503, error: 'Service Unavailable' })
    expectUncertain(await p().placeBet(req()), 'ex96', m.ex96.requestJson)
  })
  it('HTTP 4xx on placeBets is not a NOT_SENT proof → UNKNOWN', async () => {
    m.ex96.requestJson.mockResolvedValue({ ok: false, status: 400, data: 'stake below minimum' })
    expectUncertain(await p().placeBet(req()), 'ex96', m.ex96.requestJson)
  })
  it('incomplete response (no offerId) → UNKNOWN', async () => {
    m.ex96.requestJson.mockImplementation(async (url: string) => ({ ok: true, status: 200, data: url.includes('myBets') ? [] : {} }))
    expectUncertain(await new Ex96Provider({ sleep: async () => {} }).placeBet(req()), 'ex96', m.ex96.requestJson)
  })
  it('transmission error (throw) → UNKNOWN (RC-H05: never NOT_SENT, never propagated as REJECTED)', async () => {
    m.ex96.requestJson.mockRejectedValue(new Error('ECONNRESET'))
    expectUncertain(await p().placeBet(req()), 'ex96', m.ex96.requestJson)
  })
  it('exchange frame unavailable before the POST (notSent from the session) → NOT_SENT SESSION_UNAVAILABLE', async () => {
    m.ex96.requestJson.mockResolvedValue({ ok: false, error: 'no frame', notSent: true })
    const result = await p().placeBet(req())
    expect(result).toMatchObject({ success: false, status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'SESSION_UNAVAILABLE' } })
    expect(resolvePlacementStatus(result, 'ex96')).toBe('REJECTED')
  })
})

describe('RC-G01 M-2 — Magic Markets', () => {
  const p = () => connect(new MagicMarketsProvider({ sleep: async () => {} }))
  // RC-H03: the client reference is the request_uuid and is required before any betslip.
  const sel = { marketId: 'fb|ev1|for,ml,h', selectionId: 'for,ml,h', clientReference: '0f8fad5b-d9cb-469f-a165-70867728950e' }
  const quote = { betslip_id: 'bs1', price_list: [{ effective: { price: 2.1, min: '1', max: '100' } }] }
  function quoted() {
    m.magic.createBetslip.mockResolvedValue({ ok: true, betslip: { betslip_id: 'bs1' } })
    m.magic.waitForQuote.mockResolvedValue(quote)
  }

  it('disconnected → NOT_SENT SESSION_UNAVAILABLE', async () => {
    expectNotSent(await new MagicMarketsProvider().placeBet(req(sel)), 'SESSION_UNAVAILABLE', 'magicmarkets', m.magic.createOrder)
  })
  it.each([0, -5, Number.NaN])('invalid stake %s → NOT_SENT INVALID_STAKE (no betslip either)', async (stake) => {
    expectNotSent(await p().placeBet(req({ ...sel, stake })), 'INVALID_STAKE', 'magicmarkets', m.magic.createOrder)
    expect(m.magic.createBetslip).not.toHaveBeenCalled()
  })
  it('selection absent → NOT_SENT SELECTION_INCOMPLETE', async () => {
    expectNotSent(await p().placeBet(req({ marketId: 'fb', selectionId: '' })), 'SELECTION_INCOMPLETE', 'magicmarkets', m.magic.createOrder)
  })
  it('RC-H03: client reference absent or not a UUID → NOT_SENT CLIENT_REFERENCE_INVALID, no betslip', async () => {
    for (const clientReference of [undefined, '', 'not-a-uuid', 'z'.repeat(32), '0f8fad5b-d9cb-469f-a165-70867728950']) {
      expectNotSent(await p().placeBet(req({ ...sel, clientReference })), 'CLIENT_REFERENCE_INVALID', 'magicmarkets', m.magic.createOrder)
    }
    expect(m.magic.createBetslip).not.toHaveBeenCalled()
  })
  it('betslip (quote request) refused → NOT_SENT QUOTE_REFUSED; no order call', async () => {
    m.magic.createBetslip.mockResolvedValue({ ok: false, error: 'HTTP 500' })
    expectNotSent(await p().placeBet(req(sel)), 'QUOTE_REFUSED', 'magicmarkets', m.magic.createOrder)
  })
  it('no price → NOT_SENT NO_PRICE_AVAILABLE', async () => {
    m.magic.createBetslip.mockResolvedValue({ ok: true, betslip: { betslip_id: 'bs1' } })
    m.magic.waitForQuote.mockResolvedValue({ betslip_id: 'bs1', price_list: [] })
    expectNotSent(await p().placeBet(req(sel)), 'NO_PRICE_AVAILABLE', 'magicmarkets', m.magic.createOrder)
  })
  it('odds out of range → NOT_SENT ODDS_OUT_OF_RANGE', async () => {
    quoted()
    expectNotSent(await p().placeBet(req({ ...sel, odds: 2, minOdds: 3, maxOdds: 4 })), 'ODDS_OUT_OF_RANGE', 'magicmarkets', m.magic.createOrder)
  })
  it('createOrder failure → UNKNOWN', async () => {
    quoted()
    m.magic.createOrder.mockResolvedValue({ ok: false, error: 'timeout' })
    expectUncertain(await p().placeBet(req(sel)), 'magicmarkets', m.magic.createOrder)
  })
  it('createOrder incomplete response (no order_id) → UNKNOWN', async () => {
    quoted()
    m.magic.createOrder.mockResolvedValue({ ok: true, order: {} })
    expectUncertain(await p().placeBet(req(sel)), 'magicmarkets', m.magic.createOrder)
  })
  it('createOrder throw propagates', async () => {
    quoted()
    m.magic.createOrder.mockRejectedValue(new Error('socket hang up'))
    await expect(p().placeBet(req(sel))).rejects.toThrow('socket hang up')
  })
})

describe.each(['fourcasters', 'golazo'] as const)('RC-G01 M-2 — %s', (brand) => {
  // RC-H04: the lookups after an uncertain send are timed (2 s + 3 × 3 s); the tests skip the waits.
  const p = () => connect(new FourcastersProvider(brand, { sleep: async () => {} }))
  const sel = { selectionId: `${GAME}|moneyline|home||` }

  it('disconnected → NOT_SENT SESSION_UNAVAILABLE', async () => {
    expectNotSent(await new FourcastersProvider(brand).placeBet(req(sel)), 'SESSION_UNAVAILABLE', brand, m.fc.placeOrder)
  })
  it.each([0, -1, Number.NaN])('invalid stake %s → NOT_SENT INVALID_STAKE', async (stake) => {
    expectNotSent(await p().placeBet(req({ ...sel, stake })), 'INVALID_STAKE', brand, m.fc.placeOrder)
  })
  it('stake rounding to zero → NOT_SENT STAKE_ROUNDS_TO_ZERO', async () => {
    expectNotSent(await p().placeBet(req({ ...sel, stake: 0.004 })), 'STAKE_ROUNDS_TO_ZERO', brand, m.fc.placeOrder)
  })
  it('selection absent → NOT_SENT SELECTION_INCOMPLETE', async () => {
    expectNotSent(await p().placeBet(req({ selectionId: 'bad' })), 'SELECTION_INCOMPLETE', brand, m.fc.placeOrder)
  })
  it('client reference of another game → NOT_SENT CLIENT_REFERENCE_INVALID (no throw)', async () => {
    const result = await p().placeBet(req({ ...sel, clientReference: `${'b'.repeat(24)}/ref1` }))
    expectNotSent(result, 'CLIENT_REFERENCE_INVALID', brand, m.fc.placeOrder)
  })
  it('take_only with no liquidity → NOT_SENT NO_PRICE_AVAILABLE', async () => {
    const provider = p()
    vi.spyOn(provider as unknown as { loadBook: () => Promise<undefined> }, 'loadBook').mockResolvedValue(undefined)
    expectNotSent(await provider.placeBet(req({ ...sel, exchangeMode: 'take_only' })), 'NO_PRICE_AVAILABLE', brand, m.fc.placeOrder)
  })
  it('invalid odds → NOT_SENT INVALID_ODDS', async () => {
    expectNotSent(await p().placeBet(req({ ...sel, odds: Number.NaN })), 'INVALID_ODDS', brand, m.fc.placeOrder)
  })
  it('odds out of range → NOT_SENT ODDS_OUT_OF_RANGE', async () => {
    expectNotSent(await p().placeBet(req({ ...sel, odds: 2, minOdds: 3, maxOdds: 4 })), 'ODDS_OUT_OF_RANGE', brand, m.fc.placeOrder)
  })
  it('documented-looking 4xx rejection → UNKNOWN (no certain code table yet)', async () => {
    m.fc.placeOrder.mockResolvedValue({ ok: false, status: 400, error: 'bad request' })
    expectUncertain(await p().placeBet(req(sel)), brand, m.fc.placeOrder)
  })
  it('error body in a 200 response → UNKNOWN', async () => {
    m.fc.placeOrder.mockResolvedValue({ ok: true, data: { error: 'insufficient funds' } })
    expectUncertain(await p().placeBet(req(sel)), brand, m.fc.placeOrder)
  })
  it('lost response + lookup unavailable → UNKNOWN with stable betId', async () => {
    m.fc.placeOrder.mockResolvedValue({ ok: false, status: 0, error: 'timeout' })
    m.fc.betsByReference.mockResolvedValue(undefined)
    const result = await p().placeBet(req(sel))
    expectUncertain(result, brand, m.fc.placeOrder)
    expect(result.status).toBe('UNKNOWN')
    expect(result.betId).toMatch(new RegExp(`^${GAME}/`))
  })
  it('placeOrder throw → UNKNOWN after the read-only lookup (RC-H04; before: the throw propagated, also UNKNOWN in the engine)', async () => {
    m.fc.placeOrder.mockRejectedValue(new Error('ETIMEDOUT'))
    m.fc.betsByReference.mockResolvedValue({ unmatched: [], matched: [], graded: [] })
    const result = await p().placeBet(req(sel))
    expectUncertain(result, brand, m.fc.placeOrder)
    expect(result.status).toBe('UNKNOWN')
  })
})

describe('RC-G01 M-2 — BetDEX', () => {
  const p = () => connect(new BetdexProvider())
  const sel = { marketId: buildBetdexMarketId('ev1', 'mk1', 'out1'), selectionId: 'out1' }

  it('disconnected → NOT_SENT SESSION_UNAVAILABLE', async () => {
    expectNotSent(await new BetdexProvider().placeBet(req(sel)), 'SESSION_UNAVAILABLE', 'betdex', m.bdx.createOrder)
  })
  it.each([0, -1, Number.NaN])('invalid stake %s → NOT_SENT INVALID_STAKE', async (stake) => {
    expectNotSent(await p().placeBet(req({ ...sel, stake })), 'INVALID_STAKE', 'betdex', m.bdx.createOrder)
  })
  it('stake rounding to zero → NOT_SENT STAKE_ROUNDS_TO_ZERO', async () => {
    expectNotSent(await p().placeBet(req({ ...sel, stake: 0.009 })), 'STAKE_ROUNDS_TO_ZERO', 'betdex', m.bdx.createOrder)
  })
  it('market not identified → NOT_SENT SELECTION_INCOMPLETE', async () => {
    expectNotSent(await p().placeBet(req({ marketId: 'garbage' })), 'SELECTION_INCOMPLETE', 'betdex', m.bdx.createOrder)
  })
  it('take_only with no liquidity → NOT_SENT NO_PRICE_AVAILABLE', async () => {
    m.bdx.prices.mockResolvedValue([])
    expectNotSent(await p().placeBet(req({ ...sel, exchangeMode: 'take_only' })), 'NO_PRICE_AVAILABLE', 'betdex', m.bdx.createOrder)
  })
  it('odds out of range → NOT_SENT ODDS_OUT_OF_RANGE', async () => {
    expectNotSent(await p().placeBet(req({ ...sel, odds: 2, minOdds: 3, maxOdds: 4 })), 'ODDS_OUT_OF_RANGE', 'betdex', m.bdx.createOrder)
  })
  it('4xx on createOrder → UNKNOWN', async () => {
    m.bdx.createOrder.mockResolvedValue({ ok: false, status: 422, error: 'invalid' })
    expectUncertain(await p().placeBet(req(sel)), 'betdex', m.bdx.createOrder)
  })
  it('incomplete response (no order) → UNKNOWN', async () => {
    m.bdx.createOrder.mockResolvedValue({ ok: true, data: { orders: [], trades: [] } })
    expectUncertain(await p().placeBet(req(sel)), 'betdex', m.bdx.createOrder)
  })
  it('lost response + empty lookup → UNKNOWN', async () => {
    vi.useFakeTimers()
    try {
      m.bdx.createOrder.mockResolvedValue({ ok: false, status: 0, error: 'timeout' })
      m.bdx.findOrderByReference.mockResolvedValue({ orders: [], trades: [] })
      const pending = p().placeBet(req(sel))
      await vi.advanceTimersByTimeAsync(2500)
      const result = await pending
      expectUncertain(result, 'betdex', m.bdx.createOrder)
      expect(result.status).toBe('UNKNOWN')
    } finally {
      vi.useRealTimers()
    }
  })
  it('createOrder throw propagates', async () => {
    m.bdx.createOrder.mockRejectedValue(new Error('EPIPE'))
    await expect(p().placeBet(req(sel))).rejects.toThrow('EPIPE')
  })
})

describe('RC-G01 M-2 — Betfair', () => {
  const p = () => new BetfairProvider()
  beforeEach(() => m.bf.isConnected.mockReturnValue(true))

  it('session absent → NOT_SENT SESSION_UNAVAILABLE', async () => {
    m.bf.isConnected.mockReturnValue(false)
    expectNotSent(await p().placeBet(req()), 'SESSION_UNAVAILABLE', 'betfair', m.bf.placeBet)
  })
  it.each([0, -2, Number.NaN])('invalid stake %s → NOT_SENT INVALID_STAKE', async (stake) => {
    expectNotSent(await p().placeBet(req({ stake })), 'INVALID_STAKE', 'betfair', m.bf.placeBet)
  })
  it('executor REJECTED (after its send attempts) → UNKNOWN, ownership of the final classification stays with RC-H01', async () => {
    m.bf.placeBet.mockResolvedValue({ success: false, status: 'REJECTED', error: 'endpoints rejected' })
    expectUncertain(await p().placeBet(req()), 'betfair', m.bf.placeBet)
  })
  it('executor throw propagates', async () => {
    m.bf.placeBet.mockRejectedValue(new Error('net::ERR_CONNECTION_RESET'))
    await expect(p().placeBet(req())).rejects.toThrow('ERR_CONNECTION_RESET')
  })
})

describe('RC-G01 M-2 — Betional', () => {
  const p = () => new BetionalProvider()
  const sel = { marketId: 'ev1|mk1', selectionId: 'r1' }
  beforeEach(() => m.bt.isConnected.mockReturnValue(true))

  it('session absent → NOT_SENT SESSION_UNAVAILABLE', async () => {
    m.bt.isConnected.mockReturnValue(false)
    expectNotSent(await p().placeBet(req(sel)), 'SESSION_UNAVAILABLE', 'betional', m.bt.fetchJson)
  })
  it.each([0, -1, Number.NaN])('invalid stake %s → NOT_SENT INVALID_STAKE', async (stake) => {
    expectNotSent(await p().placeBet(req({ ...sel, stake })), 'INVALID_STAKE', 'betional', m.bt.fetchJson)
  })
  it('market not identified → NOT_SENT MARKET_UNRESOLVED', async () => {
    expectNotSent(await p().placeBet(req({ marketId: 'only-event' })), 'MARKET_UNRESOLVED', 'betional', m.bt.fetchJson)
  })
  it('HTTP error on /api/orders → UNKNOWN', async () => {
    m.bt.fetchJson.mockResolvedValue({ ok: false, status: 0, error: 'timeout' })
    expectUncertain(await p().placeBet(req(sel)), 'betional', m.bt.fetchJson)
  })
  it('incomplete response (no offer) → UNKNOWN', async () => {
    m.bt.fetchJson.mockImplementation(async (_url: string, options?: object) => ({ ok: true, status: 200, data: options ? {} : [] }))
    expectUncertain(await p().placeBet(req(sel)), 'betional', m.bt.fetchJson)
  })
  it('fetch throw propagates', async () => {
    m.bt.fetchJson.mockRejectedValue(new Error('aborted'))
    await expect(p().placeBet(req(sel))).rejects.toThrow('aborted')
  })
})
