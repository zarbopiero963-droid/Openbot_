// RC-G02: one contract suite for every adapter. For each of the common capabilities, either the
// adapter does it (proved here through its public methods on a synthetic answer of the provider),
// or it says so with UnsupportedCapability. Never an empty result in its place (AGENTS.md §4).
// Evidence level 1: deterministic mocks, no network, no real account, LIVE OFF.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join, resolve } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  fetch: vi.fn(),
  link: { betfair: vi.fn(), stored: vi.fn(), checkSession: vi.fn(), validateKey: vi.fn() },
  bf: { getBalance: vi.fn(), getMarketsForEvent: vi.fn(), getMarketBook: vi.fn(), placeBet: vi.fn(), fetchWithSession: vi.fn() },
  bt: { fetchJson: vi.fn() },
  ex: { requestJson: vi.fn(), evaluateInExchange: vi.fn() },
  bdx: { balances: vi.fn(), markets: vi.fn(), market: vi.fn(), createOrder: vi.fn(), getOrder: vi.fn(), orderTrades: vi.fn(), cancelOrder: vi.fn(), findOrderByReference: vi.fn(), prices: vi.fn(), setApiKeys: vi.fn() },
  magic: { getBalance: vi.fn(), getOffers: vi.fn(), createBetslip: vi.fn(), waitForQuote: vi.fn(), createOrder: vi.fn(), getOrder: vi.fn(), getEvent: vi.fn(), getBetTypeWinlossGrid: vi.fn(), request: vi.fn(), getTrackedOrder: vi.fn() },
  fc: { me: vi.fn(), singleOrderbook: vi.fn(), orderbook: vi.fn(), placeOrder: vi.fn(), betsByReference: vi.fn(), cancelByReference: vi.fn() }
}))
const GAME = 'a'.repeat(24)

vi.mock('@logging/index', () => ({
  logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() },
  formatEventLogPrefix: () => ''
}))
vi.mock('@auth/index', () => ({ authManager: { getStoredToken: async () => null } }))
vi.mock('@config/index', async (importActual) => ({ ...(await importActual<object>()), deriveLinksEndpoint: vi.fn(), loadConfig: vi.fn(() => ({})) }))
vi.mock('@futodds/index', () => ({
  futoddsClient: {
    getCachedGames: () => [],
    getKnownGames: () => [{ id: 'g1', betionalEventId: 'ev1', betdexEventId: 'ev1', magicEventId: 'ev1', fourcastersGameId: 'a'.repeat(24) }]
  }
}))
vi.mock('@browser/index', () => ({
  betfairBrowser: { isConnected: m.link.betfair, getWebContents: () => null, getStatus: () => ({ status: 'connected' }) }
}))
vi.mock('electron', () => ({ session: {} }))
vi.mock('@browser/BrowserManager', () => ({ BETFAIR_PARTITION: 'test', browserManager: { getWebContents: () => null } }))
vi.mock('@browser/externalChrome', () => ({ externalChromeSession: { hasOpenPage: () => false } }))
// The real executor: only the listed methods are replaced, down to its single transport.
vi.mock('../../src/betfair/BetfairApiExecutor', async (actual) => {
  const { BetfairApiExecutor } = await actual<typeof import('../../src/betfair/BetfairApiExecutor')>()
  return { betfairApiExecutor: Object.assign(new BetfairApiExecutor(), m.bf) }
})
vi.mock('../../src/betional/BetionalSession', () => ({
  betionalSession: { isConnected: () => true, getStatus: () => ({ status: 'connected', opened: true }), ...m.bt }
}))
vi.mock('../../src/ex96/Ex96Session', () => ({
  EX96_HOST: 'test.invalid',
  ex96Session: { isConnected: () => true, getStatus: () => ({ status: 'connected', opened: true }), ...m.ex }
}))
vi.mock('../../src/betdex/BetdexApi', () => ({ betdexApi: { walletId: 'wallet-test', resetSession: () => {}, checkSession: m.link.checkSession, ...m.bdx } }))
vi.mock('../../src/betdex/BetdexCredentialStore', () => ({ betdexCredentialStore: { hasStoredCredentials: m.link.stored } }))
vi.mock('../../src/magicmarkets/MagicApi', async (actual) => ({
  ...(await actual<typeof import('../../src/magicmarkets/MagicApi')>()),
  magicApi: { ...m.magic, validateKey: m.link.validateKey }
}))
vi.mock('../../src/magicmarkets/MagicApiKeyStore', () => ({ magicApiKeyStore: { hasStoredKey: m.link.stored } }))
vi.mock('../../src/fourcasters/FourcastersApi', () => ({ fourcastersApis: { fourcasters: m.fc, golazo: m.fc } }))
vi.mock('../../src/fourcasters/FourcastersCredentialStore', () => ({ fourcastersCredentialStores: { fourcasters: { hasStoredCredentials: m.link.stored }, golazo: { hasStoredCredentials: m.link.stored } } }))

