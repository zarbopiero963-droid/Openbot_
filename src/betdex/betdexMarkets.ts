import { expandTeamTokens, type MarketResolveContext } from '@betfair/betfairTeamNames'
import { isDynamicScoreMarket, resolveDynamicScoreMarket } from '@betfair/dynamicScoreMarket'
import { nextTickDown, nextTickUp, snapToOddsLadder } from '@betfair/betfairOddsLadder'
import type { BetSide } from '@bolt-types/index'
import type { BdxMarket, BdxMarketPrices, BdxOutcome } from './types'

/** Ids de tipo de mercado da BetDEX (`marketType._ids[0]`). */
export const BETDEX_MARKET_TYPES = {
  result: { FT: 'FOOTBALL_FULL_TIME_RESULT', HT: 'FOOTBALL_HALF_TIME_RESULT' },
  handicap: { FT: 'FOOTBALL_FULL_TIME_RESULT_HANDICAP', HT: 'FOOTBALL_HALF_TIME_RESULT_HANDICAP' },
  total: { FT: 'FOOTBALL_OVER_UNDER_TOTAL_GOALS', HT: 'FOOTBALL_OVER_UNDER_HALF_TIME_TOTAL_GOALS' },
  teamTotal: 'FOOTBALL_OVER_UNDER_TEAM_TOTAL_GOALS',
  btts: 'FOOTBALL_BOTH_TEAMS_TO_SCORE'
} as const

type Period = 'FT' | 'HT'
type Team = 'h' | 'a'

export type BetdexTarget = { marketKey: string; selectionName: string } & (
  | { kind: 'result'; period: Period; outcome: 'h' | 'd' | 'a' }
  | { kind: 'total'; period: Period; line: number; over: boolean; team?: Team }
  /** `line` é a linha do time escolhido (ex.: visitante +0.5). */
  | { kind: 'handicap'; period: Period; team: Team; line: number }
  | { kind: 'btts'; yes: boolean }
  | { kind: 'correctScore'; home: number; away: number }
)

export interface BetdexSelection {
  market: BdxMarket
  outcome: BdxOutcome
}

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function homeAwayDraw(selection: string, teams?: MarketResolveContext): 'h' | 'd' | 'a' | undefined {
  const value = normalize(selection)
  if (!value) return undefined
  if (value === 'empate' || value === 'draw' || value === 'x') return 'd'
  if (['{team_a}', 'time da casa', 'casa', 'home'].includes(value)) return 'h'
  if (['{team_b}', 'time visitante', 'visitante', 'away'].includes(value)) return 'a'
  if (teams) {
    const home = normalize(teams.homeTeam)
    const away = normalize(teams.awayTeam)
    if (home && (value === home || value.includes(home) || home.includes(value))) return 'h'
    if (away && (value === away || value.includes(away) || away.includes(value))) return 'a'
  }
  return undefined
}

function isOver(selection: string): boolean | undefined {
  const value = normalize(selection)
  if (value.includes('mais') || /\bover\b/.test(value)) return true
  if (value.includes('menos') || /\bunder\b/.test(value)) return false
  return undefined
}

function yesNo(selection: string): boolean | undefined {
  const value = normalize(selection)
  if (value === 'sim' || value === 'yes') return true
  if (value === 'nao' || value === 'no') return false
  return undefined
}

function parseNumber(text: string): number | undefined {
  const value = Number(text.replace(',', '.'))
  return Number.isFinite(value) ? value : undefined
}

function lineInSelection(selection: string): number | undefined {
  const match = selection.match(/(\d+[.,]\d+|\d+)/)
  return match ? parseNumber(match[1]) : undefined
}

/** Seleção de handicap "<time> <linha>" — a linha fica no fim. */
function parseHandicapSelection(
  template: string,
  teams?: MarketResolveContext
): { team: Team; line: number } | undefined {
  const match = template.trim().match(/([+-]?\d+(?:[.,]\d+)?)\s*$/)
  if (!match) return undefined
  const line = parseNumber(match[1])
  if (line === undefined) return undefined
  const teamPart = template.slice(0, match.index).trim()
  const outcome = homeAwayDraw(teamPart, teams)
  if (outcome !== 'h' && outcome !== 'a') return undefined
  return { team: outcome, line }
}

