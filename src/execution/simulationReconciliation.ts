import type { Bookmaker } from '../types/index'

/** Existing SIM orders must continue to expire and reconcile while REAL is selected for new placements. */
export function shouldRunSimulationReconciliation(bookmaker: Bookmaker | null): boolean {
  return bookmaker !== null
}
