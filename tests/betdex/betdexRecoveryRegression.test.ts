import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ findOrder: vi.fn(), createOrder: vi.fn() }))
vi.mock('../../src/betdex/BetdexApi', () => ({
  betdexApi: { walletId: 'wallet-test-1', findOrderByReference: mocks.findOrder, createOrder: mocks.createOrder }
}))
vi.mock('../../src/betdex/BetdexCredentialStore', () => ({ betdexCredentialStore: {} }))
vi.mock('@auth/index', () => ({ authManager: {} }))
vi.mock('@config/index', () => ({ deriveLinksEndpoint: vi.fn(), loadConfig: vi.fn() }))
vi.mock('@futodds/index', () => ({ futoddsClient: {} }))
vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))

import { BetdexProvider, buildBetdexMarketId } from '../../src/betdex/BetdexProvider'
import { classifyBetdexOrder } from '../../src/betdex/betdexOrderStatus'
import type { BdxOrder, BdxTrade } from '../../src/betdex/types'

function connectedProvider(): BetdexProvider {
  const provider = new BetdexProvider()
  ;(provider as unknown as { connected: boolean }).connected = true
  return provider
}

function referenceFor(provider: BetdexProvider): string {
  return provider.createClientReference({
    eventId: 'local-event-1',
    marketId: buildBetdexMarketId('provider-event-1', 'market-1', 'outcome-1'),
    selectionId: 'outcome-1'
  } as any)
}

function lookupDoc(order: Record<string, unknown>, trades: Array<Record<string, unknown>> = []) {
  return {
    orders: [{ id: 'bdx-order-1', walletId: 'wallet-test-1', side: 'For', outcomeId: 'outcome-1', stake: 10, price: 2, market: { _ids: ['market-1'] }, ...order }],
    trades,
    markets: [{ id: 'market-1', event: { _ids: ['provider-event-1'] } }]
  }
}

const partialTrade = { order: { _ids: ['bdx-order-1'] }, stake: 4, price: 2 }

