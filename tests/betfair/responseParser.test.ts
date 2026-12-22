import { describe, expect, it } from 'vitest'
import {
  parseBalanceFromResponse,
  parseBetIdFromMarketPosition,
  parseLocaleMoney,
  parseMarketsFromResponse,
  mergeMarketCatalogueWithBook,
  parsePlaceBetResponse,
  classifyBetfairOrder,
  parseOrderSnapshotFromSearchOrders
} from '../../src/betfair/responseParser'

describe('parseBalanceFromResponse', () => {
  it('extrai availableToBetBalance direto', () => {
    expect(parseBalanceFromResponse({ availableToBetBalance: 132.77 })).toBe(132.77)
  })

  it('extrai saldo de lista de accounts', () => {
    expect(
      parseBalanceFromResponse({
        accounts: [{ walletName: 'MAIN', availableToBetBalance: 250.5 }]
      })
    ).toBe(250.5)
  })

  it('extrai saldo de wallets aninhados', () => {
    expect(
      parseBalanceFromResponse({
        wallets: [{ balances: [{ amount: 99.1, walletType: 'MAIN' }] }]
      })
    ).toBe(99.1)
  })

  it('extrai saldo MAIN do wallet-service BR', () => {
    expect(
      parseBalanceFromResponse([
        {
          walletName: 'MAIN',
          status: 'SUCCESS',
          details: { amount: '127.77' }
        },
        {
          walletName: 'EXCHANGE_BONUS_CASH',
          status: 'SUCCESS',
          details: { amount: '0.00' }
        }
      ])
    ).toBe(127.77)
  })
})

describe('parseLocaleMoney', () => {
  it('parse valores BRL da UI', () => {
    expect(parseLocaleMoney('132.77')).toBe(132.77)
    expect(parseLocaleMoney('R$ 1.234,56')).toBe(1234.56)
  })
})

describe('parsePlaceBetResponse', () => {
  it('detecta sucesso com instructionReports', () => {
    const result = parsePlaceBetResponse({
      status: 'SUCCESS',
      instructionReports: [{ betId: '1:439539522188' }]
    })
    expect(result.success).toBe(true)
    expect(result.betId).toBe('1:439539522188')
  })

  it('detecta sucesso em resposta etx-json-rpc BR', () => {
    const result = parsePlaceBetResponse([
      {
        jsonrpc: '2.0',
        result: {
          status: 'SUCCESS',
          marketId: '1.259301603',
          instructionReports: [{ betId: '439540920980', status: 'SUCCESS' }]
        },
        id: '1.259301603'
      }
    ])
    expect(result.success).toBe(true)
    expect(result.betId).toBe('439540920980')
  })

  it('extrai odd casada do instructionReport', () => {
    const result = parsePlaceBetResponse({
      status: 'SUCCESS',
      instructionReports: [{ betId: '440766077669', status: 'SUCCESS', averagePriceMatched: 1.55 }]
    })
    expect(result.success).toBe(true)
    expect(result.matchedOdds).toBe(1.55)
    expect(result.matched).toBe(true)
  })

  it('extrai INVALID_ODDS do instructionReport', () => {
    const result = parsePlaceBetResponse({
      status: 'FAILURE',
      errorCode: 'BET_ACTION_ERROR',
      instructionReports: [{ status: 'FAILURE', errorCode: 'INVALID_ODDS' }]
    })
    expect(result.success).toBe(false)
    expect(result.error).toContain('INVALID_ODDS')
    expect(result.error).toContain('escada')
  })

  it('marca ordem EXECUTABLE sem match como unmatched', () => {
    const result = parsePlaceBetResponse({
      status: 'SUCCESS',
      instructionReports: [
        {
          betId: '439540920980',
          status: 'SUCCESS',
          orderStatus: 'EXECUTABLE',
          sizeMatched: 0,
          averagePriceMatched: 0
        }
      ]
    })
    expect(result.success).toBe(true)
    expect(result.matched).toBe(false)
    expect(result.orderStatus).toBe('EXECUTABLE')
  })

  it('marca EXECUTION_COMPLETE como correspondida', () => {
    const result = parsePlaceBetResponse({
      status: 'SUCCESS',
      instructionReports: [
        {
          betId: '440766077669',
          orderStatus: 'EXECUTION_COMPLETE',
          sizeMatched: 5,
          averagePriceMatched: 2.44
        }
      ]
    })
    expect(result.success).toBe(true)
    expect(result.matched).toBe(true)
    expect(result.matchedOdds).toBe(2.44)
    expect(result.matchedStake).toBe(5)
  })

  it('extrai betId de instructionReports.instruction.betId', () => {
    const result = parsePlaceBetResponse({
      status: 'SUCCESS',
      instructionReports: [
        {
          status: 'SUCCESS',
          instruction: { betId: '439540920980', newPersistenceType: 'PERSIST' }
        }
      ]
    })
    expect(result.success).toBe(true)
    expect(result.betId).toBe('439540920980')
  })
})

