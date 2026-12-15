import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ findOrder: vi.fn() }))
vi.mock('../../src/betdex/BetdexApi', () => ({ betdexApi: { walletId: 'wallet-test-1', findOrderByReference: mocks.findOrder } }))
vi.mock('../../src/betdex/BetdexCredentialStore', () => ({ betdexCredentialStore: {} }))
vi.mock('@auth/index', () => ({ authManager: {} }))
vi.mock('@config/index', () => ({ deriveLinksEndpoint: vi.fn(), loadConfig: vi.fn() }))
vi.mock('@futodds/index', () => ({ futoddsClient: {} }))
vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))

import { BetdexProvider } from '../../src/betdex/BetdexProvider'

describe('BetDEX native client-reference lookup', () => {
  beforeEach(() => mocks.findOrder.mockReset())

  it('uses the exact persisted reference and wallet scope', async () => {
    mocks.findOrder.mockResolvedValue({
      orders: [{ id: 'bdx-order-1', walletId: 'wallet-test-1', reference: 'ob-ref-123', status: 'Unmatched', side: 'For', outcomeId: 'outcome-1' }],
      trades: [], markets: []
    })
    const provider = new BetdexProvider()
    expect(provider.referenceLookupMode).toBe('REAL')
    const result = await provider.findOrdersByClientReference('ob-ref-123')
    expect(mocks.findOrder).toHaveBeenCalledWith('ob-ref-123')
    expect(result).toEqual([{
      clientReference: 'ob-ref-123', externalBetId: 'bdx-order-1', bookmaker: 'betdex',
      accountKey: 'wallet-test-1', status: 'UNMATCHED', selectionId: 'outcome-1', side: 'BACK'
    }])
  })

  it('keeps API lookup failures unresolved rather than claiming not-found', async () => {
    mocks.findOrder.mockResolvedValue(undefined)
    const result = await new BetdexProvider().findOrdersByClientReference('ob-ref-unknown')
    expect(result).toBeUndefined()
  })
})
