import { randomUUID } from 'crypto'
import type { BetRecord, Bookmaker, PlaceBetRequest, PlaceBetResult } from '@bolt-types/index'
import type { StorageManager } from '@storage/index'
import type { OrderReferenceLookup, ProviderOrderMatch } from './OrderReconciliationService'

export interface SimulationExecutionAdapter extends OrderReferenceLookup {
  placeSimulatedOrder(request: PlaceBetRequest, bet: BetRecord): Promise<PlaceBetResult>
}

/** A local paper-trading adapter. It never imports or calls an exchange API. */
export class StorageBackedSimulationProvider implements SimulationExecutionAdapter {
  readonly bookmaker: Bookmaker
  readonly accountKey: string
  readonly referenceLookupMode = 'SIMULATION' as const

  constructor(private readonly storage: StorageManager) {
    const bookmaker = storage.getBookmaker()
    if (!bookmaker) throw new Error('A bookmaker scope is required for simulation')
    this.bookmaker = bookmaker
    this.accountKey = `simulation:${bookmaker}`
  }

  async placeSimulatedOrder(request: PlaceBetRequest, bet: BetRecord): Promise<PlaceBetResult> {
    if (bet.mode !== 'SIMULATION' || !bet.clientReference || request.clientReference !== bet.clientReference) {
      throw new Error('Simulation placement requires a persisted stable client reference')
    }
    const candidateExternalBetId = `sim-order-${randomUUID()}`
    const saved = await this.storage.saveSimulatedProviderOrder({
      clientReference: bet.clientReference,
      externalBetId: candidateExternalBetId,
      bookmaker: this.bookmaker,
      accountKey: this.accountKey,
      status: 'ACCEPTED',
      eventId: bet.eventId,
      marketId: bet.marketId,
      selectionId: bet.selectionId,
      side: bet.side
    })
    return { success: true, status: 'ACCEPTED', betId: saved.externalBetId, message: 'Ordine paper accettato dal provider locale' }
  }

  async findOrdersByClientReference(reference: string): Promise<ProviderOrderMatch[] | null> {
    const rows = await this.storage.findSimulatedProviderOrdersByReference(reference)
    if (rows.length === 0) return null
    return rows.map((row) => ({
      clientReference: row.clientReference,
      externalBetId: row.externalBetId,
      bookmaker: row.bookmaker,
      accountKey: row.accountKey,
      status: row.status,
      eventId: row.eventId,
      marketId: row.marketId,
      selectionId: row.selectionId,
      side: row.side
    }))
  }
}
