// RC-H05 (D-AMB-5, DT-008): 96EX uncertain placement → read-only lookup → UNKNOWN or strict adoption.
// Level 1 (deterministic mocks of the authenticated browser session). LIVE OFF, no network.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  ex96: { isConnected: vi.fn(), requestJson: vi.fn() }
}))

vi.mock('@logging/index', () => ({
  logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() },
  formatEventLogPrefix: () => ''
}))
vi.mock('../../src/ex96/Ex96Session', () => ({ ex96Session: m.ex96 }))

import type { PlaceBetRequest, PlaceBetResult } from '@bolt-types/index'
import { resolvePlacementStatus } from '../../src/execution/placeResultStatus'
import { Ex96Provider } from '../../src/ex96/Ex96Provider'
import {
  EX96_LOOKUP_ATTEMPTS,
  EX96_LOOKUP_DELAY_MS,
  EX96_LOOKUP_INITIAL_DELAY_MS,
  EX96_ORDER_LIST_PAGE_SIZE,
  EX96_ORDER_LIST_PATH,
  ex96OfferSnapshot,
  findNewEx96Offer,
  matchesEx96Offer,
  readEx96OfferList,
  type Ex96SentOffer
} from '../../src/ex96/ex96Uncertain'
import { schemaGuard } from '../../src/schema/SchemaGuard'

// RC-G04: a format that changed in one test must not stop the orders of the next.
beforeEach(() => schemaGuard.reset())

const MARKET = '1.234'
const SEL = '58805'
const SENT: Ex96SentOffer = { marketId: MARKET, selectionId: SEL, side: 'BACK', price: 2, size: 10 }

function req(over: Partial<PlaceBetRequest> = {}): PlaceBetRequest {
  return { marketId: MARKET, selectionId: SEL, side: 'BACK', odds: 2, stake: 10, orderType: 'LIMIT', ...over } as PlaceBetRequest
}

function row(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    offerId: 'new-1',
    marketId: MARKET,
    eventId: '99',
    selectionId: SEL,
    side: 'BACK',
    price: 2,
    averagePrice: 0,
    offerState: 'PLACED',
    sizePlaced: 10,
    sizeMatched: 0,
    sizeRemaining: 10,
    ...over
  }
}

type Reply = { ok: boolean; status?: number; data?: unknown; error?: string; notSent?: boolean } | Error

let listReplies: Reply[] = []
let placeReply: Reply = { ok: false, status: 0, error: 'TypeError: Failed to fetch' }
let sleeps: number[] = []

const take = (list: Reply[]): Reply => (list.length > 1 ? (list.shift() as Reply) : list[0])

function install(): void {
  m.ex96.requestJson.mockImplementation(async (path: string, options?: { method?: string }) => {
    const r: Reply =
      path === '/customer/api/placeBets' ? placeReply
        : path === EX96_ORDER_LIST_PATH ? take(listReplies)
          : path === '/customer/api/cancelBets' ? { ok: true, status: 200, data: {} }
            : { ok: false, status: 404 }
    void options
    if (r instanceof Error) throw r
    return r
  })
}

const calls = () => m.ex96.requestJson.mock.calls as Array<[string, { method?: string; body?: unknown } | undefined]>
const posts = () => calls().filter(([path]) => path === '/customer/api/placeBets')
const cancels = () => calls().filter(([path]) => path === '/customer/api/cancelBets')
const listings = () => calls().filter(([path]) => path === EX96_ORDER_LIST_PATH)

function provider(): Ex96Provider {
  return new Ex96Provider({ sleep: async (ms) => { sleeps.push(ms) } })
}

const list = (...rows: Record<string, unknown>[]) => ({ ok: true, status: 200, data: { content: rows, last: true, totalElements: rows.length } })
const EMPTY = list()

function expectUnknownOnePost(result: PlaceBetResult): void {
  expect(result).toMatchObject({ success: false, status: 'UNKNOWN' })
  expect(result.rejectionEvidence).toBeUndefined()
  expect(resolvePlacementStatus(result, 'ex96')).toBe('UNKNOWN')
  expect(posts()).toHaveLength(1)
  expect(cancels()).toHaveLength(0)
}

beforeEach(() => {
  m.ex96.isConnected.mockReset().mockReturnValue(true)
  m.ex96.requestJson.mockReset()
  listReplies = [EMPTY]
  placeReply = { ok: false, status: 0, error: 'TypeError: Failed to fetch' }
  sleeps = []
  install()
})

