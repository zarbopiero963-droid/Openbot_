import { describe, expect, it, vi } from 'vitest'
import type { BetRecord, OperationMode } from '@bolt-types/index'
import {
  OrderReconciliationService,
  type OrderReferenceLookup,
  type ProviderOrderMatch,
  type ReconciliationStorage
} from '../../src/execution/OrderReconciliationService'

const uncertainBet = (overrides: Partial<BetRecord> = {}): BetRecord => ({
  id: 'local-row-001', clientReference: 'stable-ref-001', strategyId: 'strategy-1', strategyName: 'SIM strategy',
  eventId: 'event-1', eventName: 'Home v Away', marketId: 'market-1', marketName: 'Match Odds',
  selectionId: 'selection-home', selectionName: 'Home', side: 'BACK', odds: 2.1, stake: 5,
  status: 'UNKNOWN', mode: 'SIMULATION', placedAt: '2026-12-15T10:00:00.000Z',
  externalBetId: undefined, ...overrides
})

const matchingOrder = (overrides: Partial<ProviderOrderMatch> = {}): ProviderOrderMatch => ({
  clientReference: 'stable-ref-001', externalBetId: 'provider-order-99', bookmaker: 'betfair', accountKey: 'sim-account-1', status: 'UNMATCHED', strategyId: 'strategy-1',
  eventId: 'event-1', marketId: 'market-1', selectionId: 'selection-home', side: 'BACK',
  ...overrides
})

class FakeStorage implements ReconciliationStorage {
  getBookmaker() { return 'betfair' as const }
  records: BetRecord[]
  applyCalls: Array<{ id: string; status: string; externalId: string }> = []
  failNextApply = false

  constructor(records: BetRecord[]) { this.records = records.map((record) => ({ ...record })) }

  async getOrdersAwaitingReconciliation(mode: OperationMode): Promise<BetRecord[]> {
    return this.records.filter((record) => record.mode === mode && ['PENDING', 'UNKNOWN'].includes(record.status))
  }

  async applyReconciliationResult(id: string, mode: OperationMode, status: 'ACCEPTED' | 'UNMATCHED' | 'REJECTED', externalBetId: string): Promise<boolean> {
    this.applyCalls.push({ id, status, externalId: externalBetId })
    if (this.failNextApply) { this.failNextApply = false; throw new Error('simulated crash before commit') }
    const record = this.records.find((item) => item.id === id && item.mode === mode)
    if (!record || !['PENDING', 'UNKNOWN'].includes(record.status)) return false
    if (record.externalBetId && record.externalBetId !== externalBetId) return false
    record.status = status
    record.externalBetId = externalBetId
    return true
  }
}

const providerWith = (lookup: OrderReferenceLookup['findOrdersByClientReference'], overrides: Partial<OrderReferenceLookup> = {}): OrderReferenceLookup => ({
  bookmaker: 'betfair', accountKey: 'sim-account-1', referenceLookupMode: 'SIMULATION', findOrdersByClientReference: lookup, ...overrides
})

