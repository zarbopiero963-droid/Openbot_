import { describe, expect, it } from 'vitest'
import { mapCsvMarketType, resolveTipOrder } from '../../src/tips/mapTipMarket'

describe('mapCsvMarketType', () => {
  it('converte o formato BF Bot Manager OVER_UNDER_35', () => {
    expect(mapCsvMarketType('OVER_UNDER_35')).toBe('OVER_UNDER_3.5_GOALS')
    expect(mapCsvMarketType('OVER_UNDER_25')).toBe('OVER_UNDER_2.5_GOALS')
  })

  it('aceita a chave do catálogo', () => {
    expect(mapCsvMarketType('OVER_UNDER_3.5_GOALS')).toBe('OVER_UNDER_3.5_GOALS')
  })

  it('infere pela seleção se o tipo não mapear', () => {
    expect(mapCsvMarketType('DESCONHECIDO', 'Menos de 1,5 gols')).toBe('OVER_UNDER_1.5_GOALS')
  })
})

describe('resolveTipOrder', () => {
  it('usa BACK quando o CSV não traz lado', () => {
    expect(
      resolveTipOrder({
        marketType: 'OVER_UNDER_35',
        selectionName: 'Menos de 3,5 gols',
        side: undefined
      })
    ).toEqual({
      market: 'OVER_UNDER_3.5_GOALS',
      selection: 'Menos de 3,5 gols',
      side: 'BACK'
    })
  })
})
