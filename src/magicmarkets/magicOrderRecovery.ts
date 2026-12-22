import type { BetRecord, BetSide } from '@bolt-types/index'
import type { ProviderOrderMatch } from '@execution/OrderReconciliationService'
import { parseUsdt } from './MagicApi'
import { magicOrderHasFill, mapMagicOrderStatus, matchedPriceFromOrder } from './magicOrderStatus'
import type { MagicOrder, MagicStakeTuple } from './types'

/**
 * RC-R01 (FU-H03-A, DT-009): restart-time recovery of a Magic Markets row left UNKNOWN after an
 * uncertain POST /v2/orders/. The only source is the official read-only
 * GET /v2/orders/tracked/{request_uuid}/ (magicmarkets.com/llms-full.txt), scoped to the
 * authenticated API key. These helpers are pure: they never place, close or resend an order.
 */

/**
 * The official API exposes no account identifier: every endpoint, tracked lookup included, is
 * scoped to the API key in use. The reconciliation account is therefore "the account of the
 * configured key". The value is a fixed label, never derived from the key (no secret material).
 */
export const MAGIC_RECONCILIATION_ACCOUNT_KEY = 'magicmarkets:configured-api-key'

/** Order types this application places through the API (docs: `normal`, `lay`). */
const OWN_ORDER_TYPES: ReadonlySet<string> = new Set(['normal', 'lay'])

/** Statuses after which nothing of an order is in the book any more. */
const CLOSED_STATUSES: ReadonlySet<string> = new Set(['done', 'reconciled', 'failed', 'partial_void', 'full_void'])

export interface MagicRecordIdentity {
  sport: string
  magicEventId: string
  betType: string
}

/** The Magic identity persisted in a bet row: marketId `sport|magicEventId|betType` (as placeBet). */
export function magicIdentityFromRecord(bet: Pick<BetRecord, 'marketId'>): MagicRecordIdentity | null {
  const parts = (bet.marketId ?? '').split('|')
  if (parts.length < 3) return null
  const sport = parts[0]?.trim() ?? ''
  const magicEventId = parts[1]?.trim() ?? ''
  const betType = parts.slice(2).join('|').trim()
  if (!sport || !magicEventId || !betType) return null
  return { sport, magicEventId, betType }
}

/** Side from the bet type direction (MagicBetType: LAY → `against,`, BACK → `for,`). */
export function magicSideFromBetType(betType: string | undefined): BetSide | undefined {
  if (typeof betType !== 'string') return undefined
  if (betType.startsWith('for,')) return 'BACK'
  if (betType.startsWith('against,')) return 'LAY'
  return undefined
}

/** A USDT stake tuple (docs: StakeTuple `["USDT", amount]`); any other currency is not comparable. */
export function magicUsdtAmount(value: MagicStakeTuple | null | undefined): number | undefined {
  if (value === null || value === undefined) return undefined
  if (Array.isArray(value)) {
    if (value.length < 2 || String(value[0]).toUpperCase() !== 'USDT') return undefined
  }
  const amount = parseUsdt(value)
  return amount !== null && Number.isFinite(amount) && amount >= 0 ? amount : undefined
}

/**
 * Provider event id of an order: `event_info.event_id`, or the single event id carried by its bets.
 * Contradicting or missing ids → undefined (the identity cannot be confirmed).
 */
export function magicOrderEventId(order: MagicOrder): string | undefined {
  const ids = new Set<string>()
  const fromInfo = order.event_info?.event_id
  if (typeof fromInfo === 'string' && fromInfo.trim()) ids.add(fromInfo.trim())
  for (const bet of order.bets ?? []) {
    if (typeof bet.event_id === 'string' && bet.event_id.trim()) ids.add(bet.event_id.trim())
  }
  return ids.size === 1 ? [...ids][0] : undefined
}

/**
 * The answer itself says that nothing was matched: a zero aggregate or, without an aggregate, a list of bets that is
 * empty or where every matched stake is zero. A missing list, or a bet without its matched stake, proves nothing.
 */
export function magicExcludesFill(order: MagicOrder): boolean {
  if (order.stake !== null && order.stake !== undefined) return magicUsdtAmount(order.stake) === 0
  return Array.isArray(order.bets) && order.bets.every((bet) => magicUsdtAmount(bet.got_stake) === 0)
}

/**
 * Recovery status of a tracked order, from the order record itself (never from an absence):
 * - any fill (done, reconciled, matched bets, even with status `failed`) → ACCEPTED, except
 *   `full_void` → VOIDED: a fill always wins, so a matched order is never REJECTED. SETTLED is left
 *   to the settlement refresh (GET /v2/orders/{id}/), which books the P/L. `classifyMagicOrder`
 *   gives a filled `partial_void` the same status (FU-R01-D);
 * - no fill: open/pending → UNMATCHED; timed out → LAPSED; user close → CANCELLED; void →
 *   VOIDED; `failed` → REJECTED (the provider's own order record, not an inference);
 * - LAPSED, CANCELLED and REJECTED need an answer that excludes a fill ({@link magicExcludesFill}); otherwise → undefined;
 * - `partial_void` without a readable fill → undefined: a part of the order may still stand;
 * - an unrecognized status → undefined: the row stays UNKNOWN (fail closed).
 */
