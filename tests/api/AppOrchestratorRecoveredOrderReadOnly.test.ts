import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { setTimeout as realSleep } from 'timers/promises'

/**
 * E03 third independent review, finding N1 (owner's R2 criterion at orchestrator level).
 *
 * Drives the REAL AppOrchestrator — initialize, the 10 s unmatched refresh scheduler, the 15 s
 * REAL read-only reconciliation scheduler, bets:list (getBets → history settlement), SIM/REAL
 * mode switches, bot start/stop, bookmaker switch away and back, BetDEX connection loss and
 * restore, shutdown and restart — on top of the real execution engine, settlement service,
 * storage (temporary SQLite file), BetDEX credential store, BetdexProvider and BetdexApi.
 *
 * Only external boundaries are replaced: Electron, the Futodds client/auth (no tips, no games),
 * browser-based houses (Betfair/Betional/96EX sessions) and `fetch`, served by a deterministic
 * in-memory BetDEX that records every request. The assertions count what the application
 * ATTEMPTED: spies on placeBet/cancelBet/cancelIfOpen of every provider, on the BetDEX API
 * createOrder/cancelOrder, and the HTTP log (any non-GET other than the session login).
 */

const h = vi.hoisted(() => ({
  dir: '',
  requests: [] as Array<{ method: string; host: string; path: string }>,
  orders: new Map<string, Record<string, unknown>>(),
  trades: [] as Array<Record<string, unknown>>,
  offline: false
}))

vi.mock('@execution/SimulationOrderAdapter', async (importActual) => {
  const actual = await importActual<typeof import('../../src/execution/SimulationOrderAdapter')>()
  return { ...actual, setSimulationClosing: vi.fn(actual.setSimulationClosing) }
})
vi.mock('electron', () => ({
  app: { getPath: () => h.dir, getVersion: () => '0.0.0-test', isPackaged: false },
  BrowserWindow: { getAllWindows: () => [] },
  shell: { openExternal: async () => undefined },
  ipcMain: { handle: () => undefined, on: () => undefined },
  session: { fromPartition: () => ({}), defaultSession: {} },
  safeStorage: {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => 'gnome_libsecret',
    encryptString: (value: string) => Buffer.from(`test:${value}`, 'utf8'),
    decryptString: (value: Buffer) => value.toString('utf8').replace(/^test:/, '')
  }
}))
vi.mock('@logging/index', () => ({
  logger: { info: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), setMinLevel: vi.fn(), getHistory: () => [] }
}))
vi.mock('@auth/index', () => ({
  authManager: {
    initialize: () => undefined,
    getTokenStatus: () => ({ current: { label: 'x', state: 'none', backend: 'x' }, all: [] }),
    subscribe: () => () => undefined,
    setBookmaker: () => undefined,
    isAuthorized: () => true,
    restoreSession: async () => ({ valid: false }),
    getStoredToken: async () => 'synthetic-futodds-token',
    startPeriodicRefresh: () => undefined,
    stopPeriodicRefresh: () => undefined
  }
}))
vi.mock('@futodds/index', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  futoddsClient: {
    // The bot polls Futodds: deliver one empty cycle (no games → no signals).
    startPolling: (_endpoint: string, _token: string, _interval: number, onGames: (games: unknown[]) => void) => onGames([]),
    stopPolling: () => undefined,
    stopUpcomingPolling: () => undefined,
    startUpcomingPolling: () => undefined,
    setCachedGames: () => undefined,
    setCachedUpcomingGames: () => undefined,
    getCachedUpcomingGames: () => [],
    getCachedGames: () => [],
    getKnownGames: () => [],
    fetchLiveGames: async () => [],
    fetchUpcomingGames: async () => [],
    enrichHouseLinks: async () => undefined,
    getLastPollAt: () => null,
    getBetdexLink: () => undefined,
    getBetionalLink: () => undefined,
    getFourcastersLink: () => undefined,
    getMagicLink: () => undefined
  }
}))
vi.mock('../../src/tips/TipsService', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  tipsService: {
    start: () => undefined, stop: () => undefined,
    disableTipsAlreadyUsedInBets: async () => 0, disableTipAfterBet: async () => undefined
  }
}))
vi.mock('@browser/index', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  betfairBrowser: {
    isConnected: () => false,
    setAutoReloginEnabled: () => undefined,
    shutdownBrowser: async () => undefined,
    enableNetworkDebug: () => undefined,
    ensureSession: async () => undefined,
    getStatus: () => ({ status: 'disconnected' })
  }
}))
vi.mock('../../src/betional/index', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  betionalSession: { setAutoReloginEnabled: () => undefined, close: async () => undefined, getStatus: () => ({ status: 'disconnected' }) }
}))
vi.mock('../../src/ex96/index', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ex96Session: { setAutoReloginEnabled: () => undefined, close: async () => undefined, getStatus: () => ({ status: 'disconnected' }) }
}))

