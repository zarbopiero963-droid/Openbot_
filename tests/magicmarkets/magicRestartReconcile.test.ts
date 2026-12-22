import { afterEach, describe, expect, it, vi } from 'vitest'

// RC-R01 (#88, FU-H03-A, DT-009): restart-time read-only recovery of Magic Markets rows left UNKNOWN
// after an uncertain POST. Real ExecutionEngine, OrderReconciliationService, StorageManager (temporary
// SQLite) and MagicMarketsProvider; only the Magic HTTP client (magicApi), Telegram and logging are
// mocked. Evidence level 1 (deterministic mocks). LIVE OFF, no account, no network.

type Tracked = { kind: 'found'; order: Record<string, unknown> } | { kind: 'not-found' } | { kind: 'error'; status: number }

const t = vi.hoisted(() => ({
  posts: [] as string[],
  lookups: [] as string[],
  otherRequests: [] as string[],
  // At placement every tracked lookup answers 404 (row stays UNKNOWN); tests then set `tracked`.
  tracked: (async () => ({ kind: 'not-found' })) as (uuid: string) => Promise<Tracked>
}))

vi.mock('../../src/magicmarkets/MagicApi', async (importActual) => {
  const actual = await importActual<typeof import('../../src/magicmarkets/MagicApi')>()
  return {
    ...actual,
    magicApi: {
      createBetslip: async () => ({ ok: true, betslip: { betslip_id: 'bs1' } }),
      waitForQuote: async () => ({ betslip_id: 'bs1', price_list: [{ effective: { price: 2.1, min: '1', max: '100' } }] }),
      createOrder: async (input: { requestUuid: string }) => {
        t.posts.push(input.requestUuid)
        return { ok: false, status: 0, error: 'fetch failed' }
      },
      getTrackedOrder: async (uuid: string) => {
        t.lookups.push(uuid)
        return t.tracked(uuid)
      },
      getOrder: async (id: string) => {
        t.otherRequests.push(`GET orders/${id}`)
        return undefined
      },
      request: async (method: string, path: string) => {
        t.otherRequests.push(`${method} ${path}`)
        throw new Error('unexpected request')
      }
    }
  }
})
vi.mock('../../src/magicmarkets/MagicApiKeyStore', () => ({ magicApiKeyStore: { getKey: () => 'mk-SYNTHETIC-SECRET-KEY' } }))
vi.mock('@api/activeProvider', () => ({ getActiveBookmaker: () => 'magicmarkets' }))
vi.mock('@telegram/index', () => ({ telegramNotifier: { notifyBetPlaced: vi.fn() } }))
vi.mock('@auth/index', () => ({ authManager: {} }))
vi.mock('@futodds/index', () => ({ futoddsClient: {} }))
const log = vi.hoisted(() => ({ info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() }))
vi.mock('@logging/index', () => ({ logger: log, formatEventLogPrefix: () => '' }))

import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import type { BetRecord, Signal } from '@bolt-types/index'
import { StorageManager } from '@storage/index'
import { ExecutionEngine } from '../../src/execution/ExecutionEngine'
import { OrderReconciliationService } from '../../src/execution/OrderReconciliationService'
import { MAGIC_LOOKUP_ATTEMPTS, MagicMarketsProvider } from '../../src/magicmarkets/MagicMarketsProvider'
import { magicRequestUuid } from '../../src/magicmarkets/magicOrderReference'
import {
  MAGIC_RECONCILIATION_ACCOUNT_KEY,
  magicIdentityFromRecord,
  magicMatchedStake,
  magicOrderEventId,
  magicRecoveryMatch,
  magicRecoveryStatus,
  magicSideFromBetType,
  magicUsdtAmount
} from '../../src/magicmarkets/magicOrderRecovery'
import type { MagicOrder } from '../../src/magicmarkets/types'
import { openRealGate } from '../helpers/liveGate'

let storage: StorageManager | undefined
let dir: string | undefined
afterEach(async () => {
  if (storage) await storage.close()
  storage = undefined
  if (dir) rmSync(dir, { recursive: true, force: true })
  dir = undefined
  t.posts = []
  t.lookups = []
  t.otherRequests = []
  t.tracked = async () => ({ kind: 'not-found' })
  vi.clearAllMocks()
})