describe('BetDEX E03 recovery status is derived from the canonical classifier', () => {
  beforeEach(() => mocks.findOrder.mockReset())

  const cases: Array<{
    name: string
    order: Record<string, unknown>
    trades?: Array<Record<string, unknown>>
    status: string
    matched: number
  }> = [
    { name: 'Cancelled without any fill closes as LAPSED', order: { status: 'Cancelled', stakeUnmatched: 0, stakeVoided: 10 }, status: 'LAPSED', matched: 0 },
    { name: 'Cancelled after a partial fill keeps the matched exposure as ACCEPTED', order: { status: 'Cancelled', stakeUnmatched: 0, stakeVoided: 6 }, trades: [partialTrade], status: 'ACCEPTED', matched: 4 },
    { name: 'Cancelled after a full fill keeps the matched exposure as ACCEPTED', order: { status: 'Cancelled', stakeUnmatched: 0, stakeVoided: 0 }, trades: [{ ...partialTrade, stake: 10 }], status: 'ACCEPTED', matched: 10 },
    { name: 'Matched with only the residual quantity cancelled is ACCEPTED', order: { status: 'Matched', stakeUnmatched: 0, stakeVoided: 6 }, trades: [partialTrade], status: 'ACCEPTED', matched: 4 },
    { name: 'PartiallyMatched before the crash is ACCEPTED', order: { status: 'PartiallyMatched', stakeUnmatched: 6, stakeVoided: 0 }, trades: [partialTrade], status: 'ACCEPTED', matched: 4 },
    { name: 'Cancelled with an incomplete quantity breakdown is treated conservatively as matched', order: { status: 'Cancelled' }, status: 'ACCEPTED', matched: 10 },
    { name: 'Voided stays VOIDED instead of being flattened into REJECTED', order: { status: 'Voided', stakeUnmatched: 0, stakeVoided: 10 }, status: 'VOIDED', matched: 0 },
    { name: 'Settled outcome stays open for the settlement service', order: { status: 'Won', stakeUnmatched: 0, stakeVoided: 0 }, trades: [{ ...partialTrade, stake: 10 }], status: 'ACCEPTED', matched: 10 },
    { name: 'Failed with a trade keeps the matched exposure as ACCEPTED', order: { status: 'Failed', stakeUnmatched: 6, stakeVoided: 0 }, trades: [partialTrade], status: 'ACCEPTED', matched: 4 },
    { name: 'Failed is REJECTED', order: { status: 'Failed', stakeUnmatched: 10, stakeVoided: 0 }, status: 'REJECTED', matched: 0 },
    { name: 'Unmatched remains UNMATCHED', order: { status: 'Unmatched', stakeUnmatched: 10, stakeVoided: 0 }, status: 'UNMATCHED', matched: 0 }
  ]

  for (const testCase of cases) {
    it(testCase.name, async () => {
      const provider = connectedProvider()
      const reference = referenceFor(provider)
      const doc = lookupDoc({ reference, ...testCase.order }, testCase.trades)
      mocks.findOrder.mockResolvedValue(doc)
      const result = await provider.findOrdersByClientReference(reference)
      expect(result).toHaveLength(1)
      expect({ status: result![0].status, matched: result![0].matchedStake, requested: result![0].requestedStake })
        .toEqual({ status: testCase.status, matched: testCase.matched, requested: 10 })
    })
  }

  it('never reports a closed-without-fill status when the canonical classifier sees matched stake', async () => {
    const provider = connectedProvider()
    const reference = referenceFor(provider)
    for (const status of ['Cancelled', 'Matched', 'PartiallyMatched']) {
      const doc = lookupDoc({ reference, status, stakeUnmatched: 0, stakeVoided: 6 }, [partialTrade])
      mocks.findOrder.mockResolvedValue(doc)
      const [match] = (await provider.findOrdersByClientReference(reference))!
      expect(classifyBetdexOrder(doc.orders[0] as unknown as BdxOrder, doc.trades as unknown as BdxTrade[])).toBe('ACCEPTED')
      expect(match.status).toBe('ACCEPTED')
    }
  })

  it('fails closed on an unknown provider status', async () => {
    const provider = connectedProvider()
    const reference = referenceFor(provider)
    mocks.findOrder.mockResolvedValue(lookupDoc({ reference, status: 'SomethingNew' }))
    await expect(provider.findOrdersByClientReference(reference)).resolves.toBeUndefined()
  })
})

describe('BetDEX placement after a lost response', () => {
  beforeEach(() => {
    mocks.findOrder.mockReset()
    mocks.createOrder.mockReset()
    vi.useFakeTimers()
  })
  afterEach(() => vi.useRealTimers())

  const request = () => ({
    eventId: 'local-event-1',
    marketId: buildBetdexMarketId('provider-event-1', 'market-1', 'outcome-1'),
    selectionId: 'outcome-1',
    side: 'BACK' as const,
    odds: 2,
    stake: 10,
    orderType: 'LIMIT' as const,
    clientReference: 'persisted-reference'
  })

  for (const failure of [{ status: 0, error: 'network timeout' }, { status: 503, error: 'unavailable' }]) {
    it(`keeps the order UNKNOWN when the reference lookup is empty after HTTP ${failure.status}`, async () => {
      const provider = connectedProvider()
      mocks.createOrder.mockResolvedValue({ ok: false, ...failure })
      mocks.findOrder.mockResolvedValue(null)
      const pending = provider.placeBet(request() as any)
      await vi.advanceTimersByTimeAsync(2500)
      const result = await pending
      expect(result.status).toBe('UNKNOWN')
      expect(result.success).toBe(false)
      expect(mocks.createOrder).toHaveBeenCalledTimes(1)
      expect(mocks.findOrder).toHaveBeenCalledWith('persisted-reference')
    })
  }

  it('still reports a definitive 4xx rejection as REJECTED without a lookup', async () => {
    const provider = connectedProvider()
    mocks.createOrder.mockResolvedValue({ ok: false, status: 400, error: 'invalid price' })
    const result = await provider.placeBet(request() as any)
    expect(result.status).toBe('REJECTED')
    expect(mocks.findOrder).not.toHaveBeenCalled()
    expect(mocks.createOrder).toHaveBeenCalledTimes(1)
  })
})
