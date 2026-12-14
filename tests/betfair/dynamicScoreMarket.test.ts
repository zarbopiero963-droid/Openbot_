import { describe, expect, it } from 'vitest'
import {
  isDynamicScoreMarket,
  resolveDynamicScoreMarket
} from '../../src/betfair/dynamicScoreMarket'

describe('dynamicScoreMarket', () => {
  it('reconhece as chaves VAR_*', () => {
    expect(isDynamicScoreMarket('VAR_OVER_LIMIT')).toBe(true)
    expect(isDynamicScoreMarket('OVER_UNDER_2.5_GOALS')).toBe(false)
  })

  it('1x1 → Over limite = Over 2.5; Over a frente = Over 3.5', () => {
    expect(resolveDynamicScoreMarket('VAR_OVER_LIMIT', 1, 1)).toMatchObject({
      marketKey: 'OVER_UNDER_2.5_GOALS',
      selection: 'Mais de 2,5 gols',
      line: 2.5
    })
    expect(resolveDynamicScoreMarket('VAR_OVER_A_FRENTE', 1, 1)).toMatchObject({
      marketKey: 'OVER_UNDER_3.5_GOALS',
      selection: 'Mais de 3,5 gols',
      line: 3.5
    })
    expect(resolveDynamicScoreMarket('VAR_UNDER_LIMIT', 1, 1)).toMatchObject({
      marketKey: 'OVER_UNDER_2.5_GOALS',
      selection: 'Menos de 2,5 gols'
    })
    expect(resolveDynamicScoreMarket('VAR_UNDER_A_FRENTE', 1, 1)).toMatchObject({
      marketKey: 'OVER_UNDER_3.5_GOALS',
      selection: 'Menos de 3,5 gols'
    })
  })

  it('0x0 → Over limite = Over 0.5', () => {
    expect(resolveDynamicScoreMarket('VAR_OVER_LIMIT', 0, 0)).toMatchObject({
      marketKey: 'OVER_UNDER_0.5_GOALS',
      selection: 'Mais de 0,5 gols'
    })
  })

  it('HT usa a mesma lógica nos mercados de 1º tempo', () => {
    expect(resolveDynamicScoreMarket('VAR_OVER_LIMIT_HT', 1, 1)).toMatchObject({
      marketKey: 'OVER_UNDER_2.5_GOALS_1ST_HALF',
      selection: 'Mais de 2,5 gols',
      line: 2.5
    })
    expect(resolveDynamicScoreMarket('VAR_OVER_A_FRENTE_HT', 0, 0)).toMatchObject({
      marketKey: 'OVER_UNDER_1.5_GOALS_1ST_HALF',
      selection: 'Mais de 1,5 gols',
      line: 1.5
    })
  })

  it('retorna null quando a linha HT ultrapassa o catálogo', () => {
    expect(resolveDynamicScoreMarket('VAR_OVER_A_FRENTE_HT', 2, 2)).toBeNull()
    expect(resolveDynamicScoreMarket('VAR_OVER_LIMIT_HT', 3, 1)).toBeNull()
  })

  it('retorna null quando a linha FT ultrapassa o catálogo', () => {
    expect(resolveDynamicScoreMarket('VAR_OVER_LIMIT', 8, 1)).toBeNull()
  })
})