import type { BetRecord } from '@bolt-types/index'
import { setSimulationClosing } from '../../src/execution/SimulationOrderAdapter'
import { AppOrchestrator } from '../../src/api/AppOrchestrator'
import { PROVIDERS } from '../../src/api/activeProvider'
import { storageManager } from '@storage/index'
import { executionEngine, settlementService } from '@execution/index'
import { queryGet } from '../../src/storage/database'
import { betdexApi } from '../../src/betdex/BetdexApi'
import { betdexProvider, buildBetdexMarketId } from '../../src/betdex/BetdexProvider'

const WALLET = 'E03TEST01-User-1'
const API_KEY = 'synthetic-test-key-not-a-secret'
const HOUR = 60 * 60 * 1000

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function marketsFor(orders: Array<Record<string, unknown>>) {
  return orders.map((order) => ({ id: (order.market as { _ids: string[] })._ids[0], event: { _ids: ['provider-event-1'] } }))
}

async function mockNetwork(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(typeof input === 'string' || input instanceof URL ? String(input) : input.url)
  const method = (init?.method ?? 'GET').toUpperCase()
  h.requests.push({ method, host: url.host, path: url.pathname })
  if (url.host !== 'prod.api.btdx.io') throw new Error(`test: network disabled for ${url.host}`)
  if (h.offline) throw new TypeError('fetch failed (synthetic connection loss)')
  if (method === 'POST' && url.pathname === '/sessions') {
    return json(200, { sessions: [{ accessToken: 'synthetic-access', accessExpiresAt: '2099-01-01T00:00:00Z' }] })
  }
  if (method !== 'GET') return json(403, { title: 'synthetic BetDEX refuses mutating calls' })
  if (url.pathname === `/wallets/${WALLET}`) return json(200, { wallets: [{ balances: [{ currencyId: 'USDC', balanceAvailable: 100 }] }] })
  if (url.pathname === '/orders') {
    const orders = [...h.orders.values()]
    return json(200, { orders, trades: h.trades, markets: marketsFor(orders) })
  }
  const single = /^\/orders\/([^/]+)$/.exec(url.pathname)
  if (single) {
    const order = h.orders.get(decodeURIComponent(single[1]))
    if (!order) return json(404, { title: 'not found' })
    const trades = h.trades.filter((trade) => (trade.order as { _ids: string[] })._ids.includes(String(order.id)))
    return json(200, { orders: [order], trades, markets: marketsFor([order]) })
  }
  return json(404, { title: 'not in mock' })
}

/** Every non-GET request except the BetDEX session login is a mutative attempt. */
function mutativeRequests() {
  return h.requests.filter((req) => !(req.method === 'GET' || (req.method === 'POST' && req.path === '/sessions')))
}

function attemptSpies() {
  const providerSpies = Object.values(PROVIDERS).flatMap((provider) => {
    const target = provider as unknown as Record<string, unknown>
    return (['placeBet', 'cancelBet', 'cancelIfOpen'] as const)
      .filter((name) => typeof target[name] === 'function')
      .map((name) => vi.spyOn(target as Record<string, (...args: unknown[]) => unknown>, name))
  })
  return {
    providerSpies,
    betdexCancelIfOpen: vi.spyOn(betdexProvider, 'cancelIfOpen'),
    apiCreate: vi.spyOn(betdexApi, 'createOrder'),
    apiCancel: vi.spyOn(betdexApi, 'cancelOrder')
  }
}

