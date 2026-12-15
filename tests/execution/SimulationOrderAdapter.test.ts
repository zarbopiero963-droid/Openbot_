import { describe, expect, it } from 'vitest'
import type { BetRecord, PlaceBetRequest } from '@bolt-types/index'
import type { StorageManager } from '@storage/index'
import { StorageBackedSimulationProvider } from '../../src/execution/SimulationOrderAdapter'

type LedgerOrder = {
  clientReference: string
  externalBetId: string
  bookmaker: 'betfair'
  accountKey: string
  status: 'ACCEPTED' | 'UNMATCHED' | 'REJECTED'
  eventId: string
  marketId: string
  selectionId: string
  side: 'BACK' | 'LAY'
}

function createStorage() {
  const orders: LedgerOrder[] = []
  const storage = {
    getBookmaker: () => 'betfair' as const,
    async saveSimulatedProviderOrder(order: LedgerOrder) {
      const existing = orders.filter((item) => item.clientReference === order.clientReference)
      if (existing.length > 1) throw new Error('Ambiguous reference')
      if (existing.length === 1) {
        const previous = existing[0]
        if (
          previous.bookmaker !== order.bookmaker ||
          previous.accountKey !== order.accountKey ||
          previous.eventId !== order.eventId ||
          previous.marketId !== order.marketId ||
          previous.selectionId !== order.selectionId ||
          previous.side !== order.side
        ) throw new Error('Client reference already belongs to a different simulated order identity')
        return { externalBetId: previous.externalBetId, clientReference: previous.clientReference }
      }
      orders.push({ ...order })
      return { externalBetId: order.externalBetId, clientReference: order.clientReference }
    },
    async findSimulatedProviderOrdersByReference(reference: string) {
      return orders.filter((item) => item.clientReference === reference).map((item) => ({ ...item }))
    }
  }
  return { storage: storage as unknown as StorageManager, orders }
}

const bet = (overrides: Partial<BetRecord> = {}): BetRecord => ({
  id: 'local-1',
  strategyId: 'strategy-1',
  strategyName: 'SIM strategy',
  eventId: 'event-1',
  eventName: 'Home v Away',
  marketId: 'market-1',
  marketName: 'Match Odds',
  selectionId: 'selection-home',
  selectionName: 'Home',
  side: 'BACK',
  odds: 2,
  stake: 5,
  status: 'PENDING',
  mode: 'SIMULATION',
  placedAt: '2026-12-15T10:00:00.000Z',
  clientReference: 'sim-reference-1',
  ...overrides
})

const request = (overrides: Partial<PlaceBetRequest> = {}): PlaceBetRequest => ({
  marketId: 'market-1',
  selectionId: 'selection-home',
  eventId: 'event-1',
  side: 'BACK',
  odds: 2,
  stake: 5,
  orderType: 'LIMIT',
  clientReference: 'sim-reference-1',
  ...overrides
})

describe('StorageBackedSimulationProvider — E02 execution simulator contract', () => {
  it('creates a scoped paper order and returns a stable reference and provider id', async () => {
    const { storage, orders } = createStorage()
    const provider = new StorageBackedSimulationProvider(storage)

    const result = await provider.placeSimulatedOrder(request(), bet())

    expect(result).toMatchObject({
      success: true,
      status: 'ACCEPTED',
      betId: expect.stringMatching(/^sim-order-/)
    })
    expect(orders).toHaveLength(1)
    expect(orders[0]).toMatchObject({
      clientReference: 'sim-reference-1',
      bookmaker: 'betfair',
      accountKey: 'simulation:betfair',
      eventId: 'event-1',
      marketId: 'market-1',
      selectionId: 'selection-home',
      side: 'BACK'
    })
    expect(provider.referenceLookupMode).toBe('SIMULATION')
    expect(provider.accountKey).toBe('simulation:betfair')
  })

  it('is idempotent for a repeated client reference and never creates a second paper order', async () => {
    const { storage, orders } = createStorage()
    const provider = new StorageBackedSimulationProvider(storage)

    const first = await provider.placeSimulatedOrder(request(), bet())
    const retry = await provider.placeSimulatedOrder(request(), bet())

    expect(first.betId).toBe(retry.betId)
    expect(orders).toHaveLength(1)
  })

  it('rejects a reference reused for a different order identity', async () => {
    const { storage, orders } = createStorage()
    const provider = new StorageBackedSimulationProvider(storage)
    await provider.placeSimulatedOrder(request(), bet())

    await expect(provider.placeSimulatedOrder(
      request({ selectionId: 'selection-away' }),
      bet({ selectionId: 'selection-away' })
    )).rejects.toThrow('different simulated order identity')

    expect(orders).toHaveLength(1)
  })

  it('refuses REAL-mode records and missing or inconsistent stable references', async () => {
    const { storage, orders } = createStorage()
    const provider = new StorageBackedSimulationProvider(storage)

    await expect(provider.placeSimulatedOrder(request(), bet({ mode: 'REAL' })))
      .rejects.toThrow('stable client reference')
    await expect(provider.placeSimulatedOrder(request(), bet({ clientReference: undefined })))
      .rejects.toThrow('stable client reference')
    await expect(provider.placeSimulatedOrder(request({ clientReference: 'different-ref' }), bet()))
      .rejects.toThrow('stable client reference')

    expect(orders).toHaveLength(0)
  })

  it('performs read-only lookup by client reference and returns no result when absent', async () => {
    const { storage } = createStorage()
    const provider = new StorageBackedSimulationProvider(storage)

    expect(await provider.findOrdersByClientReference('not-present')).toBeNull()
    await provider.placeSimulatedOrder(request(), bet())
    expect(await provider.findOrdersByClientReference('sim-reference-1')).toMatchObject([{
      clientReference: 'sim-reference-1',
      bookmaker: 'betfair',
      accountKey: 'simulation:betfair',
      status: 'ACCEPTED',
      eventId: 'event-1',
      marketId: 'market-1',
      selectionId: 'selection-home',
      side: 'BACK'
    }])
  })
})
