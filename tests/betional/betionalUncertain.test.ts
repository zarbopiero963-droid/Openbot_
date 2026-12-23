import { beforeEach, describe, expect, it, vi } from 'vitest'

// RC-H02 (#21): Betional uncertain placement → UNKNOWN with a strict read-only lookup.
// Deterministic mocks only (evidence level 1): the authenticated browser session is replaced by a
// router on fetchJson. No network, no real account, LIVE OFF.

type Res = { ok: boolean; status?: number; data?: unknown; error?: string; notSent?: boolean }
const m = vi.hoisted(() => ({
  isConnected: vi.fn(() => true),
  fetchJson: vi.fn(),
  post: [] as Array<Res | Error>,
  lists: [] as Array<Res | Error>,
  reads: [] as Res[],
  calls: [] as Array<{ url: string; method: string }>
}))

vi.mock('@logging/index', () => ({
  logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() },
  formatEventLogPrefix: () => ''
}))
vi.mock('@auth/index', () => ({ authManager: {} }))
vi.mock('@config/index', () => ({ deriveLinksEndpoint: vi.fn(), loadConfig: vi.fn(() => ({})) }))
vi.mock('@futodds/index', () => ({ futoddsClient: {} }))
vi.mock('../../src/betional/BetionalSession', () => ({
  betionalSession: { isConnected: m.isConnected, fetchJson: m.fetchJson }
}))

import type { PlaceBetRequest } from '@bolt-types/index'
import { resolvePlacementStatus } from '../../src/execution/placeResultStatus'
import { BETIONAL_LOOKUP_ATTEMPTS, BetionalProvider } from '../../src/betional/BetionalProvider'
import {
  BETIONAL_ORDER_LIST_LIMIT,
  BETIONAL_ORDER_LIST_PATH,
  betionalOrderSnapshot,
  findNewBetionalOrder,
  matchesBetionalOffer,
  readBetionalOrderList,
  type BetionalOffer
} from '../../src/betional/betionalOrders'
import { schemaGuard } from '../../src/schema/SchemaGuard'

// RC-G04: a format that changed in one test must not stop the orders of the next.
beforeEach(() => schemaGuard.reset())

const LIST = BETIONAL_ORDER_LIST_PATH

function route(url: string, options?: { method?: string; body?: unknown }): Promise<Res> {
  const method = options?.method ?? (options?.body !== undefined ? 'POST' : 'GET')
  m.calls.push({ url, method })
  const next = (queue: Array<Res | Error>, fallback: Res): Promise<Res> => {
    const item = queue.length > 1 ? queue.shift()! : queue[0] ?? fallback
    return item instanceof Error ? Promise.reject(item) : Promise.resolve(item)
  }
  if (method === 'POST' && url === '/api/orders') return next(m.post, { ok: false, status: 0, error: 'unset' })
  if (method === 'GET' && url === LIST) return next(m.lists, { ok: true, status: 200, data: [] })
  if (method === 'GET' && url.startsWith('/api/orders?ids=')) return Promise.resolve(m.reads.shift() ?? { ok: false, status: 500 })
  if (method === 'DELETE') return Promise.resolve({ ok: true, status: 200 })
  return Promise.resolve({ ok: false, status: 404 })
}

const posts = () => m.calls.filter((c) => c.method === 'POST')
const listCalls = () => m.calls.filter((c) => c.method === 'GET' && c.url === LIST)
const deletes = () => m.calls.filter((c) => c.method === 'DELETE')
const nonGetOtherThanFirstPost = () => m.calls.filter((c) => c.method !== 'GET').length

function req(over: Partial<PlaceBetRequest> = {}): PlaceBetRequest {
  return { marketId: 'ev1|mk1', selectionId: 'r1', side: 'BACK', odds: 2, stake: 10, orderType: 'LIMIT', ...over } as PlaceBetRequest
}

/** The offer the provider sends for req(): odds already on the ladder, stake rounded. */
const SENT: BetionalOffer = { runnerId: 'r1', eventId: 'ev1', marketId: 'mk1', side: 'back', odds: 2, stake: 10, keepInPlay: false }

function row(over: Record<string, unknown> = {}): Record<string, unknown> {
  return { id: 'o-new', eventId: 'ev1', marketId: 'mk1', runnerId: 'r1', side: 'back', odds: 2, stake: 10, stakeMatched: 10, status: 'matched', ...over }
}

const provider = () => new BetionalProvider({ sleep: async () => {} })

