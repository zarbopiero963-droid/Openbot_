import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ betsByReference: vi.fn() }))
vi.mock('../../src/fourcasters/FourcastersApi', () => ({
  fourcastersApis: { fourcasters: { betsByReference: mocks.betsByReference }, golazo: { betsByReference: mocks.betsByReference } }
}))
vi.mock('../../src/fourcasters/FourcastersCredentialStore', () => ({
  fourcastersCredentialStores: { fourcasters: {}, golazo: {} }
}))
vi.mock('@auth/index', () => ({ authManager: {} }))
vi.mock('@config/index', () => ({ deriveLinksEndpoint: vi.fn(), loadConfig: vi.fn() }))
vi.mock('@futodds/index', () => ({ futoddsClient: {} }))
vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))

import { FourcastersProvider } from '../../src/fourcasters/FourcastersProvider'

describe('Fourcasters native userReference lookup', () => {
  beforeEach(() => mocks.betsByReference.mockReset())

  it('creates a game-scoped stable reference and recovers it from the native endpoint', async () => {
    const provider = new FourcastersProvider('fourcasters')
    expect(provider.referenceLookupMode).toBe('REAL')
    ;(provider as unknown as { accountIdentity: string }).accountIdentity = 'fc-user-7'
    const reference = provider.createClientReference({
      marketId: '4c-market', selectionId: `${'a'.repeat(24)}|moneyline|home||`, side: 'BACK',
      odds: 2, stake: 5, orderType: 'LIMIT'
    })
    // RC-H04: rows must carry our userReference (documented on UnmatchedOrder/MatchedBet).
    mocks.betsByReference.mockResolvedValue({ unmatched: [{ id: 'offer-1', userReference: reference.split('/')[1] }], matched: [], graded: [] })
    expect(reference).toMatch(new RegExp(`^${'a'.repeat(24)}/[0-9a-f]{32}$`))
    const result = await provider.findOrdersByClientReference(reference)
    const [gameId, userReference] = reference.split('/')
    expect(mocks.betsByReference).toHaveBeenCalledWith(userReference, gameId)
    expect(result).toEqual([{
      clientReference: reference, externalBetId: reference, bookmaker: 'fourcasters',
      accountKey: 'fc-user-7', status: 'UNMATCHED'
    }])
  })

  it('returns unresolved when the native reference lookup fails', async () => {
    mocks.betsByReference.mockResolvedValue(undefined)
    const provider = new FourcastersProvider('golazo')
    ;(provider as unknown as { accountIdentity: string }).accountIdentity = 'golazo-user'
    expect(await provider.findOrdersByClientReference(`${'b'.repeat(24)}/${'c'.repeat(32)}`)).toBeUndefined()
  })
})