import type { BetRecord, BettingProvider, Bookmaker, Market, PlaceBetRequest, ProviderCapability } from '@bolt-types/index'
import { StorageManager } from '@storage/index'
import { StorageBackedSimulationProvider } from '../../src/execution/SimulationOrderAdapter'
import { PROVIDER_CAPABILITIES, ProviderError, UnsupportedCapability, unsupported } from '../../src/execution/providerContract'
import type { OrderReferenceLookup } from '../../src/execution/OrderReconciliationService'
import { BetfairProvider } from '../../src/betfair/BetfairProvider'
import { betfairApiExecutor } from '../../src/betfair/BetfairApiExecutor'
import { BetionalProvider } from '../../src/betional/BetionalProvider'
import { Ex96Provider } from '../../src/ex96/Ex96Provider'
import { BetdexProvider, buildBetdexMarketId } from '../../src/betdex/BetdexProvider'
import { MagicMarketsProvider } from '../../src/magicmarkets/MagicMarketsProvider'
import { FourcastersProvider } from '../../src/fourcasters/FourcastersProvider'

const sleep = async (): Promise<void> => {}
const connect = <T>(provider: T): T => Object.assign(provider as object, { connected: true, accountIdentity: 'account-test' }) as T
const request = (over: Partial<PlaceBetRequest>): PlaceBetRequest =>
  ({ eventId: 'g1', marketId: 'mk', selectionId: 'sel', side: 'BACK', odds: 2, stake: 10, orderType: 'LIMIT', ...over }) as PlaceBetRequest
const rejected = async (run: () => unknown): Promise<unknown> => {
  try {
    return { returned: await run() }
  } catch (error) {
    return error
  }
}

interface AdapterCase {
  create(): BettingProvider
  /** For each capability declared SUPPORTED: the proof. The suite requires exactly those. */
  proves: Partial<Record<ProviderCapability, () => Promise<void>>>
}

const balance = (create: () => BettingProvider) => async () => expect(await create().getBalance()).toBe(12.5)
const markets = (create: () => BettingProvider, id: string) => async () =>
  expect((await create().getMarkets('g1')).map((market) => market.id)).toEqual([id])
const accepted = (create: () => BettingProvider, over: Partial<PlaceBetRequest>, betId: unknown) => async () =>
  expect(await create().placeBet(request(over))).toMatchObject({ success: true, status: 'ACCEPTED', betId, matched: true })
const cancels = (create: () => BettingProvider, betId: string) => async () => expect(await create().cancelBet(betId)).toBe(true)

function executable(market: Market, back: [number, number], lay: [number, number]): void {
  expect(market).toMatchObject({ eventId: 'g1', status: expect.stringMatching(/^open$/i) })
  // RC-D05: without the time of the prices no paper order is accepted.
  expect(Date.now() - Date.parse(market.capturedAt ?? '')).toBeLessThanOrEqual(5000)
  expect(market.selections[0]).toMatchObject({ backOffers: [{ odds: back[0], available: back[1] }], layOffers: [{ odds: lay[0], available: lay[1] }] })
}

// --- Betfair ---
const betfair = (): BetfairProvider => new BetfairProvider()
const BF_MARKET = {
  marketId: '1.9', eventId: 'g1', marketName: 'Match Odds', marketType: 'MATCH_ODDS', marketStatus: 'OPEN',
  runners: [{ selectionId: 10, runnerName: 'Home', ex: { availableToBack: [{ price: 2, size: 4 }], availableToLay: [{ price: 2.1, size: 5 }] } }]
}

const betfairOrders = (search: unknown, position: unknown): void => {
  m.bf.fetchWithSession.mockImplementation(async (url: string) => ({ ok: true, status: 200, data: url.includes('betIds=') ? search : position }))
}

// --- Betional ---
const betional = (): BetionalProvider => new BetionalProvider({ sleep })
const BT_ORDER = { id: 'o1', eventId: 'ev1', marketId: 'mk1', runnerId: 'r1', side: 'back', odds: 2, stake: 10, stakeMatched: 10, status: 'matched' }
const BT_EVENT = {
  id: 'ev1', name: 'Home v Away',
  markets: {
    mo: {
      id: 'mk1', name: 'Match Odds', marketType: 'MATCH_ODDS', status: 'open',
      runners: { h: { id: 'r1', name: 'Home', backPrices: { a: { decimalOdds: 2, odds: 2, availableAmount: 4 } }, layPrices: { a: { decimalOdds: 2.1, odds: 2.1, availableAmount: 5 } } } }
    }
  }
}

