import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BetRecord, PlaceBetRequest } from '@bolt-types/index'
import type { BettingProvider } from '@bolt-types/index'
import type { StorageManager } from '@storage/index'
import { StorageBackedSimulationProvider } from '../../src/execution/SimulationOrderAdapter'

type LedgerOrder = {
  clientReference: string
  externalBetId: string
  bookmaker: 'betfair'
  accountKey: string
  status: 'ACCEPTED' | 'UNMATCHED' | 'REJECTED' | 'LAPSED' | 'CANCELLED'
  eventId: string
  marketId: string
  selectionId: string
  side: 'BACK' | 'LAY'
}

function createStorage(simulationLatencyMs = 0) {
  const orders: LedgerOrder[] = []
  let bookmaker: 'betfair' | 'magicmarkets' = 'betfair'
  const storage = {
    getBookmaker: () => bookmaker,
    getSettings: async () => ({ simulationLatencyMs }),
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
  return { storage: storage as unknown as StorageManager, orders, setBookmaker: (value: 'betfair' | 'magicmarkets') => { bookmaker = value } }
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

const marketDataSource = {
  async getMarketData(marketId: string) {
    return { id: marketId, eventId: 'event-1', name: 'Match Odds', type: 'MATCH_ODDS', status: 'OPEN', capturedAt: new Date().toISOString(),
      selections: [{ id: 'selection-home', name: 'Home', backOdds: 2, backAvailable: 5, layOdds: 2.02, layAvailable: 5 }] }
  }
} as unknown as Pick<BettingProvider, 'getMarketData'>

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
  afterEach(() => vi.useRealTimers())
  it('creates a scoped paper order and returns a stable reference and provider id', async () => {
    const { storage, orders } = createStorage()
    const provider = new StorageBackedSimulationProvider(storage)

    const result = await provider.placeSimulatedOrder(request(), bet(), marketDataSource)

    expect(result).toMatchObject({
      success: true,
      status: 'ACCEPTED',
      matched: true,
      matchedStake: 5,
      matchedOdds: 2,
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

    const first = await provider.placeSimulatedOrder(request(), bet(), marketDataSource)
    const retry = await provider.placeSimulatedOrder(request(), bet(), marketDataSource)

    expect(first.betId).toBe(retry.betId)
    expect(retry).toMatchObject({ matchedStake: 5, matchedOdds: 2, matched: true })
    expect(orders).toHaveLength(1)
  })

  it('reports SIM matching unsupported when a provider cannot supply a tradable executable-size snapshot', async () => {
    const { storage, orders } = createStorage()
    const provider = new StorageBackedSimulationProvider(storage)
    const unsupported = { async getMarketData(marketId: string) {
      return { id: marketId, eventId: '', name: 'Unsupported market', type: 'UNKNOWN', status: 'CLOSED', capturedAt: new Date().toISOString(), selections: [] }
    } } as unknown as Pick<BettingProvider, 'getMarketData'>
    const result = await provider.placeSimulatedOrder(request(), bet(), unsupported)
    expect(result).toMatchObject({ success: false, status: 'REJECTED' })
    expect(result.error).toContain('SIM matching unsupported for betfair')
    expect(orders).toHaveLength(0)
  })

  it('fails closed when the provider does not supply real executable size', async () => {
    const { storage, orders } = createStorage()
    const provider = new StorageBackedSimulationProvider(storage)
    const noDepth = { async getMarketData(marketId: string) {
      return { id: marketId, eventId: 'event-1', name: 'Match Odds', type: 'MATCH_ODDS', status: 'OPEN', capturedAt: new Date().toISOString(),
        selections: [{ id: 'selection-home', name: 'Home', backOdds: 2, layOdds: 2.02 }] }
    } } as unknown as Pick<BettingProvider, 'getMarketData'>
    const result = await provider.placeSimulatedOrder(request(), bet(), noDepth)
    expect(result).toMatchObject({ success: false, status: 'REJECTED' })
    expect(result.error).toContain('executable liquidity unavailable')
    expect(orders).toHaveLength(0)
  })

  it('times out a stalled read-only market snapshot without creating an order', async () => {
    vi.useFakeTimers()
    const { storage, orders } = createStorage()
    const provider = new StorageBackedSimulationProvider(storage)
    const stalled = { getMarketData: () => new Promise<never>(() => undefined) } as unknown as Pick<BettingProvider, 'getMarketData'>
    const pending = provider.placeSimulatedOrder(request(), bet(), stalled)
    await vi.advanceTimersByTimeAsync(3000)
    const result = await pending
    expect(result).toMatchObject({ success: false, status: 'REJECTED' })
    expect(result.error).toContain('timed out')
    expect(orders).toHaveLength(0)
  })

  it('rejects a provider-scope change while the market snapshot is being read', async () => {
    const { storage, orders, setBookmaker } = createStorage()
    const provider = new StorageBackedSimulationProvider(storage)
    const changingSource = { async getMarketData(marketId: string) {
      setBookmaker('magicmarkets')
      return { id: marketId, eventId: 'event-1', name: 'Match Odds', type: 'MATCH_ODDS', status: 'OPEN', capturedAt: new Date().toISOString(),
        selections: [{ id: 'selection-home', name: 'Home', backOdds: 2, backAvailable: 5 }] }
    } } as unknown as Pick<BettingProvider, 'getMarketData'>
    const result = await provider.placeSimulatedOrder(request(), bet(), changingSource)
    expect(result).toMatchObject({ success: false, status: 'REJECTED' })
    expect(result.error).toContain('scope changed during market snapshot')
    expect(orders).toHaveLength(0)
  })

  it('uses the full multi-level provider book rather than collapsing it to top-of-book', async () => {
    const { storage, orders } = createStorage()
    const provider = new StorageBackedSimulationProvider(storage)
    const depthSource = { async getMarketData(marketId: string) {
      return { id: marketId, eventId: 'event-1', name: 'Match Odds', type: 'MATCH_ODDS', status: 'OPEN', capturedAt: new Date().toISOString(),
        selections: [{ id: 'selection-home', name: 'Home', backOffers: [
          { odds: 2.1, available: 2 }, { odds: 2, available: 3 }
        ], layOffers: [{ odds: 2.12, available: 5 }] }] }
    } } as unknown as Pick<BettingProvider, 'getMarketData'>
    const result = await provider.placeSimulatedOrder(request({ stake: 4 }), bet({ stake: 4 }), depthSource)
    expect(result).toMatchObject({ success: true, status: 'ACCEPTED', matchedStake: 4, matchedOdds: 2.05 })
    expect(orders[0].execution?.bookSnapshot.backOffers).toEqual([
      { odds: 2.1, available: 2 }, { odds: 2, available: 3 }
    ])
    expect(orders[0].execution?.fills.map((fill) => fill.odds)).toEqual([2.1, 2])
  })

  it('take_only closes unmatched remainder immediately while preserving matched exposure', async () => {
    const { storage, orders } = createStorage()
    const provider = new StorageBackedSimulationProvider(storage)
    const partialSource = { async getMarketData(marketId: string) {
      return { id: marketId, eventId: 'event-1', name: 'Match Odds', type: 'MATCH_ODDS', status: 'OPEN', capturedAt: new Date().toISOString(),
        selections: [{ id: 'selection-home', name: 'Home', backOdds: 2, backAvailable: 2 }] }
    } } as unknown as Pick<BettingProvider, 'getMarketData'>
    const result = await provider.placeSimulatedOrder(request({ exchangeMode: 'take_only' }), bet(), partialSource)
    expect(result).toMatchObject({ success: true, status: 'ACCEPTED', matchedStake: 2 })
    expect(orders[0].status).toBe('ACCEPTED')
  })

  it('persists and exposes a zero-fill take_only order as terminal LAPSED for crash recovery', async () => {
    const { storage, orders } = createStorage()
    const provider = new StorageBackedSimulationProvider(storage)
    const emptyBook = { async getMarketData(marketId: string) {
      return { id: marketId, eventId: 'event-1', name: 'Match Odds', type: 'MATCH_ODDS', status: 'OPEN', capturedAt: new Date().toISOString(),
        selections: [{ id: 'selection-home', name: 'Home', backOdds: 1.99, backAvailable: 1 }] }
    } } as unknown as Pick<BettingProvider, 'getMarketData'>
    const result = await provider.placeSimulatedOrder(request({ exchangeMode: 'take_only', stake: 5 }), bet({ stake: 5 }), emptyBook)
    expect(result).toMatchObject({ success: true, status: 'LAPSED', matched: false, matchedStake: 0 })
    expect(orders[0].status).toBe('LAPSED')
    expect(await provider.findOrdersByClientReference('sim-reference-1')).toMatchObject([
      { status: 'LAPSED', clientReference: 'sim-reference-1' }
    ])
  })

  it('rejects a repeated client reference when stake or limit odds differ', async () => {
    const { storage, orders } = createStorage()
    const provider = new StorageBackedSimulationProvider(storage)
    await provider.placeSimulatedOrder(request(), bet(), marketDataSource)

    await expect(provider.placeSimulatedOrder(request({ stake: 6 }), bet({ stake: 6 }), marketDataSource))
      .rejects.toThrow('different stake or limit odds')
    await expect(provider.placeSimulatedOrder(request({ odds: 2.1 }), bet({ odds: 2.1 }), marketDataSource))
      .rejects.toThrow('different stake or limit odds')
    expect(orders).toHaveLength(1)
  })

  it('rejects a request that does not match its persisted bet before any market read', async () => {
    const { storage, orders } = createStorage()
    const provider = new StorageBackedSimulationProvider(storage)
    const source = { getMarketData: async () => { throw new Error('must not read market') } } as unknown as Pick<BettingProvider, 'getMarketData'>

    await expect(provider.placeSimulatedOrder(request({ stake: 6 }), bet(), source))
      .rejects.toThrow('stake or limit odds do not match the persisted bet')
    expect(orders).toHaveLength(0)
  })

  it('keeps a partial-fill retry idempotent after the bet stores matched stake', async () => {
    const { storage, orders } = createStorage()
    const provider = new StorageBackedSimulationProvider(storage)
    const partialSource = { async getMarketData(marketId: string) {
      return { id: marketId, eventId: 'event-1', name: 'Match Odds', type: 'MATCH_ODDS', status: 'OPEN', capturedAt: new Date().toISOString(),
        selections: [{ id: 'selection-home', name: 'Home', backOdds: 2, backAvailable: 2, layOdds: 2.02, layAvailable: 5 }] }
    } } as unknown as Pick<BettingProvider, 'getMarketData'>

    const first = await provider.placeSimulatedOrder(request(), bet(), partialSource)
    const retry = await provider.placeSimulatedOrder(request(), bet({ stake: 2, odds: 2 }), partialSource)

    expect(first).toMatchObject({ status: 'UNMATCHED', matchedStake: 2 })
    expect(retry).toMatchObject({ success: true, matchedStake: 2, matchedOdds: 2 })
    expect(orders).toHaveLength(1)
  })

  it('rejects a reference reused for a different order identity', async () => {
    const { storage, orders } = createStorage()
    const provider = new StorageBackedSimulationProvider(storage)
    await provider.placeSimulatedOrder(request(), bet(), marketDataSource)

    await expect(provider.placeSimulatedOrder(
      request({ selectionId: 'selection-away' }),
      bet({ selectionId: 'selection-away' }), marketDataSource
    )).rejects.toThrow('different simulated order identity')

    expect(orders).toHaveLength(1)
  })

  it('refuses REAL-mode records and missing or inconsistent stable references', async () => {
    const { storage, orders } = createStorage()
    const provider = new StorageBackedSimulationProvider(storage)

    await expect(provider.placeSimulatedOrder(request(), bet({ mode: 'REAL' }), marketDataSource))
      .rejects.toThrow('stable client reference')
    await expect(provider.placeSimulatedOrder(request(), bet({ clientReference: undefined }), marketDataSource))
      .rejects.toThrow('stable client reference')
    await expect(provider.placeSimulatedOrder(request({ clientReference: 'different-ref' }), bet(), marketDataSource))
      .rejects.toThrow('stable client reference')

    expect(orders).toHaveLength(0)
  })


  it('records a partial match and never calls provider write methods', async () => {
    const { storage, orders } = createStorage()
    const provider = new StorageBackedSimulationProvider(storage)
    let readCalls = 0
    let writeCalls = 0
    const source = {
      async getMarketData(marketId: string) {
        readCalls++
        return { id: marketId, eventId: 'event-1', name: 'Match Odds', type: 'MATCH_ODDS', status: 'OPEN', capturedAt: new Date().toISOString(),
          selections: [{ id: 'selection-home', name: 'Home', backOdds: 2, backAvailable: 2, layOdds: 2.02, layAvailable: 5 }] }
      },
      async placeBet() { writeCalls++; throw new Error('must never be called in SIM') }
    } as unknown as Pick<BettingProvider, 'getMarketData'>

    const result = await provider.placeSimulatedOrder(request({ stake: 5 }), bet({ stake: 5 }), source)
    expect(result).toMatchObject({ success: true, status: 'UNMATCHED', matched: true, matchedStake: 2, matchedOdds: 2 })
    expect(readCalls).toBe(1)
    expect(writeCalls).toBe(0)
    expect((orders[0] as unknown as { execution: { remainingStake: number } }).execution.remainingStake).toBe(3)
  })

  it('rejects missing or mismatched market snapshots without creating a paper order', async () => {
    const { storage, orders } = createStorage()
    const provider = new StorageBackedSimulationProvider(storage)
    const missing = await provider.placeSimulatedOrder(request(), bet(), {
      async getMarketData() { throw new Error('offline') }
    })
    expect(missing).toMatchObject({ success: false, status: 'REJECTED' })
    const mismatch = await provider.placeSimulatedOrder(request({ clientReference: 'ref-2' }), bet({ clientReference: 'ref-2' }), {
      async getMarketData(marketId: string) {
        return { id: marketId, eventId: 'other-event', name: 'Match Odds', type: 'MATCH_ODDS', status: 'OPEN', capturedAt: new Date().toISOString(), selections: [] }
      }
    })
    expect(mismatch).toMatchObject({ success: false, status: 'REJECTED' })
    expect(orders).toHaveLength(0)
  })

  it('performs read-only lookup by client reference and returns no result when absent', async () => {
    const { storage } = createStorage()
    const provider = new StorageBackedSimulationProvider(storage)

    expect(await provider.findOrdersByClientReference('not-present')).toBeNull()
    await provider.placeSimulatedOrder(request(), bet(), marketDataSource)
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