function expectUnknownNoResend(result: Awaited<ReturnType<BetionalProvider['placeBet']>>) {
  expect(result).toMatchObject({ success: false, status: 'UNKNOWN' })
  expect(result.status).not.toBe('REJECTED')
  expect(result.rejectionEvidence).toBeUndefined()
  expect(result.betId).toBeUndefined()
  expect(resolvePlacementStatus(result, 'betional')).toBe('UNKNOWN')
  expect(posts()).toHaveLength(1)
  expect(deletes()).toHaveLength(0)
}

beforeEach(() => {
  m.fetchJson.mockReset()
  m.fetchJson.mockImplementation(route)
  m.isConnected.mockReturnValue(true)
  m.post = []
  m.lists = []
  m.reads = []
  m.calls = []
})

describe('RC-H02 — T-H02-01: transport / HTTP error after the POST → UNKNOWN, no second POST', () => {
  it.each([
    [0, 'timeout'], [0, 'Failed to fetch'], [408, ''], [500, ''], [502, ''], [503, ''], [504, ''],
    [400, 'stake below minimum'], [401, 'unauthorized'], [403, 'forbidden'], [404, ''], [409, 'conflict'], [422, 'invalid'], [429, 'rate limited']
  ])('HTTP %s (%s) with an empty lookup → UNKNOWN, exactly 1 POST, lookups are GET only', async (status, text) => {
    m.post = [{ ok: false, status, data: text || undefined, error: text || undefined }]
    const result = await provider().placeBet(req())
    expectUnknownNoResend(result)
    expect(listCalls()).toHaveLength(1 + BETIONAL_LOOKUP_ATTEMPTS)
    expect(m.calls.slice(1).filter((c) => c.method === 'GET')).toHaveLength(BETIONAL_LOOKUP_ATTEMPTS)
    expect(m.calls[0]).toEqual({ url: LIST, method: 'GET' })
    expect(m.calls[1]).toEqual({ url: '/api/orders', method: 'POST' })
  })

  it('the old path is gone: an HTTP error is never REJECTED (counter-proof of D-AMB-1)', async () => {
    m.post = [{ ok: false, status: 400, data: 'Betional recusou' }]
    const result = await provider().placeBet(req())
    expect(result.status).toBe('UNKNOWN')
    expect(result.error).toContain('Resultado incerto da Betional (HTTP 400: Betional recusou)')
    expect(result.error).toContain('o bot não repete esta entrada')
  })

  it('RC-B05 (#78): no page of the house, so the request never left → certainly not sent, no lookup', async () => {
    m.post = [{ ok: false, notSent: true, error: 'Betional recusou o acesso (HTTP 403)' }]
    const result = await provider().placeBet(req())
    expect(result).toMatchObject({ success: false, status: 'REJECTED', rejectionEvidence: { reason: 'SESSION_UNAVAILABLE' }, error: expect.stringContaining('HTTP 403') })
    expect(listCalls()).toHaveLength(1)
  })

  it('a thrown transmission error propagates (ExecutionEngine stores UNKNOWN) and is never retried', async () => {
    m.post = [new Error('Target closed')]
    await expect(provider().placeBet(req())).rejects.toThrow('Target closed')
    expect(posts()).toHaveLength(1)
  })
})

describe('RC-H02 — T-H02-02: ok response with id is unchanged', () => {
  it('matched → ACCEPTED with betId', async () => {
    m.post = [{ ok: true, status: 200, data: { offers: [row({ id: 'o1' })] } }]
    const result = await provider().placeBet(req())
    expect(result).toMatchObject({ success: true, status: 'ACCEPTED', betId: 'o1', matched: true, matchedStake: 10 })
    expect(posts()).toHaveLength(1)
  })

  it('open with PERSIST → UNMATCHED; open without PERSIST → cancelled (existing behaviour)', async () => {
    m.post = [{ ok: true, status: 200, data: { offers: [row({ id: 'o2', status: 'open', stakeMatched: 0 })] } }]
    expect(await provider().placeBet(req({ persistenceType: 'PERSIST' }))).toMatchObject({ success: true, status: 'UNMATCHED', betId: 'o2' })
    m.calls = []
    m.post = [{ ok: true, status: 200, data: { offers: [row({ id: 'o3', status: 'open', stakeMatched: 0 })] } }]
    m.reads = [{ ok: true, status: 200, data: { offers: [row({ id: 'o3', status: 'cancelled', stakeMatched: 0 })] } }]
    expect(await provider().placeBet(req())).toMatchObject({ success: true, status: 'CANCELLED', betId: 'o3', matchedStake: 0 })
    expect(deletes()).toEqual([{ url: '/api/orders?ids=o3', method: 'DELETE' }])
  })
})

