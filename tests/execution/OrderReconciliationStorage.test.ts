import { afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, unlinkSync } from 'fs'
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
  it('restores the in-memory database and preserves the persistence error when commit cannot be persisted', async () => {
    activeDir = mkdtempSync(join(tmpdir(), 'openbot-transaction-rollback-'))
    activeStorage = new StorageManager()
    activeStorage.setBookmaker('betfair')
    expect((await activeStorage.initialize(activeDir)).initialized).toBe(true)
    const database = await import('../../src/storage/database')
    database.runSql('CREATE TABLE tx_probe (id INTEGER PRIMARY KEY)')
    database.runSql('INSERT INTO tx_probe (id) VALUES (1)')

    const databasePath = join(activeDir, 'openbot.db')
    unlinkSync(databasePath)
    mkdirSync(databasePath)

    expect(() => database.runTransaction(() => {
      database.runSql('INSERT INTO tx_probe (id) VALUES (2)')
    })).toThrow(/EISDIR|EEXIST|EPERM|directory/i)
    expect(database.queryGet('SELECT id FROM tx_probe WHERE id = 1')).toBeDefined()
    expect(database.queryGet('SELECT id FROM tx_probe WHERE id = 2')).toBeUndefined()
  })

  it('exposes only confirmed SIM fills to settlement while preserving REAL pending rows', async () => {
    activeDir = mkdtempSync(join(tmpdir(), 'openbot-settlement-eligibility-'))
    activeStorage = new StorageManager()
    activeStorage.setBookmaker('betfair')
    expect((await activeStorage.initialize(activeDir)).initialized).toBe(true)

    await activeStorage.saveBet(record('sim-pending', 'PENDING'), 'sim-pending-key')
    await activeStorage.saveBet(record('sim-unknown', 'UNKNOWN'), 'sim-unknown-key')
    await activeStorage.saveBet(record('sim-accepted', 'ACCEPTED'), 'sim-accepted-key')
    await activeStorage.saveBet(record('real-pending', 'PENDING', 'REAL'), 'real-pending-key')
    await activeStorage.saveBet(record('real-unknown', 'UNKNOWN', 'REAL'), 'real-unknown-key')
    await activeStorage.saveBet(record('real-accepted', 'ACCEPTED', 'REAL'), 'real-accepted-key')

    const eligible = await activeStorage.getUnsettedBets()
    expect(eligible.map((bet) => bet.id).sort()).toEqual([
      'real-accepted', 'real-pending', 'real-unknown', 'sim-accepted'
    ])
  })

  it('calculates open LAY exposure from matched stake and weighted average odds only', async () => {
    activeDir = mkdtempSync(join(tmpdir(), 'openbot-lay-matched-exposure-'))
    activeStorage = new StorageManager()
    activeStorage.setBookmaker('betfair')
    expect((await activeStorage.initialize(activeDir)).initialized).toBe(true)

    const layBet = { ...record('sim-lay-partial', 'PENDING'), side: 'LAY' as const, odds: 3, stake: 10 }
    await activeStorage.saveBet(layBet, 'sim-lay-partial-key')
    expect(await activeStorage.getOpenExposure()).toBe(20)

    await activeStorage.updateSimulatedBetMatchedStake('sim-lay-partial', 4, 2.5)
    expect(await activeStorage.applyReconciliationResult('sim-lay-partial', 'SIMULATION', 'ACCEPTED', 'sim-lay-order')).toBe(true)
    expect(await activeStorage.getOpenExposure()).toBe(6)
  })

  it('applies REAL read-only reconciliation without changing requested stake or odds', async () => {
    activeDir = mkdtempSync(join(tmpdir(), 'openbot-real-reconcile-storage-'))
    activeStorage = new StorageManager()
    activeStorage.setBookmaker('betdex')
    expect((await activeStorage.initialize(activeDir)).initialized).toBe(true)
    const real = { ...record('real-pending', 'PENDING', 'REAL'), clientReference: 'betdex-real-ref', stake: 12.34, odds: 2.18 }
    await activeStorage.saveBet(real, 'real-pending-key')

    expect(await activeStorage.applyReconciliationResult('real-pending', 'REAL', 'UNMATCHED', 'betdex-order-77', 4, 2.2)).toBe(true)
    const recovered = (await activeStorage.getBets({ mode: 'REAL' })).find((bet) => bet.id === 'real-pending')
    expect(recovered).toMatchObject({ mode: 'REAL', status: 'UNMATCHED', externalBetId: 'betdex-order-77', stake: 12.34, odds: 2.18 })
    expect(await activeStorage.applyReconciliationResult('real-pending', 'REAL', 'ACCEPTED', 'different-order-id')).toBe(false)
  })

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
    const { queryGet } = await import('../../src/storage/database')
    expect(queryGet('SELECT id FROM migrations WHERE id = ?', ['019'])).toBeDefined()

    const order = {
      clientReference: 'sim-stable-ref', externalBetId: 'sim-order-first', bookmaker: 'betfair' as const,
      accountKey: 'simulation:betfair', status: 'UNMATCHED' as const, eventId: 'e1', marketId: 'm1',
      selectionId: 'home', side: 'BACK' as const
    }
    const execution = {
      requestedStake: 8, limitOdds: 2.0,
      bookSnapshot: { marketId: 'm1', eventId: 'e1', selectionId: 'home', status: 'OPEN',
        capturedAt: '2026-12-15T20:00:00.000Z', layOffers: [{ odds: 2.04, available: 5 }], backOffers: [] },
      matchedStake: 5, remainingStake: 3, averageMatchedOdds: 2.04,
      snapshotAt: '2026-12-15T20:00:00.000Z',
      fills: [{ odds: 2.04, stake: 5, capturedAt: '2026-12-15T20:00:00.000Z' }]
    }
    const first = await activeStorage.saveSimulatedProviderOrder({ ...order, execution })
    const retry = await activeStorage.saveSimulatedProviderOrder({
      ...order, externalBetId: 'sim-order-duplicate',
      execution: { ...execution, matchedStake: 8, remainingStake: 0 }
    })
    expect(retry).toEqual(first)
    const persisted = await activeStorage.findSimulatedProviderOrdersByReference('sim-stable-ref')
    expect(persisted).toHaveLength(1)
    expect(persisted[0].status).toBe('UNMATCHED')
    expect(persisted[0].execution).toEqual(execution)
    const { matchSimulationLimitOrder } = await import('../../src/execution/SimulationMatchingEngine')
    const replay = matchSimulationLimitOrder({ side: 'BACK', limitOdds: persisted[0].execution!.limitOdds, stake: persisted[0].execution!.requestedStake }, persisted[0].execution!.bookSnapshot)
    expect(replay.status).toBe(persisted[0].status)
    expect(replay).toMatchObject({ matchedStake: persisted[0].execution!.matchedStake, remainingStake: persisted[0].execution!.remainingStake, averageMatchedOdds: persisted[0].execution!.averageMatchedOdds, fills: persisted[0].execution!.fills })
    await expect(activeStorage.saveSimulatedProviderOrder({ ...order, eventId: 'different-event' }))
      .rejects.toThrow('already belongs to a different simulated order identity')
  })


  it('returns one stored order to concurrent same-reference inserts', async () => {
    activeDir = mkdtempSync(join(tmpdir(), 'openbot-sim-concurrent-reference-'))
    activeStorage = new StorageManager()
    activeStorage.setBookmaker('betfair')
    expect((await activeStorage.initialize(activeDir)).initialized).toBe(true)
    const base = {
      clientReference: 'sim-concurrent-ref', bookmaker: 'betfair' as const,
      accountKey: 'simulation:betfair', status: 'ACCEPTED' as const,
      eventId: 'e1', marketId: 'm1', selectionId: 'home', side: 'BACK' as const,
      execution: {
        requestedStake: 5, limitOdds: 2,
        bookSnapshot: { marketId: 'm1', eventId: 'e1', selectionId: 'home', status: 'OPEN',
          capturedAt: '2026-12-15T20:00:00.000Z', layOffers: [{ odds: 2, available: 5 }], backOffers: [] },
        matchedStake: 5, remainingStake: 0, averageMatchedOdds: 2,
        snapshotAt: '2026-12-15T20:00:00.000Z', fills: [{ odds: 2, stake: 5, capturedAt: '2026-12-15T20:00:00.000Z' }]
      }
    }
    const [first, second] = await Promise.all([
      activeStorage.saveSimulatedProviderOrder({ ...base, externalBetId: 'sim-concurrent-a' }),
      activeStorage.saveSimulatedProviderOrder({ ...base, externalBetId: 'sim-concurrent-b' })
    ])
    expect(first).toEqual(second)
    expect((await activeStorage.findSimulatedProviderOrdersByReference('sim-concurrent-ref'))).toHaveLength(1)
  })

  it('expires a partially matched SIM order and preserves only the matched exposure', async () => {
    activeDir = mkdtempSync(join(tmpdir(), 'openbot-sim-expiry-'))
    activeStorage = new StorageManager()
    activeStorage.setBookmaker('betfair')
    expect((await activeStorage.initialize(activeDir)).initialized).toBe(true)
    const bet = record('partial-expiry', 'UNMATCHED')
    bet.clientReference = 'sim-expiry-ref'
    bet.stake = 8
    await activeStorage.saveBet(bet, 'partial-expiry-key')
    await activeStorage.saveSimulatedProviderOrder({
      clientReference: 'sim-expiry-ref', externalBetId: 'sim-expiry-order', bookmaker: 'betfair',
      accountKey: 'simulation:betfair', status: 'UNMATCHED', eventId: 'e1', marketId: 'm1',
      selectionId: 'home', side: 'BACK',
      execution: {
        requestedStake: 8, limitOdds: 2.1,
        bookSnapshot: { marketId: 'm1', eventId: 'e1', selectionId: 'home', status: 'OPEN',
          capturedAt: '2026-12-15T20:00:00.000Z', layOffers: [{ odds: 2.1, available: 3 }], backOffers: [] },
        matchedStake: 3, remainingStake: 5, averageMatchedOdds: 2.1,
        snapshotAt: '2026-12-15T20:00:00.000Z', expiresAt: '2026-12-15T20:00:01.000Z',
        fills: [{ odds: 2.1, stake: 3, capturedAt: '2026-12-15T20:00:00.000Z' }]
      }
    })
    expect(await activeStorage.expireSimulatedOrders(new Date('2026-12-15T20:00:02.000Z'))).toBe(1)
    const updated = (await activeStorage.getBets({ mode: 'SIMULATION' })).find((item) => item.id === 'partial-expiry')
    expect(updated).toMatchObject({ status: 'ACCEPTED', stake: 3, odds: 2.1, externalBetId: 'sim-expiry-order' })
    expect(await activeStorage.expireSimulatedOrders(new Date('2026-12-15T20:00:03.000Z'))).toBe(0)
    expect((await activeStorage.findSimulatedProviderOrdersByReference('sim-expiry-ref'))[0].status).toBe('ACCEPTED')
  })

  it('cancels a zero-fill SIM order without retaining fictitious exposure', async () => {
    activeDir = mkdtempSync(join(tmpdir(), 'openbot-sim-cancel-'))
    activeStorage = new StorageManager()
    activeStorage.setBookmaker('betfair')
    expect((await activeStorage.initialize(activeDir)).initialized).toBe(true)
    const bet = record('zero-fill-cancel', 'UNMATCHED')
    bet.clientReference = 'sim-cancel-ref'
    await activeStorage.saveBet(bet, 'zero-fill-cancel-key')
    await activeStorage.saveSimulatedProviderOrder({
      clientReference: 'sim-cancel-ref', externalBetId: 'sim-cancel-order', bookmaker: 'betfair',
      accountKey: 'simulation:betfair', status: 'UNMATCHED', eventId: 'e1', marketId: 'm1',
      selectionId: 'home', side: 'BACK',
      execution: {
        requestedStake: 5, limitOdds: 2,
        bookSnapshot: { marketId: 'm1', eventId: 'e1', selectionId: 'home', status: 'OPEN',
          capturedAt: '2026-12-15T20:00:00.000Z', layOffers: [], backOffers: [] },
        matchedStake: 0, remainingStake: 5, snapshotAt: '2026-12-15T20:00:00.000Z',
        expiresAt: '2026-12-15T20:01:00.000Z', fills: []
      }
    })
    expect(await activeStorage.cancelSimulatedProviderOrder('sim-cancel-order', new Date('2026-12-15T20:00:00.000Z'))).toBe(true)
    const updated = (await activeStorage.getBets({ mode: 'SIMULATION' })).find((item) => item.id === 'zero-fill-cancel')
    expect(updated).toMatchObject({ status: 'CANCELLED', result: 0, stake: 0, externalBetId: 'sim-cancel-order' })
    expect(await activeStorage.cancelSimulatedProviderOrder('sim-cancel-order')).toBe(false)
  })

  it('expires rather than cancels an unmatched SIM order when cancellation arrives after its deadline', async () => {
    activeDir = mkdtempSync(join(tmpdir(), 'openbot-sim-cancel-expired-'))
    activeStorage = new StorageManager()
    activeStorage.setBookmaker('betfair')
    expect((await activeStorage.initialize(activeDir)).initialized).toBe(true)
    const bet = record('expired-before-cancel', 'UNMATCHED')
    bet.clientReference = 'sim-expired-cancel-ref'
    await activeStorage.saveBet(bet, 'expired-before-cancel-key')
    await activeStorage.saveSimulatedProviderOrder({
      clientReference: 'sim-expired-cancel-ref', externalBetId: 'sim-expired-cancel-order', bookmaker: 'betfair',
      accountKey: 'simulation:betfair', status: 'UNMATCHED', eventId: 'e1', marketId: 'm1',
      selectionId: 'home', side: 'BACK',
      execution: {
        requestedStake: 5, limitOdds: 2,
        bookSnapshot: { marketId: 'm1', eventId: 'e1', selectionId: 'home', status: 'OPEN',
          capturedAt: '2026-12-15T20:00:00.000Z', layOffers: [], backOffers: [] },
        matchedStake: 0, remainingStake: 5, snapshotAt: '2026-12-15T20:00:00.000Z',
        expiresAt: '2026-12-15T20:00:01.000Z', fills: []
      }
    })
    expect(await activeStorage.cancelSimulatedProviderOrder('sim-expired-cancel-order', new Date('2026-12-15T20:00:02.000Z'))).toBe(false)
    const updated = (await activeStorage.getBets({ mode: 'SIMULATION' })).find((item) => item.id === 'expired-before-cancel')
    expect(updated).toMatchObject({ status: 'LAPSED', stake: 0, externalBetId: 'sim-expired-cancel-order' })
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