describe('RC-H05 — T-H05-01 transport error after the POST', () => {
  it('status 0 → UNKNOWN (never REJECTED), exactly 1 POST, snapshot + 4 read-only lookups, timed', async () => {
    const result = await provider().placeBet(req())
    expectUnknownOnePost(result)
    expect(listings()).toHaveLength(1 + EX96_LOOKUP_ATTEMPTS)
    expect(listings().every(([, options]) => options === undefined)).toBe(true)
    expect(calls()[0][0]).toBe(EX96_ORDER_LIST_PATH)
    expect(sleeps).toEqual([EX96_LOOKUP_INITIAL_DELAY_MS, ...Array(EX96_LOOKUP_ATTEMPTS - 1).fill(EX96_LOOKUP_DELAY_MS)])
  })
})

describe('RC-H05 — fault injection: every non-confirmed outcome after the POST is UNKNOWN with 1 POST', () => {
  const cases: Array<[string, Reply]> = [
    ['HTTP 500', { ok: false, status: 500, data: 'Internal Server Error' }],
    ['HTTP 503', { ok: false, status: 503, error: 'Service Unavailable' }],
    ['HTTP 400', { ok: false, status: 400, data: { message: 'bad request' } }],
    ['HTTP 401', { ok: false, status: 401, data: 'Unauthorized' }],
    ['HTTP 403', { ok: false, status: 403, data: 'Forbidden' }],
    ['HTTP 429', { ok: false, status: 429, data: 'Too Many Requests' }],
    ['page evaluate destroyed (no status)', { ok: false, error: 'Execution context was destroyed' }],
    ['abort after 20 s inside the page', { ok: false, status: 0, error: 'AbortError: The user aborted a request.' }],
    ['200 empty object', { ok: true, status: 200, data: {} }],
    ['200 non-JSON text', { ok: true, status: 200, data: '<html>' }],
    ['200 entry status FAIL', { ok: true, status: 200, data: { [MARKET]: { status: 'FAIL', error: 'INSUFFICIENT_FUNDS' } } }],
    ['200 entry OK without offerIds', { ok: true, status: 200, data: { [MARKET]: { status: 'OK', offerIds: {} } } }],
    ['200 top-level error message', { ok: true, status: 200, data: { message: 'Market suspended' } }],
    ['requestJson throws', new Error('ECONNRESET')]
  ]
  it.each(cases)('%s → UNKNOWN, 1 POST, lookups run, no cancel', async (_name, reply) => {
    placeReply = reply
    const result = await provider().placeBet(req())
    expectUnknownOnePost(result)
    expect(listings()).toHaveLength(1 + EX96_LOOKUP_ATTEMPTS)
  })
})

describe('RC-H05 — T-H05-02 confirmed responses unchanged', () => {
  it('200 with offerId and the offer matched → ACCEPTED with that offerId, 1 POST, no lookup after the POST', async () => {
    placeReply = { ok: true, status: 200, data: { [MARKET]: { status: 'OK', offerIds: { a: 'off-9' }, betDelay: 0 } } }
    listReplies = [EMPTY, list(row({ offerId: 'off-9', offerState: 'MATCHED', sizeMatched: 10, sizeRemaining: 0, averagePrice: 2 }))]
    const result = await provider().placeBet(req())
    expect(result).toMatchObject({ success: true, status: 'ACCEPTED', betId: 'off-9', matched: true, matchedStake: 10 })
    expect(posts()).toHaveLength(1)
    expect(sleeps).toEqual([])
  })
})

describe('RC-H05 — T-H05-03 empty lookup is not a rejection', () => {
  it('every lookup succeeds and is empty → UNKNOWN, not REJECTED', async () => {
    placeReply = { ok: false, status: 502, data: 'Bad Gateway' }
    const result = await provider().placeBet(req())
    expectUnknownOnePost(result)
    expect(result.error).toMatch(/Resultado incerto da 96EX/)
  })
  it('every lookup fails → UNKNOWN, 1 POST', async () => {
    listReplies = [EMPTY, { ok: false, status: 500 }]
    expectUnknownOnePost(await provider().placeBet(req()))
  })
  it('lookup listing with an unrecognised shape → UNKNOWN (never read as "no offers")', async () => {
    listReplies = [EMPTY, { ok: true, status: 200, data: { unexpected: true } }]
    expectUnknownOnePost(await provider().placeBet(req()))
  })
})

