import { expandTeamTokens, normalizeTeamName, teamNamesMatch, type MarketResolveContext } from '@betfair/betfairTeamNames'
import {
  isDynamicScoreMarket,
  resolveDynamicScoreMarket
} from '@betfair/dynamicScoreMarket'
import type { BetSide, Market, MarketLiquidityLevel, Selection } from '@bolt-types/index'
import { executableLevels } from '../execution/bookLevels'

export interface BetionalPriceLevel {
  decimalOdds?: number
  odds?: number
  availableAmount?: number
}

export interface BetionalRunner {
  id: string
  name: string
  sortPriority?: number
  status?: string
  backPrices?: Record<string, BetionalPriceLevel> | BetionalPriceLevel[]
  layPrices?: Record<string, BetionalPriceLevel> | BetionalPriceLevel[]
}

export interface BetionalMarket {
  id: string
  eventId?: string
  name: string
  marketType: string
  status?: string
  handicap?: number
  inPlayDelayMs?: number
  runners?: Record<string, BetionalRunner> | BetionalRunner[]
}

export interface BetionalEvent {
  id: string
  name?: string
  markets?: Record<string, BetionalMarket> | BetionalMarket[]
}

export interface BetionalResolvedSelection {
  market: Market
  selectionId: string
  selectionName: string
  odds: number
  betionalEventId: string
  marketId: string
  runnerId: string
}

export function listBetionalMarkets(event: BetionalEvent): BetionalMarket[] {
  const markets = event.markets
  if (!markets) return []
  return Array.isArray(markets) ? markets : Object.values(markets)
}

export function listBetionalRunners(market: BetionalMarket): BetionalRunner[] {
  const runners = market.runners
  if (!runners) return []
  return Array.isArray(runners) ? runners : Object.values(runners)
}

function priceLevels(prices: BetionalRunner['backPrices']): BetionalPriceLevel[] {
  if (!prices) return []
  return Array.isArray(prices) ? prices : Object.values(prices)
}

function levelOdds(level: BetionalPriceLevel): number | undefined {
  const odds = level.decimalOdds ?? level.odds
  return typeof odds === 'number' && Number.isFinite(odds) && odds > 1 ? odds : undefined
}

export function bestBetionalOdds(
  runner: BetionalRunner,
  side: BetSide
): { odds?: number; available?: number } {
  const levels = priceLevels(side === 'BACK' ? runner.backPrices : runner.layPrices)
    .map((level) => ({ odds: levelOdds(level), available: level.availableAmount }))
    .filter((level): level is { odds: number; available: number | undefined } => level.odds !== undefined)
  if (levels.length === 0) return {}
  const chosen =
    side === 'BACK'
      ? levels.reduce((best, level) => (level.odds > best.odds ? level : best))
      : levels.reduce((best, level) => (level.odds < best.odds ? level : best))
  return { odds: chosen.odds, available: chosen.available }
}

function eventTeams(event: BetionalEvent): { home: string; away: string } {
  const name = event.name ?? ''
  const parts = name.split(/\s+v\s+/i)
  return { home: parts[0]?.trim() ?? '', away: parts[1]?.trim() ?? '' }
}

function matchesTeam(runnerName: string, teamName: string): boolean {
  if (!teamName) return false
  return teamNamesMatch(runnerName, teamName) || normalizeTeamName(runnerName) === normalizeTeamName(teamName)
}

function isDrawName(name: string): boolean {
  const normalized = normalizeTeamName(name)
  return normalized === 'the draw' || normalized === 'draw' || normalized === 'empate'
}

function isYesName(name: string): boolean {
  const normalized = normalizeTeamName(name)
  return normalized === 'yes' || normalized === 'sim'
}

function isNoName(name: string): boolean {
  const normalized = normalizeTeamName(name)
  return normalized === 'no' || normalized === 'nao' || normalized === 'não'
}

function overUnderTarget(selection: string): { side: 'over' | 'under'; line: string } | null {
  const text = normalizeTeamName(selection).replace(',', '.')
  const lineMatch = text.match(/(\d+(?:\.\d+)?)/)
  if (!lineMatch) return null
  if (/\b(mais|over)\b/.test(text)) return { side: 'over', line: lineMatch[1] }
  if (/\b(menos|under)\b/.test(text)) return { side: 'under', line: lineMatch[1] }
  return null
}