// --- 96EX ---
const ex96 = (): Ex96Provider => new Ex96Provider({ sleep })
const EX_OFFER = { offerId: 'o1', marketId: '1.9', eventId: 'g1', selectionId: '10', side: 'BACK', price: 2, averagePrice: 2, offerState: 'MATCHED', sizePlaced: 10, sizeMatched: 10, sizeRemaining: 0 }
const EX_OPEN = { ...EX_OFFER, offerId: 'o2', offerState: 'PLACED', averagePrice: 0, sizeMatched: 0, sizeRemaining: 10 }
const EX_CATALOGUE = {
  marketCatalogues: [{ marketId: '1.9', marketName: 'Match Odds', description: { marketType: 'MATCH_ODDS' }, event: { id: 'g1' }, runners: [{ selectionId: '10', runnerName: 'Home', sortPriority: 1 }] }]
}
const EX_PRICES = { id: '1.9', marketDefinition: { status: 'OPEN' }, rc: [{ id: '10', bdatb: [{ index: 0, odds: 2, amount: 4 }], bdatl: [{ index: 0, odds: 2.1, amount: 5 }] }] }

// --- BetDEX ---
const betdex = (): BetdexProvider => connect(new BetdexProvider())
const BDX_MARKET = buildBetdexMarketId('ev1', 'mk1', 'out1')
const BDX_TRADE = { id: 't1', order: { _ids: ['o1'] }, price: 2, stake: 10, profitLoss: 10 }
const bdxOrder = (reference?: string) => ({
  id: 'o1', walletId: 'wallet-test', reference, status: 'Matched', side: 'For', outcomeId: 'out1', stake: 10, price: 2, stakeUnmatched: 0, market: { _ids: ['mk1'] }
})

// --- Magic Markets ---
const magic = (): MagicMarketsProvider => connect(new MagicMarketsProvider({ sleep }))
const MAGIC_ID = 'fb|ev1|for,ml,h'
const magicOrder = (over: object = {}) => ({
  order_id: 7, order_type: 'normal', bet_type: 'for,ml,h', sport: 'fb', want_price: 2, want_stake: ['USDT', 10], closed: true, close_reason: 'order_filled',
  status: 'done', price: 2, stake: ['USDT', 10], profit_loss: null, event_info: { event_id: 'ev1' },
  bets: [{ event_id: 'ev1', got_price: 2, got_stake: ['USDT', 10], want_stake: ['USDT', 10] }], ...over
})

// --- 4casters and Golazo: the same adapter with two brands ---
const FC_SELECTION = `${GAME}|moneyline|home||`
const FC_BET = `${GAME}/${'c'.repeat(32)}`
const fourcasters = (brand: 'fourcasters' | 'golazo'): AdapterCase => {
  const create = (): FourcastersProvider => connect(new FourcastersProvider(brand, { sleep }))
  return {
    create,
    proves: {
      balance: balance(create),
      markets: markets(create, GAME),
      executableSnapshot: async () => {
        const id = `4c|${GAME}|total:FT:2.5`
        const market = await create().getMarketData(id)
        expect(market).toMatchObject({ id, eventId: 'g1', status: 'OPEN', selections: [{ id: `${GAME}|total|over||2.5`, backOffers: [{ odds: 2, available: 4 }], layOffers: [{ odds: 2, available: 4 }] }] })
      },
      placeOrder: async () => {
        m.fc.placeOrder.mockResolvedValue({ ok: true, data: { matched: [{ amount: 10, odds: 100 }], unmatched: {} } })
        await accepted(create, { selectionId: FC_SELECTION }, expect.stringMatching(new RegExp(`^${GAME}/`)))()
      },
      cancelOrder: cancels(create, FC_BET),
      orderStatus: async () => {
        m.fc.betsByReference.mockResolvedValue({ unmatched: [], matched: [{ bet: 10, odds: 100 }], graded: [] })
        expect(await create().readOrder(FC_BET, 'BACK')).toMatchObject({ status: 'ACCEPTED', matchedStake: 10 })
      },
      referenceLookup: async () => {
        const provider = create()
        const reference = provider.createClientReference(request({ selectionId: FC_SELECTION }))
        m.fc.betsByReference.mockResolvedValue({ unmatched: [{ id: 'o1', userReference: reference.split('/')[1] }], matched: [], graded: [] })
        expect(await provider.findOrdersByClientReference(reference)).toMatchObject([{ clientReference: reference, status: 'UNMATCHED' }])
      },
      settledResult: async () => {
        m.fc.betsByReference.mockResolvedValue({ unmatched: [], matched: [], graded: [{ bet: 10, odds: 100, result: 10, outcome: 'win' }] })
        expect(await create().readOrder(FC_BET, 'BACK')).toMatchObject({ status: 'SETTLED', profit: 10 })
      }
    }
  }
}

