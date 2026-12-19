import { afterEach, describe, expect, it, vi } from 'vitest'
import { BetdexApi } from '../../src/betdex/BetdexApi'

afterEach(() => vi.unstubAllGlobals())

describe('BetdexApi.findOrderByReference', () => {
  it('preserves every order with the same client reference for ambiguity handling', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ sessions: [{ accessToken: 'test-token', accessExpiresAt: '2099-01-01T00:00:00.000Z' }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        orders: [
          { id: 'order-1', reference: 'same-reference', walletId: 'wallet-1', stake: 5, price: 2, status: 'Unmatched' },
          { id: 'order-2', reference: 'same-reference', walletId: 'wallet-1', stake: 5, price: 2, status: 'Unmatched' },
          { id: 'order-3', reference: 'other-reference', walletId: 'wallet-1', stake: 5, price: 2, status: 'Unmatched' }
        ],
        trades: [], markets: []
      }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const api = new BetdexApi(() => ({ walletId: 'wallet-1', apiKey: 'api-key' }), 'https://betdex.test')
    const result = await api.findOrderByReference('same-reference')
    expect(result?.orders.map((order) => order.id)).toEqual(['order-1', 'order-2'])
  })
})