export function magicRecoveryStatus(order: MagicOrder): ProviderOrderMatch['status'] | undefined {
  const raw = (order.status ?? '').trim().toLowerCase()
  if (!raw) return undefined
  if (magicOrderHasFill(order)) return raw === 'full_void' ? 'VOIDED' : 'ACCEPTED'
  // Voided only in part: the rest may be a position, and the answer does not say how much.
  if (raw === 'partial_void') return undefined
  const mapped = mapMagicOrderStatus(raw, order.close_reason, order.closed)
  switch (mapped) {
    case 'UNMATCHED':
    case 'VOIDED':
      return mapped
    case 'LAPSED':
    case 'CANCELLED':
    case 'REJECTED':
      return magicExcludesFill(order) ? mapped : undefined
    default:
      return undefined
  }
}

/** Matched stake: the order aggregate, else the sum of the bets' matched stakes (USDT). */
export function magicMatchedStake(order: MagicOrder): number | undefined {
  const aggregate = magicUsdtAmount(order.stake)
  if (aggregate !== undefined) return aggregate
  let total = 0
  let any = false
  for (const bet of order.bets ?? []) {
    const got = magicUsdtAmount(bet.got_stake)
    if (got !== undefined) {
      total += got
      any = true
    }
  }
  return any ? Math.round(total * 100) / 100 : undefined
}

/**
 * RC-C02: matched and remaining stake for the row. While the order is open its aggregate `stake` is not proof of
 * a fill (see `magicOrderHasFill`), so only the matched stakes of its bets count, and what is left is not derived.
 * The same for a status that is missing or not recognized. A bet without its matched stake makes the sum incomplete,
 * hence unknown; so does a closed order whose aggregate is less than its bets.
 */
export function magicOrderQuantities(order: MagicOrder): { matchedStake?: number; remainingStake?: number } {
  const status = (order.status ?? '').trim().toLowerCase()
  const complete = (order.bets ?? []).every((bet) => magicUsdtAmount(bet.got_stake) !== undefined)
  const fromBets = complete ? magicMatchedStake({ ...order, stake: null }) : undefined
  if (!order.closed && !CLOSED_STATUSES.has(status)) return { matchedStake: fromBets }
  const aggregate = magicUsdtAmount(order.stake)
  // A void takes stake away from the aggregate, not from the bets.
  if (aggregate !== undefined && fromBets !== undefined && fromBets - aggregate >= 0.01 && !status.endsWith('_void')) return {}
  const matchedStake = aggregate ?? (status.endsWith('_void') ? undefined : fromBets)
  return matchedStake === undefined ? {} : { matchedStake, remainingStake: 0 }
}

/**
 * Builds the reconciliation match of a tracked order for one persisted row. Every identity field
 * comes from the provider order; the row supplies only the local event id, and only when the
 * provider event id equals the one persisted in the row's marketId. OrderReconciliationService
 * then compares marketId, selectionId, side and the requested stake before changing the row.
 * Returns undefined when the order cannot be attributed safely (the row stays UNKNOWN).
 */
export function magicRecoveryMatch(
  order: MagicOrder,
  bet: Pick<BetRecord, 'clientReference' | 'eventId' | 'marketId'>,
  accountKey: string
): ProviderOrderMatch | undefined {
  const reference = bet.clientReference?.trim()
  const identity = magicIdentityFromRecord(bet)
  if (!reference || !identity || !accountKey.trim()) return undefined
  const orderId = order.order_id
  if (typeof orderId !== 'number' || !Number.isSafeInteger(orderId) || orderId <= 0) return undefined
  if (order.order_type !== undefined && !OWN_ORDER_TYPES.has(String(order.order_type).trim().toLowerCase())) return undefined
  const sport = typeof order.sport === 'string' ? order.sport.trim() : ''
  const betType = typeof order.bet_type === 'string' ? order.bet_type.trim() : ''
  const providerEventId = magicOrderEventId(order)
  const side = magicSideFromBetType(betType)
  const status = magicRecoveryStatus(order)
  if (!sport || !betType || !providerEventId || !side || !status) return undefined

  return {
    clientReference: bet.clientReference as string,
    externalBetId: String(orderId),
    bookmaker: 'magicmarkets',
    accountKey,
    status,
    // The local event id is attributed only through the provider event id persisted in the row.
    eventId: providerEventId === identity.magicEventId ? bet.eventId : undefined,
    marketId: `${sport}|${providerEventId}|${betType}`,
    selectionId: betType,
    side,
    requestedStake: magicUsdtAmount(order.want_stake),
    ...magicOrderQuantities(order),
    matchedOdds: matchedPriceFromOrder(order)
  }
}