function expectZeroMutativeAttempts(spies: ReturnType<typeof attemptSpies>) {
  for (const spy of spies.providerSpies) expect(spy).not.toHaveBeenCalled()
  expect(spies.apiCreate).not.toHaveBeenCalled()
  expect(spies.apiCancel).not.toHaveBeenCalled()
  expect(mutativeRequests()).toEqual([])
}

function sqliteUtc(msAgo: number): string {
  return new Date(Date.now() - msAgo).toISOString().replace('T', ' ').slice(0, 19)
}

/** A REAL row left by a crash: UNKNOWN (or PENDING with the provider id already stored). */
async function crashedRealOrder(id: string, msAgo: number, status: 'UNKNOWN' | 'PENDING' | 'UNMATCHED', externalBetId?: string): Promise<BetRecord> {
  const marketId = buildBetdexMarketId('provider-event-1', `market-${id}`, `outcome-${id}`)
  const clientReference = betdexProvider.createClientReference({ eventId: `local-event-${id}`, marketId, selectionId: `outcome-${id}` } as any)
  const bet: BetRecord = {
    id, clientReference, strategyId: 'strategy-missing', strategyName: 'Recovery',
    eventId: `local-event-${id}`, eventName: 'Home v Away', marketId, marketName: 'Match Odds',
    selectionId: `outcome-${id}`, selectionName: 'Home', side: 'BACK', odds: 2, stake: 10,
    status, mode: 'REAL', placedAt: sqliteUtc(msAgo), externalBetId
  }
  await storageManager.saveBet(bet, `dup-${id}`)
  return bet
}

function openProviderOrder(bet: BetRecord, orderId: string, status: 'Unmatched' | 'PartiallyMatched') {
  const matched = status === 'PartiallyMatched' ? 4 : 0
  h.orders.set(orderId, {
    id: orderId, walletId: WALLET, reference: bet.clientReference, side: 'For',
    outcomeId: bet.selectionId, stake: 10, price: 2, stakeUnmatched: 10 - matched, stakeVoided: 0,
    status, market: { _ids: [bet.marketId.split('|')[2]] }
  })
  if (matched > 0) h.trades.push({ id: `trade-${orderId}`, order: { _ids: [orderId] }, side: 'For', price: 2, stake: matched })
}

/** Advance the (faked) scheduler clock while letting real I/O (sql.js file writes) complete. */
async function elapse(ms: number) {
  for (let done = 0; done < ms; done += 1000) {
    await vi.advanceTimersByTimeAsync(1000)
    await idle()
  }
}

/**
 * Let in-flight background work finish. The cross-process order lock backs off with real 25 ms
 * sleeps (timers/promises, not faked), while BetDEX retry backoffs use the faked clock: give
 * both small steps until nothing is in flight.
 */
async function idle(beforeStep: () => void = () => undefined) {
  for (let i = 0; i < 3000; i++) {
    beforeStep()
    if (pendingWork === 0) return
    await vi.advanceTimersByTimeAsync(100)
    await realSleep(2)
  }
  throw new Error(`test: background work still in flight (${pendingWork})`)
}

/** Await an orchestrator call while the faked timers keep running. */
async function drive<T>(promise: Promise<T>): Promise<T> {
  let settled = false
  const result = promise.finally(() => { settled = true })
  for (let i = 0; i < 2000 && !settled; i++) {
    await vi.advanceTimersByTimeAsync(10)
    await realSleep(2)
  }
  if (!settled) throw new Error('test: orchestrator call did not settle')
  return result
}

/** bets:list as the GUI calls it, then wait for the background history settlement. */
async function openBetsList(orchestrator: AppOrchestrator) {
  await drive(orchestrator.getBets({ mode: 'REAL' }))
  const inflight = (orchestrator as unknown as { historyReconcileInflight: Promise<void> | null }).historyReconcileInflight
  if (inflight) await drive(inflight)
}

