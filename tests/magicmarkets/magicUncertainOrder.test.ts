import { beforeEach, describe, expect, it, vi } from 'vitest'

// RC-H03 (#22): Magic Markets uncertain order placement → stable request_uuid, read-only lookup
// GET /v2/orders/tracked/{uuid}/, never REJECTED without documented proof, never a second order.
// Deterministic mocks only (evidence level 1): no network, no API key, no account. LIVE OFF.

const m = vi.hoisted(() => ({
  createBetslip: vi.fn(),
  waitForQuote: vi.fn(),
  createOrder: vi.fn(),
  getOrder: vi.fn(),
  getTrackedOrder: vi.fn(),
  request: vi.fn()
}))

vi.mock('@logging/index', () => ({
  logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() },
  formatEventLogPrefix: () => ''
}))
vi.mock('@auth/index', () => ({ authManager: {} }))
vi.mock('@config/index', () => ({ deriveLinksEndpoint: vi.fn(), loadConfig: vi.fn(() => ({})) }))
vi.mock('@futodds/index', () => ({ futoddsClient: {} }))
vi.mock('../../src/magicmarkets/MagicApiKeyStore', () => ({ magicApiKeyStore: {} }))
vi.mock('../../src/magicmarkets/MagicApi', async (importActual) => {
  const actual = await importActual<typeof import('../../src/magicmarkets/MagicApi')>()
  return { ...actual, magicApi: m }
})

import type { PlaceBetRequest } from '@bolt-types/index'
import { resolvePlacementStatus } from '../../src/execution/placeResultStatus'
import { MAGIC_LOOKUP_ATTEMPTS, MagicMarketsProvider } from '../../src/magicmarkets/MagicMarketsProvider'
import { magicRequestUuid } from '../../src/magicmarkets/magicOrderReference'

const REF = '0f8fad5b-d9cb-469f-a165-70867728950e'

function req(over: Partial<PlaceBetRequest> = {}): PlaceBetRequest {
  return {
    marketId: 'fb|ev1|for,ml,h', selectionId: 'for,ml,h', side: 'BACK', odds: 2.1, stake: 10,
    orderType: 'LIMIT', clientReference: REF, ...over
  } as PlaceBetRequest
}

function provider(): MagicMarketsProvider {
  const p = new MagicMarketsProvider({ sleep: async () => {} })
  ;(p as unknown as { connected: boolean }).connected = true
  return p
}

const order = (over: Record<string, unknown> = {}) => ({ order_id: 5001, status: 'done', closed: true, close_reason: 'order_filled', price: 2.1, stake: ['USDT', 10], ...over })

function expectUnknownNoResend(result: Awaited<ReturnType<MagicMarketsProvider['placeBet']>>) {
  expect(result).toMatchObject({ success: false, status: 'UNKNOWN' })
  expect(result.rejectionEvidence).toBeUndefined()
  expect(result.betId).toBeUndefined()
  expect(resolvePlacementStatus(result, 'magicmarkets')).toBe('UNKNOWN')
  expect(m.createOrder).toHaveBeenCalledTimes(1)
  expect(m.request).not.toHaveBeenCalled()
}

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset()
  m.createBetslip.mockResolvedValue({ ok: true, betslip: { betslip_id: 'bs1' } })
  m.waitForQuote.mockResolvedValue({ betslip_id: 'bs1', price_list: [{ effective: { price: 2.1, min: '1', max: '100' } }] })
  m.getTrackedOrder.mockResolvedValue({ kind: 'not-found' })
  m.getOrder.mockResolvedValue(undefined)
})

describe('RC-H03 — stable request_uuid', () => {
  it('the request_uuid sent is the persisted client reference, identical on every placement of the same reference', async () => {
    m.createOrder.mockResolvedValue({ ok: true, status: 201, order: order() })
    await provider().placeBet(req())
    await provider().placeBet(req())
    expect(m.createOrder.mock.calls.map((c) => c[0].requestUuid)).toEqual([REF, REF])
  })

  it('createClientReference returns a UUID accepted as request_uuid', () => {
    const ref = new MagicMarketsProvider().createClientReference()
    expect(magicRequestUuid(ref)).toBe(ref)
  })

  it('magicRequestUuid: UUID kept (lower case), 32-hex legacy reference dashed, anything else refused', () => {
    expect(magicRequestUuid(REF.toUpperCase())).toBe(REF)
    expect(magicRequestUuid(REF.replace(/-/g, ''))).toBe(REF)
    for (const bad of [undefined, '', ' ', 'abc', 'z'.repeat(32), `${REF}x`, 'sim-123']) expect(magicRequestUuid(bad)).toBeNull()
  })
})

