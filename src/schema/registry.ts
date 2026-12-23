import type { ProviderCapability, RecordableHouse } from '@bolt-types/index'
import { parseBalanceFromResponse, parsePlaceBetResponse } from '../betfair/responseParser'
import { field, isRecord, type Json, type Shape } from './shape'

/**
 * RC-G04: the addresses that the code of OpenBot calls in the houses used through a browser, and what it needs to find in
 * their answers. Written from the parsers, not from observed traffic: an address or a field that no code uses is not here.
 * `version` goes up whenever `answer` changes (tests/schema/registry.test.ts).
 */
export interface Endpoint {
  version: number
  method: 'GET' | 'POST' | 'DELETE' | 'WS'
  /** `{}` is an identifier. */
  path: string
  /** Text that the query must hold (`with`) or must not (`without`), where one address gives two kinds of answer. */
  with?: string
  without?: string
  /** Capabilities that are not reliable when the answer changes. `placeOrder` is always one of them. */
  affects: ProviderCapability[]
  /** Wrong answers in a row before the capabilities are blocked. One where money or orders are read. */
  after: number
  /** Without it the address is only known: its answer is not checked. */
  answer?: Shape
}

const MARKET_READS = 3
const one = (row: unknown, names: string): string => (isRecord(row) ? String(field(row, names) ?? '').trim().toUpperCase() : '')
const amount = (row: unknown, names: string): number => (isRecord(row) ? Number(field(row, names) ?? NaN) : NaN)

/** Closed or suspended markets may come without prices. An open one names them at least once, even if the lists are empty. */
function pricedIfOpen(status: string, runners: unknown, names: string[]): boolean {
  const list = Array.isArray(runners) ? runners : isRecord(runners) ? Object.values(runners) : []
  return !/^(OPEN|ACTIVE)$/.test(status) || list.length === 0 || list.some((runner) => isRecord(runner) && names.some((name) => name in runner))
}

// --- 96EX ---
const EX96_OPEN: Shape = {
  fields: { offerId: 'id', marketId: 'id', selectionId: 'id', side: 'text', price: 'amount', offerState: 'text', sizePlaced: 'amount', sizeMatched: 'amount', sizeRemaining: 'amount' }
}
const EX96_SETTLED: Shape = {
  all: [
    { fields: { offerId: 'id', offerState: 'text', sizeMatched: 'amount' } },
    {
      check: 'profit de uma oferta casada e liquidada',
      holds: (row) => !(amount(row, 'sizeMatched') > 0) || /CANCEL|LAPSE|VOID/.test(one(row, 'offerState')) || Number.isFinite(amount(row, 'profit'))
    }
  ]
}
const page = (row: Shape): Shape => ({ anyOf: [{ fields: { content: { list: row, every: true } } }, { list: row, every: true }] })
const EX96_CATALOGUES: Shape = {
  list: { fields: { marketId: 'id', marketName: 'text', description: { fields: { marketType: 'text' } }, runners: { list: { fields: { selectionId: 'id', runnerName: 'text' } } } } }
}
const EX96_LEVELS: Shape = { list: { fields: { odds: 'amount', amount: 'amount' } } }
/** The answer names our market, or says why not. */
const ex96Outcome = (check: string, holds: (entry: Json) => boolean): Shape => ({
  anyOf: [
    { all: [{ items: { fields: { status: 'text' } }, min: 1 }, { check, holds: (value) => isRecord(value) && Object.values(value).every((entry) => isRecord(entry) && holds(entry)) }] },
    { fields: { 'message|error': 'text' } }
  ]
})

