import type { NotSentReason, PlaceBetResult } from '@bolt-types/index'

/** Every NotSentReason, for validation of untyped input. */
export const NOT_SENT_REASONS: ReadonlySet<NotSentReason> = new Set<NotSentReason>([
  'SESSION_UNAVAILABLE',
  'INVALID_STAKE',
  'STAKE_ROUNDS_TO_ZERO',
  'SELECTION_INCOMPLETE',
  'MARKET_UNRESOLVED',
  'NO_PRICE_AVAILABLE',
  'INVALID_ODDS',
  'ODDS_OUT_OF_RANGE',
  'QUOTE_REFUSED',
  'CLIENT_REFERENCE_INVALID',
  'ENDPOINT_NOT_EXECUTED',
  'KILL_SWITCH',
  'REAL_DISABLED'
])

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