describe('RC-H03 — T-H03-01: uncertain outcome after the POST → UNKNOWN, no second order', () => {
  it.each([
    [{ ok: false, status: 0, error: 'fetch failed' }],
    [{ ok: false, status: 500, error: 'HTTP 500' }],
    [{ ok: false, status: 502 }],
    [{ ok: false, status: 503 }],
    [{ ok: false, status: 504 }],
    [{ ok: false, status: 408 }],
    [{ ok: false, status: 409, code: 'limit_reached', error: 'Magic Markets limit_reached' }],
    [{ ok: false, status: 401, code: 'auth_error' }],
    [{ ok: false, status: 403, code: 'forbidden' }],
    [{ ok: false, status: 404, code: 'not_found' }],
    [{ ok: false, status: 429, code: 'throttled' }],
    [{ ok: false, status: 400, code: 'order_already_created', error: 'order_id não recuperado' }],
    [{ ok: false, status: 400, code: 'some_new_code' }],
    [{ ok: false, status: 400 }],
    [{ ok: true, status: 201, order: {} }],
    [{ ok: true, status: 201, order: { order_id: null } }]
  ])('%j with tracked 404 → UNKNOWN, 1 POST, only GET lookups', async (outcome) => {
    m.createOrder.mockResolvedValue(outcome)
    const result = await provider().placeBet(req())
    expectUnknownNoResend(result)
    expect(m.getTrackedOrder).toHaveBeenCalledTimes(MAGIC_LOOKUP_ATTEMPTS)
    expect(m.getTrackedOrder.mock.calls.every((c) => c[0] === REF)).toBe(true)
    expect(result.error).toContain(`request_uuid ${REF}`)
  })

  it('the old path is gone: a failed POST is never REJECTED (counter-proof of D-AMB-2)', async () => {
    m.createOrder.mockResolvedValue({ ok: false, status: 503, error: 'Ordem recusada' })
    expect((await provider().placeBet(req())).status).toBe('UNKNOWN')
  })

  it('a thrown POST propagates (ExecutionEngine stores UNKNOWN), no lookup, no retry by the adapter', async () => {
    m.createOrder.mockRejectedValue(new Error('socket hang up'))
    await expect(provider().placeBet(req())).rejects.toThrow('socket hang up')
    expect(m.createOrder).toHaveBeenCalledTimes(1)
  })
})

describe('RC-H03 — T-H03-02: ok with order_id unchanged', () => {
  it('done + filled → ACCEPTED with the order id, no lookup', async () => {
    m.createOrder.mockResolvedValue({ ok: true, status: 201, order: order() })
    const result = await provider().placeBet(req())
    expect(result).toMatchObject({ success: true, status: 'ACCEPTED', betId: '5001', matched: true, matchedOdds: 2.1 })
    expect(m.getTrackedOrder).not.toHaveBeenCalled()
  })

  it('open make_and_take → UNMATCHED after one read', async () => {
    m.createOrder.mockResolvedValue({ ok: true, status: 201, order: order({ status: 'open', closed: false, close_reason: null, price: null, stake: null }) })
    m.getOrder.mockResolvedValue(order({ status: 'open', closed: false, close_reason: null, price: null, stake: null }))
    expect(await provider().placeBet(req())).toMatchObject({ success: true, status: 'UNMATCHED', betId: '5001', matched: false })
  })
})

describe('RC-H03 — T-H03-03 and negatives', () => {
  it('T-H03-03: tracked lookup answers 404 every time → UNKNOWN (404 is not a rejection proof)', async () => {
    m.createOrder.mockResolvedValue({ ok: false, status: 0, error: 'timeout' })
    expectUnknownNoResend(await provider().placeBet(req()))
  })

  it('tracked lookup fails (5xx/network) → UNKNOWN, lookup unavailable', async () => {
    m.createOrder.mockResolvedValue({ ok: false, status: 502 })
    m.getTrackedOrder.mockResolvedValue({ kind: 'error', status: 503 })
    expectUnknownNoResend(await provider().placeBet(req()))
  })

  it('tracked lookup throws → treated as a failed lookup → UNKNOWN', async () => {
    m.createOrder.mockResolvedValue({ ok: false, status: 0, error: 'timeout' })
    m.getTrackedOrder.mockRejectedValue(new Error('boom'))
    expectUnknownNoResend(await provider().placeBet(req()))
  })

  it.each(['validation_error', 'no_available_customer_credit'])(
    'documented 400 %s + tracked 404 on every attempt → REJECTED with PROVIDER_REJECTED evidence (certain)',
    async (code) => {
      m.createOrder.mockResolvedValue({ ok: false, status: 400, code, error: `Magic Markets ${code}` })
      const result = await provider().placeBet(req())
      expect(result).toMatchObject({ success: false, status: 'REJECTED', rejectionEvidence: { kind: 'PROVIDER_REJECTED', code, httpStatus: 400 } })
      expect(resolvePlacementStatus(result, 'magicmarkets')).toBe('REJECTED')
      expect(m.createOrder).toHaveBeenCalledTimes(1)
      expect(m.getTrackedOrder).toHaveBeenCalledTimes(MAGIC_LOOKUP_ATTEMPTS)
    }
  )

  it('documented 400 refusal but one tracked lookup failed → UNKNOWN (no certainty)', async () => {
    m.createOrder.mockResolvedValue({ ok: false, status: 400, code: 'validation_error' })
    m.getTrackedOrder.mockResolvedValueOnce({ kind: 'not-found' }).mockResolvedValueOnce({ kind: 'error', status: 500 }).mockResolvedValue({ kind: 'not-found' })
    expectUnknownNoResend(await provider().placeBet(req()))
  })

  it('documented refusal code on a non-400 status → UNKNOWN', async () => {
    m.createOrder.mockResolvedValue({ ok: false, status: 503, code: 'validation_error' })
    expectUnknownNoResend(await provider().placeBet(req()))
  })

  it('documented 400 refusal but the tracked lookup finds the order → the order wins (never REJECTED)', async () => {
    m.createOrder.mockResolvedValue({ ok: false, status: 400, code: 'validation_error' })
    m.getTrackedOrder.mockResolvedValue({ kind: 'found', order: order({ order_id: 77 }) })
    expect(await provider().placeBet(req())).toMatchObject({ success: true, status: 'ACCEPTED', betId: '77' })
  })
})