const ADAPTERS: Record<Bookmaker, AdapterCase> = {
  betfair: {
    create: betfair,
    proves: {
      balance: balance(betfair),
      markets: markets(betfair, '1.9'),
      executableSnapshot: async () => executable(await betfair().getMarketData('1.9'), [2, 4], [2.1, 5]),
      placeOrder: async () => {
        m.bf.placeBet.mockResolvedValue({ success: true, status: 'ACCEPTED', betId: '1:7', matched: true })
        await accepted(betfair, {}, '1:7')()
      },
      // Read by SettlementService on the executor, not on the adapter.
      orderStatus: async () => {
        betfairOrders({ currentOrders: [{ betId: '7', orderStatus: 'EXECUTION_COMPLETE', sizeMatched: 10, averagePriceMatched: 2 }] }, [])
        expect(await betfairApiExecutor.resolveBetOrder(null, { marketId: '1.9', betId: '1:7' })).toMatchObject({ lifecycle: 'MATCHED', matchedStake: 10, matchedOdds: 2 })
        expect(m.bf.fetchWithSession.mock.calls[0][0]).toContain('betIds=1%3A7')
      },
      settledResult: async () => {
        // No longer among the searched orders: read from the position of the market.
        betfairOrders({ currentOrders: [] }, [{ marketId: '1.9', selections: [{ selectionId: 10, orders: [{ betId: '8', orderStatus: 'LOST', profit: -10 }, { betId: '7', orderStatus: 'WON', settledProfit: 10 }] }] }])
        expect(await betfairApiExecutor.resolveBetOrder(null, { marketId: '1.9', selectionId: '10', betId: '1:7' })).toMatchObject({ lifecycle: 'SETTLED', profit: 10 })
      }
    }
  },
  betional: {
    create: betional,
    proves: {
      balance: balance(betional),
      markets: markets(betional, 'ev1|mk1'),
      executableSnapshot: async () => executable(await betional().getMarketData('ev1|mk1'), [2, 4], [2.1, 5]),
      placeOrder: accepted(betional, { marketId: 'ev1|mk1', selectionId: 'r1' }, 'o1'),
      cancelOrder: cancels(betional, 'o1'),
      orderStatus: async () => expect(await betional().readOrderState('o1')).toMatchObject({ status: 'matched' }),
      settledResult: async () => expect(await betional().readSettledProfit('o1')).toBe(10)
    }
  },
  ex96: {
    create: ex96,
    proves: {
      balance: balance(ex96),
      markets: markets(ex96, '1.9'),
      executableSnapshot: async () => {
        const provider = ex96()
        await provider.getMarkets('g1')
        executable(await provider.getMarketData('1.9'), [2, 4], [2.1, 5])
      },
      placeOrder: accepted(ex96, { marketId: '1.9', selectionId: '10' }, 'o1'),
      cancelOrder: cancels(ex96, 'o2'),
      orderStatus: async () => expect(await ex96().readOfferState('o1')).toMatchObject({ offerState: 'MATCHED', sizeMatched: 10 }),
      settledResult: async () => expect(await ex96().readSettledProfit('settled-1')).toBe(10)
    }
  },
  betdex: {
    create: betdex,
    proves: {
      balance: balance(betdex),
      markets: markets(betdex, 'mk1'),
      executableSnapshot: async () => {
        const { selections, ...market } = await betdex().getMarketData(BDX_MARKET)
        expect(market).toMatchObject({ id: BDX_MARKET, eventId: 'g1', status: 'OPEN' })
        expect(selections).toMatchObject([{ id: 'out1', backOffers: [{ odds: 2, available: 4 }], layOffers: [{ odds: 2.1, available: 5 }] }])
      },
      placeOrder: accepted(betdex, { marketId: BDX_MARKET, selectionId: 'out1' }, 'o1'),
      cancelOrder: cancels(betdex, 'o1'),
      orderStatus: async () => expect(await betdex().readOrder('o1', 'BACK')).toMatchObject({ status: 'ACCEPTED', matchedStake: 10 }),
      referenceLookup: async () => {
        const provider = betdex()
        const reference = provider.createClientReference(request({ marketId: BDX_MARKET, selectionId: 'out1' }))
        m.bdx.findOrderByReference.mockResolvedValue({ orders: [bdxOrder(reference)], trades: [BDX_TRADE], markets: [{ id: 'mk1', event: { _ids: ['ev1'] } }] })
        expect(await provider.findOrdersByClientReference(reference)).toMatchObject([{ clientReference: reference, externalBetId: 'o1', status: 'ACCEPTED' }])
      },
      settledResult: async () => {
        m.bdx.getOrder.mockResolvedValue({ orders: [{ ...bdxOrder(), status: 'Won' }], trades: [BDX_TRADE], markets: [] })
        // 1% commission on the winnings.
        expect(await betdex().readOrder('o1', 'BACK')).toMatchObject({ status: 'SETTLED', profit: 9.9 })
      }
    }
  },
  magicmarkets: {
    create: magic,
    proves: {
      balance: balance(magic),
      markets: markets(magic, MAGIC_ID),
      executableSnapshot: async () => {
        const market = await magic().getMarketData(MAGIC_ID)
        expect(market).toMatchObject({ id: MAGIC_ID, eventId: 'g1', status: 'OPEN', selections: [{ id: 'for,ml,h', backOffers: [{ odds: 2, available: 4 }], layOffers: [] }] })
      },
      placeOrder: accepted(magic, { marketId: MAGIC_ID, selectionId: 'for,ml,h', clientReference: '6f1c2a4e-6f0b-4c53-9b1a-1d2e3f405162' }, '7'),
      cancelOrder: cancels(magic, '7'),
      orderStatus: async () => expect(await magic().readOrderProfit('7')).toMatchObject({ status: 'done', hasFill: true }),
      referenceLookup: async () => {
        const provider = magic()
        const reference = provider.createClientReference()
        const bet = {
          clientReference: reference, bookmaker: 'magicmarkets', eventId: 'g1', marketId: MAGIC_ID, selectionId: 'for,ml,h', side: 'BACK', odds: 2, stake: 10
        } as unknown as BetRecord
        expect(await provider.findOrdersByClientReference(reference, bet)).toMatchObject([{ clientReference: reference, externalBetId: '7', status: 'ACCEPTED' }])
      },
      settledResult: async () => {
        m.magic.getOrder.mockResolvedValue(magicOrder({ status: 'reconciled', profit_loss: ['USDT', 10] }))
        expect(await magic().readOrderProfit('7')).toMatchObject({ profit: 10 })
      }
    }
  },
  fourcasters: fourcasters('fourcasters'),
  golazo: fourcasters('golazo')
}

