import { describe, expect, it } from 'vitest'
import { parseBetionalLink, extractHouseLinksByFixture } from '../../src/futodds/matchesLinks'
import { resolveBetionalMarketSelection, type BetionalEvent } from '../../src/betional/betionalMarkets'
import {
  describeBetionalStrategyMarket,
  listBetionalMarketOptionsForUi,
  listBetionalSelectionOptionsForUi
} from '../../src/betional/betionalMarketCatalog'
import { buildBetionalOrderBody, classifyBetionalOrder } from '../../src/betional/betionalOrders'
import { applyBetionalDisadvantageTicks, snapToBetionalLadder } from '../../src/betional/betionalOdds'
import { houseGameLink, isApiExchange, isBrowserHouse } from '../../src/types/houses'

function runner(id: string, name: string, back: number, lay: number) {
  return {
    id,
    name,
    backPrices: { [String(back)]: { decimalOdds: back, odds: back, availableAmount: 10 } },
    layPrices: { [String(lay)]: { decimalOdds: lay, odds: lay, availableAmount: 8 } }
  }
}

const event: BetionalEvent = {
  id: 'rezc',
  name: 'Marseille v Celta Vigo',
  markets: {
    mo: {
      id: 'qtqbv',
      name: 'Match Odds',
      marketType: 'MATCH_ODDS',
      status: 'open',
      runners: {
        h: runner('home1', 'Marseille', 2.1, 2.12),
        a: runner('away1', 'Celta Vigo', 3.4, 3.45),
        d: runner('draw1', 'The Draw', 3.2, 3.25)
      }
    },
    ou: {
      id: 'ou25',
      name: 'Over/Under 2.5 Goals',
      marketType: 'OVER_UNDER_25',
      status: 'open',
      runners: {
        o: runner('over25', 'Over 2.5 Goals', 1.9, 1.92),
        u: runner('under25', 'Under 2.5 Goals', 2.0, 2.04)
      }
    },
    btts: {
      id: 'btts1',
      name: 'Both Teams To Score',
      marketType: 'BOTH_TEAMS_TO_SCORE',
      status: 'open',
      runners: {
        y: runner('yes1', 'Yes', 1.8, 1.82),
        n: runner('no1', 'No', 2.1, 2.14)
      }
    },
    ah: {
      id: 'ah05',
      name: 'Asian Handicap 0.5',
      marketType: 'ASIAN_HANDICAP',
      status: 'open',
      handicap: 0.5,
      runners: {
        h: runner('ahh', 'Marseille', 1.95, 1.97),
        a: runner('aha', 'Celta Vigo', 1.9, 1.92)
      }
    },
    cs: {
      id: 'cs1',
      name: 'Correct Score',
      marketType: 'CORRECT_SCORE',
      status: 'open',
      runners: {
        s: runner('cs00', '0 - 0', 8, 8.2),
        o: runner('csah', 'Any Other Home Win', 15, 16)
      }
    },
    ht: {
      id: 'ht1',
      name: 'Half Time/Full Time',
      marketType: 'HALF_TIME_FULL_TIME',
      status: 'open',
      runners: {
        hh: runner('hthh', 'Marseille/Marseille', 3.5, 3.6),
        dd: runner('htdd', 'Draw/Draw', 5, 5.2)
      }
    }
  }
}

const teams = { homeTeam: 'Marseille', awayTeam: 'Celta Vigo' }

describe('parseBetionalLink', () => {
  it('extrai o id do evento no host betional.com', () => {
    expect(parseBetionalLink('https://betional.com/sport/football/event/vzfmb')).toEqual({
      url: 'https://betional.com/sport/football/event/vzfmb',
      eventId: 'vzfmb'
    })
  })

  it('recusa outro domínio ou caminho', () => {
    expect(parseBetionalLink('https://betional.com.evil.io/sport/football/event/vzfmb')).toBeUndefined()
    expect(parseBetionalLink('https://www.betfair.com/exchange/plus/football/event/36156522')).toBeUndefined()
    expect(parseBetionalLink('')).toBeUndefined()
  })

  it('extrai o link betional do matches-links', () => {
    const found = extractHouseLinksByFixture({
      data: [
        {
          fixture_id: 99,
          links: { betional: 'https://betional.com/sport/football/event/rezc' }
        }
      ]
    })
    expect(found.get('99')?.betional?.eventId).toBe('rezc')
  })
})

describe('casa Betional', () => {
  it('é casa de navegador e não cai no ramo das exchanges por API', () => {
    expect(isBrowserHouse('betional')).toBe(true)
    expect(isApiExchange('betional')).toBe(false)
    expect(
      houseGameLink(
        { betionalEventId: 'rezc', betionalEventUrl: 'https://betional.com/sport/football/event/rezc' },
        'betional'
      )
    ).toEqual({ id: 'rezc', url: 'https://betional.com/sport/football/event/rezc' })
  })
})