const signal: Signal = {
  strategyId: 'r01-s', strategyName: 'R01', gameId: 'r01-g', eventId: 'local-ev-1', marketId: 'fb|mev1|for,ml,h', marketName: 'Resultado',
  selectionId: 'for,ml,h', selectionName: 'Home', side: 'BACK', odds: 2.1, orderOdds: 2.1, stake: 10,
  timestamp: '2026-12-21T10:00:00.000Z', reason: 'RC-R01'
}

/** The order Magic would return for `signal` (docs: GET /v2/orders/tracked/{uuid}/ 200). */
function trackedOrder(overrides: Partial<MagicOrder> & Record<string, unknown> = {}): MagicOrder {
  return {
    order_id: 7001, order_type: 'normal', bet_type: 'for,ml,h', sport: 'fb', want_price: 2.1, want_stake: ['USDT', 10],
    closed: true, close_reason: 'order_filled', status: 'done', price: 2.1, stake: ['USDT', 10], profit_loss: null,
    event_info: { event_id: 'mev1' }, bets: [{ event_id: 'mev1', got_price: 2.1, got_stake: ['USDT', 10], want_stake: ['USDT', 10] }],
    ...overrides
  } as MagicOrder
}

async function open(): Promise<StorageManager> {
  const s = new StorageManager()
  s.setBookmaker('magicmarkets')
  expect((await s.initialize(dir!)).initialized).toBe(true)
  await openRealGate(s)
  return s
}

function provider(connected = true): MagicMarketsProvider {
  const p = new MagicMarketsProvider({ sleep: async () => {} })
  ;(p as unknown as { connected: boolean }).connected = connected
  return p
}

/** Places `sig` through the real engine with a lost POST response → one UNKNOWN REAL row. */
async function uncertainRow(sig: Signal = signal): Promise<BetRecord> {
  dir ??= mkdtempSync(join(tmpdir(), 'openbot-r01-'))
  storage ??= await open()
  const engine = new ExecutionEngine()
  engine.setMode('REAL')
  const result = await engine.execute(sig, provider(), storage, 'Home v Away', 'Resultado')
  expect(result).toMatchObject({ success: false, status: 'UNKNOWN' })
  const row = (await storage.getBets()).find((b) => b.strategyId === sig.strategyId)!
  expect(row).toMatchObject({ status: 'UNKNOWN', mode: 'REAL' })
  expect(magicRequestUuid(row.clientReference)).toBe(t.posts[t.posts.length - 1])
  t.lookups = []
  return row
}

async function reconcile(p: MagicMarketsProvider = provider()) {
  const engine = new ExecutionEngine()
  engine.setMode('REAL')
  return engine.reconcileRealOrders(storage!, p)
}

async function rowOf(id: string): Promise<BetRecord> {
  return (await storage!.getBets()).find((b) => b.id === id)!
}