beforeEach(() => {
  for (const group of Object.values(m)) for (const fn of Object.values(typeof group === 'function' ? { group } : group)) fn.mockReset()

  m.link.betfair.mockReturnValue(true)
  m.link.stored.mockReturnValue(true)

  m.bf.getBalance.mockResolvedValue(12.5)
  m.bf.getMarketsForEvent.mockResolvedValue({ ok: true, data: { markets: [BF_MARKET] } })
  m.bf.getMarketBook.mockResolvedValue({ ok: true, data: { markets: [BF_MARKET] } })

  m.bt.fetchJson.mockImplementation(async (url: string, init?: { method?: string }) => {
    const ok = (data: unknown) => ({ ok: true, status: 200, data })
    if (url === '/api/wallet/balance') return ok({ amount: 12.5 })
    if (url === '/api/positions') return ok({ settled: [{ id: 'o1', profitAndLoss: 10 }] })
    if (init?.method === 'DELETE') return ok({})
    if (url.startsWith('/api/orders')) return ok({ offers: init?.method === 'POST' || url.includes('ids=') ? [BT_ORDER] : [] })
    return { ok: false, status: 404 }
  })
  // Betional reads its public events with the global fetch: always replaced, so nothing here can reach the network.
  m.fetch.mockImplementation(async (url: string) => {
    if (!new URL(url).pathname.endsWith('/events/ev1')) throw new Error(`unexpected request: ${url}`)
    return Response.json(BT_EVENT)
  })
  vi.stubGlobal('fetch', m.fetch)

  m.ex.requestJson.mockImplementation(async (path: string) => {
    const ok = (data: unknown) => ({ ok: true, status: 200, data })
    if (path === '/customer/api/account/balance') return ok({ avBalance: 12.5 })
    if (path.startsWith('/customer/api/event/details/')) return ok(EX_CATALOGUE)
    if (path === '/customer/api/placeBets') return ok({ '1.9': { status: 'OK', offerIds: { a: 'o1' } } })
    if (path === '/customer/api/cancelBets') return ok({ '1.9': { status: 'OK' } })
    if (path.includes('betsType=won')) return ok({ content: [{ offerId: 'settled-1', offerState: 'SETTLED', profit: 10, averagePrice: 2, sizeMatched: 10 }] })
    if (path.startsWith('/customer/api/myBets')) return ok({ content: [EX_OFFER, EX_OPEN], last: true, totalElements: 2 })
    return { ok: false, status: 404 }
  })
  m.ex.evaluateInExchange.mockResolvedValue({ fresh: [{ raw: JSON.stringify(EX_PRICES), at: Date.now() }], missing: [], stale: [], alive: true, open: true })

  m.bdx.balances.mockResolvedValue([{ currencyId: 'USDC', balanceAvailable: 12.5 }])
  m.bdx.markets.mockResolvedValue({ markets: [{ id: 'mk1', name: 'Match Odds' }], outcomes: [] })
  m.bdx.market.mockResolvedValue({
    id: 'mk1', event: { _ids: ['ev1'] }, marketOutcomes: { _ids: ['out1'] }, currencyId: 'USDC', status: 'Open', suspended: false, published: true
  })
  m.bdx.prices.mockResolvedValue([{
    marketId: 'mk1', prices: [{ side: 'Against', outcomeId: 'out1', price: 2, amount: 4 }, { side: 'For', outcomeId: 'out1', price: 2.1, amount: 5 }]
  }])
  m.bdx.createOrder.mockResolvedValue({ ok: true, data: { orders: [bdxOrder()], trades: [BDX_TRADE], markets: [] } })
  m.bdx.getOrder.mockResolvedValue({ orders: [bdxOrder()], trades: [BDX_TRADE], markets: [] })
  m.bdx.cancelOrder.mockResolvedValue({ ok: true })

  m.magic.getBalance.mockResolvedValue({ ok: true, balance: 12.5 })
  m.magic.getOffers.mockResolvedValue([{ sport: 'fb', event_id: 'ev1', bet_type: 'for,ml,h', price_list: [{ effective: { price: 2, min: null, max: ['USDT', 4] } }] }])
  m.magic.createBetslip.mockResolvedValue({ ok: true, betslip: { betslip_id: 'bs1' } })
  m.magic.waitForQuote.mockResolvedValue({
    betslip_id: 'bs1', price_list: [{ effective: { price: 2, min: ['USDT', 1], max: ['USDT', 100] } }]
  })
  m.magic.createOrder.mockResolvedValue({ ok: true, status: 201, order: magicOrder() })
  m.magic.getOrder.mockResolvedValue(magicOrder())
  m.magic.getTrackedOrder.mockResolvedValue({ kind: 'found', order: magicOrder() })
  m.magic.request.mockResolvedValue({ ok: true })

  m.fc.me.mockResolvedValue({ ok: true, data: { displayBalance: 12.5 } })
  m.fc.singleOrderbook.mockResolvedValue({ game: { id: GAME } })
  m.fc.orderbook.mockResolvedValue({ id: GAME, ended: false, live: true, over: [{ type: 'total', gameID: GAME, OU: 'over', total: 2.5, odds: 100, sumUntaken: 4 }] })
  m.fc.cancelByReference.mockResolvedValue({ ok: true })
})

