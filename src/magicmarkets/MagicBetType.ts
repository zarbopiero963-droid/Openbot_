import { expandTeamTokens, type MarketResolveContext } from '@betfair/betfairTeamNames'
import {
  isDynamicScoreMarket,
  resolveDynamicScoreMarket
} from '@betfair/dynamicScoreMarket'
import type { BetSide } from '@bolt-types/index'
import type { MagicResolvedSelection } from './types'

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function direction(side: BetSide): 'for' | 'against' {
  return side === 'LAY' ? 'against' : 'for'
}

function homeAwayDraw(selection: string, teams?: MarketResolveContext): 'h' | 'd' | 'a' | undefined {
  const value = normalize(selection)
  if (!value) return undefined
  if (value === 'empate' || value === 'draw' || value === 'x') return 'd'
  if (value === '{team_a}' || value === 'time da casa' || value === 'casa' || value === 'home') return 'h'
  if (value === '{team_b}' || value === 'time visitante' || value === 'visitante' || value === 'away') {
    return 'a'
  }
  if (teams) {
    const home = normalize(teams.homeTeam)
    const away = normalize(teams.awayTeam)
    if (home && (value === home || value.includes(home) || home.includes(value))) return 'h'
    if (away && (value === away || value.includes(away) || away.includes(value))) return 'a'
  }
  return undefined
}

function parseLine(text: string): number | undefined {
  const match = text.match(/(\d+[.,]\d+|\d+)/)
  if (!match) return undefined
  const line = Number(match[1].replace(',', '.'))
  return Number.isFinite(line) ? line : undefined
}

function totalsToken(line: number, over: boolean): string {
  if (Number.isInteger(line)) {
    return over ? `overeq,${line}` : `undereq,${line}`
  }
  return over ? `over,${line}` : `under,${line}`
}

function isOver(selection: string): boolean | undefined {
  const value = normalize(selection)
  if (value.includes('mais')) return true
  if (value.includes('menos')) return false
  if (/\bover\b/.test(value)) return true
  if (/\bunder\b/.test(value)) return false
  return undefined
}

function yesNo(selection: string): 'yes' | 'no' | undefined {
  const value = normalize(selection)
  if (value === 'sim' || value === 'yes') return 'yes'
  if (value === 'nao' || value === 'não' || value === 'no') return 'no'
  return undefined
}

function correctScore(selection: string): [number, number] | undefined {
  const match = selection.match(/(\d+)\s*[-xX]\s*(\d+)/)
  if (!match) return undefined
  return [Number(match[1]), Number(match[2])]
}

function asianHomeWire(selection: string, teams?: MarketResolveContext): number | undefined {
  const match = selection.match(/([+-]?\d+[.,]?\d*)\s*$/)
  if (!match) return undefined
  const line = Number(match[1].replace(',', '.'))
  if (!Number.isFinite(line)) return undefined
  const teamPart = selection.slice(0, match.index).trim()
  const outcome = homeAwayDraw(teamPart, teams)
  const homeLine = outcome === 'a' ? -line : line
  return Math.round(homeLine * 4)
}