describe('RC-R01 — helpers of the tracked-order recovery (pure)', () => {
  it('status: fill → ACCEPTED (full_void → VOIDED, filled partial_void keeps ACCEPTED); no fill → UNMATCHED/LAPSED/CANCELLED/VOIDED/REJECTED; unknown → undefined', () => {
    const noFill = { price: null, stake: null, bets: [] }
    expect(magicRecoveryStatus(trackedOrder())).toBe('ACCEPTED')
    expect(magicRecoveryStatus(trackedOrder({ status: 'reconciled' }))).toBe('ACCEPTED')
    expect(magicRecoveryStatus(trackedOrder({ status: 'partial_void' }))).toBe('ACCEPTED')
    expect(magicRecoveryStatus(trackedOrder({ status: 'full_void' }))).toBe('VOIDED')
    expect(magicRecoveryStatus(trackedOrder({ status: 'open', closed: false, close_reason: null, price: null, stake: null, bets: [{ event_id: 'mev1', got_stake: ['USDT', 4] }] }))).toBe('ACCEPTED')
    expect(magicRecoveryStatus(trackedOrder({ ...noFill, status: 'open', closed: false, close_reason: null }))).toBe('UNMATCHED')
    expect(magicRecoveryStatus(trackedOrder({ ...noFill, status: 'pending', closed: false, close_reason: null }))).toBe('UNMATCHED')
    expect(magicRecoveryStatus(trackedOrder({ ...noFill, status: 'failed', close_reason: 'timed_out' }))).toBe('LAPSED')
    expect(magicRecoveryStatus(trackedOrder({ ...noFill, status: 'open', closed: true, close_reason: 'user_cancelled' }))).toBe('CANCELLED')
    // Same precedence as the existing mapper used by the settlement refresh: `failed` wins over a close reason.
    expect(magicRecoveryStatus(trackedOrder({ ...noFill, status: 'failed', close_reason: 'user_cancelled' }))).toBe('REJECTED')
    expect(magicRecoveryStatus(trackedOrder({ ...noFill, status: 'full_void', close_reason: null }))).toBe('VOIDED')
    expect(magicRecoveryStatus(trackedOrder({ ...noFill, status: 'failed', close_reason: null }))).toBe('REJECTED')
    // A fill always wins over `failed` (review o-2): the matched part is a real exposure, never REJECTED.
    const filledBets = { price: null, stake: null, bets: [{ event_id: 'mev1', got_stake: ['USDT', 4] as [string, number], got_price: 2.1 }] }
    expect(magicRecoveryStatus(trackedOrder({ ...filledBets, status: 'failed', close_reason: null }))).toBe('ACCEPTED')
    expect(magicRecoveryStatus(trackedOrder({ ...filledBets, status: 'failed', close_reason: 'timed_out' }))).toBe('ACCEPTED')
    expect(magicRecoveryStatus(trackedOrder({ status: 'failed', close_reason: null }))).toBe('ACCEPTED')
    // Voided in part, without the matched amount: a part may still stand. Voided in full: nothing does.
    for (const silent of [{}, { bets: undefined }, { bets: [{ event_id: 'mev1', status: { code: 'done' } }] }, { stake: ['USDT', 0] as [string, number] }, { close_reason: 'timed_out' }]) {
      expect(magicRecoveryStatus(trackedOrder({ ...noFill, close_reason: null, status: 'partial_void', ...silent }))).toBeUndefined()
      expect(magicRecoveryStatus(trackedOrder({ ...noFill, status: 'full_void', ...silent, close_reason: null }))).toBe('VOIDED')
    }
    expect(magicRecoveryStatus(trackedOrder({ ...noFill, status: 'partial_void', stake: ['USDT', 5] }))).toBe('ACCEPTED')
    // Closed, but the answer does not say how much was matched: still uncertain.
    const closings = [{ status: 'failed', close_reason: null }, { status: 'closed', close_reason: 'user' }, { status: 'failed', close_reason: 'timed_out' }]
    for (const closed of closings) {
      for (const silent of [{ bets: undefined }, { bets: [{ event_id: 'mev1', status: { code: 'done' } }] }, { bets: [{ event_id: 'mev1', got_stake: null }] }, { stake: ['EUR', 0] as [string, number] }]) {
        expect(magicRecoveryStatus(trackedOrder({ ...noFill, ...closed, ...silent }))).toBeUndefined()
      }
      for (const zero of [{ stake: ['USDT', 0] as [string, number], bets: undefined }, { bets: [{ event_id: 'mev1', got_stake: ['USDT', 0] as [string, number] }] }]) {
        expect(magicRecoveryStatus(trackedOrder({ ...noFill, ...closed, ...zero }))).toMatch(/^(REJECTED|CANCELLED|LAPSED)$/)
      }
    }
    expect(magicRecoveryStatus(trackedOrder({ ...noFill, status: 'mystery', closed: false, close_reason: null }))).toBeUndefined()
    expect(magicRecoveryStatus(trackedOrder({ ...noFill, status: '', close_reason: null }))).toBeUndefined()
  })

  it('identity: marketId sport|event|betType, side from the bet type direction, single event id, USDT only', () => {
    expect(magicIdentityFromRecord({ marketId: 'fb|mev1|for,ah,h,-0.5' })).toEqual({ sport: 'fb', magicEventId: 'mev1', betType: 'for,ah,h,-0.5' })
    expect(magicIdentityFromRecord({ marketId: 'fb|mev1' })).toBeNull()
    expect(magicIdentityFromRecord({ marketId: '|mev1|for,ml,h' })).toBeNull()
    expect(magicSideFromBetType('for,ml,h')).toBe('BACK')
    expect(magicSideFromBetType('against,ml,h')).toBe('LAY')
    expect(magicSideFromBetType('ml,h')).toBeUndefined()
    expect(magicOrderEventId(trackedOrder())).toBe('mev1')
    expect(magicOrderEventId(trackedOrder({ event_info: null }))).toBe('mev1')
    expect(magicOrderEventId(trackedOrder({ event_info: { event_id: 'mev1' }, bets: [{ event_id: 'other' }] }))).toBeUndefined()
    expect(magicOrderEventId(trackedOrder({ event_info: null, bets: [] }))).toBeUndefined()
    expect(magicUsdtAmount(['USDT', 10])).toBe(10)
    expect(magicUsdtAmount(['EUR', 10])).toBeUndefined()
    expect(magicUsdtAmount(null)).toBeUndefined()
    expect(magicMatchedStake(trackedOrder({ stake: null, bets: [{ got_stake: ['USDT', 3] }, { got_stake: ['USDT', 4.5] }] }))).toBe(7.5)
  })

  it('match: every identity field from the provider order; local event id only through the persisted provider event id', () => {
    const bet = { clientReference: 'ref', eventId: 'local-ev-1', marketId: 'fb|mev1|for,ml,h' }
    expect(magicRecoveryMatch(trackedOrder(), bet, MAGIC_RECONCILIATION_ACCOUNT_KEY)).toEqual({
      clientReference: 'ref', externalBetId: '7001', bookmaker: 'magicmarkets', accountKey: MAGIC_RECONCILIATION_ACCOUNT_KEY,
      status: 'ACCEPTED', eventId: 'local-ev-1', marketId: 'fb|mev1|for,ml,h', selectionId: 'for,ml,h', side: 'BACK',
      requestedStake: 10, matchedStake: 10, remainingStake: 0, matchedOdds: 2.1
    })
    // Another provider event: no local event id → the service reports a mismatch.
    expect(magicRecoveryMatch(trackedOrder({ event_info: { event_id: 'mev2' }, bets: [] }), bet, 'acct')?.eventId).toBeUndefined()
    for (const bad of [
      trackedOrder({ order_id: undefined }), trackedOrder({ order_id: 0 }), trackedOrder({ order_type: 'parlay' }),
      trackedOrder({ order_type: 'cashout' }), trackedOrder({ sport: '' }), trackedOrder({ bet_type: 'ml,h' }),
      trackedOrder({ status: 'mystery', price: null, stake: null, bets: [], close_reason: null, closed: false }),
      trackedOrder({ event_info: { event_id: 'mev1' }, bets: [{ event_id: 'mev9' }] })
    ]) {
      expect(magicRecoveryMatch(bad, bet, 'acct')).toBeUndefined()
    }
    expect(magicRecoveryMatch(trackedOrder(), { ...bet, marketId: 'fb|mev1' }, 'acct')).toBeUndefined()
    expect(magicRecoveryMatch(trackedOrder(), bet, ' ')).toBeUndefined()
  })
})

