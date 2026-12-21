import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// RC-H03 (review #87, M-1): the REAL MagicMarketsProvider + the REAL MagicApi; only `fetch` is mocked.
// Counts POST /v2/orders/ at the HTTP level (the adapter-level tests cannot see client-internal retries).
// No network, no API key (placeholder), no account. LIVE OFF, evidence level 1.

const key = vi.hoisted(() => ({ value: 'test-key-not-real' as string | null, dropAfterQuote: false }))
vi.mock('@logging/index', () => ({
  logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() },
  formatEventLogPrefix: () => ''
}))
vi.mock('@auth/index', () => ({ authManager: {} }))
vi.mock('@config/index', () => ({ deriveLinksEndpoint: vi.fn(), loadConfig: vi.fn(() => ({})) }))
vi.mock('@futodds/index', () => ({ futoddsClient: {} }))
vi.mock('../../src/magicmarkets/MagicApiKeyStore', () => ({ magicApiKeyStore: { retrieve: () => key.value } }))

import type { PlaceBetRequest } from '@bolt-types/index'
import { MagicMarketsProvider } from '../../src/magicmarkets/MagicMarketsProvider'

const REF = '0f8fad5b-d9cb-469f-a165-70867728950e'
const ORDER = { order_id: 5001, status: 'done', closed: true, close_reason: 'order_filled', price: 2.1, stake: ['USDT', 10] }
type Reply = { status: number; body?: unknown } | Error
let postReplies: Reply[] = []
let trackedReplies: Reply[] = []
const calls: Array<{ method: string; path: string; body?: { request_uuid?: string } }> = []

const reply = (status: number, body?: unknown) => ({ status, ok: status >= 200 && status < 300, json: async () => body, headers: { get: () => null } })
const take = (list: Reply[]) => (list.length > 1 ? list.shift()! : list[0])
const notFound: Reply = { status: 404, body: { status: 'error', code: 'not_found' } }

beforeEach(() => {
  key.value = 'test-key-not-real'
  key.dropAfterQuote = false
  calls.length = 0
  vi.stubGlobal('fetch', vi.fn(async (url: URL, init: { method: string; body?: string }) => {
    const u = new URL(String(url))
    calls.push({ method: init.method, path: u.pathname, body: init.body ? JSON.parse(init.body) : undefined })
    if (init.method === 'POST' && u.pathname === '/v2/betslips/') {
      return reply(200, { status: 'ok', data: { betslip_id: 'bs1' } })
    }
    if (init.method === 'GET' && u.pathname === '/v2/betslips/bs1/') {
      if (key.dropAfterQuote) key.value = null // key removed after the quote, before the order
      return reply(200, { status: 'ok', data: { betslip_id: 'bs1', price_list: [{ effective: { price: 2.1, min: '1', max: '100' } }] } })
    }
    const next = init.method === 'POST' && u.pathname === '/v2/orders/' ? take(postReplies)
      : init.method === 'GET' && u.pathname.startsWith('/v2/orders/tracked/') ? take(trackedReplies)
      : init.method === 'GET' && u.pathname === '/v2/orders/5001/' ? { status: 200, body: { status: 'ok', data: ORDER } }
      : notFound
    if (next instanceof Error) throw next
    return reply(next.status, next.body)
  }))
})
afterEach(() => vi.unstubAllGlobals())

function place(): ReturnType<MagicMarketsProvider['placeBet']> {
  const p = new MagicMarketsProvider({ sleep: async () => {} })
  ;(p as unknown as { connected: boolean }).connected = true
  return p.placeBet({ marketId: 'fb|ev1|for,ml,h', selectionId: 'for,ml,h', side: 'BACK', odds: 2.1, stake: 10, orderType: 'LIMIT', clientReference: REF } as PlaceBetRequest)
}
const orderPosts = () => calls.filter((c) => c.method === 'POST' && c.path === '/v2/orders/')
const lookups = () => calls.filter((c) => c.method === 'GET' && c.path.startsWith('/v2/orders/tracked/'))

describe('RC-H03 — HTTP-level single send (review #87, M-1)', () => {
  it.each([
    ['socket hang up', new Error('socket hang up')],
    ['ECONNRESET', new Error('ECONNRESET')],
    ['HTTP 503 without envelope', { status: 503 }],
    ['HTTP 429 throttled', { status: 429, body: { status: 'error', code: 'throttled', data: { retry_after: 1 } } }]
  ] as Array<[string, Reply]>)('%s on the order POST → exactly 1 POST, 3 tracked lookups, UNKNOWN', async (_n, first) => {
    postReplies = [first, { status: 201, body: { status: 'ok', data: ORDER } }]
    trackedReplies = [notFound]
    const r = await place()
    expect(r).toMatchObject({ success: false, status: 'UNKNOWN' })
    expect(r.betId).toBeUndefined()
    expect(r.rejectionEvidence).toBeUndefined()
    expect(orderPosts()).toHaveLength(1)
    expect(orderPosts()[0].body?.request_uuid).toBe(REF)
    expect(lookups()).toHaveLength(3)
  })

  it('transport error, order visible on the 2nd lookup → adopted, still exactly 1 POST', async () => {
    postReplies = [new Error('socket hang up')]
    trackedReplies = [notFound, { status: 200, body: { status: 'ok', data: ORDER } }]
    const r = await place()
    expect(r.success).toBe(true)
    expect(String(r.betId)).toBe('5001')
    expect(orderPosts()).toHaveLength(1)
  })

  it('no retry can turn a lost order into a certain REJECTED: transport error + later validation_error never seen', async () => {
    postReplies = [new Error('socket hang up'), { status: 400, body: { status: 'error', code: 'validation_error' } }]
    trackedReplies = [notFound]
    const r = await place()
    expect(r.status).toBe('UNKNOWN')
    expect(r.rejectionEvidence).toBeUndefined()
    expect(orderPosts()).toHaveLength(1)
  })

  it('API key gone between betslip and order (review #87, o-1) → NOT_SENT SESSION_UNAVAILABLE, 0 order POSTs, 0 lookups', async () => {
    key.dropAfterQuote = true
    postReplies = [{ status: 201, body: { status: 'ok', data: ORDER } }]
    trackedReplies = [notFound]
    const r = await place()
    expect(r).toMatchObject({ success: false, status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'SESSION_UNAVAILABLE' } })
    expect(orderPosts()).toHaveLength(0)
    expect(lookups()).toHaveLength(0)
  })

  it('404 without envelope on every lookup + documented 400 refusal → UNKNOWN, not REJECTED (review #87, o-2)', async () => {
    postReplies = [{ status: 400, body: { status: 'error', code: 'validation_error' } }]
    trackedReplies = [{ status: 404, body: { detail: 'Not Found' } }]
    const r = await place()
    expect(r.status).toBe('UNKNOWN')
    expect(orderPosts()).toHaveLength(1)
  })

  it('documented 400 refusal + 404 not_found on every lookup → REJECTED with provider evidence, 1 POST', async () => {
    postReplies = [{ status: 400, body: { status: 'error', code: 'no_available_customer_credit' } }]
    trackedReplies = [notFound]
    const r = await place()
    expect(r).toMatchObject({ status: 'REJECTED', rejectionEvidence: { kind: 'PROVIDER_REJECTED', code: 'no_available_customer_credit', httpStatus: 400 } })
    expect(orderPosts()).toHaveLength(1)
  })
})
