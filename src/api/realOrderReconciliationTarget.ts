import type { Bookmaker, OperationMode } from '@bolt-types/index'
import type { OrderReferenceLookup } from '@execution/OrderReconciliationService'

/** A provider eligible for the REAL read-only restart recovery. */
export interface RealReconciliationCandidate extends OrderReferenceLookup {
  isConnected(): boolean
}

/**
 * Bookmakers whose native read-only lookup has been reviewed for REAL restart recovery:
 * BetDEX (E03: wallet, market/outcome and requested stake) and Magic Markets (RC-R01:
 * GET /v2/orders/tracked/{request_uuid}/, DT-009). Any other bookmaker keeps its uncertain
 * rows UNKNOWN until its own card enables it (e.g. 4casters FU-H04-A, 96EX FU-H05-A).
 */
export const REAL_RECONCILIATION_BOOKMAKERS: readonly Bookmaker[] = ['betdex', 'magicmarkets']

/**
 * Chooses the provider for the REAL read-only reconciliation loop: only in explicit REAL mode,
 * only for the active bookmaker, only when that provider is connected and declares a REAL lookup
 * for the same bookmaker. Anything else → null: the loop does not run (fail closed).
 */
export function selectRealReconciliationLookup(
  bookmaker: Bookmaker | null,
  mode: OperationMode,
  candidates: Partial<Record<Bookmaker, RealReconciliationCandidate>>
): RealReconciliationCandidate | null {
  if (mode !== 'REAL' || !bookmaker || !REAL_RECONCILIATION_BOOKMAKERS.includes(bookmaker)) return null
  const provider = candidates[bookmaker]
  if (!provider || provider.bookmaker !== bookmaker || provider.referenceLookupMode !== 'REAL') return null
  if (typeof provider.findOrdersByClientReference !== 'function' || !provider.isConnected()) return null
  return provider
}