describe('RC-R01 — MagicMarketsProvider as a REAL read-only OrderReferenceLookup', () => {
  it('declares REAL lookup for magicmarkets; account of the configured key only while connected (never the key itself)', () => {
    expect(provider().bookmaker).toBe('magicmarkets')
    expect(provider().referenceLookupMode).toBe('REAL')
    expect(provider().accountKey).toBe(MAGIC_RECONCILIATION_ACCOUNT_KEY)
    expect(provider(false).accountKey).toBe('')
    expect(MAGIC_RECONCILIATION_ACCOUNT_KEY).not.toContain('SECRET')
  })

  it('T-R01-05: legacy/invalid reference, missing or different row, incomplete row identity, disconnected → no request, undefined', async () => {
    const bet = { clientReference: '0b6d7b0e-6a4f-4b0b-9a43-1f6f2d1d3c11', eventId: 'local-ev-1', marketId: 'fb|mev1|for,ml,h' } as BetRecord
    const p = provider()
    await expect(p.findOrdersByClientReference('legacy-ref-123', { ...bet, clientReference: 'legacy-ref-123' })).resolves.toBeUndefined()
    await expect(p.findOrdersByClientReference(bet.clientReference!)).resolves.toBeUndefined()
    await expect(p.findOrdersByClientReference(bet.clientReference!, { ...bet, clientReference: 'f'.repeat(32) })).resolves.toBeUndefined()
    await expect(p.findOrdersByClientReference(bet.clientReference!, { ...bet, marketId: 'fb|mev1' })).resolves.toBeUndefined()
    await expect(provider(false).findOrdersByClientReference(bet.clientReference!, bet)).resolves.toBeUndefined()
    expect(t.lookups).toEqual([])
  })

  it('one GET per call: found → [match]; 404 → null; any other failure or an unattributable order → undefined', async () => {
    const bet = { clientReference: '0B6D7B0E-6A4F-4B0B-9A43-1F6F2D1D3C11', eventId: 'local-ev-1', marketId: 'fb|mev1|for,ml,h' } as BetRecord
    const p = provider()
    t.tracked = async () => ({ kind: 'found', order: trackedOrder() })
    await expect(p.findOrdersByClientReference(bet.clientReference!, bet)).resolves.toMatchObject([{ externalBetId: '7001', status: 'ACCEPTED', clientReference: bet.clientReference }])
    t.tracked = async () => ({ kind: 'not-found' })
    await expect(p.findOrdersByClientReference(bet.clientReference!, bet)).resolves.toBeNull()
    t.tracked = async () => ({ kind: 'error', status: 503 })
    await expect(p.findOrdersByClientReference(bet.clientReference!, bet)).resolves.toBeUndefined()
    t.tracked = async () => ({ kind: 'found', order: trackedOrder({ order_type: 'parlay' }) })
    await expect(p.findOrdersByClientReference(bet.clientReference!, bet)).resolves.toBeUndefined()
    // The request_uuid queried is the normalized persisted reference.
    expect(t.lookups).toEqual(Array(4).fill('0b6d7b0e-6a4f-4b0b-9a43-1f6f2d1d3c11'))
    expect(t.posts).toEqual([])
    expect(t.otherRequests).toEqual([])
  })
})

