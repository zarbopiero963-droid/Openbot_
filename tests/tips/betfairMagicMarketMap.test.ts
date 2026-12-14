import { describe, expect, it } from 'vitest'
import {
  defaultMagicMappingValue,
  resolveMagicMarketFromBetfair,
  sanitizeBetfairToMagicMarketMap
} from '../../src/tips/betfairMagicMarketMap'
import { resolveTipOrderForBookmaker } from '../../src/tips/mapTipMarket'

describe('sanitizeBetfairToMagicMarketMap', () => {
  it('mantém só chaves oficiais dos dois catálogos', () => {
    expect(
      sanitizeBetfairToMagicMarketMap({
        MATCH_ODDS: 'MATCH_ODDS',
        'OVER_UNDER_2.5_GOALS': 'OVER_UNDER_2.5_GOALS',
        INVALID: 'MATCH_ODDS',
        MATCH_ODDS_AND_FAKE: 'MATCH_ODDS'
      })
    ).toEqual({
      MATCH_ODDS: 'MATCH_ODDS',
      'OVER_UNDER_2.5_GOALS': 'OVER_UNDER_2.5_GOALS'
    })
  })
})

describe('resolveMagicMarketFromBetfair', () => {
  it('usa mapeamento explícito', () => {
    expect(
      resolveMagicMarketFromBetfair('MATCH_ODDS', {
        MATCH_ODDS: 'DRAW_NO_BET'
      })
    ).toBe('DRAW_NO_BET')
  })

  it('cai na mesma chave quando existe na Magic', () => {
    expect(resolveMagicMarketFromBetfair('MATCH_ODDS', {})).toBe('MATCH_ODDS')
  })

  it('retorna undefined sem mapa e sem chave Magic', () => {
    expect(resolveMagicMarketFromBetfair('HALF_TIME_FULL_TIME', {})).toBeUndefined()
  })
})

describe('defaultMagicMappingValue', () => {
  it('prefere valor salvo', () => {
    expect(
      defaultMagicMappingValue('MATCH_ODDS', { MATCH_ODDS: 'BOTH_TEAMS_TO_SCORE' })
    ).toBe('BOTH_TEAMS_TO_SCORE')
  })
})

describe('resolveTipOrderForBookmaker', () => {
  it('na Magic aplica o mapa após normalizar o CSV', () => {
    expect(
      resolveTipOrderForBookmaker(
        {
          marketType: 'OVER_UNDER_25',
          selectionName: 'Mais de 2,5 gols',
          side: 'BACK'
        },
        'magicmarkets',
        { 'OVER_UNDER_2.5_GOALS': 'OVER_UNDER_2.5_GOALS' }
      )
    ).toEqual({
      market: 'OVER_UNDER_2.5_GOALS',
      selection: 'Mais de 2,5 gols',
      side: 'BACK'
    })
  })

  it('na Betfair ignora o mapa Magic', () => {
    expect(
      resolveTipOrderForBookmaker(
        {
          marketType: 'MATCH_ODDS',
          selectionName: 'Empate',
          side: 'BACK'
        },
        'betfair',
        { MATCH_ODDS: 'DRAW_NO_BET' }
      )
    ).toEqual({
      market: 'MATCH_ODDS',
      selection: 'Empate',
      side: 'BACK'
    })
  })
})
