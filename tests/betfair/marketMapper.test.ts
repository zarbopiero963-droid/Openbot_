import { describe, expect, it } from 'vitest'
import { findMarketForType, findSelectionForMarket } from '../../src/betfair/marketMapper'
import { BETFAIR_MATCH_ODDS_DRAW_SELECTION_ID } from '../../src/betfair/betfairConstants'
import type { Market } from '../../src/types/index'
import { isOddInRange } from '../../src/strategies/conditionEvaluator'

const matchOddsMarket: Market = {
  id: '1.259301660',
  eventId: '35737552',
  name: 'Resultado da partida',
  type: 'MATCH_ODDS',
  status: 'OPEN',
  selections: [
    { id: '25422', name: 'Newcastle', backOdds: 4.5, layOdds: 4.6 },
    { id: '56323', name: 'Liverpool', backOdds: 1.9, layOdds: 1.91 },
    {
      id: BETFAIR_MATCH_ODDS_DRAW_SELECTION_ID,
      name: 'Empate',
      backOdds: 3.75,
      layOdds: 3.8
    }
  ]
}

describe('findSelectionForMarket MATCH_ODDS', () => {
  it('usa o runner Empate quando selecionado na estratégia', () => {
    const result = findSelectionForMarket(matchOddsMarket, 'MATCH_ODDS', 'Empate', 'BACK')
    expect(result).toEqual({
      selectionId: BETFAIR_MATCH_ODDS_DRAW_SELECTION_ID,
      selectionName: 'Empate',
      odds: 3.75,
      reason: 'draw_id'
    })
  })

  it('usa layOdds quando side é LAY', () => {
    const result = findSelectionForMarket(matchOddsMarket, 'MATCH_ODDS', 'Empate', 'LAY')
    expect(result?.odds).toBe(3.8)
  })

  it('seleciona time visitante por posição quando nome é genérico', () => {
    const genericMarket: Market = {
      id: '1.123',
      eventId: '99',
      name: 'Resultado da partida',
      type: 'MATCH_ODDS',
      status: 'OPEN',
      selections: [
        { id: '1', name: 'Selection', backOdds: 2.1 },
        { id: '2', name: 'Selection', backOdds: 3.4 },
        { id: BETFAIR_MATCH_ODDS_DRAW_SELECTION_ID, name: 'Empate', backOdds: 3.1 }
      ]
    }

    const selection = findSelectionForMarket(
      genericMarket,
      'MATCH_ODDS',
      '{TEAM_B}',
      'BACK',
      { homeTeam: 'Cruz Azul', awayTeam: 'Atlas' }
    )

    expect(selection?.selectionId).toBe('2')
    expect(selection?.odds).toBe(3.4)
  })

  it('seleciona TEAM_A por posição mesmo com nomes Futodds diferentes', () => {
    const market: Market = {
      id: '1.city',
      eventId: '1',
      name: 'Resultado da partida',
      type: 'MATCH_ODDS',
      status: 'OPEN',
      selections: [
        { id: '47999', name: 'Manchester City', backOdds: 1.45 },
        { id: '1141', name: 'Bournemouth', backOdds: 7.2 },
        { id: BETFAIR_MATCH_ODDS_DRAW_SELECTION_ID, name: 'Empate', backOdds: 4.5 }
      ]
    }

    const byNickname = findSelectionForMarket(market, 'MATCH_ODDS', '{TEAM_A}', 'BACK', {
      homeTeam: 'Man City',
      awayTeam: 'Bournemouth'
    })
    expect(byNickname?.selectionId).toBe('47999')
    expect(byNickname?.odds).toBe(1.45)

    const byPositionOnly = findSelectionForMarket(market, 'MATCH_ODDS', '{TEAM_A}', 'BACK')
    expect(byPositionOnly?.selectionId).toBe('47999')
  })

  it('retorna null quando TEAM_A existe mas sem odds BACK', () => {
    const market: Market = {
      id: '1.noodds',
      eventId: '1',
      name: 'Resultado da partida',
      type: 'MATCH_ODDS',
      status: 'OPEN',
      selections: [
        { id: '47999', name: 'Manchester City' },
        { id: '1141', name: 'Bournemouth' },
        { id: BETFAIR_MATCH_ODDS_DRAW_SELECTION_ID, name: 'Empate' }
      ]
    }

    expect(
      findSelectionForMarket(market, 'MATCH_ODDS', '{TEAM_A}', 'BACK', {
        homeTeam: 'Manchester City',
        awayTeam: 'Bournemouth'
      })
    ).toBeNull()
  })
})