describe('resolveBetionalMarketSelection', () => {
  it('resolve resultado, over/under e ambos marcam pelo nome do runner', () => {
    expect(resolveBetionalMarketSelection(event, 'MATCH_ODDS', '{TEAM_A}', 'BACK', teams)?.selectionId).toBe('home1')
    expect(resolveBetionalMarketSelection(event, 'MATCH_ODDS', 'Empate', 'LAY', teams)?.selectionId).toBe('draw1')
    expect(resolveBetionalMarketSelection(event, 'MATCH_ODDS', '{TEAM_B}', 'BACK', teams)?.odds).toBe(3.4)
    expect(
      resolveBetionalMarketSelection(event, 'OVER_UNDER_2.5_GOALS', 'Mais de 2,5 gols', 'BACK', teams)?.selectionId
    ).toBe('over25')
    expect(
      resolveBetionalMarketSelection(event, 'OVER_UNDER_2.5_GOALS', 'Menos de 2,5 gols', 'LAY', teams)?.odds
    ).toBe(2.04)
    expect(resolveBetionalMarketSelection(event, 'BOTH_TEAMS_TO_SCORE', 'Sim', 'BACK', teams)?.selectionId).toBe('yes1')
    expect(resolveBetionalMarketSelection(event, 'BOTH_TEAMS_TO_SCORE', 'Não', 'BACK', teams)?.selectionId).toBe('no1')
  })

  it('resolve placar, intervalo/final e handicap pela linha do mandante', () => {
    expect(resolveBetionalMarketSelection(event, 'CORRECT_SCORE', '0 - 0', 'BACK', teams)?.selectionId).toBe('cs00')
    expect(
      resolveBetionalMarketSelection(event, 'CORRECT_SCORE', 'Qualquer outra vitória em casa', 'BACK', teams)
        ?.selectionId
    ).toBe('csah')
    expect(
      resolveBetionalMarketSelection(event, 'HALF_TIME_FULL_TIME', '{TEAM_A}/{TEAM_A}', 'BACK', teams)?.selectionId
    ).toBe('hthh')
    expect(
      resolveBetionalMarketSelection(event, 'HALF_TIME_FULL_TIME', 'Empate/Empate', 'BACK', teams)?.selectionId
    ).toBe('htdd')
    expect(
      resolveBetionalMarketSelection(event, 'ASIAN_HANDICAP', '{TEAM_A} +0.5', 'BACK', teams)?.selectionId
    ).toBe('ahh')
    expect(
      resolveBetionalMarketSelection(event, 'ASIAN_HANDICAP', '{TEAM_B} -0.5', 'BACK', teams)?.selectionId
    ).toBe('aha')
  })

  it('resolve o over limite pelo placar e recusa o mercado de 1º tempo', () => {
    const resolved = resolveBetionalMarketSelection(event, 'VAR_OVER_LIMIT', 'VAR_OVER_LIMIT', 'BACK', {
      ...teams,
      homeScore: 1,
      awayScore: 1
    })
    expect(resolved?.selectionId).toBe('over25')
    expect(resolved?.selectionName).toBe('Over 2.5 Goals')
    expect(
      resolveBetionalMarketSelection(event, 'VAR_OVER_LIMIT_HT', 'VAR_OVER_LIMIT_HT', 'BACK', {
        ...teams,
        homeScore: 1,
        awayScore: 1
      })
    ).toBeNull()
  })
})

describe('catálogo Betional', () => {
  it('lista os mercados dinâmicos de jogo inteiro e deixa os de 1º tempo de fora', () => {
    const options = listBetionalMarketOptionsForUi()
    expect(options.slice(0, 4).map((item) => item.value)).toEqual([
      'VAR_OVER_LIMIT',
      'VAR_UNDER_LIMIT',
      'VAR_OVER_A_FRENTE',
      'VAR_UNDER_A_FRENTE'
    ])
    expect(options.map((item) => item.value)).not.toContain('VAR_OVER_LIMIT_HT')
    expect(options.map((item) => item.value)).not.toContain('VAR_UNDER_LIMIT_HT')
    expect(options.map((item) => item.value)).not.toContain('VAR_OVER_A_FRENTE_HT')
    expect(options.map((item) => item.value)).not.toContain('VAR_UNDER_A_FRENTE_HT')
    expect(listBetionalSelectionOptionsForUi('VAR_OVER_LIMIT')).toEqual([
      { value: 'VAR_OVER_LIMIT', label: 'Mais de (placar + 0,5)' }
    ])
    expect(describeBetionalStrategyMarket('VAR_OVER_LIMIT', 'VAR_OVER_LIMIT')).toBe(
      'Over limite (dinâmico pelo placar)'
    )
  })
})

describe('ordem Betional', () => {
  it('monta o corpo decimal com back/lay e keepInPlay', () => {
    expect(
      buildBetionalOrderBody({
        runnerId: 'home1',
        eventId: 'rezc',
        marketId: 'qtqbv',
        side: 'LAY',
        odds: 2.12,
        stake: 1.5,
        keepInPlay: true
      })
    ).toEqual({
      oddsType: 'DECIMAL',
      exchangeType: 'back-lay',
      offers: [
        {
          runnerId: 'home1',
          eventId: 'rezc',
          marketId: 'qtqbv',
          side: 'lay',
          odds: 2.12,
          stake: 1.5,
          keepInPlay: true
        }
      ]
    })
  })

  it('classifica casada, parcial e não casada', () => {
    expect(classifyBetionalOrder({ id: 'o1', status: 'matched', stake: 2, stakeMatched: 2 }).status).toBe('matched')
    expect(classifyBetionalOrder({ id: 'o2', status: 'open', stake: 2, stakeMatched: 1 }).status).toBe('partial')
    expect(classifyBetionalOrder({ id: 'o3', status: 'open', stake: 2, stakeMatched: 0 }).status).toBe('open')
  })
})

describe('escada Betional', () => {
  it('encaixa a odd e aplica ticks em desvantagem', () => {
    expect(snapToBetionalLadder(2.11)).toBe(2.12)
    expect(applyBetionalDisadvantageTicks(2.5, 1, 'BACK')).toBe(2.48)
    expect(applyBetionalDisadvantageTicks(2.5, 1, 'LAY')).toBe(2.52)
  })
})
