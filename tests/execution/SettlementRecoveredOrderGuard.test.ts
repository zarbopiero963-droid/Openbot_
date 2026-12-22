import { describe, expect, it, vi } from 'vitest'
import type { BetRecord } from '@bolt-types/index'

/** E03 R1: the 4casters-family expiry cancellation honours the persistent recovery marker too. */
const fc = vi.hoisted(() => ({ readOrder: vi.fn(), cancelIfOpen: vi.fn(async () => true) }))

vi.mock('@api/activeProvider', () => ({ getActiveBookmaker: () => 'fourcasters' }))
vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))
vi.mock('@browser/index', () => ({ betfairBrowser: { isConnected: () => false } }))
vi.mock('@betfair/BetfairApiExecutor', () => ({ betfairApiExecutor: {} }))
vi.mock('@magicmarkets/index', () => ({ magicApi: {}, magicMarketsProvider: {} }))
vi.mock('@betdex/index', () => ({ betdexProvider: {} }))
vi.mock('@fourcasters/index', () => ({
  fourcastersProviders: { fourcasters: { readOrder: fc.readOrder, cancelIfOpen: fc.cancelIfOpen } },
  FOURCASTERS_BRANDS: { fourcasters: { label: '4casters' } }
}))
vi.mock('../../src/betional/BetionalProvider', () => ({ betionalProvider: {} }))
vi.mock('../../src/betional/BetionalSession', () => ({ betionalSession: {} }))
vi.mock('../../src/betional/betionalOrders', () => ({ betStatusFromBetional: vi.fn() }))
vi.mock('../../src/ex96/Ex96Provider', () => ({ ex96Provider: {} }))
vi.mock('../../src/ex96/Ex96Session', () => ({ ex96Session: {} }))
vi.mock('../../src/ex96/ex96Parser', () => ({ mapOfferState: vi.fn() }))

import { SettlementService } from '../../src/execution/SettlementService'

const bet: BetRecord = {
  id: 'fc-1', strategyId: 's', strategyName: 'S', eventId: 'e', eventName: 'A v B', marketId: 'm',
  marketName: 'ML', selectionId: 'x', selectionName: 'A', side: 'BACK', odds: 2, stake: 10,
  status: 'UNMATCHED', mode: 'REAL', placedAt: '2020-01-01 00:00:00', externalBetId: 'fc-order-1'
}

function storageWith(guard: { exists: boolean; recovered: boolean; uncertain: boolean }) {
  return {
    getStrategy: vi.fn(async () => null),
    recordProviderRequest: vi.fn(async () => undefined),
    recordProviderResult: vi.fn(async () => undefined),
    getAutoMutationGuard: vi.fn(() => guard),
    updateBetStatus: vi.fn(async () => undefined)
  }
}

describe('4casters-family expiry cancellation guard', () => {
  it.each([
    ['recovered order', { exists: true, recovered: true, uncertain: false }, 0],
    ['missing row (fail closed)', { exists: false, recovered: false, uncertain: false }, 0],
    ['normally placed order (pre-existing lifecycle unchanged)', { exists: true, recovered: false, uncertain: false }, 1]
  ])('%s', async (_name, guard, expectedCancels) => {
    fc.readOrder.mockResolvedValue({ open: true, status: 'UNMATCHED' })
    fc.cancelIfOpen.mockClear()
    const storage = storageWith(guard)
    await (new SettlementService() as any).applyFourcastersSnapshot('fourcasters', bet, storage)
    expect(fc.cancelIfOpen).toHaveBeenCalledTimes(expectedCancels)
    expect(storage.getAutoMutationGuard).toHaveBeenCalledWith('fc-1')
  })
})
