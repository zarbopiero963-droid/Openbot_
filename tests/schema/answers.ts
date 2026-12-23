import type { RecordableHouse } from '../../src/types/index'

/**
 * RC-G04: for every address with a schema, synthetic answers that the code can read. `free`: the fields that the code can do
 * without (it has another way, or it says that the datum is missing); all the others must be noticed when they change.
 * `nullOk`: it may be null (no offers, result not there yet), and the code reads it as missing; not removed nor renamed.
 * `renameOk`: the code looks for the balance at any depth, whatever the name of what holds it.
 */
export const ANSWERS: Record<RecordableHouse, Record<string, { good: unknown[]; free: string[]; nullOk?: string[]; renameOk?: string[] }>> = {
  betfair: {
    wallets: { good: [{ availableToBetBalance: 12.5 }, [{ walletName: 'MAIN', details: { amount: 3 } }]], free: ['walletName'], renameOk: ['details'] },
    catalogue: {
      good: [{ attachments: { markets: { '1.9': { marketId: '1.9', marketName: 'Match Odds', marketType: 'MATCH_ODDS', runners: [{ selectionId: 10, runnerName: 'Home' }] } } } }, { results: [{ marketId: '1.9' }] }],
      free: []
    },
    marketBook: {
      good: [{ eventTypes: [{ eventNodes: [{ eventId: 7, marketNodes: [{ marketId: '1.9', state: { status: 'OPEN', inplay: false }, runners: [{ selectionId: 10, exchange: { availableToBack: [{ price: 2, size: 4 }], availableToLay: [{ price: 2.1, size: 5 }] } }] }] }] }] }],
      // A side without offers may be left out: not both, unless nothing else is in their place (test below).
      free: ['eventId', 'inplay', 'availableToBack', 'availableToLay'], nullOk: ['exchange']
    },
    place: {
      good: [[{ jsonrpc: '2.0', result: { status: 'SUCCESS', instructionReports: [{ status: 'SUCCESS', betId: '1:7' }] } }], { status: 'SUCCESS', instructionReports: [{ status: 'SUCCESS', betId: '1:7' }] }, { error: { message: 'x' } }],
      // With its number the order is accepted, whatever the status says.
      free: ['jsonrpc', 'message', 'status']
    },
    searchOrders: {
      good: [
        { currentOrders: [{ betId: '1:7', orderStatus: 'EXECUTION_COMPLETE', sizeMatched: 5 }] }, { currentOrders: [{ betId: '1:7', orderStatus: 'EXECUTABLE', sizeMatched: 3, sizeRemaining: 2 }] },
        { clearedOrders: [{ betId: '1:7', orderStatus: 'SETTLED', settledProfit: 4.5 }] }
      ],
      // What is left is said to be missing. The result may not be there yet.
      free: ['sizeRemaining'], nullOk: ['settledProfit']
    },
    positions: {
      good: [
        [{ marketId: '1.9', selections: [{ selectionId: 10, orders: [{ betId: '1:7', orderStatus: 'EXECUTABLE', sizeMatched: 5 }] }] }],
        [{ marketId: '1.9', selections: [{ selectionId: 10, orders: [{ betId: '1:7', orderStatus: 'SETTLED', settledProfit: 4.5 }] }] }]
      ],
      // A market without bets comes without them.
      free: ['selections', 'orders'], nullOk: ['settledProfit']
    }
  },
  betional: {
    wallet: { good: [{ amount: 12.5, currency: 'USD' }], free: ['currency'] },
    clientBalance: { good: [{ balance: '12.5' }], free: [] },
    event: {
      good: [{ id: 'ev1', name: 'A v B', markets: { '1mk': { id: 'mk1', name: 'M', marketType: 'MATCH_ODDS', status: 'open', runners: { '1r': { id: 'r1', name: 'A', backPrices: { '1a': { decimalOdds: 2, availableAmount: 5 } } } } } } }],
      free: ['status', 'backPrices']
    },
    eventPrices: {
      good: [{ id: 'ev1', name: 'A v B', markets: { '1mk': { id: 'mk1', name: 'M', marketType: 'MATCH_ODDS', status: 'open', runners: { '1r': { id: 'r1', name: 'A', backPrices: { '1a': { decimalOdds: 2, availableAmount: 5 } } } } } } }],
      free: ['status'], nullOk: ['backPrices']
    },
    orders: {
      good: ['matched', 'open'].map((status) => ({ offers: [{ id: 'o1', eventId: 'ev1', marketId: 'mk1', runnerId: 'r1', side: 'back', odds: 2, stake: 10, stakeMatched: status === 'open' ? 4 : 10, status }] })),
      free: []
    },
    place: { good: [{ offers: [{ id: 'o1' }] }, { order: { id: 'o1' } }, { id: 'o1' }], free: [] },
    positions: { good: [{ settled: [{ offerId: 'o1', profitAndLoss: 1.5 }] }], free: [], nullOk: ['profitAndLoss'] }
  },
  ex96: {
    currency: { good: [{ currencyCode: 'USD', minBetSize: 4 }], free: [] },
    balance: { good: [{ avBalance: 12.5 }], free: [] },
    event: {
      good: [{ marketCatalogues: [{ marketId: '1.9', marketName: 'M', description: { marketType: 'MATCH_ODDS' }, runners: [{ selectionId: 10, runnerName: 'Home', sortPriority: 1 }] }] }],
      // Without the list the code asks for the tabs, which must have it.
      free: ['marketCatalogues', 'sortPriority']
    },
    eventTabs: { good: [[{ marketCatalogues: [{ marketId: '1.9', marketName: 'M', description: { marketType: 'MATCH_ODDS' }, runners: [{ selectionId: 10, runnerName: 'Home' }] }] }]], free: [] },
    prices: {
      good: [{ id: '1.9', marketDefinition: { status: 'OPEN' }, rc: [{ id: 10, bdatb: [{ index: 0, odds: 2, amount: 4 }] }] }],
      // The house sends the definition only when the state changes.
      free: ['marketDefinition', 'status', 'index'], nullOk: ['bdatb']
    },
    openOffers: {
      good: [{ content: [{ offerId: 'o1', marketId: '1.9', selectionId: 10, side: 'BACK', price: 2, offerState: 'PLACED', sizePlaced: 10, sizeMatched: 0, sizeRemaining: 10 }] }],
      free: []
    },
    settledOffers: { good: [{ content: [{ offerId: 'o1', offerState: 'WON', sizeMatched: 10, profit: 5, averagePrice: 2 }] }], free: ['averagePrice'] },
    place: { good: [{ '1.9': { status: 'OK', offerIds: { '0': 'o1' }, betDelay: 0 } }, { message: 'suspended' }], free: ['betDelay'] },
    cancel: { good: [{ '1.9': { status: 'OK' } }], free: [] }
  }
}
