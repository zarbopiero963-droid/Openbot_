import type { BetSide, PlaceBetResult, BetStatus } from '@bolt-types/index'

export interface OrderIdentity { strategyId: string; eventId: string; marketId: string; selectionId: string; side: BetSide }

export function buildOrderIdempotencyKey(identity: OrderIdentity): string {
  return JSON.stringify([identity.strategyId, identity.eventId, identity.marketId, identity.selectionId, identity.side])
}

export function persistedOrderStatus(result: PlaceBetResult): BetStatus {
  if (result.status === 'PENDING' || result.status === 'UNKNOWN') return result.status
  if (result.status === 'UNMATCHED' || result.status === 'LAPSED' || result.status === 'CANCELLED' || result.status === 'VOIDED') return result.status
  return result.success ? 'ACCEPTED' : 'REJECTED'
}
