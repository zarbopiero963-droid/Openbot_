import type { Market, MarketType } from '@bolt-types/index'
import {
  BETFAIR_MATCH_ODDS_DRAW_NAME,
  BETFAIR_MATCH_ODDS_DRAW_SELECTION_ID
} from './betfairConstants'
import { findRunnerByTemplate, marketMatchesDefinition } from './betfairMarketCatalog'
import { expandTeamTokens, resolveStrategyMarketType, type TeamContext } from './betfairTeamNames'

const MARKET_PATTERNS: Record<string, RegExp[]> = {
  'OVER_UNDER_0.5_GOALS': [/mais\/menos\s*(de\s*)?0[,.]5/i],
  'OVER_UNDER_1.5_GOALS': [/mais\/menos\s*(de\s*)?1[,.]5/i],
  'OVER_UNDER_2.5_GOALS': [/mais\/menos\s*(de\s*)?2[,.]5/i],
  'OVER_UNDER_3.5_GOALS': [/mais\/menos\s*(de\s*)?3[,.]5/i],
  MATCH_ODDS: [/resultado\s*(da\s*partida|final)?/i, /match\s*odds/i, /1x2/i],
  BOTH_TEAMS_TO_SCORE: [/ambos\s*os\s*times/i, /ambas\s*marcam/i, /btts/i]
}

export type MarketMatchReason =
  | 'catalog_name'
  | 'catalog_type'
  | 'name_pattern'
  | 'type_field'
  | 'draw_runner'
  | 'single_market'

export type SelectionMatchReason = 'draw_id' | 'draw_name' | 'catalog_runner' | 'first_runner'

export interface MarketMatchResult {
  market: Market
  reason: MarketMatchReason
}

export interface SelectionMatchResult {
  selectionId: string
  selectionName: string
  odds: number
  reason: SelectionMatchReason
}

function normalizeMatchOddsMarket(market: Market): Market {
  return {
    ...market,
    type: 'MATCH_ODDS',
    name: market.name === 'Market' ? 'Resultado da partida' : market.name
  }
}

function pickOdds(
  selection: { backOdds?: number; layOdds?: number },
  side: 'BACK' | 'LAY'
): number | undefined {
  return side === 'BACK'
    ? selection.backOdds ?? selection.layOdds
    : selection.layOdds ?? selection.backOdds
}

export function findMarketForType(
  markets: Market[],
  marketKey: MarketType | string,
  teams?: TeamContext
): MarketMatchResult | null {
  if (markets.length === 0) return null

  const resolvedType = teams ? resolveStrategyMarketType(marketKey, teams) : marketKey

  for (const market of markets) {
    if (market.type === resolvedType || market.type === marketKey) {
      return {
        market: marketKey === 'MATCH_ODDS' ? normalizeMatchOddsMarket(market) : market,
        reason: 'catalog_type'
      }
    }
  }

  for (const market of markets) {
    if (marketMatchesDefinition(market, marketKey, teams)) {
      return {
        market: marketKey === 'MATCH_ODDS' ? normalizeMatchOddsMarket(market) : market,
        reason: 'catalog_name'
      }
    }
  }

  const patterns = MARKET_PATTERNS[marketKey] ?? MARKET_PATTERNS[resolvedType]
  if (patterns) {
    for (const market of markets) {
      const name = market.name.toLowerCase()
      if (patterns.some((pattern) => pattern.test(name))) {
        return {
          market: marketKey === 'MATCH_ODDS' ? normalizeMatchOddsMarket(market) : market,
          reason: 'name_pattern'
        }
      }
    }
  }

  if (marketKey === 'MATCH_ODDS') {
    const byDraw = markets.find((market) =>
      market.selections.some((selection) => selection.id === BETFAIR_MATCH_ODDS_DRAW_SELECTION_ID)
    )
    if (byDraw) {
      return { market: normalizeMatchOddsMarket(byDraw), reason: 'draw_runner' }
    }

    if (markets.length === 1) {
      return { market: normalizeMatchOddsMarket(markets[0]), reason: 'single_market' }
    }
  }

  return null
}

export function describeMarketMatchReason(reason: MarketMatchReason): string {
  switch (reason) {
    case 'catalog_name':
      return 'catálogo (nome exibido Betfair BR)'
    case 'catalog_type':
      return 'catálogo (marketType API)'
    case 'name_pattern':
      return 'regex no nome do mercado'
    case 'type_field':
      return 'campo type === estratégia'
    case 'draw_runner':
      return 'runner Empate (58805) na lista'
    case 'single_market':
      return 'único mercado retornado pelo facet'
  }
}

export function findSelectionForMarket(
  market: Market,
  marketKey: MarketType | string,
  selectionTemplate: string,
  side: 'BACK' | 'LAY',
  teams?: TeamContext
): SelectionMatchResult | null {
  const runner = findRunnerByTemplate(market.selections, selectionTemplate, teams)
  if (runner) {
    const odds = pickOdds(runner, side)
    if (odds !== undefined) {
      const isDraw =
        selectionTemplate === 'Empate' &&
        (runner.id === BETFAIR_MATCH_ODDS_DRAW_SELECTION_ID || /empate|draw/i.test(runner.name))

      return {
        selectionId: isDraw ? BETFAIR_MATCH_ODDS_DRAW_SELECTION_ID : runner.id,
        selectionName: isDraw
          ? BETFAIR_MATCH_ODDS_DRAW_NAME
          : expandTeamTokens(selectionTemplate, teams) || runner.name,
        odds,
        reason: isDraw ? 'draw_id' : 'catalog_runner'
      }
    }
  }

  if (marketKey === 'MATCH_ODDS' && selectionTemplate === 'Empate') {
    const drawById = market.selections.find(
      (selection) => selection.id === BETFAIR_MATCH_ODDS_DRAW_SELECTION_ID
    )
    if (drawById) {
      const odds = pickOdds(drawById, side)
      if (odds !== undefined) {
        return {
          selectionId: BETFAIR_MATCH_ODDS_DRAW_SELECTION_ID,
          selectionName: BETFAIR_MATCH_ODDS_DRAW_NAME,
          odds,
          reason: 'draw_id'
        }
      }
    }
  }

  return null
}

export function describeSelectionMatchReason(reason: SelectionMatchReason): string {
  switch (reason) {
    case 'draw_id':
      return 'selectionId 58805 no bymarket'
    case 'draw_name':
      return 'nome Empate/Draw no bymarket'
    case 'catalog_runner':
      return 'runner do catálogo Betfair BR'
    case 'first_runner':
      return 'primeiro runner da lista'
    default:
      return reason
  }
}