// --- Betional ---
const BETIONAL_ORDER: Shape = {
  all: [
    { fields: { id: 'id', 'eventId|event_id': 'id', 'marketId|market_id': 'id', 'runnerId|runner_id': 'id', side: 'text', stake: 'amount', odds: 'amount', status: 'text' } },
    {
      check: 'stakeMatched de uma ordem encerrada',
      holds: (row) => !/^(MATCHED|CANCELLED|SETTLED)$/.test(one(row, 'status')) || Number.isFinite(amount(row, 'stakeMatched|stake-matched'))
    }
  ]
}
const BETIONAL_LEVELS: Shape = { items: { fields: { 'decimalOdds|odds': 'number', availableAmount: 'number' } } }
const BETIONAL_RUNNER: Shape = { fields: { id: 'id', name: 'text' }, optional: { backPrices: BETIONAL_LEVELS, layPrices: BETIONAL_LEVELS } }
const BETIONAL_MARKET: Shape = { fields: { id: 'id', name: 'text', marketType: 'text', runners: { items: BETIONAL_RUNNER } } }
const betionalEvent = (market: Shape): Shape => ({ fields: { id: 'id', markets: { items: market } } })

// --- Betfair ---
const BETFAIR_ORDER: Shape = {
  all: [
    { fields: { 'betId|orderId|betID': 'id', 'orderStatus|betStatus|status': 'text' } },
    {
      check: 'sizeMatched de uma ordem executada',
      holds: (row) => !/EXECUTION_COMPLETE/.test(one(row, 'orderStatus|betStatus|status')) || Number.isFinite(amount(row, 'sizeMatched|matchedSize'))
    }
  ]
}
const BETFAIR_LEVELS: Shape = { list: { fields: { price: 'amount', size: 'amount' } } }
const BETFAIR_PRICES: Shape = { fields: {}, optional: { availableToBack: BETFAIR_LEVELS, availableToLay: BETFAIR_LEVELS } }
/** The flat form that the parser also reads. */
const BETFAIR_FLAT: Shape = { list: { fields: { marketId: 'id', runners: { list: { fields: { selectionId: 'id' }, optional: { 'exchange|ex': BETFAIR_PRICES } } } } } }

