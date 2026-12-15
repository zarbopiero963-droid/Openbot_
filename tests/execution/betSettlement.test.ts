import { describe, expect, it } from 'vitest'
import {
  calculateNetProfitFromGross,
  calculateNetSettledProfit,
  calculateSettledProfit,
  parseOverUnderLine,
  resolveMatchOddsOutcome,
  resolveOverUnderOutcome,
  resolveOverUnderOutcomeAtFullTime
} from '../../src/execution/betSettlementMath'
import {
  parseSettlementFromSearchOrders,
  parseSettledProfitFromMarketPosition
} from '../../src/betfair/responseParser'

describe('calculateSettledProfit', () => {
  it('calcula BACK ganho e perda', () => {
    expect(calculateSettledProfit('BACK', 2.5, 10, true)).toBe(15)
    expect(calculateSettledProfit('BACK', 2.5, 10, false)).toBe(-10)
  })

  it('calcula LAY ganho e perda', () => {
    expect(calculateSettledProfit('LAY', 2.5, 10, false)).toBe(10)
    expect(calculateSettledProfit('LAY', 2.5, 10, true)).toBe(-15)
  })
})

describe('over/under settlement', () => {
  it('parseia linha da seleção', () => {
    expect(parseOverUnderLine('Mais de 0,5 gols')).toEqual({ direction: 'OVER', line: 0.5 })
    expect(parseOverUnderLine('Menos de 2.5')).toEqual({ direction: 'UNDER', line: 2.5 })
  })

  it('liquida over cedo quando já houve gols', () => {
    expect(resolveOverUnderOutcome('Mais de 0,5 gols', 1)).toBe('WON')
    expect(resolveOverUnderOutcome('Mais de 0,5 gols', 0)).toBe('PENDING')
    expect(resolveOverUnderOutcome('Menos de 0,5 gols', 1)).toBe('LOST')
  })

  it('liquida over/under no fim do jogo', () => {
    expect(resolveOverUnderOutcomeAtFullTime('Mais de 0,5 gols', 0)).toBe('LOST')
    expect(resolveOverUnderOutcomeAtFullTime('Menos de 0,5 gols', 0)).toBe('WON')
  })
})

describe('match odds settlement', () => {
  it('resolve casa/empate/fora', () => {
    expect(
      resolveMatchOddsOutcome('Manchester City', 'Manchester City', 'Bournemouth', 2, 1)
    ).toBe('WON')
    expect(resolveMatchOddsOutcome('Empate', 'A', 'B', 1, 1)).toBe('WON')
    expect(resolveMatchOddsOutcome('Bournemouth', 'Manchester City', 'Bournemouth', 2, 1)).toBe(
      'LOST'
    )
  })
})

describe('parse settlement from Betfair payloads', () => {
  it('lê settledProfit do market position', () => {
    const parsed = parseSettledProfitFromMarketPosition(
      [
        {
          marketId: '1.1',
          selections: [
            {
              selectionId: 5851483,
              orders: [{ betId: '1:99', profit: 5.3, status: 'SETTLED' }]
            }
          ]
        }
      ],
      '1.1',
      '5851483',
      '1:99'
    )
    expect(parsed).toEqual({ settled: true, profit: 5.3, betId: '1:99' })
  })

  it('não liquida ordem casada (EXECUTION_COMPLETE) com profit 0', () => {
    expect(
      parseSettledProfitFromMarketPosition(
        [
          {
            marketId: '1.1',
            selections: [
              {
                selectionId: 5851483,
                orders: [{ betId: '439692467927', profit: 0, status: 'EXECUTION_COMPLETE' }]
              }
            ]
          }
        ],
        '1.1',
        '5851483',
        '439692467927'
      )
    ).toBeNull()

    expect(
      parseSettlementFromSearchOrders(
        {
          currentOrders: [
            { betId: '439692467927', profit: 0, status: 'EXECUTION_COMPLETE' }
          ]
        },
        '439692467927'
      )
    ).toBeNull()
  })

  it('não liquida só porque existe profit/profitAndLoss sem status de liquidação', () => {
    expect(
      parseSettledProfitFromMarketPosition(
        [
          {
            marketId: '1.1',
            profit: 0,
            profitAndLoss: 0,
            selections: [
              {
                selectionId: 1,
                profit: 0,
                profitAndLoss: 0,
                orders: [{ betId: '1:1', profit: 0 }]
              }
            ]
          }
        ],
        '1.1',
        '1',
        '1:1'
      )
    ).toBeNull()
  })

  it('lê profit do searchOrders', () => {
    const parsed = parseSettlementFromSearchOrders(
      {
        clearedOrders: [{ betId: '4395', profit: -5, settledDate: '2026-08-23T12:00:00Z' }]
      },
      '4395'
    )
    expect(parsed).toEqual({ settled: true, profit: -5, betId: '4395' })
  })
})


describe('calculateNetSettledProfit', () => {
  it('deducts commission only from positive gross winnings', () => {
    expect(calculateNetSettledProfit('BACK', 2, 10, true, 0.05)).toEqual({ grossProfit: 10, commission: 0.5, netProfit: 9.5 })
    expect(calculateNetSettledProfit('LAY', 2, 10, false, 0.05)).toEqual({ grossProfit: 10, commission: 0.5, netProfit: 9.5 })
    expect(calculateNetSettledProfit('BACK', 2, 10, false, 0.05)).toEqual({ grossProfit: -10, commission: 0, netProfit: -10 })
  })

  it('requires an explicit valid commission rate', () => {
    expect(() => calculateNetSettledProfit('BACK', 2, 10, true, -0.01)).toThrow('Commission rate')
    expect(() => calculateNetSettledProfit('BACK', 2, 10, true, 1.01)).toThrow('Commission rate')
  })
})


describe('calculateNetProfitFromGross', () => {
  it('deducts commission only from positive gross profit', () => {
    expect(calculateNetProfitFromGross(10, 0.05)).toBe(9.5)
    expect(calculateNetProfitFromGross(-10, 0.05)).toBe(-10)
    expect(calculateNetProfitFromGross(0, 0.05)).toBe(0)
  })

  it('does not report positive gross profit as net when the rate is unknown', () => {
    expect(calculateNetProfitFromGross(10, undefined)).toBeNull()
  })

  it('settles losses and zero profit when the rate is unknown', () => {
    expect(calculateNetProfitFromGross(-10, undefined)).toBe(-10)
    expect(calculateNetProfitFromGross(0, undefined)).toBe(0)
    expect(calculateNetProfitFromGross(-10.126, undefined)).toBe(-10.13)
  })

  it('rejects invalid commission rates', () => {
    expect(() => calculateNetProfitFromGross(10, -0.01)).toThrow('Commission rate')
    expect(() => calculateNetProfitFromGross(10, 1.01)).toThrow('Commission rate')
  })
})