function runnerMatchesOverUnder(runnerName: string, target: { side: 'over' | 'under'; line: string }): boolean {
  const text = normalizeTeamName(runnerName).replace(',', '.')
  const lineMatch = text.match(/(\d+(?:\.\d+)?)/)
  if (!lineMatch || lineMatch[1] !== target.line) return false
  if (target.side === 'over') return /\b(over|mais)\b/.test(text)
  return /\b(under|menos)\b/.test(text)
}

function correctScoreTarget(selection: string): string {
  const normalized = normalizeTeamName(selection)
  if (normalized.includes('qualquer outra vitoria em casa') || normalized.includes('any other home')) {
    return 'any other home win'
  }
  if (
    normalized.includes('qualquer outra vitoria de visitante') ||
    normalized.includes('any other away')
  ) {
    return 'any other away win'
  }
  if (normalized.includes('any other draw') || normalized.includes('qualquer outro empate')) {
    return 'any other draw'
  }
  const score = selection.match(/(\d+)\s*[-x:]\s*(\d+)/i)
  if (score) return `${score[1]} - ${score[2]}`
  return normalized
}

function runnerMatchesCorrectScore(runnerName: string, selection: string): boolean {
  return correctScoreTarget(runnerName) === correctScoreTarget(selection)
}

function htftToken(part: string, context: MarketResolveContext | undefined, event: BetionalEvent): string {
  const expanded = expandTeamTokens(part, context).trim()
  const normalized = normalizeTeamName(expanded)
  if (normalized === 'empate' || normalized === 'draw' || normalized === 'the draw') return 'draw'
  const teams = eventTeams(event)
  const home = context?.homeTeam || teams.home
  const away = context?.awayTeam || teams.away
  if (part.includes('{TEAM_A}') || matchesTeam(expanded, home) || normalized === 'time da casa') return 'home'
  if (part.includes('{TEAM_B}') || matchesTeam(expanded, away) || normalized === 'time visitante') return 'away'
  if (matchesTeam(expanded, teams.home)) return 'home'
  if (matchesTeam(expanded, teams.away)) return 'away'
  return normalized
}

function runnerHtftKey(runnerName: string, event: BetionalEvent): string {
  const [left, right] = runnerName.split('/').map((part) => part.trim())
  const teams = eventTeams(event)
  const sideOf = (value: string): string => {
    if (isDrawName(value)) return 'draw'
    if (matchesTeam(value, teams.home)) return 'home'
    if (matchesTeam(value, teams.away)) return 'away'
    return normalizeTeamName(value)
  }
  return `${sideOf(left ?? '')}/${sideOf(right ?? '')}`
}

export function parseHandicapSelection(selection: string): { team: string; line: number } | null {
  const match = selection.trim().match(/^(.*\S)\s+([+-]?\d+(?:\.\d+)?)$/)
  if (!match) return null
  const line = Number(match[2])
  if (!Number.isFinite(line)) return null
  return { team: match[1].trim(), line }
}

function handicapSide(
  teamText: string,
  context: MarketResolveContext | undefined,
  event: BetionalEvent
): 'home' | 'away' | null {
  const teams = eventTeams(event)
  const home = context?.homeTeam || teams.home
  const away = context?.awayTeam || teams.away
  const normalized = normalizeTeamName(teamText)
  if (teamText.includes('{TEAM_A}') || normalized === 'time da casa' || matchesTeam(teamText, home) || matchesTeam(teamText, teams.home)) {
    return 'home'
  }
  if (teamText.includes('{TEAM_B}') || normalized === 'time visitante' || matchesTeam(teamText, away) || matchesTeam(teamText, teams.away)) {
    return 'away'
  }
  return null
}

function sameLine(left: number | undefined, right: number): boolean {
  return typeof left === 'number' && Math.abs(left - right) < 0.001
}

function findRunner(
  market: BetionalMarket,
  predicate: (runner: BetionalRunner) => boolean
): BetionalRunner | undefined {
  return listBetionalRunners(market).find(predicate)
}