/** In-flight background work started by the schedulers (counted so teardown can wait for it). */
let pendingWork = 0
function trackPendingWork() {
  for (const [target, name] of [
    [settlementService, 'refreshUnmatchedBets'],
    [settlementService, 'settleOpenBets'],
    [executionEngine, 'reconcileRealOrders'],
    [executionEngine, 'reconcileSimulationOrders'],
    // Every operation under the order lock reloads the database: none may outlive a test step.
    [storageManager, 'withOrderExecutionLock']
  ] as const) {
    const original = (target as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>)[name].bind(target)
    vi.spyOn(target as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>, name).mockImplementation(async (...args: unknown[]) => {
      pendingWork++
      try { return await original(...args) } finally { pendingWork-- }
    })
  }
}

/**
 * Stop an orchestrator the way the process exit does: no scheduler keeps running and no
 * background work is left in flight. (In production the 10 s unmatched-refresh timer dies with
 * the process; in a single test process it must be cleared explicitly.)
 */
async function disposeOrchestrator(o: AppOrchestrator) {
  const internals = o as unknown as { unmatchedRefreshTimer: ReturnType<typeof setTimeout> | null; historyReconcileInflight: Promise<void> | null }
  ;(o as unknown as { realOrderReconciliation: { stop(): void } }).realOrderReconciliation.stop()
  const clearRefreshTimer = () => {
    if (internals.unmatchedRefreshTimer) clearTimeout(internals.unmatchedRefreshTimer)
    internals.unmatchedRefreshTimer = null
  }
  await idle(clearRefreshTimer)
  if (internals.historyReconcileInflight) await drive(internals.historyReconcileInflight)
  if (internals.unmatchedRefreshTimer) clearTimeout(internals.unmatchedRefreshTimer)
  internals.unmatchedRefreshTimer = null
  expect(pendingWork).toBe(0)
  vi.mocked(setSimulationClosing).mockClear()
  await drive(o.shutdown())
  // RC-D05: a paper order still in its delay is closed, not left PENDING.
  expect(setSimulationClosing).toHaveBeenCalledExactlyOnceWith(true)
  }

/** RC-B03: the saved REAL is confirmed, so zero mutations is due to the recovery guard and not to the gate. */
function confirmReal(o: AppOrchestrator) {
  o.setOperationMode('REAL', true)
  expect(o.getRealGate()).toEqual({ live: true, mode: 'REAL', operative: true })
}

async function startedOrchestrator(): Promise<AppOrchestrator> {
  const orchestrator = new AppOrchestrator()
  await drive(orchestrator.initialize())
  await idle()
  return orchestrator
}

async function rowState(id: string) {
  // SELECT * so that the same file also runs (and fails on behaviour) against a pre-marker schema.
  const row = queryGet<{ status: string; recovered_at?: string | null; external_bet_id: string | null }>(
    'SELECT * FROM bets WHERE id = ?', [id]
  )
  return row
}

let orchestrator: AppOrchestrator | null = null

beforeEach(() => {
  h.dir = mkdtempSync(join(tmpdir(), 'openbot-e03-orch-'))
  h.requests.length = 0
  h.orders.clear()
  h.trades.length = 0
  h.offline = false
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
  vi.stubGlobal('fetch', vi.fn(mockNetwork))
  pendingWork = 0
  trackPendingWork()
})

afterEach(async () => {
  try {
    if (orchestrator) await disposeOrchestrator(orchestrator)
  } finally {
    orchestrator = null
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    rmSync(h.dir, { recursive: true, force: true })
  }
})