describe('classifyBetfairOrder', () => {
  it('classifica EXECUTABLE sem match como unmatched', () => {
    expect(
      classifyBetfairOrder({
        betId: '1',
        orderStatus: 'EXECUTABLE',
        sizeMatched: 0
      }).lifecycle
    ).toBe('UNMATCHED')
  })

  it('classifica SETTLED com lucro', () => {
    const snapshot = classifyBetfairOrder({
      betId: '1',
      status: 'SETTLED',
      settledProfit: 7.2,
      settledDate: '2026-09-01T12:00:00.000Z'
    })
    expect(snapshot.lifecycle).toBe('SETTLED')
    expect(snapshot.profit).toBe(7.2)
  })

  it('classifica LAPSED', () => {
    expect(classifyBetfairOrder({ betId: '1', orderStatus: 'LAPSED' }).lifecycle).toBe('LAPSED')
  })
})

describe('parseOrderSnapshotFromSearchOrders', () => {
  it('lê currentOrders unmatched', () => {
    const snapshot = parseOrderSnapshotFromSearchOrders(
      {
        currentOrders: [
          {
            betId: '439540920980',
            orderStatus: 'EXECUTABLE',
            sizeMatched: 0,
            persistenceType: 'PERSIST'
          }
        ]
      },
      '439540920980'
    )
    expect(snapshot?.lifecycle).toBe('UNMATCHED')
  })
})

describe('parseBetIdFromMarketPosition', () => {
  it('extrai betId mais recente do mercado/seleção', () => {
    const betId = parseBetIdFromMarketPosition(
      [
        {
          marketId: '1.259301603',
          selections: [
            {
              selectionId: 58805,
              orders: [
                {
                  betId: '1:439540920980',
                  placedDate: '2026-08-23T03:41:10.000Z'
                }
              ]
            }
          ]
        }
      ],
      '1.259301603',
      '58805'
    )

    expect(betId).toBe('1:439540920980')
  })
})

describe('parseMarketsFromResponse', () => {
  it('extrai mercados de attachments.facet', () => {
    const markets = parseMarketsFromResponse(
      {
        attachments: {
          markets: {
            '1.259301660': {
              marketId: '1.259301660',
              marketName: 'Resultado da partida',
              marketType: 'MATCH_ODDS',
              marketStatus: 'OPEN',
              eventId: 35737552,
              runners: [
                { selectionId: 25422, runnerName: 'Newcastle' },
                { selectionId: 56323, runnerName: 'Liverpool' }
              ]
            }
          }
        }
      },
      '35737552'
    )

    expect(markets.length).toBe(1)
    expect(markets[0].id).toBe('1.259301660')
    expect(markets[0].selections.length).toBe(2)
  })

  it('preserves all valid Betfair book levels in best-price order', () => {
    const markets = parseMarketsFromResponse({ markets: [{
      marketId: '1.999', eventId: 'event-1', marketName: 'Match Odds', marketType: 'MATCH_ODDS',
      marketStatus: 'OPEN', runners: [{
        selectionId: 10, runnerName: 'Home', ex: {
          availableToBack: [{ price: 2.02, size: 4 }, { price: 2.1, size: 3 }, { price: 2.05, size: 2 }],
          availableToLay: [{ price: 2.12, size: 1 }, { price: 2.08, size: 5 }, { price: 2.1, size: 2 }]
        }
      }]
    }] }, 'event-1')
    expect(markets[0].selections[0].backOffers).toEqual([
      { odds: 2.1, available: 3 }, { odds: 2.05, available: 2 }, { odds: 2.02, available: 4 }
    ])
    expect(markets[0].selections[0].layOffers).toEqual([
      { odds: 2.08, available: 5 }, { odds: 2.1, available: 2 }, { odds: 2.12, available: 1 }
    ])
    expect(markets[0].selections[0].backOdds).toBe(2.1)
    expect(markets[0].selections[0].layOdds).toBe(2.08)
  })

  it('extrai mercados de results quando attachments vazio', () => {
    const markets = parseMarketsFromResponse(
      {
        facets: [],
        results: [
          {
            eventId: 35947148,
            marketId: '1.261181015',
            competitionId: 10932509,
            eventTypeId: 1
          }
        ],
        attachments: { markets: {} }
      },
      '35947148'
    )

    expect(markets.length).toBe(1)
    expect(markets[0].id).toBe('1.261181015')
    expect(markets[0].eventId).toBe('35947148')
    expect(markets[0].type).toBe('MATCH_ODDS')
    expect(markets[0].name).toBe('Resultado da partida')
  })

  it('infere MATCH_ODDS no bymarket quando há runner 58805', () => {
    const markets = parseMarketsFromResponse(
      {
        eventTypes: [
          {
            eventTypeId: 1,
            eventNodes: [
              {
                eventId: 35947148,
                marketNodes: [
                  {
                    marketId: '1.261181015',
                    state: { status: 'OPEN' },
                    runners: [
                      {
                        selectionId: 79351400,
                        exchange: { availableToBack: [{ price: 1.1, size: 100 }] }
                      },
                      {
                        selectionId: 171911,
                        exchange: { availableToBack: [{ price: 44, size: 50 }] }
                      },
                      {
                        selectionId: 58805,
                        exchange: { availableToBack: [{ price: 13, size: 400 }] }
                      }
                    ]
                  }
                ]
              }
            ]
          }
        ]
      },
      '35947148'
    )

    expect(markets.length).toBe(1)
    expect(markets[0].type).toBe('MATCH_ODDS')
    expect(markets[0].selections.find((s) => s.id === '58805')?.backOdds).toBe(13)
  })
})