export function resolveMagicBetType(
  marketKey: string,
  selectionTemplate: string,
  side: BetSide,
  teams?: MarketResolveContext
): MagicResolvedSelection | null {
  let market = marketKey
  let selection = expandTeamTokens(selectionTemplate, teams)

  if (isDynamicScoreMarket(market)) {
    const dynamic = resolveDynamicScoreMarket(market, teams?.homeScore ?? 0, teams?.awayScore ?? 0)
    if (!dynamic) return null
    market = dynamic.marketKey
    selection = expandTeamTokens(dynamic.selection, teams)
  }

  const dir = direction(side)

  const overUnderGoals = market.match(/^OVER_UNDER_([\d.]+)_GOALS(_1ST_HALF)?$/)
  if (overUnderGoals) {
    const line = Number(overUnderGoals[1])
    const over = isOver(selection)
    if (!Number.isFinite(line) || over === undefined) return null
    return {
      sport: overUnderGoals[2] ? 'fb_ht' : 'fb',
      eventId: '',
      betType: `${dir},${totalsToken(line, over)}`,
      selectionName: selection,
      marketName: market
    }
  }

  if (market === 'MATCH_ODDS' || market === 'HALF_TIME_SCORE') {
    const outcome = homeAwayDraw(selection, teams)
    if (!outcome) return null
    return {
      sport: market === 'HALF_TIME_SCORE' ? 'fb_ht' : 'fb',
      eventId: '',
      betType: `${dir},${outcome}`,
      selectionName: selection,
      marketName: market
    }
  }

  if (market === 'BOTH_TEAMS_TO_SCORE') {
    const answer = yesNo(selection)
    if (!answer) return null
    return {
      sport: 'fb',
      eventId: '',
      betType: `${dir},score,both,${answer}`,
      selectionName: selection,
      marketName: market
    }
  }

  if (market === 'DRAW_NO_BET') {
    const outcome = homeAwayDraw(selection, teams)
    if (outcome !== 'h' && outcome !== 'a') return null
    return {
      sport: 'fb',
      eventId: '',
      betType: `${dir},dnb,${outcome}`,
      selectionName: selection,
      marketName: market
    }
  }

  if (market === 'DOUBLE_CHANCE') {
    const value = normalize(selection)
    let token: string | undefined
    if (value.includes('empate') && (value.includes(normalize(teams?.homeTeam ?? '')) || value.includes('casa'))) {
      token = 'h,d'
    } else if (
      value.includes('empate') &&
      (value.includes(normalize(teams?.awayTeam ?? '')) || value.includes('visitante'))
    ) {
      token = 'a,d'
    } else if (value.includes('/') && !value.includes('empate')) {
      token = 'h,a'
    } else if (value.includes('casa') && value.includes('empate')) token = 'h,d'
    else if (value.includes('visitante') && value.includes('empate')) token = 'a,d'
    else if (value.includes('casa') && value.includes('visitante')) token = 'h,a'
    if (!token) return null
    return {
      sport: 'fb',
      eventId: '',
      betType: `${dir},dc,${token}`,
      selectionName: selection,
      marketName: market
    }
  }

  if (market === 'CORRECT_SCORE' || market === 'HALF_TIME_CORRECT_SCORE') {
    const score = correctScore(selection)
    if (!score) return null
    return {
      sport: market === 'HALF_TIME_CORRECT_SCORE' ? 'fb_ht' : 'fb',
      eventId: '',
      betType: `${dir},cs,${score[0]},${score[1]}`,
      selectionName: selection,
      marketName: market
    }
  }

  if (market === 'TOTAL_GOALS_EVEN_ODD') {
    const value = normalize(selection)
    const odd = value.includes('impar') || value.includes('odd')
    const even = value.includes('par') || value.includes('even')
    if (!odd && !even) return null
    return {
      sport: 'fb',
      eventId: '',
      betType: `${dir},${odd ? 'odd' : 'even'}`,
      selectionName: selection,
      marketName: market
    }
  }

  if (market.includes('CORNER')) {
    const line = parseLine(market) ?? parseLine(selection) ?? 10.5
    const over = isOver(selection)
    if (over === undefined) return null
    return {
      sport: 'fb_corn',
      eventId: '',
      betType: `${dir},${totalsToken(line, over)}`,
      selectionName: selection,
      marketName: market
    }
  }

  if (market.includes('CARD')) {
    const line = parseLine(market) ?? parseLine(selection) ?? 2.5
    const over = isOver(selection)
    if (over === undefined) return null
    return {
      sport: 'fb_book',
      eventId: '',
      betType: `${dir},${totalsToken(line, over)}`,
      selectionName: selection,
      marketName: market
    }
  }

  if (market === 'GOAL_LINES') {
    const line = parseLine(selection) ?? 2.5
    const over = isOver(selection)
    if (over === undefined) return null
    return {
      sport: 'fb',
      eventId: '',
      betType: `${dir},${totalsToken(line, over)}`,
      selectionName: selection,
      marketName: market
    }
  }

  if (market === 'ASIAN_HANDICAP') {
    const wire = asianHomeWire(selection, teams)
    if (wire === undefined) return null
    return {
      sport: 'fb',
      eventId: '',
      betType: `${dir},ah,h,${wire}`,
      selectionName: selection,
      marketName: market
    }
  }

  if (market === 'MATCH_ODDS_AND_BOTH_TEAMS_TO_SCORE') {
    const outcome = homeAwayDraw(selection, teams)
    if (!outcome) return null
    return {
      sport: 'fb',
      eventId: '',
      betType: `${dir},mo_both_score,${outcome},yes`,
      selectionName: selection,
      marketName: market
    }
  }

  const comboOu = market.match(/^MATCH_ODDS_AND_OVER_UNDER_([\d.]+)_GOALS$/)
  if (comboOu) {
    const outcome = homeAwayDraw(selection, teams)
    const line = Number(comboOu[1])
    if (!outcome || !Number.isFinite(line)) return null
    return {
      sport: 'fb',
      eventId: '',
      betType: `${dir},moou,${outcome},over,${line}`,
      selectionName: selection,
      marketName: market
    }
  }

  return null
}
