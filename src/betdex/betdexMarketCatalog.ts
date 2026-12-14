import type { BetfairMarketDefinition, BetfairSelectionOption } from '@betfair/betfairMarketCatalog'
import { getMarketUILabel, getSelectionUILabel } from '@betfair/betfairTeamNames'
import { DYNAMIC_SCORE_MARKET_DEFINITIONS } from '@betfair/dynamicScoreMarket'

/**
 * Mercados de futebol da BetDEX (learn.betdex.com → Available markets), com as mesmas
 * chaves e seleções da Betfair sempre que o mercado existe nas duas casas.
 */

const RESULT: BetfairSelectionOption[] = [
  { template: '{TEAM_A}', label: 'Time da casa' },
  { template: 'Empate', label: 'Empate' },
  { template: '{TEAM_B}', label: 'Time visitante' }
]

const BTTS: BetfairSelectionOption[] = [
  { template: 'Sim', label: 'Sim' },
  { template: 'Não', label: 'Não' }
]

function overUnder(line: string): BetfairSelectionOption[] {
  return [
    { template: `Menos de ${line} gols`, label: `Menos de ${line} gols` },
    { template: `Mais de ${line} gols`, label: `Mais de ${line} gols` }
  ]
}

function formatHandicap(line: number): string {
  if (line === 0) return '0'
  return line > 0 ? `+${line}` : String(line)
}

/** Linhas inteiras, meias e de quarto (a BetDEX liquida quarto como meio ganho/meia perda). */
function handicapSelections(): BetfairSelectionOption[] {
  const selections: BetfairSelectionOption[] = []
  for (let quarter = -10; quarter <= 10; quarter++) {
    const line = formatHandicap(quarter / 4)
    selections.push({ template: `{TEAM_A} ${line}`, label: `Casa ${line}` })
    selections.push({ template: `{TEAM_B} ${line}`, label: `Visitante ${line}` })
  }
  return selections
}

const CORRECT_SCORE: BetfairSelectionOption[] = [
  '0 - 0', '1 - 0', '2 - 0', '2 - 1', '3 - 0', '3 - 1', '3 - 2',
  '1 - 1', '2 - 2', '3 - 3',
  '0 - 1', '0 - 2', '1 - 2', '0 - 3', '1 - 3', '2 - 3'
].map((score) => ({ template: score, label: score }))

function teamTotals(teamToken: '{TEAM_A}' | '{TEAM_B}'): BetfairMarketDefinition[] {
  const teamLabel = teamToken === '{TEAM_A}' ? 'Time da casa' : 'Time visitante'
  return ['0,5', '1,5', '2,5'].map((line) => ({
    key: `OVER_UNDER_${teamToken}_${line.replace(',', '.')}_GOALS`,
    displayName: `${teamLabel} Mais/Menos de ${line} Gols`,
    selections: overUnder(line)
  }))
}

export const BETDEX_MARKET_DEFINITIONS: BetfairMarketDefinition[] = [
  ...DYNAMIC_SCORE_MARKET_DEFINITIONS.map((definition) => ({
    key: definition.key,
    displayName: definition.displayName,
    selections: [{ template: definition.key, label: definition.selectionLabel }]
  })),
  { key: 'MATCH_ODDS', displayName: 'Resultado da partida', selections: RESULT },
  { key: 'HALF_TIME_SCORE', displayName: 'Resultado do 1º tempo', selections: RESULT },
  { key: 'BOTH_TEAMS_TO_SCORE', displayName: 'Ambos os times marcam?', selections: BTTS },
  ...['0,5', '1,5', '2,5', '3,5', '4,5', '5,5', '6,5', '7,5', '8,5'].map((line) => ({
    key: `OVER_UNDER_${line.replace(',', '.')}_GOALS`,
    displayName: `Mais/Menos de ${line} Gols`,
    selections: overUnder(line)
  })),
  ...['0,5', '1,5', '2,5', '3,5'].map((line) => ({
    key: `OVER_UNDER_${line.replace(',', '.')}_GOALS_1ST_HALF`,
    displayName: `${line} gols no primeiro tempo`,
    selections: overUnder(line)
  })),
  ...teamTotals('{TEAM_A}'),
  ...teamTotals('{TEAM_B}'),
  { key: 'ASIAN_HANDICAP', displayName: 'Handicap asiático', selections: handicapSelections() },
  {
    key: 'ASIAN_HANDICAP_1ST_HALF',
    displayName: 'Handicap asiático (1º tempo)',
    selections: handicapSelections()
  },
  { key: 'CORRECT_SCORE', displayName: 'Placar correto', selections: CORRECT_SCORE }
]

const BY_KEY = new Map(BETDEX_MARKET_DEFINITIONS.map((definition) => [definition.key, definition]))

export function findBetdexMarketDefinition(marketKey: string): BetfairMarketDefinition | undefined {
  return BY_KEY.get(marketKey)
}

export function listBetdexMarketOptionsForUi(): Array<{ value: string; label: string }> {
  const dynamicKeys = new Set<string>(DYNAMIC_SCORE_MARKET_DEFINITIONS.map((item) => item.key))
  const dynamic = BETDEX_MARKET_DEFINITIONS.filter((item) => dynamicKeys.has(item.key)).map((item) => ({
    value: item.key,
    label: item.displayName
  }))
  const rest = BETDEX_MARKET_DEFINITIONS.filter((item) => !dynamicKeys.has(item.key))
    .map((item) => ({ value: item.key, label: getMarketUILabel(item.key, item.displayName) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'))
  return [...dynamic, ...rest]
}

export function listBetdexSelectionOptionsForUi(marketKey: string): Array<{ value: string; label: string }> {
  return (findBetdexMarketDefinition(marketKey)?.selections ?? []).map((selection) => ({
    value: selection.template,
    label: selection.label
  }))
}

export function describeBetdexStrategyMarket(market: string, selection: string): string {
  const definition = findBetdexMarketDefinition(market)
  const marketLabel = definition ? getMarketUILabel(market, definition.displayName) : market
  if (market.startsWith('VAR_')) return marketLabel
  const option = definition?.selections.find((item) => item.template === selection)
  return `${marketLabel} · ${option?.label ?? getSelectionUILabel(selection)}`
}
