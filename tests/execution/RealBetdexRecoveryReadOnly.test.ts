import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

/**
 * E03 second independent review, finding R1/R2.
 *
 * A REAL BetDEX order restored by the read-only recovery must never be the target of an
 * automatic mutative provider operation (placement, cancellation, modification), whatever
 * path reaches it: unmatched refresh scheduler, history settlement (GUI bets list), restart,
 * reconnection, repeated recovery or recovery/settlement concurrency.
 *
 * Everything below the HTTP boundary is real: StorageManager on a temporary SQLite file,
 * OrderReconciliationService, SettlementService, the BetdexProvider singleton and the
 * BetdexApi client. Only `fetch` is replaced by a deterministic in-memory BetDEX that records
 * every request. The assertions count what the application ATTEMPTED (spies on the API and
 * provider methods plus the HTTP log), not what the mock refused.
 */

const net = vi.hoisted(() => ({
  requests: [] as Array<{ method: string; path: string }>,
  orders: new Map<string, Record<string, unknown>>(),
  trades: [] as Array<Record<string, unknown>>,
  offline: false
}))

vi.mock('../../src/betdex/BetdexCredentialStore', () => ({
  validateBetdexWalletId: () => null,
  betdexAppIdFromWalletId: (walletId: string) => walletId.split('-User-')[0],
  betdexCredentialStore: {
    initialize: () => undefined,
    retrieve: () => ({ walletId: 'E03TEST01-User-1', apiKey: 'synthetic-test-key-not-a-secret' }),
    hasCredentials: () => true
  }
}))
vi.mock('@auth/index', () => ({ authManager: { getStoredToken: vi.fn(async () => null) } }))
vi.mock('@config/index', () => ({ deriveLinksEndpoint: vi.fn(() => ''), loadConfig: vi.fn(() => ({ futoddsApiEndpoint: '' })) }))
vi.mock('@futodds/index', () => ({ futoddsClient: { getKnownGames: () => [], getBetdexLink: () => undefined } }))
vi.mock('@api/activeProvider', () => ({ getActiveBookmaker: () => 'betdex' }))
vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))
vi.mock('@browser/index', () => ({ betfairBrowser: { isConnected: () => false } }))
vi.mock('@betfair/BetfairApiExecutor', () => ({ betfairApiExecutor: {} }))
vi.mock('@magicmarkets/index', () => ({ magicApi: {}, magicMarketsProvider: {} }))
vi.mock('@fourcasters/index', () => ({ fourcastersProviders: {}, FOURCASTERS_BRANDS: [] }))
vi.mock('../../src/betional/BetionalProvider', () => ({ betionalProvider: {} }))
vi.mock('../../src/betional/BetionalSession', () => ({ betionalSession: {} }))
vi.mock('../../src/betional/betionalOrders', () => ({ betStatusFromBetional: vi.fn() }))
vi.mock('../../src/ex96/Ex96Provider', () => ({ ex96Provider: {} }))
vi.mock('../../src/ex96/Ex96Session', () => ({ ex96Session: {} }))
vi.mock('../../src/ex96/ex96Parser', () => ({ mapOfferState: vi.fn() }))

import type { BetRecord } from '@bolt-types/index'
import { StorageManager } from '@storage/index'
import { queryGet } from '../../src/storage/database'
import { betdexApi } from '../../src/betdex/BetdexApi'
import { betdexProvider, buildBetdexMarketId } from '../../src/betdex/BetdexProvider'
import { OrderReconciliationService } from '../../src/execution/OrderReconciliationService'
import { SettlementService } from '../../src/execution/SettlementService'
import { openRealGate } from '../helpers/liveGate'

const WALLET = 'E03TEST01-User-1'

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function marketsFor(orders: Array<Record<string, unknown>>) {
  return orders.map((order) => ({ id: (order.market as { _ids: string[] })._ids[0], event: { _ids: ['provider-event-1'] } }))
}

