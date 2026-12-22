import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// RC-H04 (#23, D-AMB-4): 4casters/Golazo uncertain placement → UNKNOWN with the stable userReference,
// read-only lookups by userReference with identity check, never REJECTED from an empty list, never a
// second POST. Deterministic mocks only (evidence level 1): no network, no API key, no account. LIVE OFF.

const m = vi.hoisted(() => ({ placeOrder: vi.fn(), betsByReference: vi.fn(), cancelByReference: vi.fn(), singleOrderbook: vi.fn() }))
vi.mock('../../src/fourcasters/FourcastersApi', () => ({ fourcastersApis: { fourcasters: m, golazo: m } }))
vi.mock('../../src/fourcasters/FourcastersCredentialStore', () => ({ fourcastersCredentialStores: { fourcasters: {}, golazo: {} } }))
vi.mock('@auth/index', () => ({ authManager: {} }))
vi.mock('@config/index', () => ({ deriveLinksEndpoint: vi.fn(), loadConfig: vi.fn() }))
vi.mock('@futodds/index', () => ({ futoddsClient: {} }))
vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))

import type { PlaceBetRequest, PlaceBetResult } from '@bolt-types/index'
import { resolvePlacementStatus } from '../../src/execution/placeResultStatus'
import {
  FOURCASTERS_LOOKUP_ATTEMPTS,
  FOURCASTERS_LOOKUP_DELAY_MS,
  FOURCASTERS_LOOKUP_INITIAL_DELAY_MS,
  FourcastersProvider,
  isOwnFourcastersRow
} from '../../src/fourcasters/FourcastersProvider'

const GAME = 'a'.repeat(24)
const UREF = 'c'.repeat(32)
const REF = `${GAME}/${UREF}`
const EMPTY = { unmatched: [], matched: [], graded: [] }
const matchedRow = (over: Record<string, unknown> = {}) => ({ id: 'm1', bet: 20, odds: 100, userReference: UREF, type: 'moneyline', ...over })

let providers: FourcastersProvider[] = []
let sleeps: number[] = []

function provider(brand: 'fourcasters' | 'golazo' = 'fourcasters'): FourcastersProvider {
  const p = new FourcastersProvider(brand, { sleep: async (ms) => { sleeps.push(ms) } })
  ;(p as unknown as { connected: boolean }).connected = true
  providers.push(p)
  return p
}

function req(over: Partial<PlaceBetRequest> = {}): PlaceBetRequest {
  return {
    marketId: '4c-market', selectionId: `${GAME}|moneyline|home||`, side: 'BACK', odds: 2, stake: 20,
    orderType: 'LIMIT', clientReference: REF, ...over
  } as PlaceBetRequest
}

const lookups = () => FOURCASTERS_LOOKUP_ATTEMPTS

function expectUnknownNoResend(result: PlaceBetResult, brand: 'fourcasters' | 'golazo' = 'fourcasters') {
  expect(result).toMatchObject({ success: false, status: 'UNKNOWN' })
  expect(result.rejectionEvidence).toBeUndefined()
  expect(result.betId).toBe(REF)
  expect(result.error).toContain(REF)
  expect(resolvePlacementStatus(result, brand)).toBe('UNKNOWN')
  expect(m.placeOrder).toHaveBeenCalledTimes(1)
  expect(m.cancelByReference).not.toHaveBeenCalled()
}

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset()
  m.betsByReference.mockResolvedValue(EMPTY)
  sleeps = []
})
afterEach(async () => {
  for (const p of providers) await p.disconnect()
  providers = []
})

