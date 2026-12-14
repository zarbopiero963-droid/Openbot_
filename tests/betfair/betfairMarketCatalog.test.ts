import { describe, expect, it } from 'vitest'
import {
  getBetfairDisplayName,
  listMarketOptionsForUi,
  listSelectionOptionsForUi,
  normalizeStrategyMarketSelection
} from '../../src/betfair/betfairMarketCatalog'
import { marketNameMatchesTemplate, runnerNameMatchesTemplate, teamNamesMatch } from '../../src/betfair/betfairTeamNames'

describe('betfairMarketCatalog', () => {
  it('mapeia marketType API para nome BR', () => {
    expect(getBetfairDisplayName('MATCH_ODDS')).toBe('Resultado da partida')
    expect(getBetfairDisplayName('OVER_UNDER_2.5_GOALS')).toBe('Mais/Menos de 2,5 Gols')
  })

  it('substitui o time da API pelo time do jogo', () => {
    expect(
      getBetfairDisplayName('OVER_UNDER_{TEAM_B}_1.5_GOALS', {
        homeTeam: 'Newcastle',
        awayTeam: 'Liverpool'
      })
    ).toBe('Liverpool Mais/Menos de 1,5 Gols')

    expect(
      getBetfairDisplayName('TEAM_GOALS_{TEAM_A}_PLUS_2', {
        homeTeam: 'Newcastle',
        awayTeam: 'Liverpool'
      })
    ).toBe('Newcastle +2')
  })

  it('expõe mercados dinâmicos de placar no topo da UI', () => {
    const options = listMarketOptionsForUi()
    expect(options.slice(0, 4).map((o) => o.value)).toEqual([
      'VAR_OVER_LIMIT',
      'VAR_UNDER_LIMIT',
      'VAR_OVER_A_FRENTE',
      'VAR_UNDER_A_FRENTE'
    ])
    expect(listSelectionOptionsForUi('VAR_OVER_LIMIT')[0]?.label).toContain('placar + 0,5')
  })

  it('expõe mercados e seleções para a UI', () => {
    expect(listMarketOptionsForUi().length).toBeGreaterThan(40)
    expect(listSelectionOptionsForUi('MATCH_ODDS')).toEqual([
      { value: '{TEAM_A}', label: 'Time da casa' },
      { value: '{TEAM_B}', label: 'Time visitante' },
      { value: 'Empate', label: 'Empate' }
    ])
  })

  it('normaliza estratégias legadas', () => {
    expect(
      normalizeStrategyMarketSelection({
        id: '1',
        name: 'Legado',
        enabled: true,
        market: 'OVER_1_5',
        side: 'BACK',
        conditions: [],
        stake: { type: 'FIXED', value: 5 },
        createdAt: '',
        updatedAt: ''
      } as never)
    ).toMatchObject({
      market: 'OVER_UNDER_1.5_GOALS',
      selection: 'Mais de 1,5 gols'
    })
  })
})

describe('betfairTeamNames', () => {
  const teams = { homeTeam: 'Newcastle', awayTeam: 'Liverpool' }

  it('compara nomes de mercado com times', () => {
    expect(
      marketNameMatchesTemplate(
        'Newcastle Mais/Menos de 1,5 Gols',
        getBetfairDisplayName('OVER_UNDER_{TEAM_A}_1.5_GOALS', {
          homeTeam: 'Newcastle',
          awayTeam: 'Liverpool'
        }),
        { homeTeam: 'Newcastle', awayTeam: 'Liverpool' }
      )
    ).toBe(true)
  })

  it('compara runners com nomes de equipe', () => {
    expect(runnerNameMatchesTemplate('Newcastle', '{TEAM_A}', teams)).toBe(true)
    expect(runnerNameMatchesTemplate('Liverpool', '{TEAM_B}', teams)).toBe(true)
    expect(runnerNameMatchesTemplate('Empate', 'Empate', teams)).toBe(true)
  })

  it('reconhece apelidos curtos de times', () => {
    expect(teamNamesMatch('Manchester City', 'Man City')).toBe(true)
    expect(teamNamesMatch('Brighton', 'Brighton & Hove Albion')).toBe(true)
  })
})