async function mockBetdex(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(String(input))
  const method = (init?.method ?? 'GET').toUpperCase()
  net.requests.push({ method, path: url.pathname })
  if (net.offline) throw new TypeError('fetch failed (synthetic connection loss)')
  if (method === 'POST' && url.pathname === '/sessions') {
    return json(200, { sessions: [{ accessToken: 'synthetic-access', accessExpiresAt: '2099-01-01T00:00:00Z' }] })
  }
  if (method === 'GET' && url.pathname === '/orders') {
    const orders = [...net.orders.values()]
    return json(200, { orders, trades: net.trades, markets: marketsFor(orders) })
  }
  const single = /^\/orders\/([^/]+)$/.exec(url.pathname)
  if (method === 'GET' && single) {
    const order = net.orders.get(decodeURIComponent(single[1]))
    if (!order) return json(404, { title: 'not found' })
    const trades = net.trades.filter((trade) => (trade.order as { _ids: string[] })._ids.includes(String(order.id)))
    return json(200, { orders: [order], trades, markets: marketsFor([order]) })
  }
  const tradesPath = /^\/orders\/([^/]+)\/trades$/.exec(url.pathname)
  if (method === 'GET' && tradesPath) {
    return json(200, { trades: net.trades.filter((trade) => (trade.order as { _ids: string[] })._ids.includes(decodeURIComponent(tradesPath[1]))) })
  }
  // Any other call (POST /orders, POST /orders/{id}/cancel, ...) is mutative: refuse it.
  return json(403, { title: 'synthetic BetDEX refuses mutating calls' })
}

function mutativeRequests() {
  return net.requests.filter((req) => !(req.method === 'GET' || (req.method === 'POST' && req.path === '/sessions')))
}

let storage: StorageManager | undefined
let dir: string | undefined
let spies: Array<ReturnType<typeof vi.spyOn>> = []

function attemptSpies() {
  return {
    apiCreate: vi.spyOn(betdexApi, 'createOrder'),
    apiCancel: vi.spyOn(betdexApi, 'cancelOrder'),
    providerCancelIfOpen: vi.spyOn(betdexProvider, 'cancelIfOpen'),
    providerCancelBet: vi.spyOn(betdexProvider, 'cancelBet'),
    providerPlace: vi.spyOn(betdexProvider, 'placeBet')
  }
}

function expectZeroMutativeAttempts(s: ReturnType<typeof attemptSpies>) {
  expect(s.providerPlace).not.toHaveBeenCalled()
  expect(s.providerCancelIfOpen).not.toHaveBeenCalled()
  expect(s.providerCancelBet).not.toHaveBeenCalled()
  expect(s.apiCreate).not.toHaveBeenCalled()
  expect(s.apiCancel).not.toHaveBeenCalled()
  expect(mutativeRequests()).toEqual([])
}

beforeEach(() => {
  net.requests.length = 0
  net.orders.clear()
  net.trades.length = 0
  net.offline = false
  vi.stubGlobal('fetch', vi.fn(mockBetdex))
  betdexApi.resetSession()
  ;(betdexProvider as unknown as { connected: boolean }).connected = true
  spies = []
})

afterEach(async () => {
  for (const spy of spies) spy.mockRestore()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  ;(betdexProvider as unknown as { connected: boolean }).connected = false
  if (storage) await storage.close()
  storage = undefined
  if (dir) rmSync(dir, { recursive: true, force: true })
  dir = undefined
})

async function openStorage(): Promise<StorageManager> {
  const manager = new StorageManager()
  manager.setBookmaker('betdex')
  expect((await manager.initialize(dir!)).initialized).toBe(true)
  await openRealGate(manager)
  return manager
}

function sqliteUtc(msAgo: number): string {
  return new Date(Date.now() - msAgo).toISOString().replace('T', ' ').slice(0, 19)
}

const HOUR = 60 * 60 * 1000

/** A REAL order left UNKNOWN by a crash between submit and response. */
async function crashedRealOrder(id: string, msAgo: number, status: 'UNKNOWN' | 'PENDING' = 'UNKNOWN', externalBetId?: string): Promise<BetRecord> {
  const marketId = buildBetdexMarketId('provider-event-1', `market-${id}`, `outcome-${id}`)
  const clientReference = betdexProvider.createClientReference({ eventId: `local-event-${id}`, marketId, selectionId: `outcome-${id}` } as any)
  const bet: BetRecord = {
    id, clientReference, strategyId: 'strategy-missing', strategyName: 'Recovery',
    eventId: `local-event-${id}`, eventName: 'Home v Away', marketId, marketName: 'Match Odds',
    selectionId: `outcome-${id}`, selectionName: 'Home', side: 'BACK', odds: 2, stake: 10,
    status, mode: 'REAL', placedAt: sqliteUtc(msAgo), externalBetId
  }
  await storage!.saveBet(bet, `dup-${id}`)
  return bet
}

/** The provider still holds the order open (Unmatched / PartiallyMatched / Pending). */
function openProviderOrder(bet: BetRecord, orderId: string, status: 'Unmatched' | 'PartiallyMatched' | 'Pending') {
  const matched = status === 'PartiallyMatched' ? 4 : 0
  net.orders.set(orderId, {
    id: orderId, walletId: WALLET, reference: bet.clientReference, side: 'For',
    outcomeId: bet.selectionId, stake: 10, price: 2, stakeUnmatched: 10 - matched, stakeVoided: 0,
    status, market: { _ids: [bet.marketId.split('|')[2]] }
  })
  if (matched > 0) net.trades.push({ id: `trade-${orderId}`, order: { _ids: [orderId] }, side: 'For', price: 2, stake: matched })
}

