import { describe, expect, it } from 'vitest'
import {
  findBetdexSelection,
  resolveBetdexTarget,
  snapBetdexPrice,
  takeableLevels,
  takeablePriceForStake
} from '../../src/betdex/betdexMarkets'
import type { BdxMarket, BdxMarketPrices, BdxOutcome } from '../../src/betdex/types'

const teams = { homeTeam: 'Arsenal', awayTeam: 'Chelsea', homeScore: 1, awayScore: 0 }

function market(
  id: string,
  type: string,
  outcomeIds: string[],
  extra: Partial<BdxMarket> = {}
): BdxMarket {
  return {
    id,
    marketType: { _ids: [type] },
    marketOutcomes: { _ids: outcomeIds },
    status: 'Open',
    published: true,
    ...extra
  }
}

const outcomes: BdxOutcome[] = [
  { id: 'r1', title: 'Arsenal', ordering: 0 },
  { id: 'r2', title: 'Draw', ordering: 1 },
  { id: 'r3', title: 'Chelsea', ordering: 2 },
  { id: 't15o', title: 'Over 1.5', ordering: 0 },
  { id: 't15u', title: 'Under 1.5', ordering: 1 },
  { id: 't25o', title: 'Over 2.5', ordering: 0 },
  { id: 't25u', title: 'Under 2.5', ordering: 1 },
  { id: 'h1', title: 'Arsenal -0.5', ordering: 0 },
  { id: 'h2', title: 'Chelsea 0.5', ordering: 1 },
  { id: 'ah1', title: 'Arsenal -0.5', ordering: 0 },
  { id: 'ah2', title: 'Chelsea 0.5', ordering: 1 },
  { id: 'tto', title: 'Over 0.5', ordering: 0 },
  { id: 'ttu', title: 'Under 0.5', ordering: 1 },
  { id: 'by', title: 'Yes', ordering: 0 },
  { id: 'bn', title: 'No', ordering: 1 },
  { id: 'cs10', title: '1-0', ordering: 0 },
  { id: 'cs21', title: '2-1', ordering: 1 }
]
const outcomesById = new Map(outcomes.map((item) => [item.id, item]))

const markets: BdxMarket[] = [
  market('mo', 'FOOTBALL_FULL_TIME_RESULT', ['r1', 'r2', 'r3']),
  market('ou15', 'FOOTBALL_OVER_UNDER_TOTAL_GOALS', ['t15o', 't15u'], { marketValue: '1.5' }),
  market('ou25', 'FOOTBALL_OVER_UNDER_TOTAL_GOALS', ['t25o', 't25u'], { marketValue: '2.5' }),
  market('ahht', 'FOOTBALL_HALF_TIME_RESULT_HANDICAP', ['ah1', 'ah2'], { marketValue: '-0.5 0.5' }),
  market('ah', 'FOOTBALL_FULL_TIME_RESULT_HANDICAP', ['h1', 'h2'], { marketValue: '-0.5 0.5' }),
  market('tt', 'FOOTBALL_OVER_UNDER_TEAM_TOTAL_GOALS', ['tto', 'ttu'], {
    marketValue: '0.5',
    marketDiscriminator: 'FOOTBALL_AWAY_TEAM_TOTAL'
  }),
  market('btts', 'FOOTBALL_BOTH_TEAMS_TO_SCORE', ['by', 'bn']),
  market('cs', 'FOOTBALL_CORRECT_SCORE', ['cs10', 'cs21'])
]

function find(marketKey: string, selection: string) {
  const target = resolveBetdexTarget(marketKey, selection, teams)
  if (!target) return null
  const found = findBetdexSelection(target, markets, outcomesById)
  return found ? `${found.market.id}/${found.outcome.id}` : null
}

describe('resolveBetdexTarget + findBetdexSelection', () => {
  it('resultado da partida', () => {
    expect(find('MATCH_ODDS', '{TEAM_A}')).toBe('mo/r1')
    expect(find('MATCH_ODDS', 'Empate')).toBe('mo/r2')
    expect(find('MATCH_ODDS', '{TEAM_B}')).toBe('mo/r3')
  })

  it('mais/menos pela linha certa', () => {
    expect(find('OVER_UNDER_2.5_GOALS', 'Mais de 2,5 gols')).toBe('ou25/t25o')
    expect(find('OVER_UNDER_1.5_GOALS', 'Menos de 1,5 gols')).toBe('ou15/t15u')
    expect(find('OVER_UNDER_3.5_GOALS', 'Mais de 3,5 gols')).toBeNull()
  })

  it('handicap do jogo inteiro não pega o do 1º tempo', () => {
    expect(find('ASIAN_HANDICAP', '{TEAM_A} -0.5')).toBe('ah/h1')
    expect(find('ASIAN_HANDICAP', '{TEAM_B} +0.5')).toBe('ah/h2')
    expect(find('ASIAN_HANDICAP_1ST_HALF', '{TEAM_A} -0.5')).toBe('ahht/ah1')
    expect(find('ASIAN_HANDICAP', '{TEAM_A} -1.5')).toBeNull()
  })

  it('total do time respeita casa/visitante', () => {
    expect(find('OVER_UNDER_{TEAM_B}_0.5_GOALS', 'Mais de 0,5 gols')).toBe('tt/tto')
    expect(find('OVER_UNDER_{TEAM_A}_0.5_GOALS', 'Mais de 0,5 gols')).toBeNull()
  })

  it('ambos marcam e placar correto', () => {
    expect(find('BOTH_TEAMS_TO_SCORE', 'Sim')).toBe('btts/by')
    expect(find('BOTH_TEAMS_TO_SCORE', 'Não')).toBe('btts/bn')
    expect(find('CORRECT_SCORE', '2 - 1')).toBe('cs/cs21')
  })

  it('mercado sem tradução devolve null', () => {
    expect(resolveBetdexTarget('FIRST_GOAL_ODDS', 'Arsenal', teams)).toBeNull()
  })
})

describe('preços BetDEX', () => {
  const prices: BdxMarketPrices[] = [
    {
      marketId: 'mo',
      prices: [
        { side: 'Against', outcomeId: 'r1', price: 2.1, amount: 5 },
        { side: 'Against', outcomeId: 'r1', price: 2.2, amount: 3 },
        { side: 'For', outcomeId: 'r1', price: 2.3, amount: 10 },
        { side: 'For', outcomeId: 'r1', price: 2.26, amount: 4 },
        { side: 'Against', outcomeId: 'r2', price: 3.5, amount: 9 }
      ]
    }
  ]

  it('a favor consome ofertas contra, da maior odd para a menor', () => {
    const levels = takeableLevels(prices, 'r1', 'BACK')
    expect(levels.map((level) => level.price)).toEqual([2.2, 2.1])
    expect(takeablePriceForStake(levels, 3)).toBe(2.2)
    expect(takeablePriceForStake(levels, 6)).toBe(2.1)
    expect(takeablePriceForStake(levels, 20)).toBeUndefined()
  })

  it('contra consome ofertas a favor, da menor odd para a maior', () => {
    const levels = takeableLevels(prices, 'r1', 'LAY')
    expect(levels.map((level) => level.price)).toEqual([2.26, 2.3])
  })

  it('odd na escada sem piorar o preço pedido', () => {
    expect(snapBetdexPrice(2.03, 'BACK')).toBe(2.04)
    expect(snapBetdexPrice(2.03, 'LAY')).toBe(2.02)
    expect(snapBetdexPrice(2.04, 'BACK')).toBe(2.04)
  })
})