describe('RC-R01 — T-R01-01: UNKNOWN row + tracked 200 → mapped state, betId = order_id, 0 POST', () => {
  const cases: Array<[string, Partial<MagicOrder>, BetRecord['status']]> = [
    ['done (filled)', {}, 'ACCEPTED'],
    ['reconciled (settled upstream: P/L left to the settlement refresh)', { status: 'reconciled' }, 'ACCEPTED'],
    ['open without fill', { status: 'open', closed: false, close_reason: null, price: null, stake: null, bets: [] }, 'UNMATCHED'],
    ['open with partial fill', { status: 'open', closed: false, close_reason: null, price: null, stake: null, bets: [{ event_id: 'mev1', got_stake: ['USDT', 4] }] }, 'ACCEPTED'],
    ['timed out without fill', { status: 'failed', close_reason: 'timed_out', price: null, stake: null, bets: [] }, 'LAPSED'],
    ['closed by the user without fill', { status: 'open', closed: true, close_reason: 'user_cancelled', price: null, stake: null, bets: [] }, 'CANCELLED'],
    ['failed without fill (provider order record)', { status: 'failed', close_reason: null, price: null, stake: null, bets: [] }, 'REJECTED'],
    ['failed with a matched bet (fill wins: real exposure, never REJECTED)', { status: 'failed', close_reason: null, price: null, stake: null, bets: [{ event_id: 'mev1', got_stake: ['USDT', 4], got_price: 2.1 }] }, 'ACCEPTED']
  ]
  it.each(cases)('%s → %s', async (_label, overrides, expected) => {
    const row = await uncertainRow()
    t.tracked = async () => ({ kind: 'found', order: trackedOrder(overrides) })
    const report = await reconcile()
    expect(report).toMatchObject({ scanned: 1, reconciled: 1, unresolved: 0 })
    expect(await rowOf(row.id)).toMatchObject({ status: expected, externalBetId: '7001' })
    expect(t.lookups).toEqual([magicRequestUuid(row.clientReference)])
    expect(t.posts).toHaveLength(1)
    expect(t.otherRequests).toEqual([])
  })

  it('the recovered row is marked read-only (recovered_at): no automatic mutative operation afterwards', async () => {
    const row = await uncertainRow()
    t.tracked = async () => ({ kind: 'found', order: trackedOrder({ status: 'open', closed: false, close_reason: null, price: null, stake: null, bets: [] }) })
    await reconcile()
    expect(storage!.getAutoMutationGuard(row.id)).toEqual({ exists: true, recovered: true, uncertain: false })
  })
})