const reconcile = () => new OrderReconciliationService().reconcile(storage!, betdexProvider, 'REAL', WALLET)

/** Every automatic path that reaches the settlement service: the 10 s unmatched refresh
 * (AppOrchestrator.startUnmatchedRefresh) and the history settlement run by bets:list
 * (AppOrchestrator.reconcileHistoryInBackground → refreshUnmatchedBets + settleOpenBets). */
async function runAllAutomaticSettlementPaths(settlement: SettlementService, cycles = 3) {
  for (let i = 0; i < cycles; i++) {
    await settlement.refreshUnmatchedBets(storage!)
    await settlement.settleOpenBets(storage!, [])
  }
}

async function row(id: string) {
  return (await storage!.getBets({ mode: 'REAL' })).find((item) => item.id === id)!
}

function recoveredMarker(id: string): unknown {
  try {
    return queryGet<{ recovered_at: string | null }>('SELECT recovered_at FROM bets WHERE id = ?', [id])?.recovered_at
  } catch (error) {
    // Pre-fix schema (no migration 020): report the marker as absent instead of crashing,
    // so the failure on the defective commit points at the behaviour under test.
    if (/no such column: recovered_at/.test(String(error))) return null
    throw error
  }
}

describe('E03 R1 — a recovered open BetDEX order is never auto-cancelled', () => {
  const cases: Array<{ name: string; status: 'Unmatched' | 'PartiallyMatched' | 'Pending'; msAgo: number; expected: string }> = [
    { name: 'Unmatched, not yet expired', status: 'Unmatched', msAgo: 0, expected: 'UNMATCHED' },
    { name: 'Unmatched, expired', status: 'Unmatched', msAgo: HOUR, expected: 'UNMATCHED' },
    { name: 'PartiallyMatched, not yet expired', status: 'PartiallyMatched', msAgo: 0, expected: 'ACCEPTED' },
    { name: 'PartiallyMatched, expired (open residual)', status: 'PartiallyMatched', msAgo: HOUR, expected: 'ACCEPTED' },
    { name: 'Pending, expired', status: 'Pending', msAgo: HOUR, expected: 'UNMATCHED' }
  ]

  for (const testCase of cases) {
    it(`${testCase.name}: stays visible, counted and read-only on every automatic path`, async () => {
      dir = mkdtempSync(join(tmpdir(), 'openbot-e03-r1-'))
      storage = await openStorage()
      const bet = await crashedRealOrder('r1', testCase.msAgo)
      openProviderOrder(bet, 'bdx-open-1', testCase.status)
      const s = attemptSpies()

      expect(await reconcile()).toMatchObject({ scanned: 1, reconciled: 1, unresolved: 0 })
      expect(await row(bet.id)).toMatchObject({ status: testCase.expected, externalBetId: 'bdx-open-1' })

      await runAllAutomaticSettlementPaths(new SettlementService())

      expectZeroMutativeAttempts(s)
      expect(recoveredMarker(bet.id)).toBeTruthy()
      // Still visible, monitored (read-only GETs happened) and counted in exposure.
      expect(await row(bet.id)).toMatchObject({ status: testCase.expected, externalBetId: 'bdx-open-1', stake: 10 })
      expect(await storage.getOpenExposure()).toBe(10)
      expect(net.requests.some((req) => req.method === 'GET' && req.path === '/orders/bdx-open-1')).toBe(true)
    })
  }

  it('survives a restart: the marker is persisted and the restarted app makes zero mutative attempts', async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-e03-r1-restart-'))
    storage = await openStorage()
    const bet = await crashedRealOrder('restart', HOUR)
    openProviderOrder(bet, 'bdx-open-2', 'Unmatched')
    const s = attemptSpies()
    expect(await reconcile()).toMatchObject({ reconciled: 1 })

    await storage.close()
    storage = await openStorage()
    expect(await reconcile()).toMatchObject({ scanned: 0 })
    await runAllAutomaticSettlementPaths(new SettlementService())

    expectZeroMutativeAttempts(s)
    expect(recoveredMarker(bet.id)).toBeTruthy()
    expect(await row(bet.id)).toMatchObject({ status: 'UNMATCHED', externalBetId: 'bdx-open-2' })
    expect(await storage.getOpenExposure()).toBe(10)
  })

  it('repeated recovery runs are idempotent and keep the original marker', async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-e03-r1-repeat-'))
    storage = await openStorage()
    const bet = await crashedRealOrder('repeat', HOUR)
    openProviderOrder(bet, 'bdx-open-3', 'PartiallyMatched')
    const s = attemptSpies()
    expect(await reconcile()).toMatchObject({ reconciled: 1 })
    const marker = recoveredMarker(bet.id)
    for (let i = 0; i < 3; i++) expect(await reconcile()).toMatchObject({ scanned: 0, reconciled: 0 })
    await runAllAutomaticSettlementPaths(new SettlementService())
    expectZeroMutativeAttempts(s)
    expect(marker).toBeTruthy()
    expect(recoveredMarker(bet.id)).toBe(marker)
  })

  it('provider disconnect, connection loss and reconnection never trigger a mutative call', async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-e03-r1-network-'))
    storage = await openStorage()
    const bet = await crashedRealOrder('network', HOUR)
    openProviderOrder(bet, 'bdx-open-4', 'Unmatched')
    const s = attemptSpies()
    expect(await reconcile()).toMatchObject({ reconciled: 1 })
    const settlement = new SettlementService()

    ;(betdexProvider as unknown as { connected: boolean }).connected = false
    await runAllAutomaticSettlementPaths(settlement, 1)
    ;(betdexProvider as unknown as { connected: boolean }).connected = true
    net.offline = true
    await settlement.refreshUnmatchedBets(storage)
    net.offline = false
    betdexApi.resetSession()
    await runAllAutomaticSettlementPaths(settlement)

    expectZeroMutativeAttempts(s)
    expect(await row(bet.id)).toMatchObject({ status: 'UNMATCHED', externalBetId: 'bdx-open-4' })
  }, 20000)

  it('recovery and settlement running concurrently on a PENDING row with a provider id make zero mutative attempts', async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-e03-r1-race-'))
    storage = await openStorage()
    const bet = await crashedRealOrder('race', HOUR, 'PENDING', 'bdx-open-5')
    openProviderOrder(bet, 'bdx-open-5', 'Unmatched')
    const s = attemptSpies()
    const settlement = new SettlementService()

    await Promise.all([
      settlement.refreshUnmatchedBets(storage),
      reconcile(),
      settlement.settleOpenBets(storage, []),
      settlement.refreshUnmatchedBets(storage)
    ])
    await runAllAutomaticSettlementPaths(settlement)

    expectZeroMutativeAttempts(s)
    expect(await row(bet.id)).toMatchObject({ externalBetId: 'bdx-open-5' })
    expect(await storage.getOpenExposure()).toBe(10)
  })

  it('a recovered order is still updated and settled from provider read-only evidence', async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-e03-r1-settle-'))
    storage = await openStorage()
    const bet = await crashedRealOrder('settle', HOUR)
    openProviderOrder(bet, 'bdx-open-6', 'PartiallyMatched')
    const s = attemptSpies()
    expect(await reconcile()).toMatchObject({ reconciled: 1 })
    const settlement = new SettlementService()
    await runAllAutomaticSettlementPaths(settlement, 1)

    // The provider later closes the residual itself and settles the matched part.
    const order = net.orders.get('bdx-open-6')!
    net.orders.set('bdx-open-6', { ...order, status: 'Won', stakeUnmatched: 0, stakeVoided: 6 })
    net.trades[0] = { ...net.trades[0], profitLoss: 4 }
    await runAllAutomaticSettlementPaths(settlement)

    expectZeroMutativeAttempts(s)
    const settled = await row(bet.id)
    expect(settled.status).toBe('SETTLED')
    expect(settled.result).toBeCloseTo(3.96, 2)
    expect(await storage.getOpenExposure()).toBe(0)
  })

  it('control: a normally placed (non-recovered) REAL order past its duration is still cancelled, so the probe detects cancellations', async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-e03-r1-control-'))
    storage = await openStorage()
    const bet = await crashedRealOrder('control', HOUR, 'UNKNOWN')
    // Simulate the pre-existing in-session lifecycle: the placement itself returned UNMATCHED.
    await storage.updateBetStatus(bet.id, 'UNMATCHED', undefined, 'bdx-open-7')
    openProviderOrder(bet, 'bdx-open-7', 'Unmatched')
    const s = attemptSpies()

    await new SettlementService().refreshUnmatchedBets(storage)

    expect(recoveredMarker(bet.id)).toBeFalsy()
    expect(s.providerCancelIfOpen).toHaveBeenCalledWith('bdx-open-7', expect.any(String))
    expect(mutativeRequests()).toEqual([{ method: 'POST', path: '/orders/bdx-open-7/cancel' }])
  })
})
