import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

const mocks = vi.hoisted(() => ({ findOrder: vi.fn(), readOrder: vi.fn(), createOrder: vi.fn(), cancelOrder: vi.fn() }))
vi.mock('../../src/betdex/BetdexApi', () => ({ betdexApi: { walletId: 'wallet-test-1', findOrderByReference: mocks.findOrder, createOrder: mocks.createOrder, cancelOrder: mocks.cancelOrder } }))
vi.mock('../../src/betdex/BetdexCredentialStore', () => ({ betdexCredentialStore: {} }))
vi.mock('@auth/index', () => ({ authManager: {} }))
vi.mock('@config/index', () => ({ deriveLinksEndpoint: vi.fn(), loadConfig: vi.fn() }))
vi.mock('@futodds/index', () => ({ futoddsClient: {} }))
vi.mock('@api/activeProvider', () => ({ getActiveBookmaker: () => 'betdex' }))
vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))
vi.mock('@browser/index', () => ({ betfairBrowser: { isConnected: () => false } }))
vi.mock('@betfair/BetfairApiExecutor', () => ({ betfairApiExecutor: {} }))
vi.mock('@magicmarkets/index', () => ({ magicApi: {}, magicMarketsProvider: {} }))
vi.mock('@betdex/index', () => ({ betdexProvider: { isConnected: () => true, readOrder: mocks.readOrder } }))
vi.mock('@fourcasters/index', () => ({ fourcastersProviders: {}, FOURCASTERS_BRANDS: [] }))
vi.mock('../../src/betional/BetionalProvider', () => ({ betionalProvider: {} }))
vi.mock('../../src/betional/BetionalSession', () => ({ betionalSession: {} }))
vi.mock('../../src/betional/betionalOrders', () => ({ betStatusFromBetional: vi.fn() }))
vi.mock('../../src/ex96/Ex96Provider', () => ({ ex96Provider: {} }))
vi.mock('../../src/ex96/Ex96Session', () => ({ ex96Session: {} }))
vi.mock('../../src/ex96/ex96Parser', () => ({ mapOfferState: vi.fn() }))

import type { BetRecord } from '@bolt-types/index'
import { StorageManager } from '@storage/index'
import { BetdexProvider, buildBetdexMarketId } from '../../src/betdex/BetdexProvider'
import { OrderReconciliationService } from '../../src/execution/OrderReconciliationService'
import { SettlementService } from '../../src/execution/SettlementService'

let storage: StorageManager | undefined
let dir: string | undefined

beforeEach(() => {
  mocks.findOrder.mockReset()
  mocks.readOrder.mockReset()
  mocks.createOrder.mockReset()
  mocks.cancelOrder.mockReset()
})

afterEach(async () => {
  if (storage) await storage.close()
  storage = undefined
  if (dir) rmSync(dir, { recursive: true, force: true })
  dir = undefined
})

async function openStorage(): Promise<StorageManager> {
  const manager = new StorageManager()
  manager.setBookmaker('betdex')
  expect((await manager.initialize(dir!)).initialized).toBe(true)
  return manager
}

function connectedProvider(): BetdexProvider {
  const provider = new BetdexProvider()
  ;(provider as unknown as { connected: boolean }).connected = true
  return provider
}

async function crashedRealOrder(provider: BetdexProvider): Promise<BetRecord> {
  const marketId = buildBetdexMarketId('provider-event-1', 'market-1', 'outcome-1')
  const clientReference = provider.createClientReference({ eventId: 'local-event-1', marketId, selectionId: 'outcome-1' } as any)
  const bet: BetRecord = {
    id: 'real-crash-1', clientReference, strategyId: 'strategy-1', strategyName: 'Recovery',
    eventId: 'local-event-1', eventName: 'Home v Away', marketId, marketName: 'Match Odds',
    selectionId: 'outcome-1', selectionName: 'Home', side: 'BACK', odds: 2, stake: 10,
    status: 'UNKNOWN', mode: 'REAL', placedAt: new Date().toISOString().replace('T', ' ').slice(0, 19)
  }
  await storage!.saveBet(bet, 'real-crash-key')
  return bet
}

function providerOrder(reference: string, order: Record<string, unknown>, trades: Array<Record<string, unknown>> = []) {
  return {
    orders: [{ id: 'bdx-order-1', walletId: 'wallet-test-1', reference, side: 'For', outcomeId: 'outcome-1', stake: 10, price: 2, market: { _ids: ['market-1'] }, ...order }],
    trades,
    markets: [{ id: 'market-1', event: { _ids: ['provider-event-1'] } }]
  }
}

const reconcile = (provider: BetdexProvider) =>
  new OrderReconciliationService().reconcile(storage!, provider, 'REAL', 'wallet-test-1')

