import type { ProviderCapability, RecordableHouse } from '@bolt-types/index'
import { parseBalanceFromResponse, parsePlaceBetResponse } from '../betfair/responseParser'
import { readBetionalOffers } from '../betional/betionalOrders'
import { KINDS, field, isRecord, type Json, type Shape } from './shape'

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
const has = (row: unknown, names: string): boolean => isRecord(row) && names.split('|').some((name) => name in row)
const holds = (kind: 'amount' | 'decimal', row: unknown, names: string): boolean => isRecord(row) && KINDS[kind](field(row, names))
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

/**
 * Closed or suspended markets may come without prices. An open one names them at least once, even if the lists are empty:
 * `named` says it of one runner.
 */
function pricedIfOpen(status: string, runners: unknown, named: (runner: Json) => boolean): boolean | null {
  const list = Array.isArray(runners) ? runners : isRecord(runners) ? Object.values(runners) : []
  if (list.some((runner) => isRecord(runner) && named(runner))) return true
  return /^(OPEN|ACTIVE)$/.test(status) && list.length > 0 ? false : null
}

/** The rows under one of the names, or the answer itself when it is a list. */
const under = (names: string) => (value: unknown): unknown[] | null => {
  if (Array.isArray(value)) return value
  const held = isRecord(value) ? field(value, names) : undefined
  return Array.isArray(held) ? held : null
}

const REFUSAL_FIELD = /^(message|error|code|error_?code|status_?code|status|success|ok|reason|timestamp|path|(request|trace)_?id)$/i
const ACCEPTED = /^(SUCCESS|OK|OPEN|ACCEPTED|PLACED|CREATED|PENDING|DELAYED|REVIEW|MATCHED|EXECUTABLE|DONE|COMPLETED?|ACTIVE)$/
/**
 * A refusal in the words of the house: it can be read, and says nothing of the format of an accepted order. Only when
 * nothing else is there: with a number, an object or the state of an accepted order it is an order that cannot be read.
 */
function refusedInWords(value: unknown): null | false {
  if (!isRecord(value) || !KINDS.text(field(value, 'message|error'))) return false
  const only = Object.entries(value).every(([name, item]) => REFUSAL_FIELD.test(name) && (typeof item !== 'object' || item === null))
  return only && value.success !== true && value.ok !== true && !ACCEPTED.test(one(value, 'status')) ? null : false
}

/** Several verdicts: one wrong is enough; true when some is good; null when none says anything. */
function together(verdicts: Array<boolean | null>): boolean | null {
  return verdicts.includes(false) ? false : verdicts.includes(true) ? true : null
}

// --- 96EX ---
// The parser takes for BACK whatever is not exactly "LAY".
const EX96_SIDE: Shape = { check: 'BACK ou LAY', holds: (side) => /^\s*(BACK|LAY)\s*$/.test(String(side)) }
const EX96_OPEN: Shape = {
  fields: { offerId: 'id', marketId: 'id', selectionId: 'id', side: EX96_SIDE, price: 'amount', offerState: 'text', sizePlaced: 'amount', sizeMatched: 'amount', sizeRemaining: 'amount' }
}
const EX96_SETTLED: Shape = {
  all: [
    { fields: { offerId: 'id', offerState: 'text' } },
    // A voided one may not say it, and the code knows.
    { check: 'sizeMatched de uma oferta não anulada', holds: (row) => (holds('amount', row, 'sizeMatched') ? true : /VOID/.test(one(row, 'offerState')) ? null : false) },
    {
      check: 'profit de uma oferta casada e liquidada',
      holds: (row) => (!(Number(one(row, 'sizeMatched')) > 0) || /CANCEL|LAPSE|VOID/.test(one(row, 'offerState')) ? null : holds('amount', row, 'profit'))
    }
  ]
}
const EX96_CATALOGUES: Shape = {
  list: { fields: { marketId: 'id', marketName: 'text', description: { fields: { marketType: 'text' } }, runners: { list: { fields: { selectionId: 'id', runnerName: 'text' } } } } }
}
const EX96_LEVELS: Shape = { list: { fields: { odds: 'amount', amount: 'amount' } } }
/** The answer holds one entry for each market, under its identifier, or says why not. */
const ex96Outcome = (holds: (entry: Json) => boolean | null) => (value: unknown): boolean | null => {
  const entries = isRecord(value) ? Object.entries(value).filter(([market, entry]) => /\d/.test(market) && isRecord(entry)).map(([, entry]) => entry as Json) : []
  return entries.length === 0 ? refusedInWords(value) : together(entries.map((entry) => (KINDS.text(entry.status) ? holds(entry) : false)))
}