/** Seed the crash rows and the open provider orders, select BetDEX in REAL with credentials. */
async function seedRecoveredScenario(o: AppOrchestrator) {
  // Settings are stored per house: persist REAL as the BetDEX default mode.
  storageManager.setBookmaker('betdex')
  await drive(o.saveSettings({ defaultMode: 'REAL', autoStartBot: false }))
  await drive(o.setLive(true, 'ATIVAR LIVE'))
  expect((await drive(o.storeBetdexCredentials(WALLET, API_KEY))).valid).toBe(true)
  const e = await crashedRealOrder('E', HOUR, 'UNKNOWN') // Unmatched, expired
  const f = await crashedRealOrder('F', HOUR, 'UNKNOWN') // PartiallyMatched, expired
  const g = await crashedRealOrder('G', 0, 'UNKNOWN') // Unmatched, fresh
  const hh = await crashedRealOrder('H', 0, 'UNKNOWN') // PartiallyMatched, fresh
  const i = await crashedRealOrder('I', HOUR, 'PENDING', 'bdx-I') // PENDING with provider id, expired
  openProviderOrder(e, 'bdx-E', 'Unmatched')
  openProviderOrder(f, 'bdx-F', 'PartiallyMatched')
  openProviderOrder(g, 'bdx-G', 'Unmatched')
  openProviderOrder(hh, 'bdx-H', 'PartiallyMatched')
  openProviderOrder(i, 'bdx-I', 'Unmatched')
}

const RECOVERED = ['E', 'F', 'G', 'H', 'I']

async function expectRecoveredOpenAndMarked(checkMarker = true) {
  const expected: Record<string, string> = { E: 'UNMATCHED', F: 'ACCEPTED', G: 'UNMATCHED', H: 'ACCEPTED', I: 'UNMATCHED' }
  for (const id of RECOVERED) {
    const row = await rowState(id)
    expect(row?.status, `row ${id}`).toBe(expected[id])
    expect(row?.external_bet_id, `row ${id}`).toBe(`bdx-${id}`)
    if (checkMarker) expect(row?.recovered_at, `row ${id} recovered_at`).toBeTruthy()
  }
  // Still open at the provider (nothing cancelled them) and still in the open exposure.
  for (const id of RECOVERED) expect(h.orders.get(`bdx-${id}`)?.status).toMatch(/Unmatched|PartiallyMatched/)
  const open = (await storageManager.getBets({ mode: 'REAL' })).filter((bet) => RECOVERED.includes(bet.id))
  expect(open.map((bet) => bet.status).every((status) => status === 'UNMATCHED' || status === 'ACCEPTED')).toBe(true)
}