export const REGISTRY: Readonly<Record<RecordableHouse, Readonly<Record<string, Endpoint>>>> = {
  betfair: {
    wallets: {
      version: 1, method: 'GET', path: '/wallet-service/v3.0/wallets', affects: ['balance', 'placeOrder'], after: 1,
      answer: { check: 'saldo', holds: (value) => parseBalanceFromResponse(value) !== null }
    },
    accounts: { version: 1, method: 'POST', path: '/www/ExchangeAccountBFF/accounts/v1', affects: ['balance', 'placeOrder'], after: 1 },
    walletsGlobal: { version: 1, method: 'GET', path: '/www/ExchangeAccountBFF/wallets/v2', affects: ['balance', 'placeOrder'], after: 1 },
    catalogue: {
      version: 1, method: 'POST', path: '/www/sports/navigation/facet/v1/search', affects: ['markets', 'placeOrder'], after: MARKET_READS,
      answer: {
        anyOf: [
          { fields: { attachments: { fields: { markets: { items: { fields: { marketId: 'id', marketName: 'text', marketType: 'text', runners: { list: { fields: { selectionId: 'id', runnerName: 'text' } } } } }, min: 1 } } } } },
          { fields: { results: { list: { fields: { marketId: 'id' } } } } },
          { fields: { 'markets|marketCatalogue|result': BETFAIR_FLAT } }
        ]
      }
    },
    marketBook: {
      version: 1, method: 'GET', path: '/www/sports/exchange/readonly/v1/bymarket', affects: ['markets', 'executableSnapshot', 'placeOrder'], after: MARKET_READS,
      answer: {
        anyOf: [
          {
            fields: {
              eventTypes: { list: { fields: { eventNodes: { list: { fields: { marketNodes: { list: {
                all: [
                  { fields: { marketId: 'id', state: { fields: { status: 'text' } }, runners: { list: { fields: { selectionId: 'id' }, optional: { 'exchange|ex': BETFAIR_PRICES } } } } },
                  { check: 'exchange em um mercado aberto', holds: (market) => !isRecord(market) || pricedIfOpen(one(market.state, 'status'), market.runners, ['exchange', 'ex']) }
                ]
              } } } } } } } }
            }
          },
          { fields: { 'markets|marketCatalogue|result': BETFAIR_FLAT } },
          BETFAIR_FLAT
        ]
      }
    },
    inplayDetails: { version: 1, method: 'GET', path: '/inplayservice/v1/eventDetails', affects: ['placeOrder'], after: MARKET_READS },
    imply: { version: 1, method: 'POST', path: '/www/sports/exchange/transactional/v1.0/imply', affects: ['placeOrder'], after: 1 },
    place: {
      version: 1, method: 'POST', path: '/www/etx-json-rpc', affects: ['placeOrder'], after: 1,
      answer: {
        check: 'resultado da ordem',
        holds: (value) => {
          const { success, error } = parsePlaceBetResponse(value)
          return success || (error !== undefined && error !== 'ordem não aceita' && error !== 'resposta vazia')
        }
      }
    },
    placeRest: { version: 1, method: 'POST', path: '/www/sports/exchange/transactional/v1.0/placeOrders', affects: ['placeOrder'], after: 1 },
    placeGlobal: { version: 1, method: 'POST', path: '/www/sports/exchange/placeOrders/v1', affects: ['placeOrder'], after: 1 },
    searchOrders: {
      version: 1, method: 'GET', path: '/www/sports/exchange/reporting/live/v1.0/searchOrders', affects: ['orderStatus', 'settledResult', 'placeOrder'], after: 1,
      answer: { anyOf: [{ fields: { 'currentOrders|clearedOrders|orders|results|result': { list: BETFAIR_ORDER, every: true } } }, { list: BETFAIR_ORDER, every: true }] }
    },
    positions: {
      version: 1, method: 'GET', path: '/www/sports/exchange/reporting/live/v1.0/getMarketPositionViews', affects: ['orderStatus', 'settledResult', 'placeOrder'], after: 1,
      answer: {
        list: { fields: { marketId: 'id' }, optional: { selections: { list: { fields: { selectionId: 'id' }, optional: { orders: { list: BETFAIR_ORDER, every: true } } }, every: true } } },
        every: true
      }
    }
  },
  betional: {
    session: { version: 1, method: 'GET', path: '/api/auth/session', affects: ['placeOrder'], after: 1 },
    logout: { version: 1, method: 'POST', path: '/api/auth/logout', affects: ['placeOrder'], after: 1 },
    wallet: { version: 1, method: 'GET', path: '/api/wallet/balance', affects: ['balance', 'placeOrder'], after: 1, answer: { fields: { amount: 'number' } } },
    clientBalance: { version: 1, method: 'GET', path: '/client/api/clients/balance', affects: ['balance', 'placeOrder'], after: 1, answer: { fields: { balance: 'amount' } } },
    event: {
      version: 1, method: 'GET', path: '/api/events/{}', without: 'marketIds=', affects: ['markets', 'placeOrder'], after: MARKET_READS,
      answer: betionalEvent(BETIONAL_MARKET)
    },
    eventPrices: {
      version: 1, method: 'GET', path: '/api/events/{}', with: 'marketIds=', affects: ['executableSnapshot', 'placeOrder'], after: MARKET_READS,
      answer: betionalEvent({
        all: [
          BETIONAL_MARKET,
          { check: 'backPrices ou layPrices em um mercado aberto', holds: (market) => !isRecord(market) || pricedIfOpen(one(market, 'status'), market.runners, ['backPrices', 'layPrices']) }
        ]
      })
    },
    orders: {
      version: 1, method: 'GET', path: '/api/orders', affects: ['orderStatus', 'placeOrder'], after: 1,
      answer: {
        anyOf: [
          { fields: { offers: { list: BETIONAL_ORDER, every: true } } },
          { list: BETIONAL_ORDER, every: true },
          { fields: { 'order|offer': BETIONAL_ORDER } },
          BETIONAL_ORDER
        ]
      }
    },
    place: {
      version: 1, method: 'POST', path: '/api/orders', affects: ['placeOrder'], after: 1,
      answer: {
        anyOf: [
          { fields: { offers: { all: [{ list: { fields: { id: 'id' } }, every: true }, { items: 'present', min: 1 }] } } },
          { all: [{ list: { fields: { id: 'id' } }, every: true }, { items: 'present', min: 1 }] },
          { fields: { 'order|offer': { fields: { id: 'id' } } } },
          { fields: { id: 'id' } }
        ]
      }
    },
    cancel: { version: 1, method: 'DELETE', path: '/api/orders', affects: ['placeOrder'], after: 1 },
    positions: {
      version: 1, method: 'GET', path: '/api/positions', affects: ['settledResult', 'placeOrder'], after: 1,
      answer: { fields: { settled: { list: { fields: { 'id|offerId|orderId': 'id', 'profitAndLoss|profit': 'present' } }, every: true } } }
    }
  },
  ex96: {
    loginStatus: { version: 1, method: 'GET', path: '/customer/api/account/login/status', affects: ['placeOrder'], after: 1 },
    currency: { version: 1, method: 'GET', path: '/customer/api/currency', affects: ['placeOrder'], after: 1, answer: { fields: { currencyCode: 'text', minBetSize: 'amount' } } },
    balance: { version: 1, method: 'GET', path: '/customer/api/account/balance', affects: ['balance', 'placeOrder'], after: 1, answer: { fields: { 'avBalance|balance': 'amount' } } },
    // Without the list the code asks for the tabs: it is not an error.
    event: { version: 1, method: 'GET', path: '/customer/api/event/details/{}', affects: ['markets', 'placeOrder'], after: MARKET_READS, answer: { fields: {}, optional: { marketCatalogues: EX96_CATALOGUES } } },
    eventTabs: { version: 1, method: 'GET', path: '/customer/api/multi-market/tabs/{}', affects: ['markets', 'placeOrder'], after: MARKET_READS, answer: { list: { fields: { marketCatalogues: EX96_CATALOGUES } } } },
    prices: {
      version: 1, method: 'WS', path: '/customer/ws/multiple-market-prices/{}/{}/websocket', affects: ['markets', 'executableSnapshot', 'placeOrder'], after: MARKET_READS,
      answer: {
        all: [
          { fields: { id: 'id', rc: { list: { fields: { id: 'id' }, optional: { bdatb: EX96_LEVELS, bdatl: EX96_LEVELS } } } } },
          {
            check: 'bdatb ou bdatl em um mercado aberto',
            holds: (value) => !isRecord(value) || pricedIfOpen(one(value.marketDefinition, 'status'), value.rc, ['bdatb', 'bdatl'])
          }
        ]
      }
    },
    openOffers: { version: 1, method: 'GET', path: '/customer/api/myBets', without: 'betsType=won', affects: ['orderStatus', 'placeOrder'], after: 1, answer: page(EX96_OPEN) },
    settledOffers: { version: 1, method: 'GET', path: '/customer/api/myBets', with: 'betsType=won', affects: ['settledResult', 'placeOrder'], after: 1, answer: page(EX96_SETTLED) },
    place: {
      version: 1, method: 'POST', path: '/customer/api/placeBets', affects: ['placeOrder'], after: 1,
      answer: ex96Outcome('offerIds de uma ordem aceita', (entry) => one(entry, 'status') !== 'OK' || (isRecord(entry.offerIds) && Object.values(entry.offerIds).some((id) => one({ id }, 'id') !== '')))
    },
    cancel: { version: 1, method: 'POST', path: '/customer/api/cancelBets', affects: ['placeOrder'], after: 1, answer: ex96Outcome('status', () => true) }
  }
}

/** The registered endpoint of an observed request, if the code uses it. */
export function endpointOf(house: RecordableHouse, method: string, address: string): string | undefined {
  const url = new URL(address)
  return Object.entries(REGISTRY[house]).find(([, endpoint]) => {
    const path = endpoint.path.split('{}').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^/]+')
    return endpoint.method === method && new RegExp(`^${path}/?$`).test(url.pathname) &&
      (endpoint.with === undefined || url.search.includes(endpoint.with)) && (endpoint.without === undefined || !url.search.includes(endpoint.without))
  })?.[0]
}