// --- Betional ---
const BETIONAL_ORDER: Shape = {
  all: [
    {
      fields: {
        id: 'id', 'eventId|event_id': 'id', 'marketId|market_id': 'id', 'runnerId|runner_id': 'id', side: { check: 'back ou lay', holds: (side) => /^\s*(back|lay)\s*$/i.test(String(side)) },
        stake: 'amount', odds: 'amount', status: 'text'
      }
    },
    {
      // Refused, or still to be taken: nothing is matched, whether it says it or not.
      check: 'stakeMatched de uma ordem aceita',
      holds: (row) => (holds('amount', row, 'stakeMatched|stake-matched') ? true : /^(FAILED|FLUSHED|PENDING|DELAYED|REVIEW|)$/.test(one(row, 'status')) ? null : false)
    }
  ]
}
const BETIONAL_LEVELS: Shape = { items: { fields: { 'decimalOdds|odds': 'number', availableAmount: 'number' } } }
const BETIONAL_RUNNER: Shape = { fields: { id: 'id', name: 'text' }, optional: { backPrices: BETIONAL_LEVELS, layPrices: BETIONAL_LEVELS } }
const BETIONAL_MARKET: Shape = { fields: { id: 'id', name: 'text', marketType: 'text', runners: { items: BETIONAL_RUNNER } } }
const betionalEvent = (market: Shape): Shape => ({ fields: { id: 'id', markets: { items: market } } })
const BETIONAL_ROWS = 'offers|order|offer'
/** Also one order alone, as the parser accepts it. */
function betionalRows(value: unknown): unknown[] | null {
  const listed = under('offers')(value)
  if (listed) return listed
  const rows = readBetionalOffers(value)
  return rows.length > 0 ? rows : null
}
/** Without its number an accepted order cannot be followed. A refused one may have none. */
function betionalPlaced(value: unknown): boolean | null {
  const rows = betionalRows(value) ?? []
  const verdict = rows.length === 0 ? false : together(rows.map((row) => (isRecord(row) && KINDS.id(row.id) ? true : /^(FAILED|FLUSHED)$/.test(one(row, 'status')) ? null : false)))
  return verdict === false && (rows.length === 0 || rows[0] === value) ? refusedInWords(value) : verdict
}

