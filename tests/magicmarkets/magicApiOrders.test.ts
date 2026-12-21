import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// RC-H03: MagicApi.createOrder / getTrackedOrder against the response shapes documented in
// magicmarkets.com/llms-full.txt (POST /v2/orders/ 400 order_already_created example; GET
// /v2/orders/tracked/{uuid}/ 200 / 404). fetch is mocked: no network, no API key. LIVE OFF.

vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))
const key = vi.hoisted(() => ({ value: 'test-key-not-real' as string | null }))
vi.mock('../../src/magicmarkets/MagicApiKeyStore', () => ({ magicApiKeyStore: { retrieve: () => key.value } }))

import { MagicApi } from '../../src/magicmarkets/MagicApi'

type Reply = { status: number; body?: unknown } | Error
let replies: Reply[] = []
const calls: Array<{ url: string; method: string; body?: unknown }> = []

function json(status: number, body?: unknown) {
  return { status, ok: status >= 200 && status < 300, json: async () => body, headers: { get: () => null } }
}

beforeEach(() => {
  key.value = 'test-key-not-real'
  replies = []
  calls.length = 0
  vi.stubGlobal('fetch', vi.fn(async (url: URL, init: { method: string; body?: string }) => {
    calls.push({ url: String(url), method: init.method, body: init.body ? JSON.parse(init.body) : undefined })
    const next = replies.length > 1 ? replies.shift()! : replies[0]
    if (next instanceof Error) throw next
    return json(next.status, next.body)
  }))
})
afterEach(() => vi.unstubAllGlobals())

const UUID = '0f8fad5b-d9cb-469f-a165-70867728950e'
const input = { betslipId: 'bs1', price: 2.1, stake: 10, requestUuid: UUID }
const ORDER = { order_id: 5001, status: 'done', closed: true }

describe('RC-H03 — MagicApi.createOrder', () => {
  it('sends request_uuid unchanged', async () => {
    replies = [{ status: 201, body: { status: 'ok', data: ORDER } }]
    const r = await new MagicApi().createOrder(input)
    expect(r).toMatchObject({ ok: true, status: 201, order: ORDER })
    expect(calls[0]).toMatchObject({ method: 'POST' })
    expect((calls[0].body as { request_uuid: string }).request_uuid).toBe(UUID)
  })

  it('documented 400 order_already_created → existing order read by order_id (no new order)', async () => {
    replies = [
      { status: 400, body: { status: 'error', code: 'order_already_created', data: { order_id: 5001, message: 'A create order request with the same UUID has already been received.' } } },
      { status: 200, body: { status: 'ok', data: ORDER } }
    ]
    const r = await new MagicApi().createOrder(input)
    expect(r).toMatchObject({ ok: true, status: 400, code: 'order_already_created', order: ORDER })
    expect(calls.map((c) => c.method)).toEqual(['POST', 'GET'])
    expect(calls[1].url).toContain('/orders/5001/')
  })

  it('order_already_created whose order cannot be read → not ok, code kept (caller looks up by UUID)', async () => {
    replies = [
      { status: 400, body: { status: 'error', code: 'order_already_created', data: { order_id: 5001 } } },
      { status: 500, body: undefined }
    ]
    expect(await new MagicApi().createOrder(input)).toMatchObject({ ok: false, status: 400, code: 'order_already_created' })
  })

  it('409 with order_already_created still recognised (compatibility)', async () => {
    replies = [
      { status: 409, body: { status: 'error', code: 'order_already_created', data: { order_id: 7 } } },
      { status: 200, body: { status: 'ok', data: { order_id: 7, status: 'open' } } }
    ]
    expect(await new MagicApi().createOrder(input)).toMatchObject({ ok: true, order: { order_id: 7 } })
  })

  it('documented 400 validation_error → not ok with code and status', async () => {
    replies = [{ status: 400, body: { status: 'error', code: 'validation_error', data: { validation_errors: { non_field_errors: ['event_stake_limit_reached'] } } } }]
    expect(await new MagicApi().createOrder(input)).toMatchObject({ ok: false, status: 400, code: 'validation_error' })
  })

  it('transport error → exactly ONE POST, never retried (review #87 M-1; AGENTS.md §4), status 0', async () => {
    replies = [new Error('socket hang up'), { status: 201, body: { status: 'ok', data: ORDER } }]
    const r = await new MagicApi().createOrder(input)
    expect(r).toMatchObject({ ok: false, status: 0 })
    expect(r.notSent).toBeUndefined()
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1)
    expect(calls).toHaveLength(1)
  })

  it('429 throttled on the order POST → not retried either (1 POST), not ok with code', async () => {
    replies = [{ status: 429, body: { status: 'error', code: 'throttled', data: { retry_after: 1 } } }, { status: 201, body: { status: 'ok', data: ORDER } }]
    const r = await new MagicApi().createOrder(input)
    expect(r).toMatchObject({ ok: false, status: 429, code: 'throttled' })
    expect(calls).toHaveLength(1)
  })

  it('GET requests keep their transport retries (only the order POST is single-attempt)', async () => {
    replies = [new Error('ECONNRESET'), { status: 200, body: { status: 'ok', data: ORDER } }]
    expect(await new MagicApi().getTrackedOrder(UUID)).toEqual({ kind: 'found', order: ORDER })
    expect(calls).toHaveLength(2)
  }, 10000)

  it('no API key → notSent (proven: no fetch at all), review #87 o-1', async () => {
    key.value = null
    replies = [{ status: 201, body: { status: 'ok', data: ORDER } }]
    const r = await new MagicApi().createOrder(input)
    expect(r).toMatchObject({ ok: false, status: 0, notSent: true })
    expect(calls).toHaveLength(0)
  })

  it('5xx without envelope → not ok, no code', async () => {
    replies = [{ status: 503, body: undefined }]
    const r = await new MagicApi().createOrder(input)
    expect(r).toMatchObject({ ok: false, status: 503 })
    expect(r.code).toBeUndefined()
  })
})

describe('RC-H03 — MagicApi.getTrackedOrder (GET /v2/orders/tracked/{uuid}/)', () => {
  it('200 with order_id → found; the path carries the UUID', async () => {
    replies = [{ status: 200, body: { status: 'ok', data: ORDER } }]
    expect(await new MagicApi().getTrackedOrder(UUID)).toEqual({ kind: 'found', order: ORDER })
    expect(calls[0]).toMatchObject({ method: 'GET' })
    expect(calls[0].url).toMatch(new RegExp(`/v2/orders/tracked/${UUID}/$`))
  })

  it('404 not_found → not-found', async () => {
    replies = [{ status: 404, body: { status: 'error', code: 'not_found' } }]
    expect(await new MagicApi().getTrackedOrder(UUID)).toEqual({ kind: 'not-found' })
  })

  it('404 with another code or without envelope (review #87 o-2), 400 invalid UUID, 401, 5xx, 200 without order_id → error (never "no order")', async () => {
    for (const reply of [
      { status: 404, body: { status: 'error', code: 'something_else' } },
      { status: 404, body: undefined },
      { status: 404, body: { detail: 'Not Found' } },
      { status: 400, body: { status: 'error', code: 'validation_error' } },
      { status: 401, body: { status: 'error', code: 'auth_error' } },
      { status: 500, body: undefined },
      { status: 200, body: { status: 'ok', data: {} } }
    ]) {
      replies = [reply]
      expect((await new MagicApi().getTrackedOrder(UUID)).kind).toBe('error')
    }
  })
})