function selectionForSide(
  runner: BetionalRunner,
  context: MarketResolveContext | undefined,
  event: BetionalEvent
): boolean {
  void runner
  void context
  void event
  return true
}

export function resolveBetionalMarketSelection(
  event: BetionalEvent,
  marketKey: string,
  selectionTemplate: string,
  side: BetSide,
  context?: MarketResolveContext
): BetionalResolvedSelection | null {
  void selectionForSide
  let effectiveKey = marketKey
  let effectiveSelection = selectionTemplate

  if (isDynamicScoreMarket(marketKey)) {
    const resolved = resolveDynamicScoreMarket(
      marketKey,
      context?.homeScore ?? 0,
      context?.awayScore ?? 0
    )
    if (!resolved || resolved.marketKey.includes('1ST_HALF')) return null
    effectiveKey = resolved.marketKey
    effectiveSelection = resolved.selection
  }

  const markets = listBetionalMarkets(event).filter((market) => {
    const status = (market.status ?? 'open').toLowerCase()
    return status === 'open' || status === 'active' || status === ''
  })

  const expanded = expandTeamTokens(effectiveSelection, context)
  const teams = eventTeams(event)
  const homeName = context?.homeTeam || teams.home
  const awayName = context?.awayTeam || teams.away

  let market: BetionalMarket | undefined
  let runner: BetionalRunner | undefined

  if (effectiveKey === 'MATCH_ODDS') {
    market = markets.find((item) => item.marketType === 'MATCH_ODDS')
    if (!market) return null
    const wanted = normalizeTeamName(expanded)
    if (wanted === 'empate' || wanted === 'draw' || effectiveSelection === 'Empate') {
      runner = findRunner(market, (item) => isDrawName(item.name))
    } else if (effectiveSelection.includes('{TEAM_A}') || matchesTeam(expanded, homeName) || matchesTeam(expanded, teams.home)) {
      runner = findRunner(market, (item) => matchesTeam(item.name, teams.home) || matchesTeam(item.name, homeName))
    } else if (effectiveSelection.includes('{TEAM_B}') || matchesTeam(expanded, awayName) || matchesTeam(expanded, teams.away)) {
      runner = findRunner(market, (item) => matchesTeam(item.name, teams.away) || matchesTeam(item.name, awayName))
    } else {
      runner = findRunner(market, (item) => matchesTeam(item.name, expanded))
    }
  } else if (effectiveKey === 'BOTH_TEAMS_TO_SCORE') {
    market = markets.find((item) => item.marketType === 'BOTH_TEAMS_TO_SCORE')
    if (!market) return null
    const wanted = normalizeTeamName(expanded)
    if (wanted === 'sim' || wanted === 'yes') runner = findRunner(market, (item) => isYesName(item.name))
    else if (wanted === 'nao' || wanted === 'no') runner = findRunner(market, (item) => isNoName(item.name))
  } else if (effectiveKey.startsWith('OVER_UNDER_') && effectiveKey.endsWith('_GOALS') && !effectiveKey.includes('1ST_HALF')) {
    const line = effectiveKey.replace('OVER_UNDER_', '').replace('_GOALS', '').replace('.', '')
    const marketType = `OVER_UNDER_${line.padStart(2, '0')}`
    market = markets.find((item) => item.marketType === marketType || item.marketType === `OVER_UNDER_${line}`)
    const target = overUnderTarget(expanded)
    if (!market || !target) return null
    runner = findRunner(market, (item) => runnerMatchesOverUnder(item.name, target))
  } else if (effectiveKey === 'CORRECT_SCORE') {
    market = markets.find((item) => item.marketType === 'CORRECT_SCORE')
    if (!market) return null
    runner = findRunner(market, (item) => runnerMatchesCorrectScore(item.name, expanded))
  } else if (effectiveKey === 'HALF_TIME_FULL_TIME') {
    market = markets.find((item) => item.marketType === 'HALF_TIME_FULL_TIME')
    if (!market) return null
    const parts = effectiveSelection.split('/')
    if (parts.length !== 2) return null
    const wanted = `${htftToken(parts[0], context, event)}/${htftToken(parts[1], context, event)}`
    runner = findRunner(market, (item) => runnerHtftKey(item.name, event) === wanted)
  } else if (effectiveKey === 'ASIAN_HANDICAP') {
    const parsed = parseHandicapSelection(expanded)
    if (!parsed) return null
    const which = handicapSide(parsed.team, context, event)
    if (!which) return null
    // O campo handicap é a linha do mandante: o nome do mercado repete esse número.
    const homeLine = which === 'home' ? parsed.line : -parsed.line
    market = markets.find(
      (item) => item.marketType === 'ASIAN_HANDICAP' && sameLine(Number(item.handicap), homeLine)
    )
    if (!market) return null
    runner = findRunner(market, (item) =>
      which === 'home'
        ? matchesTeam(item.name, teams.home) || matchesTeam(item.name, homeName)
        : matchesTeam(item.name, teams.away) || matchesTeam(item.name, awayName)
    )
  }

  if (!market || !runner) return null
  const price = bestBetionalOdds(runner, side)
  if (price.odds === undefined) return null

  const selections: Selection[] = listBetionalRunners(market).map((item) => {
    const back = bestBetionalOdds(item, 'BACK')
    const lay = bestBetionalOdds(item, 'LAY')
    return {
      id: item.id,
      name: item.name,
      backOdds: back.odds,
      layOdds: lay.odds,
      backAvailable: back.available,
      layAvailable: lay.available
    }
  })

  return {
    market: {
      id: `${event.id}|${market.id}`,
      eventId: event.id,
      name: market.name,
      type: market.marketType,
      status: market.status ?? 'open',
      selections
    },
    selectionId: runner.id,
    selectionName: runner.name,
    odds: price.odds,
    betionalEventId: event.id,
    marketId: market.id,
    runnerId: runner.id
  }
}

