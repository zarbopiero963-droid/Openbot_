import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import type { BetRecord } from '@bolt-types/index'
import { StorageManager } from '@storage/index'
import { OrderReconciliationService } from '../../src/execution/OrderReconciliationService'

let activeStorage: StorageManager | undefined
let activeDir: string | undefined

afterEach(async () => {
  if (activeStorage) await activeStorage.close()
  activeStorage = undefined
  if (activeDir) rmSync(activeDir, { recursive: true, force: true })
  activeDir = undefined
})

const record = (id: string, status: BetRecord['status'], mode: BetRecord['mode'] = 'SIMULATION'): BetRecord => ({
  id, clientReference: `ref-${id}`, strategyId: 's1', strategyName: 'SIM', eventId: 'e1', eventName: 'Home v Away',
  marketId: 'm1', marketName: 'Match Odds', selectionId: 'home', selectionName: 'Home',
  side: 'BACK', odds: 2, stake: 5, status, mode, placedAt: '2026-12-15T10:00:00.000Z'
})

describe('StorageManager reconciliation persistence', () => {
  it('recovers PENDING and UNKNOWN without external ids through a simulated provider', async () => {
    activeDir = mkdtempSync(join(tmpdir(), 'openbot-reconcile-'))
    activeStorage = new StorageManager()
    activeStorage.setBookmaker('betfair')
    expect((await activeStorage.initialize(activeDir)).initialized).toBe(true)

    await activeStorage.saveBet(record('pending-no-id', 'PENDING'), 'pending-key')
    await activeStorage.saveBet(record('unknown-no-id', 'UNKNOWN'), 'unknown-key')
    await activeStorage.saveBet(record('accepted', 'ACCEPTED'), 'accepted-key')
    await activeStorage.saveBet(record('real-unknown', 'UNKNOWN', 'REAL'), 'real-key')

    const pending = await activeStorage.getOrdersAwaitingReconciliation('SIMULATION')
    expect(pending.map((bet) => bet.id)).toEqual(['pending-no-id', 'unknown-no-id'])
    expect(pending.every((bet) => !bet.externalBetId)).toBe(true)

    const service = new OrderReconciliationService()
    const report = await service.reconcile(activeStorage, {
      bookmaker: 'betfair', accountKey: 'sim-account-1', referenceLookupMode: 'SIMULATION',
      findOrdersByClientReference: async (reference) => reference === 'ref-pending-no-id' ? [{
        clientReference: reference, externalBetId: 'provider-pending', bookmaker: 'betfair', accountKey: 'sim-account-1',
        status: 'ACCEPTED', strategyId: 's1', eventId: 'e1', marketId: 'm1',
        selectionId: 'home', side: 'BACK'
      }] : null
    }, 'SIMULATION', 'sim-account-1')
    expect(report).toMatchObject({ scanned: 2, reconciled: 1, unresolved: 1 })
    expect(report.outcomes.map((item) => item.outcome)).toEqual(['reconciled', 'not-found'])

    expect(await activeStorage.applyReconciliationResult('unknown-no-id', 'SIMULATION', 'UNMATCHED', 'provider-1')).toBe(true)
    expect(await activeStorage.applyReconciliationResult('unknown-no-id', 'SIMULATION', 'ACCEPTED', 'provider-2')).toBe(false)
    const after = await activeStorage.getOrdersAwaitingReconciliation('SIMULATION')
    expect(after).toHaveLength(0)
    const all = await activeStorage.getBets({ mode: 'SIMULATION' })
    expect(all.find((bet) => bet.id === 'pending-no-id')).toMatchObject({ status: 'ACCEPTED', externalBetId: 'provider-pending' })
    expect(all.find((bet) => bet.id === 'unknown-no-id')).toMatchObject({ status: 'UNMATCHED', externalBetId: 'provider-1' })
  })


  it('reuses the original simulated provider order for a repeated client reference', async () => {
    activeDir = mkdtempSync(join(tmpdir(), 'openbot-sim-idempotency-'))
    activeStorage = new StorageManager()
    activeStorage.setBookmaker('betfair')
    expect((await activeStorage.initialize(activeDir)).initialized).toBe(true)

    const order = {
      clientReference: 'sim-stable-ref', externalBetId: 'sim-order-first', bookmaker: 'betfair' as const,
      accountKey: 'simulation:betfair', status: 'ACCEPTED' as const, eventId: 'e1', marketId: 'm1',
      selectionId: 'home', side: 'BACK' as const
    }
    const first = await activeStorage.saveSimulatedProviderOrder(order)
    const retry = await activeStorage.saveSimulatedProviderOrder({ ...order, externalBetId: 'sim-order-duplicate' })
    expect(retry).toEqual(first)
    expect(await activeStorage.findSimulatedProviderOrdersByReference('sim-stable-ref')).toHaveLength(1)
    await expect(activeStorage.saveSimulatedProviderOrder({ ...order, eventId: 'different-event' }))
      .rejects.toThrow('already belongs to a different simulated order identity')
  })

  it('blocks legacy-key collisions and rows from old databases with no duplication key', async () => {
    activeDir = mkdtempSync(join(tmpdir(), 'openbot-legacy-'))
    activeStorage = new StorageManager()
    activeStorage.setBookmaker('betfair')
    expect((await activeStorage.initialize(activeDir)).initialized).toBe(true)

    await activeStorage.saveBet(record('legacy-home', 'PENDING'), 's1:e1:m1')
    await activeStorage.saveBet(record('legacy-away', 'UNKNOWN'), 's1:e1:m1')
    const legacy = await activeStorage.getBetByDuplicationKey(
      JSON.stringify(['s1', 'e1', 'm1', 'draw', 'LAY']),
      's1:e1:m1',
      { strategyId: 's1', eventId: 'e1', marketId: 'm1' }
    )
    expect(legacy).not.toBeNull()
    expect(['legacy-home', 'legacy-away']).toContain(legacy?.id)

    const oldRow = record('old-row-without-key', 'PENDING')
    oldRow.strategyId = 's2'
    oldRow.eventId = 'e2'
    oldRow.marketId = 'm2'
    await activeStorage.saveBet(oldRow)
    const withoutKey = await activeStorage.getBetByDuplicationKey(
      JSON.stringify(['s2', 'e2', 'm2', 'away', 'BACK']),
      's2:e2:m2',
      { strategyId: 's2', eventId: 'e2', marketId: 'm2' }
    )
    expect(withoutKey).not.toBeNull()
    expect(withoutKey?.id).toBe('old-row-without-key')
  })
})
