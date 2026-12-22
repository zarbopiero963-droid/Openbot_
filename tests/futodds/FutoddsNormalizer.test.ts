import { describe, expect, it } from 'vitest'
import { deriveUpcomingEndpoint, deriveLinksEndpoint } from '../../src/config/index'
import {
  extractHouseLinksByFixture,
  extractMagicLinksByFixture,
  parseBetdexLink,
  parseMagicMarketsLink
} from '../../src/futodds/matchesLinks'
import { buildFutoddsUrl } from '../../src/futodds/FutoddsApi'
import { normalizeMatch } from '../../src/futodds/FutoddsNormalizer'
import type { FutoddsMatch } from '../../src/futodds/types'

const SAMPLE_MATCH: FutoddsMatch = {
  eventId: '35949502',
  fixture_id: 13186240,
  home_name: 'Deportivo Garcilaso',
  away_name: 'Cusco FC',
  competition_name: 'Peru Liga 1',
  elapsed: 68,
  status: 'HT_2ND',
  home_goals: 3,
  away_goals: 1,
  pressure_indices: {
    home: { pi1: 19, pi2: 2, pi3: 2 },
    away: { pi1: 31, pi2: 6, pi3: 5 },
    total: { pi1: 50 }
  },
  stats: {
    home: {
      possession: 46,
      total_shots: 12,
      on_target: 5,
      corners: 3,
      attacks: 54,
      dangerous_attacks: 14,
      xg: 1.33
    },
    away: {
      possession: 54,
      total_shots: 7,
      on_target: 3,
      corners: 6,
      attacks: 46,
      dangerous_attacks: 23,
      xg: 0.79
    }
  }
}

describe('buildFutoddsUrl', () => {
  const base = 'https://csv.futodds.com/functions/v1/matches-betfair-live'

  it('T-B06-02: o token nunca entra no endereço e um token antigo é removido, sem perder os outros parâmetros', () => {
    expect(buildFutoddsUrl(base)).toBe(base)
    expect(buildFutoddsUrl(`${base}?api_token=old`)).toBe(base)
    expect(buildFutoddsUrl(`${base}?api_token=old&page=2`)).toBe(`${base}?page=2`)
    expect(buildFutoddsUrl(`${base}?page=2&API_TOKEN=old&limit=5`, { limit: 9 })).toBe(`${base}?page=2&limit=9`)
    expect(buildFutoddsUrl(`${base}?page=2&api_token=old&limit=5`)).toBe(`${base}?page=2&limit=5`)
    expect(deriveUpcomingEndpoint(`${base}?api_token=old&x=1`)).toBe(`${base.replace('live', 'upcoming')}?x=1`)
  })
})

describe('deriveUpcomingEndpoint', () => {
  it('troca matches-betfair-live por upcoming', () => {
    expect(
      deriveUpcomingEndpoint('https://csv.futodds.com/functions/v1/matches-betfair-live')
    ).toBe('https://csv.futodds.com/functions/v1/matches-betfair-upcoming')
  })
})

describe('deriveLinksEndpoint', () => {
  it('troca matches-betfair-live por matches-links', () => {
    expect(
      deriveLinksEndpoint('https://csv.futodds.com/functions/v1/matches-betfair-live')
    ).toBe('https://csv.futodds.com/functions/v1/matches-links')
  })
})

describe('parseMagicMarketsLink', () => {
  it('extrai event_id da URL da Magic Markets', () => {
    const parsed = parseMagicMarketsLink(
      'https://magicmarkets.com/sports/soccer/563/2026-10-06,50122,24137'
    )
    expect(parsed?.eventId).toBe('2026-10-06,50122,24137')
    expect(parsed?.url).toContain('magicmarkets.com')
  })

  it('ignora URL que não é da Magic Markets', () => {
    expect(
      parseMagicMarketsLink('https://www.betfair.com/exchange/plus/football/event/36156522')
    ).toBeUndefined()
  })
})

describe('extractMagicLinksByFixture', () => {
  it('mapeia fixture_id para o link magicmarkets', () => {
    const found = extractMagicLinksByFixture({
      success: true,
      data: [
        {
          fixture_id: 13186240,
          links: {
            betfair: 'https://www.betfair.com/exchange/plus/football/event/36156522',
            magicmarkets: 'https://magicmarkets.com/sports/soccer/563/2026-10-06,50122,24137'
          }
        }
      ]
    })
    expect(found.get('13186240')?.eventId).toBe('2026-10-06,50122,24137')
  })
})

