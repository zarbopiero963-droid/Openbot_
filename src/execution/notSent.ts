import type { NotSentReason, PlaceBetRequest, PlaceBetResult } from '@bolt-types/index'
import { orderAudit } from './orderAudit'
import { betLiability, exceedsLimit } from './RiskManager'

/** Every NotSentReason, for validation of untyped input. */
export const NOT_SENT_REASONS: ReadonlySet<NotSentReason> = new Set<NotSentReason>([
  'SESSION_UNAVAILABLE',
  'INVALID_STAKE',
  'STAKE_ROUNDS_TO_ZERO',
  'SELECTION_INCOMPLETE',
  'ORDER_NOT_SUPPORTED',
  'MARKET_UNRESOLVED',
  'NO_PRICE_AVAILABLE',
  'INVALID_ODDS',
  'ODDS_OUT_OF_RANGE',
  'QUOTE_REFUSED',
  'CLIENT_REFERENCE_INVALID',
  'ENDPOINT_NOT_EXECUTED',
  'KILL_SWITCH',
  'REAL_DISABLED',
  'RISK_LIMIT',
  'NOT_AUTHORIZED',
  'SCHEMA_CHANGED',
  'PRE_SEND_ERROR'
])

/**
 * RC-B04: last check before an adapter sends an order, on the price and stake it will really send. A
 * live quote or a tick rounding can make a LAY riskier than the one the limits were checked for. When it
 * passes, that price is stored with the order (RC-C02); if it cannot be stored, it throws and nothing is sent.
 */
export async function refuseAboveMaxLiability(request: PlaceBetRequest, odds: number, stake = request.stake): Promise<PlaceBetResult | null> {
  const liability = betLiability(request.side, stake, odds)
  if (request.maxLiability === undefined || !exceedsLimit(liability, request.maxLiability)) {
    await orderAudit.sending(odds)
    return null
  }
  return notSentRejection('RISK_LIMIT', `Ordem não enviada: risco ${liability.toFixed(2)} @ ${odds} acima do máximo disponível ${request.maxLiability.toFixed(2)}`)
}

/** True when the stake cannot be a valid order amount (not finite, zero or negative). */
export function isInvalidStake(stake: number): boolean {
  return typeof stake !== 'number' || !Number.isFinite(stake) || stake <= 0
}

/**
 * Certain rejection for a placement that returned before the provider's order-submission call
 * (RC-G01). Use it ONLY on such code paths, or (ENDPOINT_NOT_EXECUTED, RC-H01) after requests
 * whose non-execution is proven by the protocol itself (JSON-RPC 2.0 -32700/-32600/-32601 on a
 * JSON-RPC request with a received response). Never after any other request that could create an
 * order, never from error-message text, never for network errors. ExecutionEngine stores it as REJECTED,
 * releasing the reservation and exposure; anything without this evidence is stored as UNKNOWN.
 */
export function notSentRejection(reason: NotSentReason, error: string): PlaceBetResult {
  return { success: false, status: 'REJECTED', error, rejectionEvidence: { kind: 'NOT_SENT', reason } }
}