/** Mercado + seleção do OpenBot (chave Betfair) → o que procurar na BetDEX. */
export function resolveBetdexTarget(
  marketKey: string,
  selectionTemplate: string,
  teams?: MarketResolveContext
): BetdexTarget | null {
  let market = marketKey
  let template = selectionTemplate

  if (isDynamicScoreMarket(market)) {
    const dynamic = resolveDynamicScoreMarket(market, teams?.homeScore ?? 0, teams?.awayScore ?? 0)
    if (!dynamic) return null
    market = dynamic.marketKey
    template = dynamic.selection
  }

  const selectionName = expandTeamTokens(template, teams)
  const base = { marketKey: market, selectionName }

  const total = market.match(/^OVER_UNDER_([\d.]+)_GOALS(_1ST_HALF)?$/)
  if (total) {
    const line = Number(total[1])
    const over = isOver(selectionName)
    if (!Number.isFinite(line) || over === undefined) return null
    return { ...base, kind: 'total', period: total[2] ? 'HT' : 'FT', line, over }
  }

  const teamTotal = market.match(/^OVER_UNDER_\{(TEAM_A|TEAM_B)\}_([\d.]+)_GOALS$/)
  if (teamTotal) {
    const line = Number(teamTotal[2])
    const over = isOver(selectionName)
    if (!Number.isFinite(line) || over === undefined) return null
    return { ...base, kind: 'total', period: 'FT', line, over, team: teamTotal[1] === 'TEAM_A' ? 'h' : 'a' }
  }

  if (market === 'GOAL_LINES') {
    const line = lineInSelection(selectionName)
    const over = isOver(selectionName)
    if (line === undefined || over === undefined) return null
    return { ...base, kind: 'total', period: 'FT', line, over }
  }

  if (market === 'MATCH_ODDS' || market === 'HALF_TIME_SCORE') {
    const outcome = homeAwayDraw(template, teams) ?? homeAwayDraw(selectionName, teams)
    if (!outcome) return null
    return { ...base, kind: 'result', period: market === 'HALF_TIME_SCORE' ? 'HT' : 'FT', outcome }
  }

  if (market === 'ASIAN_HANDICAP' || market === 'ASIAN_HANDICAP_1ST_HALF') {
    const parsed = parseHandicapSelection(template, teams) ?? parseHandicapSelection(selectionName, teams)
    if (!parsed) return null
    return { ...base, kind: 'handicap', period: market === 'ASIAN_HANDICAP' ? 'FT' : 'HT', ...parsed }
  }

  if (market === 'BOTH_TEAMS_TO_SCORE') {
    const yes = yesNo(selectionName)
    if (yes === undefined) return null
    return { ...base, kind: 'btts', yes }
  }

  if (market === 'CORRECT_SCORE') {
    const score = selectionName.match(/^\s*(\d+)\s*[-xX]\s*(\d+)\s*$/)
    if (!score) return null
    return { ...base, kind: 'correctScore', home: Number(score[1]), away: Number(score[2]) }
  }

  return null
}

export function betdexMarketType(market: BdxMarket): string | undefined {
  return market.marketType?._ids?.[0]
}

const same = (a: number | undefined, b: number) => a !== undefined && Math.abs(a - b) < 1e-9

function lineAtEnd(title: string): number | undefined {
  const match = title.trim().match(/([+-]?\d+(?:\.\d+)?)\s*$/)
  return match ? Number(match[1]) : undefined
}

function outcomesOf(market: BdxMarket, outcomesById: Map<string, BdxOutcome>): BdxOutcome[] {
  return (market.marketOutcomes?._ids ?? [])
    .map((id) => outcomesById.get(id))
    .filter((outcome): outcome is BdxOutcome => Boolean(outcome))
    .sort((a, b) => a.ordering - b.ordering)
}

function teamTotalSide(market: BdxMarket): Team | undefined {
  const discriminator = market.marketDiscriminator ?? ''
  if (/_HOME_/.test(discriminator)) return 'h'
  if (/_AWAY_/.test(discriminator)) return 'a'
  return undefined
}