describe('links BetDEX', () => {
  it('pega o event id no fim do link', () => {
    expect(parseBetdexLink('https://www.betdex.com/events/football/ucl/67422')).toEqual({
      eventId: '67422',
      url: 'https://www.betdex.com/events/football/ucl/67422'
    })
  })

  it('recusa domínio ou caminho errado', () => {
    expect(parseBetdexLink('https://betdex.com.evil.io/events/football/ucl/67422')).toBeUndefined()
    expect(parseBetdexLink('https://www.betdex.com/sports/football')).toBeUndefined()
    expect(parseBetdexLink('')).toBeUndefined()
  })

  it('extrai Magic e BetDEX do mesmo fixture', () => {
    const found = extractHouseLinksByFixture({
      success: true,
      data: [
        {
          fixture_id: 13041969,
          links: {
            betdex: 'https://www.betdex.com/events/football/ucl/67422',
            magicmarkets: 'https://magicmarkets.com/sports/soccer/uefa-champions-league/2026-10-14,2,981'
          }
        }
      ]
    })
    expect(found.get('13041969')?.betdex?.eventId).toBe('67422')
    expect(found.get('13041969')?.magicmarkets?.eventId).toBe('2026-10-14,2,981')
  })

  it('extrai o jogo da 4casters com qualquer nome de campo', () => {
    const found = extractHouseLinksByFixture({
      success: true,
      data: [
        { fixture_id: 12153853, links: { fourcasters: 'https://4casters.io/exchange-single/6ad1e3124386f3d0727c950a' } },
        { fixture_id: 12130980, links: { '4casters': 'https://4casters.io/exchange-single/6acbc7bab29da91e8f7fe3f8' } },
        { fixture_id: 11997965, links: { outro: 'https://4casters.io/exchange-single/6acbed38b29da91e8f807019' } }
      ]
    })
    expect(found.get('12153853')?.fourcasters?.eventId).toBe('6ad1e3124386f3d0727c950a')
    expect(found.get('12130980')?.fourcasters?.eventId).toBe('6acbc7bab29da91e8f7fe3f8')
    expect(found.get('11997965')?.fourcasters?.eventId).toBe('6acbed38b29da91e8f807019')
  })
})

describe('normalizeMatch', () => {
  it('normaliza campos principais do jogo', () => {
    const game = normalizeMatch(SAMPLE_MATCH)

    expect(game.id).toBe('35949502')
    expect(game.fixtureId).toBe('13186240')
    expect(game.homeTeam).toBe('Deportivo Garcilaso')
    expect(game.awayTeam).toBe('Cusco FC')
    expect(game.competition).toBe('Peru Liga 1')
    expect(game.minute).toBe(68)
    expect(game.homeScore).toBe(3)
    expect(game.awayScore).toBe(1)
    expect(game.status).toBe('HT_2ND')
  })

  it('normaliza o contrato de matches-betfair-upcoming (event_id + home_team_name)', () => {
    const game = normalizeMatch({
      event_id: 35940566,
      home_team_name: 'Time Casa',
      away_team_name: 'Time Fora',
      league_name: 'Serie A',
      country_code: 'br',
      event_date: '2026-09-01T19:00:00.000Z'
    })

    expect(game.id).toBe('35940566')
    expect(game.homeTeam).toBe('Time Casa')
    expect(game.awayTeam).toBe('Time Fora')
    expect(game.competition).toBe('Serie A')
    expect(game.countryCode).toBe('BR')
    expect(game.kickoffAt).toBe('2026-09-01T19:00:00.000Z')
  })

  it('normaliza estatísticas para estrutura interna', () => {
    const game = normalizeMatch(SAMPLE_MATCH)

    expect(game.stats?.possession).toEqual({ home: 46, away: 54 })
    expect(game.stats?.shots).toEqual({ home: 12, away: 7 })
    expect(game.stats?.shotsOnTarget).toEqual({ home: 5, away: 3 })
    expect(game.stats?.corners).toEqual({ home: 3, away: 6 })
    expect(game.stats?.attacks).toEqual({ home: 54, away: 46 })
    expect(game.stats?.dangerousAttacks).toEqual({ home: 14, away: 23 })
    expect(game.stats?.pressure).toEqual({ home: 19, away: 31 })
  })

  it('mapeia índices de pressão em probabilities', () => {
    const game = normalizeMatch(SAMPLE_MATCH)

    expect(game.probabilities?.pressureHome).toBe(19)
    expect(game.probabilities?.pressureAway).toBe(31)
    expect(game.probabilities?.pressureTotal).toBe(50)
    expect(game.probabilities?.xgHome).toBe(1.33)
    expect(game.probabilities?.xgAway).toBe(0.79)
    expect(game.probabilities?.shots_diff).toBe(5)
    expect(game.probabilities?.total_attacks).toBe(100)
  })

  it('mapeia stats por período e eventos', () => {
    const game = normalizeMatch({
      ...SAMPLE_MATCH,
      last10min_stats: {
        home: { attacks: 8, corners: 2, on_target: 3, off_target: 1, total_shots: 4, dangerous_attacks: 5 },
        total: { attacks: 12, corners: 3, on_target: 4, off_target: 2, total_shots: 6, dangerous_attacks: 7 }
      },
      last_events: {
        home: { last_goal: 12, last_corner: 4 },
        away: { last_goal: 25, last_corner: 8 }
      }
    })

    expect(game.probabilities?.last10_attacks_home).toBe(8)
    expect(game.probabilities?.last10_corners_total).toBe(3)
    expect(game.probabilities?.last_goal_home).toBe(12)
    expect(game.probabilities?.last_corner_away).toBe(8)
  })
})
