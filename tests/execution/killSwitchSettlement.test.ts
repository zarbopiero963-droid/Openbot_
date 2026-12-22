import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BetRecord } from '@bolt-types/index'

// RC-B02, T-B02-03: the real SettlementService with expired open orders of every provider whose
// remainder it cancels automatically (4casters family and BetDEX). Level 1, LIVE OFF.
const p = vi.hoisted(() => ({
  bookmaker: 'fourcasters',
  fc: { readOrder: vi.fn(), cancelIfOpen: vi.fn(async () => true), isConnected: () => true },
  bdx: { readOrder: vi.fn(), cancelIfOpen: vi.fn(async () => true), isConnected: () => true }
}))
vi.mock('@api/activeProvider', () => ({ getActiveBookmaker: () => p.bookmaker }))
vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))
vi.mock('@browser/index', () => ({ betfairBrowser: { isConnected: () => false } }))
vi.mock('@betfair/BetfairApiExecutor', () => ({ betfairApiExecutor: {} }))
vi.mock('@magicmarkets/index', () => ({ magicApi: {}, magicMarketsProvider: {} }))
vi.mock('@betdex/index', () => ({ betdexProvider: p.bdx }))
vi.mock('@fourcasters/index', () => ({ fourcastersProviders: { fourcasters: p.fc }, FOURCASTERS_BRANDS: { fourcasters: { label: '4casters' } } }))
vi.mock('../../src/betional/BetionalProvider', () => ({ betionalProvider: {} }))
vi.mock('../../src/betional/BetionalSession', () => ({ betionalSession: {} }))
vi.mock('../../src/betional/betionalOrders', () => ({ betStatusFromBetional: vi.fn() }))
vi.mock('../../src/ex96/Ex96Provider', () => ({ ex96Provider: {} }))
vi.mock('../../src/ex96/Ex96Session', () => ({ ex96Session: {} }))
vi.mock('../../src/ex96/ex96Parser', () => ({ mapOfferState: vi.fn() }))

import { killSwitch } from '../../src/execution/killSwitch'
import { orderAudit } from '../../src/execution/orderAudit'
import { realGate } from '../../src/execution/realGate'
import { SettlementService } from '../../src/execution/SettlementService'

const bet = {
  id: 'b1', strategyId: 's', strategyName: 'S', eventId: 'e', eventName: 'A v B', marketId: 'm', marketName: 'ML',
  selectionId: 'x', selectionName: 'A', side: 'BACK', odds: 2, stake: 10, status: 'UNMATCHED', mode: 'REAL',
  placedAt: '2020-01-01T00:00:00Z', externalBetId: 'o1'
} as BetRecord
const storage = {
  getStrategy: async () => null,
  recordProviderRequest: vi.fn(async () => undefined),
  recordProviderResult: vi.fn(async () => undefined),
  getAutoMutationGuard: () => ({ exists: true, recovered: false, uncertain: false }),
  applySettlement: vi.fn(async (seen: BetRecord) => seen)
}
type Internals = {
  applyFourcastersSnapshot(brand: string, bet: BetRecord, storage: unknown): Promise<boolean>
  cancelExpiredBetdexOrder(bet: BetRecord, storage: unknown): Promise<void>
}
const service = new SettlementService() as unknown as Internals
const paths: Array<[string, typeof p.fc, () => Promise<unknown>]> = [
  ['4casters', p.fc, () => service.applyFourcastersSnapshot('fourcasters', bet, storage)],
  ['BetDEX', p.bdx, () => service.cancelExpiredBetdexOrder(bet, storage)]
]

beforeEach(() => {
  storage.recordProviderRequest.mockClear()
  storage.recordProviderResult.mockClear()
  for (const provider of [p.fc, p.bdx]) {
    provider.cancelIfOpen.mockClear()
    provider.readOrder.mockReset().mockResolvedValue({ open: true, status: 'UNMATCHED' })
  }
})

describe('T-B02-03 — settlement with open expired orders', () => {
  it.each(paths)('%s: 1 cancelIfOpen when OFF (counter-proof), 0 when ON', async (_name, provider, run) => {
    // RC-C01: the adapter knows the order, so what it sends enters its history.
    provider.cancelIfOpen.mockImplementationOnce(async () => (await orderAudit.cancel('test', async () => ({ ok: true }))).ok)
    await run()
    expect(provider.cancelIfOpen).toHaveBeenCalledTimes(1)
    expect(storage.recordProviderRequest).toHaveBeenCalledWith('b1', 'CANCEL', 'SETTLEMENT', { operation: 'test' })
    expect(storage.recordProviderResult).toHaveBeenCalledWith('b1', 'CANCEL_CONFIRMED', 'SETTLEMENT', {})
    provider.cancelIfOpen.mockClear()
    killSwitch.activate('MANUAL', 'x')
    await run()
    expect(provider.cancelIfOpen).not.toHaveBeenCalled()
  })

  // T-B03-03: provider connected, old REAL rows not recovered.
  it.each(paths.flatMap(([name, provider, run]) => [
    [name, 'SIMULATION', provider, run, () => realGate.setMode('SIMULATION', false)] as const,
    [name, 'REAL not confirmed', provider, run, () => realGate.setMode('REAL', false)] as const,
    [name, 'LIVE off', provider, run, () => realGate.setLive(false)] as const
  ]))('%s, %s: 0 cancelIfOpen', async (_name, _state, provider, run, close) => {
    close()
    await run()
    expect(provider.cancelIfOpen).not.toHaveBeenCalled()
  })

  it('reading and accounting updates continue while ON', async () => {
    killSwitch.activate('MANUAL', 'x')
    p.fc.readOrder.mockResolvedValue({ open: false, status: 'ACCEPTED', matchedOdds: 2 })
    expect(await service.applyFourcastersSnapshot('fourcasters', bet, storage)).toBe(true)
    expect(storage.applySettlement).toHaveBeenCalled()
  })
})