afterEach(() => vi.unstubAllGlobals())

/** The common methods behind the capabilities that no adapter may answer with an empty result. */
const COMMON_METHODS: Partial<Record<ProviderCapability, (provider: BettingProvider) => Promise<unknown>>> = {
  balance: (provider) => provider.getBalance(),
  markets: (provider) => provider.getMarkets('g1'),
  executableSnapshot: (provider) => provider.getMarketData('mk'),
  placeOrder: (provider) => provider.placeBet(request({})),
  cancelOrder: (provider) => provider.cancelBet('1'),
  openOrders: (provider) => provider.getOpenBets(),
  orderHistory: (provider) => provider.getBetHistory()
}

const bookmakers = Object.keys(ADAPTERS) as Bookmaker[]

describe.each(bookmakers)('T-G02-01 — provider contract: %s', (bookmaker) => {
  const { create, proves } = ADAPTERS[bookmaker]

  it('declares every capability, and the declaration cannot be changed', () => {
    const declared = create().capabilities()
    expect(Object.keys(declared).sort()).toEqual([...PROVIDER_CAPABILITIES].sort())
    for (const { status, note } of Object.values(declared)) {
      expect(['SUPPORTED', 'UNSUPPORTED', 'BLOCKED']).toContain(status)
      if (status !== 'SUPPORTED') expect(note).toBeTruthy()
    }
    expect(Object.isFrozen(declared) && Object.values(declared).every(Object.isFrozen)).toBe(true)
  })

  it('has a proof here for each capability declared SUPPORTED, and for no other', () => {
    const declared = create().capabilities()
    expect(Object.keys(proves).sort()).toEqual(PROVIDER_CAPABILITIES.filter((c) => declared[c].status === 'SUPPORTED').sort())
  })

  it.each(Object.entries(proves))('does what it declares: %s', async (_capability, prove) => prove())

  it('T-G02-02 — what is not available throws UnsupportedCapability, never an empty result, and asks nothing to the provider', async () => {
    const provider = create()
    const declared = provider.capabilities()
    for (const capability of PROVIDER_CAPABILITIES.filter((c) => declared[c].status !== 'SUPPORTED')) {
      const run = COMMON_METHODS[capability]
      if (!run) {
        // No common method: only the lookup by reference can be missing, and then it does not exist.
        expect(capability).toBe('referenceLookup')
        expect((provider as Partial<OrderReferenceLookup>).findOrdersByClientReference).toBeUndefined()
        continue
      }
      const error = await rejected(() => run(provider))
      expect(error, capability).toBeInstanceOf(UnsupportedCapability)
      expect(error).toMatchObject({ kind: 'UNSUPPORTED_CAPABILITY', provider: bookmaker, capability })
      expect((error as Error).message).toContain(declared[capability].note)
    }
    for (const group of Object.values(m)) for (const fn of Object.values(typeof group === 'function' ? { group } : group)) {
      if (fn !== m.link.betfair) expect(fn).not.toHaveBeenCalled()
    }
  })
})