describe('RC-H02 — T-H02-03 and negatives: nothing provable → UNKNOWN (never REJECTED)', () => {
  it('T-H02-03: lookup returns an empty list on every attempt → UNKNOWN', async () => {
    m.post = [{ ok: false, status: 0, error: 'timeout' }]
    m.lists = [{ ok: true, status: 200, data: [] }]
    expectUnknownNoResend(await provider().placeBet(req()))
    expect(listCalls()).toHaveLength(1 + BETIONAL_LOOKUP_ATTEMPTS)
  })

  it('pre-send snapshot unavailable → no identification possible: UNKNOWN, no lookup after the POST', async () => {
    m.post = [{ ok: false, status: 503 }]
    m.lists = [{ ok: false, status: 500 }, { ok: true, status: 200, data: [row()] }]
    expectUnknownNoResend(await provider().placeBet(req()))
    expect(listCalls()).toHaveLength(1)
  })

  it('pre-send snapshot throws → UNKNOWN, still exactly one POST', async () => {
    m.post = [{ ok: false, status: 0, error: 'timeout' }]
    m.lists = [new Error('Execution context was destroyed'), { ok: true, status: 200, data: [row()] }]
    expectUnknownNoResend(await provider().placeBet(req()))
  })

  it('pre-send snapshot is a full page (cannot prove newness) → a matching order is not adopted', async () => {
    const full = Array.from({ length: BETIONAL_ORDER_LIST_LIMIT }, (_, i) => row({ id: `old-${i}`, runnerId: 'other' }))
    m.post = [{ ok: false, status: 0, error: 'timeout' }]
    m.lists = [{ ok: true, status: 200, data: full }, { ok: true, status: 200, data: [row()] }]
    expectUnknownNoResend(await provider().placeBet(req()))
  })

  // RC-G04: before it the order left, and only its outcome was uncertain.
  it('pre-send snapshot in an unknown shape → the order is not sent', async () => {
    m.post = [{ ok: false, status: 0, error: 'timeout' }]
    m.lists = [{ ok: true, status: 200, data: { data: [] } }, { ok: true, status: 200, data: [row()] }]
    expect(await provider().placeBet(req())).toMatchObject({ status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'SCHEMA_CHANGED' } })
    expect(m.post).toHaveLength(1)
  })

  it('an identical order that already existed before the POST is never taken as ours', async () => {
    m.post = [{ ok: false, status: 0, error: 'timeout' }]
    m.lists = [{ ok: true, status: 200, data: [row({ id: 'o-old' })] }]
    expectUnknownNoResend(await provider().placeBet(req()))
    expect(listCalls()).toHaveLength(1 + BETIONAL_LOOKUP_ATTEMPTS)
  })

  it('two new matching orders → ambiguous: UNKNOWN, polling stops at once', async () => {
    m.post = [{ ok: false, status: 0, error: 'timeout' }]
    m.lists = [{ ok: true, status: 200, data: [] }, { ok: true, status: 200, data: [row({ id: 'a' }), row({ id: 'b' })] }]
    const result = await provider().placeBet(req())
    expectUnknownNoResend(result)
    expect(listCalls()).toHaveLength(2)
  })

  it('a matching order without id → ambiguous → UNKNOWN', async () => {
    m.post = [{ ok: false, status: 0, error: 'timeout' }]
    m.lists = [{ ok: true, status: 200, data: [] }, { ok: true, status: 200, data: [row({ id: undefined })] }]
    expectUnknownNoResend(await provider().placeBet(req()))
  })

  it.each([
    ['other runner', { runnerId: 'r2' }],
    ['other market', { marketId: 'mk2' }],
    ['other event', { eventId: 'ev2' }],
    ['other side', { side: 'lay' }],
    ['stake off by 0.01', { stake: 10.01 }],
    ['other odds', { odds: 2.02 }],
    ['event missing', { eventId: undefined }],
    ['market missing', { marketId: undefined }],
    ['side missing', { side: undefined }],
    ['stake missing', { stake: undefined }],
    ['odds missing', { odds: undefined }]
  ])('near-miss (%s) is not adopted (strict, unlike upstream I-03) → UNKNOWN', async (_label, over) => {
    m.post = [{ ok: false, status: 0, error: 'timeout' }]
    m.lists = [{ ok: true, status: 200, data: [] }, { ok: true, status: 200, data: [row(over)] }]
    expectUnknownNoResend(await provider().placeBet(req()))
  })

  it('every lookup fails → UNKNOWN (lookup unavailable)', async () => {
    m.post = [{ ok: false, status: 502 }]
    m.lists = [{ ok: true, status: 200, data: [] }, { ok: false, status: 500 }]
    expectUnknownNoResend(await provider().placeBet(req()))
    expect(listCalls()).toHaveLength(1 + BETIONAL_LOOKUP_ATTEMPTS)
  })

  it('lookup listing in an unknown shape is a failed lookup, not "no order" → UNKNOWN', async () => {
    m.post = [{ ok: false, status: 0, error: 'timeout' }]
    m.lists = [{ ok: true, status: 200, data: [] }, { ok: true, status: 200, data: 'not json' }]
    expectUnknownNoResend(await provider().placeBet(req()))
  })

  it('ok response without the order and nothing found → UNKNOWN', async () => {
    m.post = [{ ok: true, status: 200, data: {} }]
    expectUnknownNoResend(await provider().placeBet(req()))
  })
})

