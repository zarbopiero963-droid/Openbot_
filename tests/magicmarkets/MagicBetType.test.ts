import { describe, expect, it } from 'vitest'
import { resolveMagicBetType } from '../../src/magicmarkets/MagicBetType'
import { listMagicMarketOptionsForUi } from '../../src/magicmarkets/magicMarketCatalog'

const TEAMS = { homeTeam: 'Arsenal', awayTeam: 'Chelsea', homeScore: 1, awayScore: 0 }

describe('resolveMagicBetType', () => {
  it('traduz MATCH_ODDS empate para for,d', () => {
    const mapped = resolveMagicBetType('MATCH_ODDS', 'Empate', 'BACK', TEAMS)
    expect(mapped?.betType).toBe('for,d')
    expect(mapped?.sport).toBe('fb')
  })

  it('traduz LAY no visitante para against,a', () => {
    const mapped = resolveMagicBetType('MATCH_ODDS', '{TEAM_B}', 'LAY', TEAMS)
    expect(mapped?.betType).toBe('against,a')
  })

  it('traduz over 2.5', () => {
    const mapped = resolveMagicBetType('OVER_UNDER_2.5_GOALS', 'Mais de 2,5 gols', 'BACK', TEAMS)
    expect(mapped?.betType).toBe('for,over,2.5')
  })

  it('traduz under no 1º tempo', () => {
    const mapped = resolveMagicBetType(
      'OVER_UNDER_1.5_GOALS_1ST_HALF',
      'Menos de 1,5 gols',
      'BACK',
      TEAMS
    )
    expect(mapped?.sport).toBe('fb_ht')
    expect(mapped?.betType).toBe('for,under,1.5')
  })

  it('traduz BTTS sim', () => {
    expect(resolveMagicBetType('BOTH_TEAMS_TO_SCORE', 'Sim', 'BACK', TEAMS)?.betType).toBe(
      'for,score,both,yes'
    )
  })

  it('traduz double chance casa ou empate', () => {
    expect(resolveMagicBetType('DOUBLE_CHANCE', '{TEAM_A}/Empate', 'BACK', TEAMS)?.betType).toBe(
      'for,dc,h,d'
    )
  })

  it('traduz placar correto', () => {
    expect(resolveMagicBetType('CORRECT_SCORE', '2 - 1', 'BACK', TEAMS)?.betType).toBe('for,cs,2,1')
  })

  it('traduz escanteios para sport fb_corn', () => {
    const mapped = resolveMagicBetType('OVER_UNDER_10.5_CORNERS', 'Mais de 10,5 Escanteios', 'BACK', TEAMS)
    expect(mapped?.sport).toBe('fb_corn')
    expect(mapped?.betType).toBe('for,over,10.5')
  })

  it('traduz handicap asiático casa -1', () => {
    const mapped = resolveMagicBetType('ASIAN_HANDICAP', 'Arsenal -1', 'BACK', TEAMS)
    expect(mapped?.betType).toBe('for,ah,h,-4')
  })

  it('traduz over dinâmico pelo placar', () => {
    const mapped = resolveMagicBetType('VAR_OVER_LIMIT', 'Mais de (placar + 0,5)', 'BACK', TEAMS)
    expect(mapped?.betType).toBe('for,over,1.5')
  })

  it('não lista mercados de jogador da Betfair', () => {
    const keys = listMagicMarketOptionsForUi().map((item) => item.value)
    expect(keys).toContain('MATCH_ODDS')
    expect(keys).toContain('ASIAN_HANDICAP')
    expect(keys).not.toContain('FIRST_GOALSCORER')
    expect(keys).not.toContain('PLAYER_HATTRICK')
  })
})