/**
 * RC-D04: one market as the simulator needs it, with every published level. Undefined when the answer is not about
 * that event or does not hold that market exactly once. A state that is not in the answer is not "open".
 * The signal keeps using bestBetionalOdds.
 */
export function buildExecutableBetionalMarket(
  event: BetionalEvent | null,
  ref: { eventId: string; marketId: string },
  localEventId: string
): Market | undefined {
  if (event?.id !== ref.eventId) return undefined
  const found = listBetionalMarkets(event).filter((item) => item?.id === ref.marketId)
  const market = found.length === 1 ? found[0] : undefined
  if (!market) return undefined
  const runners = listBetionalRunners(market).filter(Boolean)
  const offers = (runner: BetionalRunner, side: BetSide): MarketLiquidityLevel[] => {
    // The same runner twice: it is not known which one is asked for.
    if (runners.filter((item) => item.id === runner.id).length > 1) return []
    if (runner.status !== undefined && !/^(open|active)$/i.test(runner.status)) return []
    const levels = priceLevels(side === 'BACK' ? runner.backPrices : runner.layPrices).filter(Boolean)
    return executableLevels(levels.map((level) => ({ odds: levelOdds(level), available: level.availableAmount })), side)
  }
  return {
    id: `${ref.eventId}|${ref.marketId}`,
    eventId: localEventId,
    name: market.name,
    type: market.marketType,
    status: market.status ?? 'UNKNOWN',
    ...(typeof market.inPlayDelayMs === 'number' ? { orderDelayMs: market.inPlayDelayMs } : {}),
    selections: runners.map((runner) => ({
      id: runner.id,
      name: runner.name,
      backOffers: offers(runner, 'BACK'),
      layOffers: offers(runner, 'LAY')
    }))
  }
}

export function mapBetionalEventMarkets(event: BetionalEvent): Market[] {
  return listBetionalMarkets(event).map((market) => ({
    id: `${event.id}|${market.id}`,
    eventId: event.id,
    name: market.name,
    type: market.marketType,
    status: market.status ?? 'open',
    selections: listBetionalRunners(market).map((runner) => {
      const back = bestBetionalOdds(runner, 'BACK')
      const lay = bestBetionalOdds(runner, 'LAY')
      return {
        id: runner.id,
        name: runner.name,
        backOdds: back.odds,
        layOdds: lay.odds,
        backAvailable: back.available,
        layAvailable: lay.available
      }
    })
  }))
}