describe('RC-H04 — uncertain placement never becomes REJECTED', () => {
  it('T-H04-01: transport error after the send → UNKNOWN, lookups by the same userReference, no second send', async () => {
    m.placeOrder.mockResolvedValue({ ok: false, status: 0, error: 'fetch failed' })
    const result = await provider().placeBet(req())
    expectUnknownNoResend(result)
    expect(m.placeOrder.mock.calls[0][0]).toMatchObject({ gameID: GAME, userReference: UREF })
    expect(m.betsByReference.mock.calls).toEqual(Array(lookups()).fill([UREF, GAME]))
  })

  it('T-H04-03: empty lookup list on every attempt → UNKNOWN, not REJECTED (the old path returned REJECTED)', async () => {
    m.placeOrder.mockResolvedValue({ ok: false, status: 503, error: 'Service Unavailable' })
    const result = await provider().placeBet(req())
    expectUnknownNoResend(result)
    expect(result.status).not.toBe('REJECTED')
    expect(m.betsByReference).toHaveBeenCalledTimes(lookups())
  })

  it('timed read-only lookups cover the documented live matching delay (0.5–10 s)', async () => {
    m.placeOrder.mockResolvedValue({ ok: false, status: 0, error: 'timeout' })
    await provider().placeBet(req())
    expect(sleeps).toEqual([FOURCASTERS_LOOKUP_INITIAL_DELAY_MS, ...Array(lookups() - 1).fill(FOURCASTERS_LOOKUP_DELAY_MS)])
    const lastLookupAt = sleeps.reduce((a, b) => a + b, 0)
    expect(lastLookupAt).toBeGreaterThan(10_000)
  })

  it.each([
    ['HTTP 400', { ok: false, status: 400, error: 'bad request' }],
    ['HTTP 401', { ok: false, status: 401, error: 'API Key recusada' }],
    ['HTTP 403', { ok: false, status: 403, error: 'Acesso negado' }],
    ['HTTP 408', { ok: false, status: 408, error: 'timeout' }],
    ['HTTP 429', { ok: false, status: 429, error: 'rate limit' }],
    ['HTTP 500', { ok: false, status: 500, error: 'internal' }],
    ['HTTP 502', { ok: false, status: 502, error: 'bad gateway' }],
    ['200 without createdSessions', { ok: false, status: 200, error: '4casters não devolveu o resultado da ordem' }]
  ])('fault injection %s → UNKNOWN, exactly one send', async (_name, outcome) => {
    m.placeOrder.mockResolvedValue(outcome)
    expectUnknownNoResend(await provider().placeBet(req()))
  })

  it('placeOrder throwing → UNKNOWN, one send', async () => {
    m.placeOrder.mockRejectedValue(new Error('socket hang up'))
    expectUnknownNoResend(await provider().placeBet(req()))
  })

  it('lookup unavailable (undefined or throwing) → UNKNOWN, no send', async () => {
    m.placeOrder.mockResolvedValue({ ok: false, status: 0, error: 'fetch failed' })
    m.betsByReference.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('boom')).mockResolvedValue(undefined)
    expectUnknownNoResend(await provider().placeBet(req()))
  })

  it('T-H04-04: lost response, order found on a later lookup → result from the lookup, still one send', async () => {
    m.placeOrder.mockResolvedValue({ ok: false, status: 0, error: 'fetch failed' })
    m.betsByReference.mockResolvedValueOnce(EMPTY).mockResolvedValueOnce(EMPTY).mockResolvedValue({ unmatched: [], matched: [matchedRow()], graded: [] })
    const result = await provider().placeBet(req())
    expect(result).toMatchObject({ success: true, status: 'ACCEPTED', betId: REF, matched: true, matchedStake: 20, matchedOdds: 2 })
    expect(resolvePlacementStatus(result, 'fourcasters')).toBe('ACCEPTED')
    expect(m.placeOrder).toHaveBeenCalledTimes(1)
    expect(m.betsByReference).toHaveBeenCalledTimes(3)
  })

  it('lost response, open order found → UNMATCHED with the reference', async () => {
    m.placeOrder.mockResolvedValue({ ok: false, status: 502, error: 'bad gateway' })
    m.betsByReference.mockResolvedValue({ unmatched: [{ id: 'u1', bet: 20, odds: 100, remaining: 20, userReference: UREF, type: 'moneyline' }], matched: [], graded: [] })
    const result = await provider().placeBet(req())
    expect(result).toMatchObject({ success: true, status: 'UNMATCHED', betId: REF })
    expect(m.placeOrder).toHaveBeenCalledTimes(1)
  })

  it('T-C03-FU-02: lost response, a part in the book and a matched row without its amount → still followed, quantity not known', async () => {
    m.placeOrder.mockResolvedValue({ ok: false, status: 502, error: 'bad gateway' })
    m.betsByReference.mockResolvedValue({ unmatched: [{ id: 'u1', bet: 20, odds: 100, remaining: 5, userReference: UREF, type: 'moneyline' }], matched: [matchedRow({ bet: undefined })], graded: [] })
    const result = await provider().placeBet(req())
    expect(result).toMatchObject({ success: true, status: 'UNMATCHED', betId: REF, matched: false })
    expect(result.matchedStake).toBeUndefined()
    expect(m.placeOrder).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['another userReference', matchedRow({ userReference: 'd'.repeat(32) })],
    ['missing userReference on a matched row', matchedRow({ userReference: undefined })],
    ['another market type', matchedRow({ type: 'spread' })],
    ['another game', matchedRow({ game: 'b'.repeat(24) })]
  ])('identity: a row with %s is not adopted → UNKNOWN', async (_name, row) => {
    m.placeOrder.mockResolvedValue({ ok: false, status: 0, error: 'fetch failed' })
    m.betsByReference.mockResolvedValue({ unmatched: [], matched: [row], graded: [] })
    expectUnknownNoResend(await provider().placeBet(req()))
  })

  it('Golazo follows the same contract', async () => {
    m.placeOrder.mockResolvedValue({ ok: false, status: 0, error: 'fetch failed' })
    expectUnknownNoResend(await provider('golazo').placeBet(req()), 'golazo')
  })

  it('a failure proven before the network (credentials/login) → NOT_SENT, no lookup', async () => {
    m.placeOrder.mockResolvedValue({ ok: false, status: 0, error: 'Informe a API Key da 4casters em Configurações.', notSent: true })
    const result = await provider().placeBet(req())
    expect(result).toMatchObject({ success: false, status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'SESSION_UNAVAILABLE' } })
    expect(resolvePlacementStatus(result, 'fourcasters')).toBe('REJECTED')
    expect(m.betsByReference).not.toHaveBeenCalled()
  })
})

