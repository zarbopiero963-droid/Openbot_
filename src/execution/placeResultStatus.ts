import type { BetStatus, Bookmaker, PlaceBetResult } from '@bolt-types/index'
import { persistedOrderStatus } from './orderLifecycle'
import { isTransportUncertainty } from './uncertainOrderReconcile'
import { NOT_SENT_REASONS } from './notSent'

/**
 * Provider rejection codes that certainly mean "order not placed" (RC-G01, AGENTS.md §4).
 * A code may be added only with a cited official source or authorised evidence, in the
 * provider's own card (RC-H01…H05, RC-NP03). Empty set = no code is trusted yet: every
 * provider rejection without NOT_SENT evidence is persisted as UNKNOWN (fail-closed).
 */
export type CertainRejectionTable = Readonly<Record<Bookmaker, ReadonlySet<string>>>

export const CERTAIN_REJECTION_CODES: CertainRejectionTable = Object.freeze({
  betfair: new Set<string>(),
  // RC-H03: official docs (POST /v2/orders/ 400) — used only with a tracked 404 for the same request_uuid.
  magicmarkets: new Set<string>(['validation_error', 'no_available_customer_credit']),
  betdex: new Set<string>(),
  fourcasters: new Set<string>(),
  golazo: new Set<string>(),
  betional: new Set<string>(),
  ex96: new Set<string>()
})

/** True only with explicit evidence that the provider did not accept the order. */
export function hasCertainRejectionEvidence(
  result: PlaceBetResult,
  bookmaker: Bookmaker | null,
  table: CertainRejectionTable = CERTAIN_REJECTION_CODES
): boolean {
  const evidence = result.rejectionEvidence
  if (!evidence) return false
  if (evidence.kind === 'NOT_SENT') {
    // An external order id contradicts "never sent".
    if (typeof result.betId === 'string' && result.betId.trim()) return false
    return NOT_SENT_REASONS.has(evidence.reason)
  }
  if (evidence.kind === 'PROVIDER_REJECTED') {
    if (!bookmaker || typeof evidence.code !== 'string' || !evidence.code.trim()) return false
    // A transport-level status contradicts a certain rejection.
    if (evidence.httpStatus !== undefined && isTransportUncertainty(evidence.httpStatus)) return false
    return table[bookmaker]?.has(evidence.code) === true
  }
  return false
}

/**
 * Status to persist for a REAL placement result. Ambiguous or contradictory results become
 * UNKNOWN; REJECTED requires certain evidence; PENDING/UNKNOWN are never promoted.
 */
export function resolvePlacementStatus(
  result: PlaceBetResult,
  bookmaker: Bookmaker | null,
  table: CertainRejectionTable = CERTAIN_REJECTION_CODES
): BetStatus {
  if (result.status === 'PENDING' || result.status === 'UNKNOWN') return result.status
  if (result.success) {
    // "Successful" rejection or settlement at placement time is contradictory.
    if (result.status === 'REJECTED' || result.status === 'SETTLED') return 'UNKNOWN'
    return persistedOrderStatus(result)
  }
  if (result.status !== 'REJECTED') return 'UNKNOWN'
  return hasCertainRejectionEvidence(result, bookmaker, table) ? 'REJECTED' : 'UNKNOWN'
}

/** Rows that still block a new placement for the same order identity. */
export function blocksDuplicateResend(status: BetStatus, hasExternalBetId: boolean, reviewMarked = false): boolean {
  // RC-R02: rejected without evidence before RC-G01.
  if (reviewMarked) return true
  if (
    status === 'ACCEPTED' || status === 'PENDING' || status === 'UNKNOWN' || status === 'UNMATCHED' ||
    status === 'SETTLED' || status === 'LAPSED' || status === 'CANCELLED' || status === 'VOIDED'
  ) return true
  // A REJECTED row with an external id may have been accepted by the provider.
  return status === 'REJECTED' && hasExternalBetId
}