describe('RC-R01 — T-R01-02: tracked 404 / 400 / 401 / 403 / 429 / 5xx / network → UNKNOWN unchanged, never REJECTED', () => {
  const cases: Array<[string, () => Promise<Tracked>, string]> = [
    ['404 not_found', async () => ({ kind: 'not-found' }), 'not-found'],
    ['400 invalid uuid', async () => ({ kind: 'error', status: 400 }), 'error'],
    ['401', async () => ({ kind: 'error', status: 401 }), 'error'],
    ['403', async () => ({ kind: 'error', status: 403 }), 'error'],
    ['429', async () => ({ kind: 'error', status: 429 }), 'error'],
    ['500', async () => ({ kind: 'error', status: 500 }), 'error'],
    ['network (status 0)', async () => ({ kind: 'error', status: 0 }), 'error'],
    ['thrown lookup', async () => { throw new Error('socket hang up') }, 'error']
  ]
  it.each(cases)('%s', async (_label, tracked, outcome) => {
    const row = await uncertainRow()
    t.tracked = tracked
    const report = await reconcile()
    expect(report.outcomes).toEqual([{ betId: row.id, outcome }])
    const after = await rowOf(row.id)
    expect(after.status).toBe('UNKNOWN')
    expect(after.externalBetId ?? '').toBe('')
    expect(t.posts).toHaveLength(1)
    expect(t.otherRequests).toEqual([])
  })

  it('a lookup slower than the service timeout → timeout, UNKNOWN unchanged', async () => {
    const row = await uncertainRow()
    t.tracked = () => new Promise(() => undefined)
    const engine = new ExecutionEngine()
    engine.setMode('REAL')
    const report = await storage!.withOrderExecutionLock(() =>
      new OrderReconciliationService().reconcile(storage!, provider(), 'REAL', MAGIC_RECONCILIATION_ACCOUNT_KEY, { timeoutMs: 20 })
    )
    expect(report.outcomes).toEqual([{ betId: row.id, outcome: 'timeout' }])
    expect((await rowOf(row.id)).status).toBe('UNKNOWN')
  })

  it.each([
    ['another bet type', { bet_type: 'for,ml,a' }],
    ['the opposite side', { bet_type: 'against,ml,h' }],
    ['another provider event', { event_info: { event_id: 'mev2' }, bets: [{ event_id: 'mev2', got_stake: ['USDT', 10] }] }],
    ['another sport', { sport: 'bk' }],
    ['another requested stake', { want_stake: ['USDT', 25] }],
    ['a stake in another currency', { want_stake: ['EUR', 10] }],
    ['no requested stake', { want_stake: undefined }]
  ] as Array<[string, Partial<MagicOrder>]>)('an order with %s is a mismatch: UNKNOWN unchanged', async (_label, overrides) => {
    const row = await uncertainRow()
    t.tracked = async () => ({ kind: 'found', order: trackedOrder(overrides) })
    const report = await reconcile()
    expect(report.outcomes).toEqual([{ betId: row.id, outcome: 'mismatch' }])
    expect((await rowOf(row.id)).status).toBe('UNKNOWN')
  })

  it.each([
    ['a parlay order', { order_type: 'parlay' }],
    ['an unrecognized status', { status: 'mystery', price: null, stake: null, bets: [], close_reason: null, closed: false }],
    ['contradicting event ids', { bets: [{ event_id: 'mev9', got_stake: ['USDT', 10] }] }]
  ] as Array<[string, Partial<MagicOrder>]>)('%s cannot be attributed: UNKNOWN unchanged', async (_label, overrides) => {
    const row = await uncertainRow()
    t.tracked = async () => ({ kind: 'found', order: trackedOrder(overrides) })
    const report = await reconcile()
    expect(report.outcomes).toEqual([{ betId: row.id, outcome: 'error' }])
    expect((await rowOf(row.id)).status).toBe('UNKNOWN')
  })
})