describe('RC-H03 — T-H03-04: lost response, order recovered by request_uuid', () => {
  it('transport error then tracked 200 → ACCEPTED with the order id, 1 POST', async () => {
    m.createOrder.mockResolvedValue({ ok: false, status: 0, error: 'fetch failed' })
    m.getTrackedOrder.mockResolvedValueOnce({ kind: 'not-found' }).mockResolvedValue({ kind: 'found', order: order({ order_id: 9001 }) })
    const result = await provider().placeBet(req())
    expect(result).toMatchObject({ success: true, status: 'ACCEPTED', betId: '9001' })
    expect(m.createOrder).toHaveBeenCalledTimes(1)
    expect(m.getTrackedOrder).toHaveBeenCalledTimes(2)
  })

  it('order_already_created without a readable order, then tracked 200 → recovered', async () => {
    m.createOrder.mockResolvedValue({ ok: false, status: 400, code: 'order_already_created' })
    m.getTrackedOrder.mockResolvedValue({ kind: 'found', order: order({ order_id: 5001 }) })
    expect(await provider().placeBet(req())).toMatchObject({ status: 'ACCEPTED', betId: '5001' })
  })

  it.each([
    ['open', { status: 'open', closed: false, close_reason: null, price: null, stake: null }, 'UNMATCHED'],
    ['pending', { status: 'pending', closed: false, close_reason: null, price: null, stake: null }, 'UNMATCHED'],
    ['done filled', {}, 'ACCEPTED'],
    ['reconciled (settled at placement is contradictory, RC-G01)', { status: 'reconciled' }, 'UNKNOWN'],
    ['partial_void with fill', { status: 'partial_void' }, 'ACCEPTED'],
    ['full_void with fill', { status: 'full_void' }, 'VOIDED'],
    ['timed out, nothing matched', { status: 'closed', close_reason: 'timed_out', price: null, stake: ['USDT', 0] }, 'LAPSED'],
    ['timed out, no word on the matched stake', { status: 'closed', close_reason: 'timed_out', price: null, stake: null }, 'UNKNOWN'],
    ['failed', { status: 'failed', close_reason: 'rejected', price: null, stake: null }, 'UNKNOWN']
  ])('recovered order state %s → %s persisted (mapping open/pending/failed/partial_void/full_void/done/reconciled)', async (_label, over, persisted) => {
    m.createOrder.mockResolvedValue({ ok: false, status: 0, error: 'timeout' })
    const recovered = order({ order_id: 42, ...over })
    m.getTrackedOrder.mockResolvedValue({ kind: 'found', order: recovered })
    m.getOrder.mockResolvedValue(recovered)
    const result = await provider().placeBet(req())
    expect(result.betId).toBe('42')
    expect(resolvePlacementStatus(result, 'magicmarkets')).toBe(persisted)
    expect(m.createOrder).toHaveBeenCalledTimes(1)
  })
})

describe('RC-H03 — fault injection: never a second POST', () => {
  const posts = [
    { ok: false, status: 0, error: 'timeout' }, { ok: false, status: 503 }, { ok: false, status: 400, code: 'validation_error' },
    { ok: false, status: 400, code: 'order_already_created' }, { ok: true, status: 201, order: {} }
  ]
  const lookups = [
    () => m.getTrackedOrder.mockResolvedValue({ kind: 'not-found' }),
    () => m.getTrackedOrder.mockResolvedValue({ kind: 'error', status: 500 }),
    () => m.getTrackedOrder.mockRejectedValue(new Error('x')),
    () => m.getTrackedOrder.mockResolvedValue({ kind: 'found', order: order() })
  ]
  it.each(posts.flatMap((p, i) => lookups.map((_l, j) => [i, j, p] as const)))('post %i × lookup %i', async (_i, j, p) => {
    m.createOrder.mockResolvedValue(p)
    lookups[j]()
    const result = await provider().placeBet(req())
    expect(m.createOrder).toHaveBeenCalledTimes(1)
    const persisted = resolvePlacementStatus(result, 'magicmarkets')
    if (j === 3) expect(persisted).toBe('ACCEPTED')
    else if (j === 0 && p.code === 'validation_error') expect(persisted).toBe('REJECTED')
    else expect(persisted).toBe('UNKNOWN')
  })
})