describe('OrderReconciliationService', () => {
  it('recovers PENDING/UNKNOWN rows without external ids by stable local reference', async () => {
    const storage = new FakeStorage([uncertainBet({ status: 'PENDING' })])
    const lookup = vi.fn(async (reference: string) => {
      expect(reference).toBe('stable-ref-001')
      return [matchingOrder()]
    })
    const report = await new OrderReconciliationService().reconcile(storage, providerWith(lookup), 'SIMULATION', 'sim-account-1')
    expect(report).toMatchObject({ scanned: 1, reconciled: 1, unresolved: 0 })
    expect(storage.records[0]).toMatchObject({ status: 'UNMATCHED', externalBetId: 'provider-order-99' })
    expect(lookup).toHaveBeenCalledTimes(1)
  })

  it('leaves not-found, unsupported, ambiguous and mismatched results uncertain', async () => {
    const cases: Array<{ provider: OrderReferenceLookup | null; outcome: string }> = [
      { provider: providerWith(async () => null), outcome: 'not-found' },
      { provider: providerWith(async () => [matchingOrder()], { referenceLookupMode: 'REAL' }), outcome: 'unsupported' },
      { provider: null, outcome: 'unsupported' },
      { provider: providerWith(async () => [matchingOrder(), matchingOrder({ externalBetId: 'second' })]), outcome: 'ambiguous' },
      { provider: providerWith(async () => [matchingOrder({ selectionId: 'other' })]), outcome: 'mismatch' },
      { provider: providerWith(async () => [matchingOrder()], { accountKey: 'wrong-account' }), outcome: 'unsupported' },
      { provider: providerWith(async () => [matchingOrder({ bookmaker: 'ex96' })]), outcome: 'mismatch' }
    ]
    for (const testCase of cases) {
      const storage = new FakeStorage([uncertainBet()])
      const report = await new OrderReconciliationService().reconcile(storage, testCase.provider, 'SIMULATION', 'sim-account-1')
      expect(report.outcomes[0].outcome).toBe(testCase.outcome)
      expect(storage.records[0].status).toBe('UNKNOWN')
      expect(storage.records[0].externalBetId).toBeUndefined()
      expect(storage.applyCalls).toHaveLength(0)
    }
  })

  it('times out without accepting a late provider response', async () => {
    const storage = new FakeStorage([uncertainBet()])
    let release!: (value: ProviderOrderMatch[]) => void
    const pending = new Promise<ProviderOrderMatch[]>((resolve) => { release = resolve })
    const report = await new OrderReconciliationService().reconcile(storage, providerWith(() => pending), 'SIMULATION', 'sim-account-1', { timeoutMs: 5 })
    expect(report.outcomes[0].outcome).toBe('timeout')
    release([matchingOrder()])
    await Promise.resolve()
    await Promise.resolve()
    expect(storage.records[0].status).toBe('UNKNOWN')
    expect(storage.applyCalls).toHaveLength(0)
  })

  it('does not apply duplicate provider rows and never regresses a terminal row', async () => {
    const storage = new FakeStorage([uncertainBet()])
    const duplicates = [matchingOrder(), matchingOrder()]
    const report = await new OrderReconciliationService().reconcile(storage, providerWith(async () => duplicates), 'SIMULATION', 'sim-account-1')
    expect(report.outcomes[0].outcome).toBe('ambiguous')
    expect(storage.applyCalls).toHaveLength(0)

    storage.records[0].status = 'ACCEPTED'
    const second = await new OrderReconciliationService().reconcile(storage, providerWith(async () => [matchingOrder()]), 'SIMULATION', 'sim-account-1')
    expect(second.scanned).toBe(0)
    expect(storage.records[0].status).toBe('ACCEPTED')
  })

  it('recovers after a crash between provider lookup and persistence without placing another order', async () => {
    const storage = new FakeStorage([uncertainBet()])
    storage.failNextApply = true
    const lookup = vi.fn(async () => [matchingOrder()])
    const service = new OrderReconciliationService()
    const first = await service.reconcile(storage, providerWith(lookup), 'SIMULATION', 'sim-account-1')
    expect(first.outcomes[0].outcome).toBe('error')
    expect(storage.records[0].status).toBe('UNKNOWN')

    const restartedService = new OrderReconciliationService()
    const second = await restartedService.reconcile(storage, providerWith(lookup), 'SIMULATION', 'sim-account-1')
    expect(second.reconciled).toBe(1)
    expect(storage.records[0].status).toBe('UNMATCHED')
    expect(lookup).toHaveBeenCalledTimes(2)
    // The lookup capability has no order-placement method; restart cannot resend an order.
  })

  it('reconciles REAL PENDING/UNKNOWN only through an exact REAL read-only lookup', async () => {
    const storage = new FakeStorage([uncertainBet({ mode: 'REAL', status: 'PENDING', stake: 5, externalBetId: undefined, eventId: 'futodds-event-1', marketId: 'betdex|betdex-event-7|market-1|selection-home' })])
    const lookup = vi.fn(async () => [matchingOrder({ accountKey: 'real-wallet-1', requestedStake: 5, eventId: 'futodds-event-1', marketId: 'betdex|betdex-event-7|market-1|selection-home' })])
    const provider = providerWith(lookup, { accountKey: 'real-wallet-1', referenceLookupMode: 'REAL' })
    const report = await new OrderReconciliationService().reconcile(storage, provider, 'REAL', 'real-wallet-1')
    expect(report).toMatchObject({ scanned: 1, reconciled: 1, unresolved: 0 })
    expect(storage.records[0]).toMatchObject({ mode: 'REAL', status: 'UNMATCHED', externalBetId: 'provider-order-99', stake: 5, odds: 2.1 })
    // RC-R01: the lookup also receives the persisted row being reconciled (read-only context).
    expect(lookup).toHaveBeenCalledWith('stable-ref-001', expect.objectContaining({ clientReference: 'stable-ref-001', mode: 'REAL', eventId: 'futodds-event-1' }))
    // The lookup contract has no placement or cancellation method.
    expect('placeBet' in provider).toBe(false)
  })

  it('keeps REAL rows uncertain when the adapter mode, identity or requested stake is not exact', async () => {
    const cases = [
      { provider: providerWith(async () => [matchingOrder()], { referenceLookupMode: 'SIMULATION' }), account: 'sim-account-1', outcome: 'unsupported' },
      { provider: providerWith(async () => [matchingOrder({ accountKey: 'other-wallet' })], { accountKey: 'real-wallet-1', referenceLookupMode: 'REAL' }), account: 'real-wallet-1', outcome: 'mismatch' },
      { provider: providerWith(async () => [matchingOrder({ requestedStake: 7 })], { accountKey: 'real-wallet-1', referenceLookupMode: 'REAL' }), account: 'real-wallet-1', outcome: 'mismatch' },
      { provider: providerWith(async () => [matchingOrder({ requestedStake: undefined })], { accountKey: 'real-wallet-1', referenceLookupMode: 'REAL' }), account: 'real-wallet-1', outcome: 'mismatch' },
      { provider: providerWith(async () => [matchingOrder({ marketId: undefined, selectionId: undefined, side: undefined })], { accountKey: 'real-wallet-1', referenceLookupMode: 'REAL' }), account: 'real-wallet-1', outcome: 'mismatch' },
      { provider: providerWith(async () => [matchingOrder({ marketId: 'other-market' })], { accountKey: 'real-wallet-1', referenceLookupMode: 'REAL' }), account: 'real-wallet-1', outcome: 'mismatch' }
    ] as const
    for (const testCase of cases) {
      const storage = new FakeStorage([uncertainBet({ mode: 'REAL', status: 'UNKNOWN' })])
      const report = await new OrderReconciliationService().reconcile(storage, testCase.provider, 'REAL', testCase.account)
      expect(report.outcomes[0].outcome).toBe(testCase.outcome)
      expect(storage.records[0].status).toBe('UNKNOWN')
      expect(storage.applyCalls).toHaveLength(0)
    }
  })

  it('does not reconcile REAL rows with an existing conflicting external id', async () => {
    const storage = new FakeStorage([uncertainBet({ mode: 'REAL', externalBetId: 'known-different-id' })])
    const provider = providerWith(async () => [matchingOrder({ accountKey: 'real-wallet-1' })], { accountKey: 'real-wallet-1', referenceLookupMode: 'REAL' })
    const report = await new OrderReconciliationService().reconcile(storage, provider, 'REAL', 'real-wallet-1')
    expect(report.outcomes[0].outcome).toBe('mismatch')
    expect(storage.records[0].status).toBe('UNKNOWN')
    expect(storage.applyCalls).toHaveLength(0)
  })
})