describe('RC-R01 — T-R01-03: crash after the uncertain POST, restart → read-only recovery, 0 resends, 0 duplicates', () => {
  it('UNKNOWN persisted; storage reopened; reconciliation adopts the order; the same signal is never sent again', async () => {
    const row = await uncertainRow()
    // Crash: storage closed without any further step; restart opens the same SQLite file.
    await storage!.close()
    storage = await open()
    expect((await rowOf(row.id)).status).toBe('UNKNOWN')

    t.tracked = async () => ({ kind: 'found', order: trackedOrder() })
    const report = await reconcile()
    expect(report).toMatchObject({ scanned: 1, reconciled: 1 })
    expect(await rowOf(row.id)).toMatchObject({ status: 'ACCEPTED', externalBetId: '7001', clientReference: row.clientReference })

    // A second reconciliation finds nothing left to do (idempotent).
    expect(await reconcile()).toMatchObject({ scanned: 0, reconciled: 0 })

    const restarted = new ExecutionEngine()
    restarted.setMode('REAL')
    const again = await restarted.execute(signal, provider(), storage!, 'Home v Away', 'Resultado')
    expect(again.success).toBe(false)
    expect(t.posts).toHaveLength(1)
    expect((await storage!.getBets()).filter((b) => b.strategyId === signal.strategyId)).toHaveLength(1)
  })
})

describe('RC-R01 — T-R01-06: concurrency and secrets', () => {
  it('reconciliation running while the same strategy signals again → no send while the row is UNKNOWN; logs without the API key', async () => {
    const row = await uncertainRow()
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => { release = resolve })
    t.tracked = async () => {
      await gate
      return { kind: 'not-found' }
    }
    const engine = new ExecutionEngine()
    engine.setMode('REAL')
    const recovering = engine.reconcileRealOrders(storage!, provider())
    const signalling = engine.execute(signal, provider(), storage!, 'Home v Away', 'Resultado')
    await new Promise((resolve) => setTimeout(resolve, 20))
    release()
    const [report, second] = await Promise.all([recovering, signalling])
    expect(report.outcomes).toEqual([{ betId: row.id, outcome: 'not-found' }])
    expect(second.success).toBe(false)
    expect(t.posts).toHaveLength(1)
    expect((await storage!.getBets()).filter((b) => b.strategyId === signal.strategyId)).toHaveLength(1)
    expect((await rowOf(row.id)).status).toBe('UNKNOWN')

    t.tracked = async () => ({ kind: 'found', order: trackedOrder({ order_type: 'cashout' }) })
    await reconcile()
    t.tracked = async () => ({ kind: 'found', order: trackedOrder() })
    await reconcile()
    const logged = JSON.stringify([log.info.mock.calls, log.warning.mock.calls, log.debug.mock.calls, log.error.mock.calls])
    expect(logged).not.toContain('mk-SYNTHETIC-SECRET-KEY')
    expect(logged).toContain('lida por request_uuid')
  })

  it('SIM rows are never looked up by the REAL Magic lookup', async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-r01-'))
    storage = await open()
    const report = await new OrderReconciliationService().reconcile(storage, provider(), 'SIMULATION', MAGIC_RECONCILIATION_ACCOUNT_KEY)
    expect(report.scanned).toBe(0)
    expect(t.lookups).toEqual([])
  })

  it('the placement path is unchanged: the uncertain POST still makes exactly MAGIC_LOOKUP_ATTEMPTS tracked lookups', async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-r01-'))
    storage = await open()
    const engine = new ExecutionEngine()
    engine.setMode('REAL')
    await engine.execute(signal, provider(), storage, 'Home v Away', 'Resultado')
    expect(t.lookups).toHaveLength(MAGIC_LOOKUP_ATTEMPTS)
    expect(t.posts).toHaveLength(1)
  })
})