function findInMarket(
  target: BetdexTarget,
  market: BdxMarket,
  outcomes: BdxOutcome[]
): BdxOutcome | undefined {
  const type = betdexMarketType(market)

  switch (target.kind) {
    case 'result': {
      if (type !== BETDEX_MARKET_TYPES.result[target.period]) return undefined
      if (outcomes.length !== 3 || !/^draw$/i.test(outcomes[1].title.trim())) return undefined
      return outcomes[{ h: 0, d: 1, a: 2 }[target.outcome]]
    }
    case 'total': {
      const expectedType = target.team ? BETDEX_MARKET_TYPES.teamTotal : BETDEX_MARKET_TYPES.total[target.period]
      if (type !== expectedType) return undefined
      if (target.team && teamTotalSide(market) !== target.team) return undefined
      const line = Number(market.marketValue)
      if (!same(line, target.line) || outcomes.length !== 2) return undefined
      const wanted = target.over ? /^over\b/i : /^under\b/i
      const outcome = outcomes.find((item) => wanted.test(item.title.trim()))
      return outcome && same(lineAtEnd(outcome.title), line) ? outcome : undefined
    }
    case 'handicap': {
      if (type !== BETDEX_MARKET_TYPES.handicap[target.period]) return undefined
      const [home, away] = String(market.marketValue ?? '').trim().split(/\s+/).map(Number)
      if (outcomes.length !== 2 || !Number.isFinite(home) || !Number.isFinite(away)) return undefined
      if (Math.abs(home + away) > 1e-9) return undefined
      if (!same(lineAtEnd(outcomes[0].title), home) || !same(lineAtEnd(outcomes[1].title), away)) return undefined
      if (target.team === 'h') return same(home, target.line) ? outcomes[0] : undefined
      return same(away, target.line) ? outcomes[1] : undefined
    }
    case 'btts': {
      if (type !== BETDEX_MARKET_TYPES.btts || outcomes.length !== 2) return undefined
      return outcomes.find((item) => item.title.trim().toLowerCase() === (target.yes ? 'yes' : 'no'))
    }
    case 'correctScore': {
      if (!type || !/CORRECT_SCORE/.test(type) || /HALF_TIME/.test(type)) return undefined
      return outcomes.find((item) => {
        const score = item.title.match(/^\s*(\d+)\s*[-:xX]\s*(\d+)\s*$/)
        return Boolean(score) && Number(score![1]) === target.home && Number(score![2]) === target.away
      })
    }
  }
}

export function findBetdexSelection(
  target: BetdexTarget,
  markets: BdxMarket[],
  outcomesById: Map<string, BdxOutcome>
): BetdexSelection | null {
  for (const market of markets) {
    const outcome = findInMarket(target, market, outcomesOf(market, outcomesById))
    if (outcome) return { market, outcome }
  }
  return null
}

export function isBetdexMarketTradable(market: BdxMarket | undefined): boolean {
  return Boolean(
    market && market.published !== false && !market.suspended && (market.status ?? 'Open') === 'Open'
  )
}

export interface BetdexPriceLevel {
  price: number
  amount: number
}

/**
 * Níveis que dá para tomar agora. A favor (BACK) consome as ofertas contra
 * (`Against`), da maior odd para a menor; contra (LAY) consome as ofertas a favor,
 * da menor para a maior. `amount` é sempre a stake do apostador a favor.
 */
export function takeableLevels(
  prices: BdxMarketPrices[],
  outcomeId: string,
  side: BetSide
): BetdexPriceLevel[] {
  const wanted = side === 'LAY' ? 'For' : 'Against'
  const levels: BetdexPriceLevel[] = []
  for (const market of prices) {
    for (const price of market.prices ?? []) {
      if (price.outcomeId !== outcomeId || price.side !== wanted) continue
      const amount = Number(price.amount ?? price.liquidity ?? 0)
      if (!(amount > 0) || !(Number(price.price) > 1)) continue
      levels.push({ price: Number(price.price), amount })
    }
  }
  return levels.sort((a, b) => (side === 'LAY' ? a.price - b.price : b.price - a.price))
}

export function bestTakeablePrice(levels: BetdexPriceLevel[]): number | undefined {
  return levels[0]?.price
}

/** Pior odd necessária para casar a stake inteira; undefined se não houver liquidez suficiente. */
export function takeablePriceForStake(levels: BetdexPriceLevel[], stake: number): number | undefined {
  let filled = 0
  for (const level of levels) {
    filled += level.amount
    if (filled + 1e-9 >= stake) return level.price
  }
  return undefined
}

/**
 * Odd válida na escada (a mesma da Betfair). A favor arredonda para cima e contra
 * para baixo, para nunca aceitar odd pior que a pedida.
 */
export function snapBetdexPrice(price: number, side: BetSide): number {
  const snapped = snapToOddsLadder(price)
  if (side === 'LAY') return snapped > price + 1e-9 ? nextTickDown(snapped) : snapped
  return snapped + 1e-9 < price ? nextTickUp(snapped) : snapped
}
