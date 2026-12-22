import type { BetSide, BetStatus, PersistenceType, PlaceBetRequest } from '@bolt-types/index'
import { snapToBetionalLadder } from './betionalOdds'
import { BETIONAL_MIN_STAKE_USD } from './betionalMarketCatalog'

export interface BetionalOffer {
  runnerId: string
  eventId: string
  marketId: string
  side: 'back' | 'lay'
  odds: number
  stake: number
  keepInPlay: boolean
}

export interface BetionalOrderBody {
  oddsType: 'DECIMAL'
  exchangeType: 'back-lay'
  offers: BetionalOffer[]
}

export function parseBetionalMarketRef(marketId: string): { eventId: string; marketId: string } | null {
  const [eventId, rawMarketId] = marketId.split('|')
  if (!eventId || !rawMarketId) return null
  return { eventId, marketId: rawMarketId }
}

export function buildBetionalOrderBody(input: {
  runnerId: string
  eventId: string
  marketId: string
  side: BetSide
  odds: number
  stake: number
  keepInPlay: boolean
}): BetionalOrderBody {
  return {
    oddsType: 'DECIMAL',
    exchangeType: 'back-lay',
    offers: [
      {
        runnerId: input.runnerId,
        eventId: input.eventId,
        marketId: input.marketId,
        side: input.side === 'LAY' ? 'lay' : 'back',
        odds: snapToBetionalLadder(input.odds),
        stake: Math.round(input.stake * 100) / 100,
        keepInPlay: input.keepInPlay
      }
    ]
  }
}

export function betionalStakeError(stake: number): string | null {
  if (!Number.isFinite(stake) || stake < BETIONAL_MIN_STAKE_USD) {
    return `Stake mínima da Betional é US$ ${BETIONAL_MIN_STAKE_USD.toFixed(2)}`
  }
  return null
}

export function keepInPlayFromPersistence(persistence?: PersistenceType): boolean {
  return persistence === 'PERSIST'
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function asId(value: unknown): string | undefined {
  if (typeof value === 'string' && value.length > 0) return value
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return undefined
}

export interface BetionalOrderState {
  id?: string
  status: 'failed' | 'cancelled' | 'matched' | 'partial' | 'sending' | 'open'
  matchedRatio: number
  stake: number
  stakeMatched: number
  /** As given by Betional: undefined when it did not say it (`stakeMatched` is then zero). */
  matchedStake?: number
  odds?: number
  delaySeconds: number | null
  rawStatus: string
}

export function readBetionalOffers(payload: unknown): Record<string, unknown>[] {
  const root = asRecord(payload)
  const offers = root?.offers
  if (Array.isArray(offers)) {
    return offers.map(asRecord).filter((item): item is Record<string, unknown> => item !== null)
  }
  if (Array.isArray(payload)) {
    return payload.map(asRecord).filter((item): item is Record<string, unknown> => item !== null)
  }
  if (root && (root.id || root.status)) return [root]
  const nested = asRecord(root?.order) ?? asRecord(root?.offer)
  return nested ? [nested] : []
}

/** Page size of the read-only order listing used to resolve an uncertain placement (RC-H02). */
export const BETIONAL_ORDER_LIST_LIMIT = 30
export const BETIONAL_ORDER_LIST_PATH = `/api/orders?limit=${BETIONAL_ORDER_LIST_LIMIT}`

/**
 * Strict reading of an order listing: only a top-level array or `{ offers: [...] }` is accepted.
 * Any other shape is "listing not understood" (null), never "no orders".
 */
export function readBetionalOrderList(payload: unknown): Record<string, unknown>[] | null {
  const list = Array.isArray(payload) ? payload : asRecord(payload)?.offers
  if (!Array.isArray(list)) return null
  const rows = list.map(asRecord)
  return rows.every((row): row is Record<string, unknown> => row !== null) ? rows : null
}

/**
 * Orders that existed before a placement. `complete` is true only when the listing was understood,
 * was shorter than its page size and every row carried an id: only then does "id not in the
 * snapshot" prove that an order was created after the snapshot.
 */
export interface BetionalOrderSnapshot {
  ids: ReadonlySet<string>
  complete: boolean
}

export function betionalOrderSnapshot(payload: unknown): BetionalOrderSnapshot {
  const rows = readBetionalOrderList(payload)
  if (!rows) return { ids: new Set(), complete: false }
  const ids = rows.map((row) => asId(row.id))
  return {
    ids: new Set(ids.filter((id): id is string => id !== undefined)),
    complete: rows.length < BETIONAL_ORDER_LIST_LIMIT && ids.every((id) => id !== undefined)
  }
}

function firstText(row: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = asId(row[key])
    if (value !== undefined) return value
  }
  return undefined
}

/**
 * Strict identity between a listed order and the offer that was sent: event, market, runner and
 * side must be present and equal; stake and odds equal to the sent (rounded / ladder) values.
 * Missing fields never match (unlike the permissive upstream I-03 matcher).
 */
export function matchesBetionalOffer(row: Record<string, unknown>, sent: BetionalOffer): boolean {
  const stake = asNumber(row.stake)
  const odds = asNumber(row.odds)
  const side = typeof row.side === 'string' ? row.side.trim().toLowerCase() : ''
  return (
    firstText(row, ['eventId', 'event_id']) === sent.eventId &&
    firstText(row, ['marketId', 'market_id']) === sent.marketId &&
    firstText(row, ['runnerId', 'runner_id']) === sent.runnerId &&
    side === sent.side &&
    stake !== null && Math.abs(stake - sent.stake) < 0.005 &&
    odds !== null && Math.abs(odds - sent.odds) < 1e-9
  )
}

