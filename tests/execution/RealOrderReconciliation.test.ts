import { describe, expect, it, vi } from 'vitest'

vi.mock('@api/activeProvider', () => ({ getActiveBookmaker: () => 'betdex' }))
vi.mock('@telegram/index', () => ({ telegramNotifier: { notifyBetPlaced: vi.fn() } }))
vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))
import type { BetRecord } from '@bolt-types/index'
import type { StorageManager } from '@storage/index'
import { ExecutionEngine } from '../../src/execution/ExecutionEngine'
import type { OrderReferenceLookup } from '../../src/execution/OrderReconciliationService'

const realPending: BetRecord = {
  id: 'real-pending-1', clientReference: 'betdex-ref-1', strategyId: 'strategy-1', strategyName: 'Read-only recovery',
  eventId: 'event-1', eventName: 'Home v Away', marketId: 'betdex|event-1|market-1|outcome-1', marketName: 'Match Odds',
  selectionId: 'outcome-1', selectionName: 'Home', side: 'BACK', odds: 2, stake: 5,
  status: 'UNKNOWN', mode: 'REAL', placedAt: '2026-12-16T10:00:00.000Z'
}

describe('ExecutionEngine REAL recovery entry point', () => {
  it('refuses REAL recovery while the engine remains in SIMULATION mode', async () => {
    const lookup = vi.fn(async () => [])
    const provider: OrderReferenceLookup = {
      bookmaker: 'betdex', accountKey: 'wallet-1', referenceLookupMode: 'REAL',
      findOrdersByClientReference: lookup
    }
    const storage = { withOrderExecutionLock: vi.fn(async (work: () => Promise<unknown>) => work()) } as unknown as StorageManager
    const engine = new ExecutionEngine()
    await expect(engine.reconcileRealOrders(storage, provider)).rejects.toThrow('explicit REAL mode')
    expect(lookup).not.toHaveBeenCalled()
    expect(storage.withOrderExecutionLock).not.toHaveBeenCalled()
  })

  it('runs only the read-only lookup under the cross-process order lock in explicit REAL mode', async () => {
    const lookup = vi.fn(async () => [{
      clientReference: 'betdex-ref-1', externalBetId: 'provider-order-1', bookmaker: 'betdex' as const,
      accountKey: 'wallet-1', status: 'UNMATCHED' as const, eventId: 'event-1',
      marketId: 'betdex|event-1|market-1|outcome-1', selectionId: 'outcome-1', side: 'BACK' as const,
      requestedStake: 5, matchedStake: 0
    }])
    // The lookup object also exposes the provider's mutative methods as spies, so the test
    // proves the recovery never even attempts them (not merely that they are absent).
    const mutative = { placeBet: vi.fn(), cancelBet: vi.fn(), cancelIfOpen: vi.fn() }
    const provider = {
      bookmaker: 'betdex', accountKey: 'wallet-1', referenceLookupMode: 'REAL',
      findOrdersByClientReference: lookup,
      ...mutative
    } as OrderReferenceLookup & typeof mutative
    const calls: string[] = []
    const storage = {
      getBookmaker: () => 'betdex',
      getOrdersAwaitingReconciliation: async (mode: string) => {
        calls.push(`read:${mode}`)
        return [realPending]
      },
      applyReconciliationResult: async (...args: unknown[]) => {
        calls.push(`apply:${String(args[1])}`)
        return true
      },
      withOrderExecutionLock: async (work: () => Promise<unknown>) => {
        calls.push('lock')
        return work()
      }
    } as unknown as StorageManager
    const engine = new ExecutionEngine()
    engine.setMode('REAL')
    const report = await engine.reconcileRealOrders(storage, provider)
    expect(report).toMatchObject({ scanned: 1, reconciled: 1, unresolved: 0 })
    expect(calls).toEqual(['lock', 'read:REAL', 'apply:REAL'])
    // RC-R01: the lookup also receives the persisted row being reconciled (read-only context).
    expect(lookup).toHaveBeenCalledWith('betdex-ref-1', realPending)
    expect(mutative.placeBet).not.toHaveBeenCalled()
    expect(mutative.cancelBet).not.toHaveBeenCalled()
    expect(mutative.cancelIfOpen).not.toHaveBeenCalled()
  })
})
