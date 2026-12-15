import { randomUUID } from 'crypto'
import type { BetRecord, BettingProvider, Bookmaker, PlaceBetRequest, PlaceBetResult } from '@bolt-types/index'
import type { StorageManager } from '@storage/index'
import type { OrderReferenceLookup, ProviderOrderMatch } from './OrderReconciliationService'
import { matchSimulationLimitOrder } from './SimulationMatchingEngine'
import { clampOrderDurationSeconds } from '@strategies/orderExecutionOptions'

export interface SimulationExecutionAdapter extends OrderReferenceLookup {
  placeSimulatedOrder(
    request: PlaceBetRequest,
    bet: BetRecord,
    marketDataSource: Pick<BettingProvider, 'getMarketData'>
  ): Promise<PlaceBetResult>
}

/** A local paper-trading adapter. It reads a market snapshot but never calls an exchange write API. */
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

  async placeSimulatedOrder(
    request: PlaceBetRequest,
    bet: BetRecord,
    marketDataSource: Pick<BettingProvider, 'getMarketData'>
  ): Promise<PlaceBetResult> {
    if (bet.mode !== 'SIMULATION' || !bet.clientReference || request.clientReference !== bet.clientReference) {
      throw new Error('Simulation placement requires a persisted stable client reference')
    }

    if (request.marketId !== bet.marketId || request.selectionId !== bet.selectionId ||
        request.side !== bet.side || (request.eventId && request.eventId !== bet.eventId)) {
      throw new Error('Simulation request does not match the persisted bet identity')
    }

    const existing = await this.storage.findSimulatedProviderOrdersByReference(bet.clientReference)
    if (existing.length > 1) throw new Error('Ambiguous simulated provider reference; refusing duplicate placement')
    if (existing.length === 1) {
      const previous = existing[0]
      if (previous.bookmaker !== this.bookmaker || previous.accountKey !== this.accountKey ||
          previous.eventId !== bet.eventId || previous.marketId !== bet.marketId ||
          previous.selectionId !== bet.selectionId || previous.side !== bet.side) {
        throw new Error('Client reference already belongs to a different simulated order identity')
      }
      if (previous.execution?.requestedStake !== request.stake || previous.execution?.limitOdds !== request.odds) {
        throw new Error('Client reference already belongs to a simulated order with different stake or limit odds')
      }
      return {
        success: previous.status !== 'REJECTED',
        status: previous.status,
        betId: previous.externalBetId,
        matched: (previous.execution?.matchedStake ?? 0) > 0,
        matchedStake: previous.execution?.matchedStake,
        matchedOdds: previous.execution?.averageMatchedOdds,
        message: 'Ordine paper già registrato; nessun nuovo matching eseguito'
      }
    }

    if (request.stake !== bet.stake || request.odds !== bet.odds) {
      throw new Error('Simulation request stake or limit odds do not match the persisted bet')
    }

    let market
    try {
      market = await marketDataSource.getMarketData(request.marketId)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, status: 'REJECTED', error: `SIM market snapshot unavailable: ${message}` }
    }
    if (market.id !== request.marketId || (request.eventId && market.eventId !== request.eventId)) {
      return { success: false, status: 'REJECTED', error: 'SIM market snapshot identity mismatch' }
    }
    const selection = market.selections.find((item) => item.id === request.selectionId)
    if (!selection) return { success: false, status: 'REJECTED', error: 'SIM selection missing from market snapshot' }

    const snapshotAt = new Date().toISOString()
    const durationSeconds = clampOrderDurationSeconds(request.orderDurationSeconds)
    const expiresAt = new Date(Date.parse(snapshotAt) + durationSeconds * 1000).toISOString()
    const bookSnapshot = {
      marketId: market.id,
      eventId: market.eventId,
      selectionId: selection.id,
      status: market.status,
      capturedAt: snapshotAt,
      layOffers: selection.layOdds !== undefined && selection.layAvailable !== undefined
        ? [{ odds: selection.layOdds, available: selection.layAvailable }]
        : [],
      backOffers: selection.backOdds !== undefined && selection.backAvailable !== undefined
        ? [{ odds: selection.backOdds, available: selection.backAvailable }]
        : []
    }
    const match = matchSimulationLimitOrder({ side: request.side, limitOdds: request.odds, stake: request.stake }, bookSnapshot)
    if (match.status === 'REJECTED') {
      return { success: false, status: 'REJECTED', error: match.reason ?? 'SIM market is not tradable' }
    }

    const candidateExternalBetId = `sim-order-${randomUUID()}`
    const saved = await this.storage.saveSimulatedProviderOrder({
      clientReference: bet.clientReference,
      externalBetId: candidateExternalBetId,
      bookmaker: this.bookmaker,
      accountKey: this.accountKey,
      status: match.status,
      eventId: bet.eventId,
      marketId: bet.marketId,
      selectionId: bet.selectionId,
      side: bet.side,
      execution: {
        requestedStake: match.requestedStake,
        limitOdds: request.odds,
        bookSnapshot,
        matchedStake: match.matchedStake,
        remainingStake: match.remainingStake,
        averageMatchedOdds: match.averageMatchedOdds,
        snapshotAt,
        expiresAt,
        fills: match.fills
      }
    })
    return {
      success: true,
      status: match.status,
      betId: saved.externalBetId,
      matchedOdds: match.averageMatchedOdds,
      matchedStake: match.matchedStake,
      matched: match.matchedStake > 0,
      message: match.status === 'ACCEPTED'
        ? `SIM fully matched: ${match.matchedStake.toFixed(2)}`
        : `SIM partially matched ${match.matchedStake.toFixed(2)}; unmatched ${match.remainingStake.toFixed(2)}`
    }
  }

  async findOrdersByClientReference(reference: string): Promise<ProviderOrderMatch[] | null> {
    const rows = await this.storage.findSimulatedProviderOrdersByReference(reference)
    if (rows.length === 0) return null
    const matches: ProviderOrderMatch[] = []
    for (const row of rows) {
      if (row.status === 'LAPSED' || row.status === 'CANCELLED') continue
      matches.push({
        clientReference: row.clientReference,
        externalBetId: row.externalBetId,
        bookmaker: row.bookmaker,
        accountKey: row.accountKey,
        status: row.status,
        eventId: row.eventId,
        marketId: row.marketId,
        selectionId: row.selectionId,
        side: row.side,
        matchedStake: row.execution?.matchedStake,
        matchedOdds: row.execution?.averageMatchedOdds
      })
    }
    return matches
  }
}