describe('RC-H05 — T-H05-04 lost response, offer reconciled by the lookup', () => {
  it('offer appears on the 2nd lookup, open → adopted UNMATCHED with its offerId, NEVER cancelled automatically', async () => {
    listReplies = [EMPTY, EMPTY, list(row())]
    const result = await provider().placeBet(req())
    expect(result).toMatchObject({ success: true, status: 'UNMATCHED', betId: 'new-1', matched: false })
    expect(posts()).toHaveLength(1)
    expect(cancels()).toHaveLength(0)
    expect(listings()).toHaveLength(3)
  })
  it('adopted offer fully matched → ACCEPTED with the listed matched stake', async () => {
    listReplies = [EMPTY, list(row({ offerState: 'MATCHED', sizeMatched: 10, sizeRemaining: 0, averagePrice: 2.02 }))]
    const result = await provider().placeBet(req())
    expect(result).toMatchObject({ success: true, status: 'ACCEPTED', betId: 'new-1', matchedStake: 10, matchedOdds: 2.02 })
    expect(cancels()).toHaveLength(0)
  })
  it('adopted offer partially matched (LAPSE) → ACCEPTED for the matched part, remainder NOT cancelled', async () => {
    listReplies = [EMPTY, list(row({ sizeMatched: 4, sizeRemaining: 6, averagePrice: 2 }))]
    const result = await provider().placeBet(req({ persistenceType: 'LAPSE' }))
    expect(result).toMatchObject({ success: true, status: 'ACCEPTED', betId: 'new-1', matchedStake: 4 })
    expect(cancels()).toHaveLength(0)
  })
  it('adopted offer already LAPSED → LAPSED with its offerId', async () => {
    listReplies = [EMPTY, list(row({ offerState: 'LAPSED', sizeRemaining: 0 }))]
    expect(await provider().placeBet(req())).toMatchObject({ success: false, status: 'LAPSED', betId: 'new-1' })
  })
  it('adopted offer already SETTLED with a matched part → ACCEPTED for the matched stake (review #93 o-3)', async () => {
    listReplies = [EMPTY, list(row({ offerState: 'SETTLED', sizeMatched: 10, sizeRemaining: 0, averagePrice: 2 }))]
    const result = await provider().placeBet(req())
    expect(result).toMatchObject({ success: true, status: 'ACCEPTED', betId: 'new-1', matched: true, matchedStake: 10 })
    expect(cancels()).toHaveLength(0)
  })
  it('adopted offer SETTLED without a matched part → UNKNOWN with its offerId, never UNMATCHED (review #93 o-3)', async () => {
    listReplies = [EMPTY, list(row({ offerState: 'SETTLED', sizeMatched: 0, sizeRemaining: 0 }))]
    const result = await provider().placeBet(req())
    expect(result).toMatchObject({ success: false, status: 'UNKNOWN', betId: 'new-1' })
    expect(resolvePlacementStatus(result, 'ex96')).toBe('UNKNOWN')
  })
  it('uncertain outcome invalidates the cached balance, even when it stays UNKNOWN (review #93 o-2)', async () => {
    const p = provider()
    const spy = vi.spyOn(p, 'invalidateBalanceCache')
    expectUnknownOnePost(await p.placeBet(req()))
    expect(spy).toHaveBeenCalled()
  })
  it('adopted offer with an unrecognised state → UNKNOWN with its offerId', async () => {
    listReplies = [EMPTY, list(row({ offerState: 'WEIRD' }))]
    const result = await provider().placeBet(req())
    expect(result).toMatchObject({ success: false, status: 'UNKNOWN', betId: 'new-1' })
    expect(resolvePlacementStatus(result, 'ex96')).toBe('UNKNOWN')
  })
})

describe('RC-H05 — negatives: identity and snapshot guards (fail closed)', () => {
  it('identical offer already in the snapshot → not adopted, UNKNOWN', async () => {
    listReplies = [list(row({ offerId: 'old-1' })), list(row({ offerId: 'old-1' }))]
    expectUnknownOnePost(await provider().placeBet(req()))
  })
  it('two fresh identical offers → ambiguous, UNKNOWN, no further adoption', async () => {
    listReplies = [EMPTY, list(row({ offerId: 'a' }), row({ offerId: 'b' }))]
    const result = await provider().placeBet(req())
    expectUnknownOnePost(result)
    expect(result.betId).toBeUndefined()
  })
  it.each([
    ['other side', { side: 'LAY' }],
    ['missing side (never defaulted to BACK)', { side: undefined }],
    ['other price', { price: 2.02 }],
    ['other size', { sizePlaced: 10.5, sizeRemaining: 10.5 }],
    ['other selection', { selectionId: '1' }],
    ['other market', { marketId: '1.999' }],
    ['missing price', { price: undefined }]
  ])('fresh offer with %s → not adopted, UNKNOWN', async (_name, over) => {
    listReplies = [EMPTY, list(row(over))]
    expectUnknownOnePost(await provider().placeBet(req()))
  })
  it.each([
    ['snapshot GET failed', { ok: false, status: 500 }],
    ['snapshot GET threw', new Error('frame detached')],
    ['snapshot page full', { ok: true, status: 200, data: Array.from({ length: EX96_ORDER_LIST_PAGE_SIZE }, (_, i) => row({ offerId: `x${i}`, selectionId: '1' })) }],
    ['snapshot declares more pages', { ok: true, status: 200, data: { content: [], last: false } }],
    ['snapshot totalElements above rows', { ok: true, status: 200, data: { content: [], totalElements: 3 } }]
  ])('%s → incomplete snapshot: UNKNOWN without adoption and without lookups', async (_name, snap) => {
    listReplies = [snap as Reply, list(row())]
    const result = await provider().placeBet(req())
    expectUnknownOnePost(result)
    expect(listings()).toHaveLength(1)
    expect(sleeps).toEqual([])
  })
  // RC-G04: before it the order left, and only its outcome was uncertain.
  it.each([
    ['shape unrecognised', { foo: [] }],
    ['row without offerId', [row({ offerId: undefined })]]
  ])('snapshot %s → the order is not sent', async (_name, data) => {
    listReplies = [{ ok: true, status: 200, data }]
    expect(await provider().placeBet(req())).toMatchObject({ status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'SCHEMA_CHANGED' } })
    expect(m.ex96.requestJson.mock.calls.filter(([url]) => String(url).includes('placeBets'))).toEqual([])
  })
})