describe('E03 REAL BetDEX recovery of a partially matched, then cancelled order', () => {
  it('keeps matched exposure, survives restart, settles once and never re-places the order', async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-e03-betdex-partial-'))
    storage = await openStorage()
    const provider = connectedProvider()
    const bet = await crashedRealOrder(provider)
    expect(await storage.getOpenExposure()).toBe(10)

    mocks.findOrder.mockResolvedValue(providerOrder(bet.clientReference!, { status: 'Cancelled', stakeUnmatched: 0, stakeVoided: 6 }, [
      { order: { _ids: ['bdx-order-1'] }, stake: 4, price: 2 }
    ]))
    const report = await reconcile(provider)
    expect(report).toMatchObject({ scanned: 1, reconciled: 1, unresolved: 0 })

    const recovered = (await storage.getBets({ mode: 'REAL' })).find((row) => row.id === bet.id)!
    expect(recovered).toMatchObject({ status: 'ACCEPTED', externalBetId: 'bdx-order-1', stake: 10, clientReference: bet.clientReference })
    // The requested stake is kept apart from the matched one, the only one still at risk (RC-C02).
    expect(recovered).toMatchObject({ matchedStake: 4, remainingStake: 0 })
    expect(await storage.getOpenExposure()).toBe(4)
    expect((await storage.getRealBetsToReconcile()).map((row) => row.id)).toEqual([bet.id])

    // Restart: the recovered state and exposure persist and the recovery is not repeated.
    await storage.close()
    storage = await openStorage()
    expect(await storage.getOpenExposure()).toBe(4)
    const again = await reconcile(provider)
    expect(again).toMatchObject({ scanned: 0, reconciled: 0 })
    expect(mocks.findOrder).toHaveBeenCalledTimes(1)

    // Settlement after recovery uses the provider's matched quantity once.
    mocks.readOrder.mockResolvedValue({ status: 'SETTLED', open: false, profit: 3.96, matchedStake: 4, matchedOdds: 2 })
    const settlement = new SettlementService()
    expect(await (settlement as any).refreshBetdexOrders(storage)).toBe(1)
    expect(await (settlement as any).refreshBetdexOrders(storage)).toBe(0)
    const settled = (await storage.getBets({ mode: 'REAL' })).find((row) => row.id === bet.id)!
    expect(settled).toMatchObject({ status: 'SETTLED', result: 3.96, externalBetId: 'bdx-order-1' })
    expect(await storage.getOpenExposure()).toBe(0)
    expect(mocks.readOrder).toHaveBeenCalledTimes(1)
    // Never re-placed or cancelled: no placement / cancellation was even attempted.
    expect(mocks.createOrder).not.toHaveBeenCalled()
    expect(mocks.cancelOrder).not.toHaveBeenCalled()
  })

  it('closes a cancelled order without fills with zero result and releases exposure', async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-e03-betdex-nofill-'))
    storage = await openStorage()
    const provider = connectedProvider()
    const bet = await crashedRealOrder(provider)
    mocks.findOrder.mockResolvedValue(providerOrder(bet.clientReference!, { status: 'Cancelled', stakeUnmatched: 0, stakeVoided: 10 }))

    expect(await reconcile(provider)).toMatchObject({ reconciled: 1 })
    const closed = (await storage.getBets({ mode: 'REAL' })).find((row) => row.id === bet.id)!
    expect(closed).toMatchObject({ status: 'LAPSED', result: 0, externalBetId: 'bdx-order-1' })
    expect(await storage.getOpenExposure()).toBe(0)
    // Duplicate protection still holds: the closed row keeps its identity.
    expect(await storage.getBetByDuplicationKey('real-crash-key')).toMatchObject({ id: bet.id })
  })

  it('leaves the row UNKNOWN on empty, contradictory or ambiguous provider answers', async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-e03-betdex-ambiguous-'))
    storage = await openStorage()
    const provider = connectedProvider()
    const bet = await crashedRealOrder(provider)
    const answers = [
      null,
      undefined,
      providerOrder(bet.clientReference!, { status: 'Cancelled', walletId: 'other-wallet' }),
      providerOrder(bet.clientReference!, { status: 'Matched', outcomeId: 'other-outcome' }),
      { ...providerOrder(bet.clientReference!, { status: 'Matched' }), orders: [
        ...providerOrder(bet.clientReference!, { status: 'Matched' }).orders,
        ...providerOrder(bet.clientReference!, { id: 'bdx-order-2', status: 'Matched' }).orders
      ] }
    ]
    for (const answer of answers) {
      mocks.findOrder.mockResolvedValueOnce(answer)
      const report = await reconcile(provider)
      expect(report.reconciled).toBe(0)
    }
    const row = (await storage.getBets({ mode: 'REAL' })).find((item) => item.id === bet.id)!
    expect(row).toMatchObject({ status: 'UNKNOWN' })
    expect(row.externalBetId).toBeFalsy()
    expect(await storage.getOpenExposure()).toBe(10)
  })
})