describe('AppOrchestrator: recovered BetDEX orders stay read-only on every automatic path (E03 N1)', () => {
  it('never attempts placement, cancellation or modification across schedulers, bets:list, SIM/REAL, bot on/off, provider switch, connection loss and restart', async () => {
    orchestrator = await startedOrchestrator()
    await seedRecoveredScenario(orchestrator)
    const spies = attemptSpies()

    // Mutative attempts are counted per phase, so a regression shows which automatic path made it.
    const attempts: Record<string, number> = {}
    let counted = 0
    const checkpoint = (phase: string) => {
      const total =
        spies.providerSpies.reduce((sum, spy) => sum + spy.mock.calls.length, 0) +
        spies.apiCreate.mock.calls.length + spies.apiCancel.mock.calls.length + mutativeRequests().length
      attempts[phase] = total - counted
      counted = total
    }

    // 1. Select BetDEX (REAL from persisted settings): REAL read-only scheduler + 10 s unmatched refresh.
    expect(await drive(orchestrator.selectBookmaker('betdex'))).toBe('REAL')
    confirmReal(orchestrator)
    await elapse(35_000)
    checkpoint('1 select BetDEX REAL: recovery + unmatched refresh scheduler')
    await expectRecoveredOpenAndMarked(false) // recovered (marker asserted at the end)

    // 2. GUI bets list (history settlement in background), several times.
    for (let n = 0; n < 3; n++) await openBetsList(orchestrator)
    checkpoint('2 bets:list history settlement')

    // 3. SIMULATION mode with BetDEX still connected, then back to REAL.
    orchestrator.setOperationMode('SIMULATION')
    expect(orchestrator.getOperationMode()).toBe('SIMULATION')
    await elapse(25_000)
    await openBetsList(orchestrator)
    checkpoint('3a SIMULATION mode with BetDEX connected')
    orchestrator.setOperationMode('REAL', true)
    await elapse(20_000)
    checkpoint('3b back to REAL')

    // 4. Bot on (one empty Futodds cycle), schedulers keep running, then bot off.
    await drive(orchestrator.startBot())
    expect(orchestrator.isBotRunning()).toBe(true)
    await elapse(20_000)
    await openBetsList(orchestrator)
    checkpoint('4a bot on')
    orchestrator.stopBot()
    expect(orchestrator.isBotRunning()).toBe(false)
    await elapse(15_000)
    checkpoint('4b bot off')

    // 5. Connection loss and restore.
    h.offline = true
    await elapse(25_000)
    await openBetsList(orchestrator)
    checkpoint('5a BetDEX connection lost')
    h.offline = false
    await elapse(25_000)
    await openBetsList(orchestrator)
    checkpoint('5b BetDEX connection restored')

    // 6. Switch provider away (BetDEX disconnected) and back.
    await drive(orchestrator.selectBookmaker('magicmarkets'))
    await elapse(20_000)
    await openBetsList(orchestrator)
    checkpoint('6a switched to another provider')
    expect(await drive(orchestrator.selectBookmaker('betdex'))).toBe('REAL')
    confirmReal(orchestrator)
    await elapse(35_000)
    await openBetsList(orchestrator)
    checkpoint('6b back to BetDEX')

    // Read-only monitoring really ran (GET lookups/refreshes reached the provider).
    expect(h.requests.some((req) => req.method === 'GET' && req.path === '/orders')).toBe(true)
    expect(h.requests.some((req) => req.method === 'GET' && req.path === '/orders/bdx-E')).toBe(true)

    // 7. Restart: shutdown, new orchestrator on the same userData; the marker persists.
    await disposeOrchestrator(orchestrator)
    orchestrator = await startedOrchestrator()
    expect(await drive(orchestrator.selectBookmaker('betdex'))).toBe('REAL')
    confirmReal(orchestrator)
    await elapse(35_000)
    await openBetsList(orchestrator)
    checkpoint('7 restart')

    expect(attempts).toEqual(Object.fromEntries(Object.keys(attempts).map((phase) => [phase, 0])))
    expectZeroMutativeAttempts(spies)
    await expectRecoveredOpenAndMarked()
  }, 120_000)

  it('positive control: the same orchestrator paths do cancel an ordinary (non-recovered) expired order', async () => {
    orchestrator = await startedOrchestrator()
    storageManager.setBookmaker('betdex')
    await drive(orchestrator.saveSettings({ defaultMode: 'REAL', autoStartBot: false }))
    await drive(orchestrator.setLive(true, 'ATIVAR LIVE'))
    expect((await drive(orchestrator.storeBetdexCredentials(WALLET, API_KEY))).valid).toBe(true)
    const j = await crashedRealOrder('J', HOUR, 'UNMATCHED', 'bdx-J')
    openProviderOrder(j, 'bdx-J', 'Unmatched')
    const spies = attemptSpies()
    expect(await drive(orchestrator.selectBookmaker('betdex'))).toBe('REAL')
    confirmReal(orchestrator)
    await elapse(15_000)
    await openBetsList(orchestrator)

    // The probe sees the attempt: pre-existing expiry emulation for ordinary orders is unchanged.
    expect(spies.betdexCancelIfOpen).toHaveBeenCalledWith('bdx-J', expect.anything())
    expect(spies.apiCancel).toHaveBeenCalledWith('bdx-J')
    expect(mutativeRequests().length).toBeGreaterThan(0)
    expect(mutativeRequests().every((req) => req.method === 'POST' && req.path === '/orders/bdx-J/cancel')).toBe(true)
    expect(spies.apiCreate).not.toHaveBeenCalled()
    expect((await rowState('J'))?.recovered_at ?? null).toBeNull()
  }, 60_000)
})