describe('RC-H02 — T-H02-04: lost response, order recovered by the read-only lookup', () => {
  it('status 0 then a new strictly matching order in the listing → ACCEPTED with its id, 1 POST', async () => {
    m.post = [{ ok: false, status: 0, error: 'timeout' }]
    m.lists = [{ ok: true, status: 200, data: [row({ id: 'o-old', runnerId: 'r9' })] }, { ok: true, status: 200, data: [row(), row({ id: 'o-old', runnerId: 'r9' })] }]
    const result = await provider().placeBet(req())
    expect(result).toMatchObject({ success: true, status: 'ACCEPTED', betId: 'o-new', matched: true })
    expect(resolvePlacementStatus(result, 'betional')).toBe('ACCEPTED')
    expect(posts()).toHaveLength(1)
    expect(nonGetOtherThanFirstPost()).toBe(1)
  })

  it('found on the third lookup (listing lag) → recovered', async () => {
    m.post = [{ ok: false, status: 504 }]
    m.lists = [
      { ok: true, status: 200, data: [] },
      { ok: true, status: 200, data: [] },
      { ok: false, status: 500 },
      { ok: true, status: 200, data: [row({ id: 'late' })] }
    ]
    const result = await provider().placeBet(req())
    expect(result).toMatchObject({ status: 'ACCEPTED', betId: 'late' })
    expect(listCalls()).toHaveLength(4)
    expect(posts()).toHaveLength(1)
  })

  it('recovered order still open with PERSIST → UNMATCHED, no DELETE', async () => {
    m.post = [{ ok: false, status: 0, error: 'timeout' }]
    m.lists = [{ ok: true, status: 200, data: [] }, { ok: true, status: 200, data: [row({ status: 'open', stakeMatched: 0 })] }]
    expect(await provider().placeBet(req({ persistenceType: 'PERSIST' }))).toMatchObject({ status: 'UNMATCHED', betId: 'o-new' })
    expect(posts()).toHaveLength(1)
    expect(deletes()).toHaveLength(0)
  })

  it('review #86 M-1: an order adopted by the lookup is never cancelled automatically (not provably ours)', async () => {
    m.post = [{ ok: false, status: 0, error: 'timeout' }]
    m.lists = [{ ok: true, status: 200, data: [] }, { ok: true, status: 200, data: [row({ status: 'open', stakeMatched: 0 })] }]
    const open = await provider().placeBet(req())
    expect(open).toMatchObject({ success: true, status: 'UNMATCHED', betId: 'o-new' })
    expect(open.message).toContain('não foi cancelado automaticamente')
    expect(deletes()).toHaveLength(0)
    expect(posts()).toHaveLength(1)
    m.calls = []
    m.lists = [{ ok: true, status: 200, data: [] }, { ok: true, status: 200, data: [row({ status: 'open', stake: 10, stakeMatched: 4 })] }]
    const partial = await provider().placeBet(req())
    expect(partial).toMatchObject({ success: true, status: 'ACCEPTED', betId: 'o-new', matched: true, matchedStake: 4 })
    expect(deletes()).toHaveLength(0)
  })

  it('a directly confirmed order (POST response with id) keeps the existing cancel path', async () => {
    m.post = [{ ok: true, status: 200, data: { offers: [row({ id: 'o9', status: 'open', stakeMatched: 0 })] } }]
    m.reads = [{ ok: true, status: 200, data: { offers: [row({ id: 'o9', status: 'cancelled', stakeMatched: 0 })] } }]
    expect(await provider().placeBet(req())).toMatchObject({ status: 'CANCELLED', betId: 'o9' })
    expect(deletes()).toEqual([{ url: '/api/orders?ids=o9', method: 'DELETE' }])
  })

  it('ok response without the order, then found → recovered', async () => {
    m.post = [{ ok: true, status: 200, data: { message: 'queued' } }]
    m.lists = [{ ok: true, status: 200, data: { offers: [] } }, { ok: true, status: 200, data: { offers: [row()] } }]
    expect(await provider().placeBet(req())).toMatchObject({ status: 'ACCEPTED', betId: 'o-new' })
  })

  it('recovered order reported failed by Betional is never persisted as REJECTED (no certain code)', async () => {
    m.post = [{ ok: false, status: 0, error: 'timeout' }]
    m.lists = [{ ok: true, status: 200, data: [] }, { ok: true, status: 200, data: [row({ status: 'failed', stakeMatched: 0 })] }]
    const result = await provider().placeBet(req())
    expect(result.betId).toBe('o-new')
    expect(resolvePlacementStatus(result, 'betional')).toBe('UNKNOWN')
  })
})