// --- Betfair ---
const BETFAIR_STATUS = 'orderStatus|betStatus|status'
const BETFAIR_PROFIT = 'settledProfit|profit|profitAndLoss'
const settledBetfair = (order: unknown): boolean => /SETTLED|^WON$|^LOST$/.test(one(order, BETFAIR_STATUS))
/** Every list of orders of the answer, at any depth, as the parser collects them. */
function betfairRows(value: unknown): unknown[] | null {
  if (Array.isArray(value)) return value
  if (!isRecord(value)) return null
  const lists = ['currentOrders', 'clearedOrders', 'orders', 'results', 'result'].flatMap((name) => (value[name] ? [betfairRows(value[name])] : [])).filter((list) => list !== null)
  return lists.length > 0 ? lists.flat() : null
}
const BETFAIR_ORDER: Shape = {
  all: [
    { fields: { 'betId|orderId|betID': 'id', [BETFAIR_STATUS]: 'text' } },
    {
      // Without it the parser takes an open order for unmatched, and a closed one has no known position.
      check: 'sizeMatched de uma ordem aberta ou encerrada',
      holds: (row) => (holds('decimal', row, 'sizeMatched|matchedSize') ? true : /EXECUTABLE|EXECUTION_COMPLETE|CANCEL|LAPSE/.test(one(row, BETFAIR_STATUS)) ? false : null)
    }
  ]
}
/** The result may be given for the order, the selection or the market; it may be there and still empty. */
const BETFAIR_SETTLED: Shape = {
  check: 'settledProfit de uma aposta liquidada',
  holds: (market) => {
    if (!isRecord(market)) return null
    return together(listOf(market.selections).flatMap((selection) => (isRecord(selection) ? listOf(selection.orders).filter(settledBetfair) : [])
      .map((order) => has(order, BETFAIR_PROFIT) || has(selection, 'settledProfit') || has(market, 'settledProfit'))))
  }
}
const BETFAIR_LEVELS: Shape = { list: { fields: { price: 'decimal', size: 'decimal' } } }
const BETFAIR_PRICES: Shape = { fields: {}, optional: { availableToBack: BETFAIR_LEVELS, availableToLay: BETFAIR_LEVELS } }
/** Nothing offered may come as `{}`; something else in place of the two lists is a new format. */
const betfairPriced = (runner: Json): boolean => {
  const prices = field(runner, 'exchange|ex')
  return prices === null ? has(runner, 'exchange|ex') : isRecord(prices) && (Object.keys(prices).length === 0 || has(prices, 'availableToBack|availableToLay'))
}
/** The flat form that the parser also reads. */
const BETFAIR_FLAT_NAMES = 'markets|marketCatalogue|result'
const BETFAIR_FLAT: Shape = { list: { fields: { marketId: 'id', runners: { list: { fields: { selectionId: 'id' }, optional: { 'exchange|ex': BETFAIR_PRICES } } } } } }
const flat = { when: (value: unknown) => isRecord(value) && Array.isArray(field(value, BETFAIR_FLAT_NAMES)), shape: { fields: { [BETFAIR_FLAT_NAMES]: BETFAIR_FLAT } } }
const attached = (value: unknown): unknown[] => {
  const markets = isRecord(value) && isRecord(value.attachments) ? value.attachments.markets : undefined
  return typeof markets === 'object' && markets !== null ? Object.values(markets) : []
}
/** An event that has no markets. */
const withoutMarkets = (value: unknown): boolean =>
  isRecord(value) && listOf(value.results).length === 0 && (Array.isArray(value.results) || (isRecord(value.attachments) && isRecord(value.attachments.markets)))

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
        // The markets are always asked for: the short list beside them does not say which market is which.
        forms: [
          {
            when: (value) => attached(value).length > 0,
            shape: { fields: { attachments: { fields: { markets: { items: { fields: { marketId: 'id', marketName: 'text', marketType: 'text', runners: { list: { fields: { selectionId: 'id', runnerName: 'text' } } } } }, min: 1 } } } } }
          },
          flat,
          { when: withoutMarkets, shape: { fields: {} } }
        ]
      }
    },
    marketBook: {
      version: 1, method: 'GET', path: '/www/sports/exchange/readonly/v1/bymarket', affects: ['markets', 'executableSnapshot', 'placeOrder'], after: MARKET_READS,
      answer: {
        forms: [
          {
            when: (value) => isRecord(value) && Array.isArray(value.eventTypes),
            shape: {
              fields: {
                eventTypes: { list: { fields: { eventNodes: { list: { fields: { marketNodes: { list: {
                  all: [
                    { fields: { marketId: 'id', state: { fields: { status: 'text' } }, runners: { list: { fields: { selectionId: 'id' }, optional: { 'exchange|ex': BETFAIR_PRICES } } } } },
                    { check: 'exchange com availableToBack ou availableToLay em um mercado aberto', holds: (market) => (isRecord(market) ? pricedIfOpen(one(market.state, 'status'), market.runners, betfairPriced) : null) }
                  ]
                } } } } } } } }
              }
            }
          },
          flat,
          { when: Array.isArray, shape: BETFAIR_FLAT }
        ]
      }
    },
    inplayDetails: { version: 1, method: 'GET', path: '/inplayservice/v1/eventDetails', affects: ['placeOrder'], after: MARKET_READS },
    imply: { version: 1, method: 'POST', path: '/www/sports/exchange/transactional/v1.0/imply', affects: ['placeOrder'], after: 1 },
    place: {
      version: 1, method: 'POST', path: '/www/etx-json-rpc', affects: ['placeOrder'], after: 1,
      answer: {
        // Accepted without its number, an order cannot be followed. A refusal says nothing of it.
        check: 'betId de uma ordem aceita',
        holds: (value) => {
          const { success, betId, error } = parsePlaceBetResponse(value)
          return success ? betId !== undefined : error !== undefined && error !== 'ordem não aceita' && error !== 'resposta vazia' ? null : false
        }
      }
    },
    placeRest: { version: 1, method: 'POST', path: '/www/sports/exchange/transactional/v1.0/placeOrders', affects: ['placeOrder'], after: 1 },
    placeGlobal: { version: 1, method: 'POST', path: '/www/sports/exchange/placeOrders/v1', affects: ['placeOrder'], after: 1 },
    searchOrders: {
      version: 1, method: 'GET', path: '/www/sports/exchange/reporting/live/v1.0/searchOrders', affects: ['orderStatus', 'settledResult', 'placeOrder'], after: 1,
      answer: {
        named: 'currentOrders', from: betfairRows,
        rows: { all: [BETFAIR_ORDER, { check: 'settledProfit de uma aposta liquidada', holds: (order) => (settledBetfair(order) ? has(order, BETFAIR_PROFIT) : null) }] }
      }
    },
    positions: {
      version: 1, method: 'GET', path: '/www/sports/exchange/reporting/live/v1.0/getMarketPositionViews', affects: ['orderStatus', 'settledResult', 'placeOrder'], after: 1,
      answer: {
        list: {
          all: [
            { fields: { marketId: 'id' }, optional: { selections: { list: { fields: { selectionId: 'id' }, optional: { orders: { list: BETFAIR_ORDER, every: true } } }, every: true } } },
            BETFAIR_SETTLED
          ]
        },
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
          { check: 'backPrices ou layPrices em um mercado aberto', holds: (market) => !isRecord(market) ? null : pricedIfOpen(one(market, 'status'), market.runners, (runner) => has(runner, 'backPrices|layPrices')) }
        ]
      })
    },
    orders: {
      version: 1, method: 'GET', path: '/api/orders', affects: ['orderStatus', 'placeOrder'], after: 1,
      answer: { named: BETIONAL_ROWS, from: betionalRows, rows: BETIONAL_ORDER }
    },
    place: {
      version: 1, method: 'POST', path: '/api/orders', affects: ['placeOrder'], after: 1,
      answer: { check: 'id de uma ordem aceita', holds: betionalPlaced }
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
            holds: (value) => (isRecord(value) ? pricedIfOpen(one(value.marketDefinition, 'status'), value.rc, (runner) => has(runner, 'bdatb|bdatl')) : null)
          }
        ]
      }
    },
    openOffers: { version: 1, method: 'GET', path: '/customer/api/myBets', without: 'betsType=won', affects: ['orderStatus', 'placeOrder'], after: 1, answer: { named: 'content', from: under('content'), rows: EX96_OPEN } },
    settledOffers: { version: 1, method: 'GET', path: '/customer/api/myBets', with: 'betsType=won', affects: ['settledResult', 'placeOrder'], after: 1, answer: { named: 'content', from: under('content'), rows: EX96_SETTLED } },
    place: {
      version: 1, method: 'POST', path: '/customer/api/placeBets', affects: ['placeOrder'], after: 1,
      answer: {
        check: 'offerIds de uma ordem aceita',
        holds: ex96Outcome((entry) => {
          const numbered = isRecord(entry.offerIds) && Object.values(entry.offerIds).some(KINDS.id)
          // The parser accepts only "OK": a number with another state is an order that it takes for refused.
          return entry.status === 'OK' ? numbered : numbered || ACCEPTED.test(one(entry, 'status')) ? false : null
        })
      }
    },
    cancel: { version: 1, method: 'POST', path: '/customer/api/cancelBets', affects: ['placeOrder'], after: 1, answer: { check: 'status de cada cancelamento', holds: ex96Outcome(() => true) } }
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
