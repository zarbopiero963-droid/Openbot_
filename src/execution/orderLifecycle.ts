import type { BetSide, PlaceBetResult, BetStatus } from '@bolt-types/index'

export interface OrderIdentity { strategyId: string; eventId: string; marketId: string; selectionId: string; side: BetSide }

export function buildOrderIdempotencyKey(identity: OrderIdentity): string {
  return JSON.stringify([identity.strategyId, identity.eventId, identity.marketId, identity.selectionId, identity.side])
}

/** Legacy key used before selection and side were part of the idempotency identity.
 * It is intentionally broader: any matching legacy row must block a new send,
 * because the old key cannot distinguish selections or BACK/LAY safely.
 */
export function buildLegacyOrderIdempotencyKey(identity: Pick<OrderIdentity, 'strategyId' | 'eventId' | 'marketId'>): string {
  return [identity.strategyId, identity.eventId, identity.marketId].join(':')
}

export function persistedOrderStatus(result: PlaceBetResult): BetStatus {
  if (result.status === 'PENDING' || result.status === 'UNKNOWN') return result.status
  if (result.status === 'UNMATCHED' || result.status === 'LAPSED' || result.status === 'CANCELLED' || result.status === 'VOIDED') return result.status
  return result.success ? 'ACCEPTED' : 'REJECTED'
}