describe('RC-H04 — confirmed responses unchanged (T-H04-02)', () => {
  it('fills in the response → ACCEPTED as today', async () => {
    m.placeOrder.mockResolvedValue({ ok: true, data: { matched: [{ amount: 20, odds: 100 }], unmatched: {} } })
    const result = await provider().placeBet(req())
    expect(result).toMatchObject({ success: true, status: 'ACCEPTED', betId: REF, matchedStake: 20, matchedOdds: 2 })
    expect(m.betsByReference).not.toHaveBeenCalled()
  })

  it('open offer in the response → UNMATCHED as today', async () => {
    m.placeOrder.mockResolvedValue({ ok: true, data: { matched: [], unmatched: { orderID: 'o1', offered: 20, odds: 100 } } })
    expect(await provider().placeBet(req())).toMatchObject({ success: true, status: 'UNMATCHED', betId: REF })
  })

  it('per-order provider error → REJECTED without evidence, persisted UNKNOWN by the engine (no certain code)', async () => {
    m.placeOrder.mockResolvedValue({ ok: true, data: { error: 'Insufficient balance', errorType: 'rejected_liability' } })
    const result = await provider().placeBet(req())
    expect(result).toMatchObject({ success: false, status: 'REJECTED' })
    expect(resolvePlacementStatus(result, 'fourcasters')).toBe('UNKNOWN')
    expect(m.placeOrder).toHaveBeenCalledTimes(1)
  })
})

describe('RC-H04 (M-1) — rejected_order_too_small is never resent', () => {
  const tooSmall = { ok: true, data: { error: 'other side less than 10', errorType: 'rejected_order_too_small' } }

  it('one POST only, no fill-and-kill resend, no lookup; outcome persisted UNKNOWN (no certain evidence)', async () => {
    m.placeOrder.mockResolvedValueOnce(tooSmall).mockResolvedValueOnce({ ok: true, data: { matched: [{ amount: 20, odds: 100 }], unmatched: {} } })
    m.betsByReference.mockResolvedValue({ unmatched: [], matched: [], graded: [] })
    const result = await provider().placeBet(req())
    expect(result).toMatchObject({ success: false, status: 'REJECTED' })
    expect(resolvePlacementStatus(result, 'fourcasters')).toBe('UNKNOWN')
    expect(m.placeOrder).toHaveBeenCalledTimes(1)
    expect(m.placeOrder.mock.calls.map((c) => [c[0].orderType, c[0].userReference])).toEqual([['limit', UREF]])
    expect(m.betsByReference).not.toHaveBeenCalled()
    expect(m.cancelByReference).not.toHaveBeenCalled()
  })

  it('even if a lookup would find nothing or fail, still one POST and UNKNOWN', async () => {
    m.placeOrder.mockResolvedValue(tooSmall)
    m.betsByReference.mockResolvedValue(undefined)
    const result = await provider().placeBet(req())
    expect(resolvePlacementStatus(result, 'fourcasters')).toBe('UNKNOWN')
    expect(m.placeOrder).toHaveBeenCalledTimes(1)
  })
})

describe('RC-H04 — reconciliation lookup', () => {
  function connected(): FourcastersProvider {
    const p = provider()
    ;(p as unknown as { accountIdentity: string }).accountIdentity = 'fc-user-7'
    return p
  }

  it('empty list → null (not found, never a rejection)', async () => {
    expect(await connected().findOrdersByClientReference(REF)).toBeNull()
  })

  it('a row contradicting the userReference or game → undefined (lookup unreliable)', async () => {
    m.betsByReference.mockResolvedValue({ unmatched: [], matched: [matchedRow({ userReference: 'd'.repeat(32) })], graded: [] })
    expect(await connected().findOrdersByClientReference(REF)).toBeUndefined()
    m.betsByReference.mockResolvedValue({ unmatched: [], matched: [matchedRow({ game: { id: 'b'.repeat(24) } })], graded: [] })
    expect(await connected().findOrdersByClientReference(REF)).toBeUndefined()
  })

  it('isOwnFourcastersRow: graded rows may omit the userReference, never contradict it', () => {
    const order = { gameID: GAME, type: 'moneyline' }
    expect(isOwnFourcastersRow({ bet: 1 }, UREF, order, false)).toBe(true)
    expect(isOwnFourcastersRow({ bet: 1 }, UREF, order, true)).toBe(false)
    expect(isOwnFourcastersRow({ userReference: 'x' }, UREF, order, false)).toBe(false)
    expect(isOwnFourcastersRow({ userReference: UREF, game: { _id: GAME } }, UREF, order, true)).toBe(true)
  })
})
