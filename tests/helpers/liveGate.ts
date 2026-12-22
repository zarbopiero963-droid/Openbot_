import type { StorageManager } from '@storage/index'
import { realGate } from '../../src/execution/realGate'

/** What the user does in the app before any REAL order: enables LIVE (persisted) and confirms REAL. */
export async function openRealGate(storage: StorageManager): Promise<void> {
  await storage.setLiveEnabled(true)
  realGate.setMode('REAL', true)
}