describe('T-G02-01 — the SIM adapter follows the same contract', () => {
  it('declares every capability; places and finds by reference on the snapshot of the house', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'openbot-g02-'))
    const storage = new StorageManager()
    try {
      storage.setBookmaker('betfair')
      expect((await storage.initialize(dir)).initialized).toBe(true)
      const sim = new StorageBackedSimulationProvider(storage)
      const declared = sim.capabilities()
      expect(PROVIDER_CAPABILITIES.filter((c) => declared[c].status === 'SUPPORTED')).toEqual(['placeOrder', 'referenceLookup'])
      for (const capability of PROVIDER_CAPABILITIES) if (declared[capability].status !== 'SUPPORTED') expect(declared[capability].note).toBeTruthy()

      const bet = {
        id: 'b1', clientReference: 'sim-1', mode: 'SIMULATION', bookmaker: 'betfair', eventId: 'g1', marketId: '1.9', selectionId: '10', side: 'BACK', odds: 2, stake: 5
      } as unknown as BetRecord
      const order = request({ marketId: '1.9', selectionId: '10', odds: 2, stake: 5, clientReference: 'sim-1' })
      const placed = await sim.placeSimulatedOrder(order, bet, betfair())
      expect(placed).toMatchObject({ success: true, betId: expect.stringMatching(/^sim-order-/) })
      expect(await sim.findOrdersByClientReference('sim-1')).toMatchObject([{ externalBetId: placed.betId }])

      // A house without executable prices: a clear refusal, no order.
      const refused = await sim.placeSimulatedOrder({ ...order, clientReference: 'sim-2' }, { ...bet, clientReference: 'sim-2' }, { getMarketData: async () => unsupported('betfair', 'executableSnapshot', declared) })
      expect(refused).toMatchObject({ success: false, status: 'REJECTED', error: expect.stringContaining('executableSnapshot') })
      expect(await sim.findOrdersByClientReference('sim-2')).toBeNull()
    } finally {
      await storage.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('RC-G02 — common error taxonomy', () => {
  it.each<[string, () => Promise<unknown>, string]>([
    ['Betfair: failed read of a market', async () => {
      m.bf.getMarketBook.mockResolvedValue({ ok: false, status: 503, data: { markets: [BF_MARKET] } })
      return betfair().getMarketData('1.9')
    }, 'DATA_UNAVAILABLE'],
    ['Betfair: the read throws', async () => {
      m.bf.getMarketBook.mockRejectedValue(new Error('Target closed'))
      return betfair().getMarketData('1.9')
    }, 'DATA_UNAVAILABLE'],
    ['Betfair: a page in place of the data', async () => {
      m.bf.getMarketBook.mockResolvedValue({ ok: true, status: 200, data: '<html>login</html>' })
      return betfair().getMarketData('1.9')
    }, 'DATA_UNAVAILABLE'],
    ['Betfair: no session', async () => {
      m.link.betfair.mockReturnValue(false)
      return betfair().getMarketData('1.9')
    }, 'NOT_CONNECTED'],
    ['BetDEX: no credentials', () => {
      m.link.stored.mockReturnValue(false)
      return new BetdexProvider().connect()
    }, 'NOT_CONFIGURED'],
    ['BetDEX: login refused', () => {
      m.link.checkSession.mockResolvedValue({ ok: false, error: 'HTTP 401' })
      return new BetdexProvider().connect()
    }, 'LOGIN_FAILED'],
    ['Magic: no key', () => {
      m.link.stored.mockReturnValue(false)
      return new MagicMarketsProvider().connect()
    }, 'NOT_CONFIGURED'],
    ['Magic: key refused', () => {
      m.link.validateKey.mockResolvedValue({ valid: false })
      return new MagicMarketsProvider().connect()
    }, 'LOGIN_FAILED'],
    ['4casters: no credentials', () => {
      m.link.stored.mockReturnValue(false)
      return new FourcastersProvider('fourcasters').connect()
    }, 'NOT_CONFIGURED'],
    ['4casters: login refused', () => {
      m.fc.me.mockResolvedValue({ ok: false, error: 'HTTP 401' })
      return new FourcastersProvider('fourcasters').connect()
    }, 'LOGIN_FAILED'],
    ['4casters: account closed', () => {
      m.fc.me.mockResolvedValue({ ok: true, data: { closed: true } })
      return new FourcastersProvider('fourcasters').connect()
    }, 'LOGIN_FAILED'],
    ['Betfair: the answer holds another market', () => betfair().getMarketData('1.other'), 'NOT_FOUND'],
    ['Betional: failed read of the event', async () => {
      m.fetch.mockResolvedValue(new Response('', { status: 503 }))
      return betional().getMarketData('ev1|mk1')
    }, 'DATA_UNAVAILABLE'],
    ['Betional: network error', async () => {
      m.fetch.mockRejectedValue(new TypeError('fetch failed'))
      return betional().getMarketData('ev1|mk1')
    }, 'DATA_UNAVAILABLE'],
    ['Betional: unreadable answer', async () => {
      m.fetch.mockResolvedValue(new Response('<html>'))
      return betional().getMarketData('ev1|mk1')
    }, 'DATA_UNAVAILABLE'],
    ['Betional: market not in the event', () => betional().getMarketData('ev1|other'), 'NOT_FOUND'],
    ['Betional: malformed market id', () => betional().getMarketData('other'), 'NOT_FOUND'],
    ['96EX: unknown market', () => ex96().getMarketData('1.other'), 'NOT_FOUND'],
    ['96EX: no fresh prices', async () => {
      const provider = ex96()
      await provider.getMarkets('g1')
      m.ex.evaluateInExchange.mockResolvedValue({ fresh: [], missing: ['1.9'], stale: [], alive: false, open: true })
      return provider.getMarketData('1.9')
    }, 'DATA_UNAVAILABLE']
  ])('%s', async (_name, run, kind) => {
    const error = await rejected(run)
    expect(error).toBeInstanceOf(ProviderError)
    expect(error).toMatchObject({ kind })
  })

  it.each<[string, () => void]>([
    ['HTTP 503', () => m.ex.requestJson.mockResolvedValue({ ok: false, status: 503 })],
    ['a request that throws', () => m.ex.requestJson.mockRejectedValue(new Error('Target closed'))]
  ])('96EX: catalogue not read (%s) → DATA_UNAVAILABLE, and not kept: the next read works again', async (_name, breakIt) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const provider = ex96()
      await provider.getMarkets('g1')
      vi.setSystemTime(Date.now() + 61_000) // the catalogue expired
      const working = m.ex.requestJson.getMockImplementation()!
      breakIt()
      expect(await rejected(() => provider.getMarketData('1.9'))).toMatchObject({ kind: 'DATA_UNAVAILABLE' })
      m.ex.requestJson.mockImplementation(working)
      expect((await provider.getMarketData('1.9')).id).toBe('1.9')
    } finally {
      vi.useRealTimers()
    }
  })

  it('96EX: a catalogue that was read and no longer has the market → NOT_FOUND', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const provider = ex96()
      await provider.getMarkets('g1')
      vi.setSystemTime(Date.now() + 61_000)
      m.ex.requestJson.mockResolvedValue({ ok: true, status: 200, data: [] })
      expect(await rejected(() => provider.getMarketData('1.9'))).toMatchObject({ kind: 'NOT_FOUND' })
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('RC-G02 — matrix generated from the declarations', () => {
  it('docs/reconciliation/19-matrice-capability.md is current (UPDATE_CAPABILITY_MATRIX=1 rewrites it)', () => {
    const sim = new StorageBackedSimulationProvider({ getBookmaker: () => 'betfair' } as unknown as StorageManager)
    const columns: Array<[string, ReturnType<BettingProvider['capabilities']>]> = [
      ...bookmakers.map((b): [string, ReturnType<BettingProvider['capabilities']>] => [b, ADAPTERS[b].create().capabilities()]),
      ['SIM', sim.capabilities()]
    ]
    const row = (cells: string[]): string => `| ${cells.join(' | ')} |`
    const notes = columns.flatMap(([name, declared]) =>
      PROVIDER_CAPABILITIES.filter((c) => declared[c].note).map((c) => `- ${name} · \`${c}\`: ${declared[c].note}`)
    )
    const expected = [
      row(['Capability', ...columns.map(([name]) => name)]),
      row(Array(columns.length + 1).fill('---')),
      ...PROVIDER_CAPABILITIES.map((c) => row([`\`${c}\``, ...columns.map(([, declared]) => declared[c].status)])),
      '',
      ...notes
    ].join('\n')

    const path = resolve(__dirname, '../../docs/reconciliation/19-matrice-capability.md')
    const document = readFileSync(path, 'utf8').replace(/\r\n/g, '\n')
    const [before, after] = [document.split('<!-- generata:inizio -->\n')[0], document.split('\n<!-- generata:fine -->')[1]]
    const current = `${before}<!-- generata:inizio -->\n${expected}\n<!-- generata:fine -->${after}`
    if (process.env.UPDATE_CAPABILITY_MATRIX === '1') writeFileSync(path, current)
    else expect(document).toBe(current)
  })
})