/** Identity of an order as Betional lists it; null when any part is missing. */
export function describeBetionalOffer(
  row: Record<string, unknown>
): { id: string; eventId: string; marketId: string; runnerId: string; side: BetSide; stake: number } | null {
  const id = asId(row.id)
  const eventId = firstText(row, ['eventId', 'event_id'])
  const marketId = firstText(row, ['marketId', 'market_id'])
  const runnerId = firstText(row, ['runnerId', 'runner_id'])
  const side = typeof row.side === 'string' ? row.side.trim().toUpperCase() : ''
  const stake = asNumber(row.stake)
  if (!id || !eventId || !marketId || !runnerId || (side !== 'BACK' && side !== 'LAY') || stake === null) return null
  return { id, eventId, marketId, runnerId, side, stake }
}

export type BetionalOrderLookup =
  | { kind: 'found'; offer: Record<string, unknown> }
  | { kind: 'none' }
  | { kind: 'ambiguous' }

/**
 * Locates the order created by an uncertain placement in a read-only listing. Found only when
 * exactly one listed order matches strictly, has an id and is absent from a complete pre-send
 * snapshot. Several candidates, or a match that cannot be proven new, are ambiguous.
 */
export function findNewBetionalOrder(
  rows: Record<string, unknown>[],
  sent: BetionalOffer,
  snapshot: BetionalOrderSnapshot
): BetionalOrderLookup {
  const matches = rows.filter((row) => matchesBetionalOffer(row, sent))
  if (matches.length === 0) return { kind: 'none' }
  if (!snapshot.complete) return { kind: 'ambiguous' }
  if (matches.some((row) => asId(row.id) === undefined)) return { kind: 'ambiguous' }
  const fresh = matches.filter((row) => !snapshot.ids.has(asId(row.id) as string))
  if (fresh.length === 0) return { kind: 'none' }
  if (fresh.length === 1) return { kind: 'found', offer: fresh[0] }
  return { kind: 'ambiguous' }
}

/** undefined when Betional did not say it (`classifyBetionalOrder` completes it with zero). */
export function betionalMatchedStake(offer: Record<string, unknown>): number | undefined {
  return asNumber(offer.stakeMatched ?? offer['stake-matched']) ?? undefined
}

export function classifyBetionalOrder(offer: Record<string, unknown>): BetionalOrderState {
  const stake = asNumber(offer.stake) ?? 0
  const stakeMatched = betionalMatchedStake(offer) ?? 0
  const matchedRatio = stake > 0 ? Math.min(1, Math.max(0, stakeMatched / stake)) : 0
  const rawStatus = typeof offer.status === 'string' ? offer.status : ''
  const status = rawStatus.toLowerCase()
  const delay = asNumber(offer.delay)
  let classified: BetionalOrderState['status']
  if (status === 'failed' || status === 'flushed') classified = 'failed'
  else if (status === 'cancelled') classified = 'cancelled'
  else if (status === 'matched' || matchedRatio >= 1) classified = 'matched'
  else if (matchedRatio > 0) classified = 'partial'
  else if (status === 'pending' || status === 'delayed' || status === 'review' || status.length === 0) {
    classified = 'sending'
  } else classified = 'open'

  return {
    id: asId(offer.id),
    status: classified,
    matchedRatio,
    stake,
    stakeMatched,
    matchedStake: betionalMatchedStake(offer),
    odds: asNumber(offer.odds) ?? undefined,
    delaySeconds: delay,
    rawStatus
  }
}

/** RC-C02: quantities for the row. What is left of an open order is the rest of its stake, when both are given. */
export function betionalQuantities(state: BetionalOrderState): { matchedStake?: number; remainingStake?: number } {
  const { matchedStake, stake, status } = state
  if (matchedStake === undefined) return {}
  // "Matched" for less than the stake contradicts itself.
  if (status === 'matched' && stake - matchedStake >= 0.01) return {}
  if (status === 'cancelled' || status === 'failed' || status === 'matched') return { matchedStake, remainingStake: 0 }
  return { matchedStake, remainingStake: stake > 0 ? Math.max(0, Math.round((stake - matchedStake) * 100) / 100) : undefined }
}

export function betStatusFromBetional(state: BetionalOrderState): BetStatus {
  switch (state.status) {
    case 'failed':
      // Refused and matched contradict each other.
      return state.stakeMatched > 0 ? 'UNKNOWN' : 'REJECTED'
    case 'cancelled':
      // Only the rest was cancelled: the matched part is a position.
      return state.stakeMatched > 0 ? 'ACCEPTED' : 'CANCELLED'
    case 'matched':
      return 'ACCEPTED'
    case 'partial':
      return state.matchedRatio > 0 ? 'ACCEPTED' : 'UNMATCHED'
    case 'sending':
    case 'open':
      return 'UNMATCHED'
    default:
      return 'UNKNOWN'
  }
}

export function orderFromPlaceRequest(
  request: PlaceBetRequest
): { eventId: string; marketId: string; runnerId: string } | null {
  const ref = parseBetionalMarketRef(request.marketId)
  if (!ref || !request.selectionId) return null
  return { eventId: ref.eventId, marketId: ref.marketId, runnerId: request.selectionId }
}
