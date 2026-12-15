import type { Bookmaker, OperationMode } from '../types/index'

/** Reconciliation is allowed only for the active runtime mode and a selected bookmaker. */
export function shouldRunSimulationReconciliation(
  mode: OperationMode,
  bookmaker: Bookmaker | null
): boolean {
  return mode === 'SIMULATION' && bookmaker !== null
}