describe('findMarketForType MATCH_ODDS', () => {
  it('reconhece mercado bymarket sem nome (stub Market)', () => {
    const match = findMarketForType(
      [
        {
          id: '1.261181015',
          eventId: '35947148',
          name: 'Market',
          type: 'CUSTOM',
          status: 'OPEN',
          selections: [
            { id: '79351400', name: 'Selection', backOdds: 1.1 },
            { id: '171911', name: 'Selection', backOdds: 44 },
            { id: BETFAIR_MATCH_ODDS_DRAW_SELECTION_ID, name: 'Selection', backOdds: 13 }
          ]
        }
      ],
      'MATCH_ODDS'
    )

    expect(match?.market.id).toBe('1.261181015')
    expect(match?.market.type).toBe('MATCH_ODDS')
    expect(match?.market.name).toBe('Resultado da partida')
    expect(match?.reason).toBe('draw_runner')
  })

  it('prioriza catálogo por marketType da API', () => {
    const match = findMarketForType(
      [
        {
          id: '1.261181015',
          eventId: '35947148',
          name: 'Resultado da partida',
          type: 'MATCH_ODDS',
          status: 'OPEN',
          selections: []
        }
      ],
      'MATCH_ODDS'
    )

    expect(match?.reason).toBe('catalog_type')
  })
})

describe('findMarketForType OVER_UNDER_1.5_GOALS', () => {
  const overMarket: Market = {
    id: '1.123',
    eventId: '99',
    name: 'Mais/Menos de 1,5 Gols',
    type: 'OVER_UNDER_1.5_GOALS',
    status: 'OPEN',
    selections: [
      { id: '1', name: 'Menos de 1,5 gols', backOdds: 2.1, layOdds: 2.12 },
      { id: '2', name: 'Mais de 1,5 gols', backOdds: 1.8, layOdds: 1.82 }
    ]
  }

  it('encontra mercado pelo marketType da API', () => {
    const match = findMarketForType([overMarket], 'OVER_UNDER_1.5_GOALS')
    expect(match?.reason).toBe('catalog_type')
  })

  it('seleciona runner configurado na estratégia', () => {
    const selection = findSelectionForMarket(
      overMarket,
      'OVER_UNDER_1.5_GOALS',
      'Mais de 1,5 gols',
      'BACK'
    )
    expect(selection).toEqual({
      selectionId: '2',
      selectionName: 'Mais de 1,5 gols',
      odds: 1.8,
      reason: 'catalog_runner'
    })
  })
})

describe('findMarketForType BOTH_TEAMS_TO_SCORE', () => {
  const bttsMarket: Market = {
    id: '1.456',
    eventId: '99',
    name: 'Ambos os times marcam?',
    type: 'BOTH_TEAMS_TO_SCORE',
    status: 'OPEN',
    selections: [
      { id: '10', name: 'Sim', backOdds: 1.7, layOdds: 1.72 },
      { id: '11', name: 'Não', backOdds: 2.2, layOdds: 2.24 }
    ]
  }

  it('seleciona Sim quando configurado', () => {
    const selection = findSelectionForMarket(
      bttsMarket,
      'BOTH_TEAMS_TO_SCORE',
      'Sim',
      'BACK'
    )
    expect(selection?.selectionName).toBe('Sim')
    expect(selection?.reason).toBe('catalog_runner')
  })
})

describe('isOddInRange', () => {
  it('aceita odd dentro da faixa', () => {
    expect(isOddInRange(3.5, 3, 5)).toBe(true)
  })

  it('rejeita odd abaixo ou acima', () => {
    expect(isOddInRange(2.9, 3, 5)).toBe(false)
    expect(isOddInRange(5.1, 3, 5)).toBe(false)
  })

  it('ignora faixa quando min/max não definidos', () => {
    expect(isOddInRange(2.5, undefined, undefined)).toBe(true)
  })

  it('respeita só a odd mínima ou só a máxima', () => {
    expect(isOddInRange(1.05, 1.1, undefined)).toBe(false)
    expect(isOddInRange(1.2, 1.1, undefined)).toBe(true)
    expect(isOddInRange(1.6, undefined, 1.5)).toBe(false)
    expect(isOddInRange(1.4, undefined, 1.5)).toBe(true)
  })
})