describe('RC-H02 — fault injection: 0 second POSTs in every scenario', () => {
  const posts0 = [{ ok: false, status: 0, error: 'timeout' }, { ok: false, status: 503 }, { ok: false, status: 400, data: 'x' }, { ok: true, status: 200, data: {} }]
  const lists = [
    [{ ok: true, status: 200, data: [] }],
    [{ ok: false, status: 500 }],
    [{ ok: true, status: 200, data: [] }, { ok: false, status: 500 }],
    [{ ok: true, status: 200, data: [] }, { ok: true, status: 200, data: [row({ id: 'a' }), row({ id: 'b' })] }],
    [{ ok: true, status: 200, data: [] }, { ok: true, status: 200, data: [row()] }]
  ]
  it.each(posts0.flatMap((p, i) => lists.map((l, j) => [i, j, p, l] as const)))('post %i × lookup %i', async (_i, _j, p, l) => {
    m.post = [p as Res]
    m.lists = l as Res[]
    const result = await provider().placeBet(req())
    expect(posts()).toHaveLength(1)
    expect(result.status).not.toBe('REJECTED')
    expect(['UNKNOWN', 'ACCEPTED']).toContain(resolvePlacementStatus(result, 'betional'))
    if (result.status !== 'UNKNOWN') expect(result.betId).toBe('o-new')
  })
})

describe('RC-H02 — strict helpers', () => {
  it('readBetionalOrderList accepts only an array or { offers: [] }', () => {
    expect(readBetionalOrderList([])).toEqual([])
    expect(readBetionalOrderList({ offers: [row()] })).toHaveLength(1)
    expect(readBetionalOrderList({ data: [] })).toBeNull()
    expect(readBetionalOrderList(null)).toBeNull()
    expect(readBetionalOrderList('x')).toBeNull()
    expect(readBetionalOrderList([row(), 'junk'])).toBeNull()
  })

  it('snapshot is complete only below the page size with every id present', () => {
    expect(betionalOrderSnapshot([row({ id: 'a' })])).toEqual({ ids: new Set(['a']), complete: true })
    expect(betionalOrderSnapshot([row({ id: undefined })]).complete).toBe(false)
    expect(betionalOrderSnapshot({ nope: 1 }).complete).toBe(false)
    const full = Array.from({ length: BETIONAL_ORDER_LIST_LIMIT }, (_, i) => row({ id: String(i) }))
    expect(betionalOrderSnapshot(full).complete).toBe(false)
  })

  it('matcher accepts the snake_case aliases but requires every field', () => {
    expect(matchesBetionalOffer(row(), SENT)).toBe(true)
    expect(matchesBetionalOffer({ id: 'x', event_id: 'ev1', market_id: 'mk1', runner_id: 'r1', side: 'BACK', odds: '2', stake: '10' }, SENT)).toBe(true)
    expect(matchesBetionalOffer({ ...row(), runnerId: undefined, selectionId: 'r1' }, SENT)).toBe(false)
  })

  it('findNewBetionalOrder: none / found / ambiguous', () => {
    const snap = { ids: new Set(['old']), complete: true }
    expect(findNewBetionalOrder([], SENT, snap)).toEqual({ kind: 'none' })
    expect(findNewBetionalOrder([row({ id: 'old' })], SENT, snap)).toEqual({ kind: 'none' })
    expect(findNewBetionalOrder([row({ id: 'old' }), row()], SENT, snap)).toMatchObject({ kind: 'found', offer: { id: 'o-new' } })
    expect(findNewBetionalOrder([row({ id: 'a' }), row({ id: 'b' })], SENT, snap)).toEqual({ kind: 'ambiguous' })
    expect(findNewBetionalOrder([row()], SENT, { ids: new Set(), complete: false })).toEqual({ kind: 'ambiguous' })
  })
})