describe('RC-H05 — NOT_SENT only with proof that nothing was handed to the page', () => {
  it('session reports notSent (no exchange frame) → NOT_SENT SESSION_UNAVAILABLE, no lookup', async () => {
    placeReply = { ok: false, error: 'no frame', notSent: true }
    const result = await provider().placeBet(req())
    expect(result).toMatchObject({ success: false, status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'SESSION_UNAVAILABLE' } })
    expect(resolvePlacementStatus(result, 'ex96')).toBe('REJECTED')
    expect(listings()).toHaveLength(1)
  })
  it('session disconnected → NOT_SENT before any request', async () => {
    m.ex96.isConnected.mockReturnValue(false)
    const result = await provider().placeBet(req())
    expect(result.rejectionEvidence).toMatchObject({ kind: 'NOT_SENT', reason: 'SESSION_UNAVAILABLE' })
    expect(calls()).toHaveLength(0)
  })
})

describe('RC-H05 — helpers', () => {
  it('readEx96OfferList: shapes and completeness', () => {
    expect(readEx96OfferList(null)).toBeNull()
    expect(readEx96OfferList({ data: [] })).toBeNull()
    expect(readEx96OfferList([])).toEqual({ rows: [], complete: true })
    expect(readEx96OfferList({ content: [row()], last: true })?.complete).toBe(true)
    expect(readEx96OfferList({ content: [row()], last: false })?.complete).toBe(false)
    expect(readEx96OfferList([row(), 'junk'])?.complete).toBe(false)
  })
  it('ex96OfferSnapshot collects ids; numeric offerId accepted', () => {
    const snap = ex96OfferSnapshot([row({ offerId: 123 }), row({ offerId: 'b' })])
    expect([...snap.ids].sort()).toEqual(['123', 'b'])
    expect(snap.complete).toBe(true)
  })
  it('matchesEx96Offer: strict fields; size from matched + remaining only when sizePlaced is absent', () => {
    expect(matchesEx96Offer(row(), SENT)).toBe(true)
    expect(matchesEx96Offer(row({ side: 'back' }), SENT)).toBe(true)
    expect(matchesEx96Offer(row({ sizePlaced: undefined, sizeMatched: 4, sizeRemaining: 6 }), SENT)).toBe(true)
    expect(matchesEx96Offer(row({ sizePlaced: undefined, sizeMatched: undefined, sizeRemaining: 10 }), SENT)).toBe(false)
    expect(matchesEx96Offer(row({ price: 2.04 }), SENT)).toBe(false)
    expect(matchesEx96Offer(row({ sizePlaced: 10.01 }), SENT)).toBe(false)
  })
  it('findNewEx96Offer merges fragments of the single fresh offer', () => {
    const found = findNewEx96Offer(
      [row({ sizeMatched: 4, sizeRemaining: 0, offerState: 'MATCHED' }), row({ sizeMatched: 0, sizeRemaining: 6 })],
      SENT,
      { ids: new Set(), complete: true }
    )
    expect(found.kind).toBe('found')
    if (found.kind === 'found') expect(found.offer).toMatchObject({ offerId: 'new-1', sizeMatched: 4, sizeRemaining: 6 })
    expect(findNewEx96Offer([row()], SENT, { ids: new Set(), complete: false }).kind).toBe('ambiguous')
    expect(findNewEx96Offer([], SENT, { ids: new Set(), complete: true }).kind).toBe('none')
  })
})
