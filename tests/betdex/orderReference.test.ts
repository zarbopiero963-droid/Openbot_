import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ findOrder: vi.fn() }))
vi.mock('../../src/betdex/BetdexApi', () => ({ betdexApi: { walletId: 'wallet-test-1', findOrderByReference: mocks.findOrder } }))
vi.mock('../../src/betdex/BetdexCredentialStore', () => ({ betdexCredentialStore: {} }))
vi.mock('@auth/index', () => ({ authManager: {} }))
vi.mock('@config/index', () => ({ deriveLinksEndpoint: vi.fn(), loadConfig: vi.fn() }))
vi.mock('@futodds/index', () => ({ futoddsClient: {} }))
vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))

import { BetdexProvider, buildBetdexMarketId } from '../../src/betdex/BetdexProvider'

describe('BetDEX native client-reference lookup', () => {
  beforeEach(() => mocks.findOrder.mockReset())

  it('uses the exact persisted reference and validates the full wallet/market/outcome identity', async () => {
    const provider = new BetdexProvider()
    ;(provider as unknown as { connected: boolean }).connected = true
    const request = { eventId: 'local-event-1', marketId: buildBetdexMarketId('provider-event-1', 'market-1', 'outcome-1'), selectionId: 'outcome-1' } as any
    const reference = provider.createClientReference(request)
    mocks.findOrder.mockResolvedValue({
      orders: [{ id: 'bdx-order-1', walletId: 'wallet-test-1', reference, status: 'Unmatched', side: 'For', outcomeId: 'outcome-1', stake: 5, price: 2, market: { _ids: ['market-1'] } }],
      trades: [], markets: [{ id: 'market-1', event: { _ids: ['provider-event-1'] } }]
    })
    expect(provider.referenceLookupMode).toBe('REAL')
    const result = await provider.findOrdersByClientReference(reference)
    expect(mocks.findOrder).toHaveBeenCalledWith(reference)
    expect(result).toEqual([{
      clientReference: reference, externalBetId: 'bdx-order-1', bookmaker: 'betdex',
      accountKey: 'wallet-test-1', status: 'UNMATCHED', eventId: 'local-event-1',
      marketId: 'betdex|provider-event-1|market-1|outcome-1', selectionId: 'outcome-1', side: 'BACK',
      requestedStake: 5, matchedStake: 0, matchedOdds: undefined
    }])
  })

  it('fails closed when provider order identity is incomplete or differs from the reference', async () => {
    const provider = new BetdexProvider()
    ;(provider as unknown as { connected: boolean }).connected = true
    const reference = provider.createClientReference({ eventId: 'local-event-1', marketId: buildBetdexMarketId('provider-event-1', 'market-1', 'outcome-1'), selectionId: 'outcome-1' } as any)
    mocks.findOrder.mockResolvedValue({
      orders: [{ id: 'bdx-order-1', walletId: 'wallet-test-1', reference, status: 'Unmatched', side: 'For', outcomeId: 'wrong-outcome', stake: 5, price: 2, market: { _ids: ['market-1'] } }],
      trades: [], markets: [{ id: 'market-1', event: { _ids: ['wrong-provider-event'] } }]
    })
    expect(await provider.findOrdersByClientReference(reference)).toBeUndefined()
  })

  it('does not contact the API when the authenticated provider session is absent', async () => {
    const result = await new BetdexProvider().findOrdersByClientReference('openbot-bdx-v1|event-1|market-1|outcome-1|nonce')
    expect(result).toBeUndefined()
    expect(mocks.findOrder).not.toHaveBeenCalled()
  })

  it('preserves multiple provider matches so reconciliation can reject ambiguity', async () => {
    const provider = new BetdexProvider()
    ;(provider as unknown as { connected: boolean }).connected = true
    const reference = provider.createClientReference({ eventId: 'local-event-1', marketId: buildBetdexMarketId('provider-event-1', 'market-1', 'outcome-1'), selectionId: 'outcome-1' } as any)
    const order = (id: string) => ({ id, walletId: 'wallet-test-1', reference, status: 'Unmatched', side: 'For', outcomeId: 'outcome-1', stake: 5, price: 2, market: { _ids: ['market-1'] } })
    mocks.findOrder.mockResolvedValue({ orders: [order('first'), order('second')], trades: [], markets: [{ id: 'market-1', event: { _ids: ['provider-event-1'] } }] })
    const result = await provider.findOrdersByClientReference(reference)
    expect(result).toHaveLength(2)
  })

  it('keeps API lookup failures unresolved rather than claiming not-found', async () => {
    mocks.findOrder.mockResolvedValue(undefined)
    const provider = new BetdexProvider()
    ;(provider as unknown as { connected: boolean }).connected = true
    const reference = provider.createClientReference({ eventId: 'local-event-1', marketId: buildBetdexMarketId('provider-event-1', 'market-1', 'outcome-1'), selectionId: 'outcome-1' } as any)
    const result = await provider.findOrdersByClientReference(reference)
    expect(result).toBeUndefined()
  })
})