describe('mergeMarketCatalogueWithBook', () => {
  it('preserva nomes do facet ao mesclar odds do bymarket', () => {
    const catalogue = parseMarketsFromResponse(
      {
        attachments: {
          markets: {
            '1.259301660': {
              marketId: '1.259301660',
              marketName: 'Resultado da partida',
              marketType: 'MATCH_ODDS',
              runners: [
                { selectionId: 25422, runnerName: 'Cruz Azul' },
                { selectionId: 56323, runnerName: 'Atlas' },
                { selectionId: 58805, runnerName: 'Empate' }
              ]
            }
          }
        }
      },
      '123'
    )

    const book = parseMarketsFromResponse(
      {
        eventTypes: [
          {
            eventNodes: [
              {
                eventId: 123,
                marketNodes: [
                  {
                    marketId: '1.259301660',
                    runners: [
                      { selectionId: 25422, exchange: { availableToBack: [{ price: 2.1 }] } },
                      { selectionId: 56323, exchange: { availableToBack: [{ price: 3.4 }] } },
                      { selectionId: 58805, exchange: { availableToBack: [{ price: 3.1 }] } }
                    ]
                  }
                ]
              }
            ]
          }
        ]
      },
      '123'
    )

    const merged = mergeMarketCatalogueWithBook(catalogue, book)
    expect(merged[0].selections.find((s) => s.id === '56323')?.name).toBe('Atlas')
    expect(merged[0].selections.find((s) => s.id === '56323')?.backOdds).toBe(3.4)
  })
})

describe('T-D05-FU-02 — delay of the orders and state of the game in the market book', () => {
  const read = (state: object) => parseMarketsFromResponse({ eventTypes: [{ eventNodes: [{ eventId: 1, marketNodes: [{ marketId: '1.9', state, runners: [] }] }] }] }, '')[0]
  it('betDelay is in seconds', () => {
    expect(read({ status: 'OPEN', inplay: true, betDelay: 5 })).toMatchObject({ status: 'OPEN', inPlay: true, orderDelayMs: 5000 })
    expect(read({ status: 'OPEN', inplay: false, betDelay: 0 })).toMatchObject({ inPlay: false, orderDelayMs: 0 })
  })
  it('a delay that cannot be read is not "no delay"; nothing is supposed when the house does not say it', () => {
    const market = read({ status: 'OPEN', inplay: 'yes', betDelay: '5' })
    expect(market).not.toHaveProperty('inPlay')
    expect(market.orderDelayMs).toBeNaN()
    expect(read({ status: 'OPEN' })).not.toHaveProperty('orderDelayMs')
  })
})
