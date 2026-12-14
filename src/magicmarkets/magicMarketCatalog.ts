import type { BetfairMarketDefinition, BetfairSelectionOption } from '@betfair/betfairMarketCatalog'
import { getMarketUILabel, getSelectionUILabel } from '@betfair/betfairTeamNames'
import { DYNAMIC_SCORE_MARKET_DEFINITIONS } from '@betfair/dynamicScoreMarket'

const RESULT: BetfairSelectionOption[] = [
  { template: '{TEAM_A}', label: 'Casa (h)' },
  { template: 'Empate', label: 'Empate (d)' },
  { template: '{TEAM_B}', label: 'Visitante (a)' }
]

const BTTS: BetfairSelectionOption[] = [
  { template: 'Sim', label: 'Sim' },
  { template: 'Não', label: 'Não' }
]

function overUnder(line: string, unit: string): BetfairSelectionOption[] {
  return [
    { template: `Menos de ${line} ${unit}`, label: `Under ${line}` },
    { template: `Mais de ${line} ${unit}`, label: `Over ${line}` }
  ]
}

function asianSelections(): BetfairSelectionOption[] {
  const lines = ['-2', '-1.5', '-1', '-0.5', '0', '+0.5', '+1', '+1.5', '+2']
  const selections: BetfairSelectionOption[] = []
  for (const line of lines) {
    selections.push({
      template: `{TEAM_A} ${line}`,
      label: `Casa ${line}`
    })
    if (line !== '0') {
      selections.push({
        template: `{TEAM_B} ${line}`,
        label: `Visitante ${line}`
      })
    }
  }
  return selections
}

const CORRECT_SCORE: BetfairSelectionOption[] = [
  '0 - 0',
  '1 - 0',
  '2 - 0',
  '2 - 1',
  '1 - 1',
  '0 - 1',
  '0 - 2',
  '1 - 2',
  '2 - 2',
  '3 - 0',
  '3 - 1',
  '3 - 2',
  '0 - 3',
  '1 - 3',
  '2 - 3',
  '3 - 3'
].map((score) => ({ template: score, label: score }))

export const MAGIC_MARKET_DEFINITIONS: BetfairMarketDefinition[] = [
  ...DYNAMIC_SCORE_MARKET_DEFINITIONS.map((definition) => ({
    key: definition.key,
    displayName: definition.displayName,
    selections: [{ template: definition.selectionLabel, label: definition.selectionLabel }]
  })),
  { key: 'MATCH_ODDS', displayName: 'Resultado 1X2 (90 min)', selections: RESULT },
  { key: 'HALF_TIME_SCORE', displayName: 'Resultado 1X2 (1º tempo)', selections: RESULT },
  { key: 'DRAW_NO_BET', displayName: 'Draw no bet', selections: RESULT.filter((item) => item.template !== 'Empate') },
  {
    key: 'DOUBLE_CHANCE',
    displayName: 'Chance dupla',
    selections: [
      { template: '{TEAM_A}/Empate', label: 'Casa ou empate' },
      { template: '{TEAM_B}/Empate', label: 'Visitante ou empate' },
      { template: '{TEAM_A}/{TEAM_B}', label: 'Casa ou visitante' }
    ]
  },
  { key: 'BOTH_TEAMS_TO_SCORE', displayName: 'Ambos marcam', selections: BTTS },
  ...['0,5', '1,5', '2,5', '3,5', '4,5', '5,5', '6,5', '7,5', '8,5'].map((line) => ({
    key: `OVER_UNDER_${line.replace(',', '.')}_GOALS`,
    displayName: `Gols over/under ${line}`,
    selections: overUnder(line, 'gols')
  })),
  ...['0,5', '1,5', '2,5', '3,5'].map((line) => ({
    key: `OVER_UNDER_${line.replace(',', '.')}_GOALS_1ST_HALF`,
    displayName: `Gols over/under ${line} (1º tempo)`,
    selections: overUnder(line, 'gols')
  })),
  { key: 'ASIAN_HANDICAP', displayName: 'Handicap asiático', selections: asianSelections() },
  { key: 'CORRECT_SCORE', displayName: 'Placar correto', selections: CORRECT_SCORE },
  { key: 'HALF_TIME_CORRECT_SCORE', displayName: 'Placar correto (1º tempo)', selections: CORRECT_SCORE },
  {
    key: 'TOTAL_GOALS_EVEN_ODD',
    displayName: 'Gols ímpar/par',
    selections: [
      { template: 'Ímpar', label: 'Ímpar' },
      { template: 'Par', label: 'Par' }
    ]
  },
  {
    key: 'OVER_UNDER_8.5_CORNERS',
    displayName: 'Escanteios over/under 8,5',
    selections: overUnder('8,5', 'Escanteios')
  },
  {
    key: 'OVER_UNDER_10.5_CORNERS',
    displayName: 'Escanteios over/under 10,5',
    selections: overUnder('10,5', 'Escanteios')
  },
  {
    key: 'TOTAL_CORNERS',
    displayName: 'Escanteios (total)',
    selections: overUnder('10,5', 'Escanteios')
  },
  {
    key: 'OVER_UNDER_2.5_CARDS',
    displayName: 'Cartões over/under 2,5',
    selections: overUnder('2,5', 'Cartões')
  },
  {
    key: 'OVER_UNDER_3.5_CARDS',
    displayName: 'Cartões over/under 3,5',
    selections: overUnder('3,5', 'Cartões')
  },
  {
    key: 'MATCH_ODDS_AND_BOTH_TEAMS_TO_SCORE',
    displayName: '1X2 e ambos marcam',
    selections: RESULT
  },
  {
    key: 'MATCH_ODDS_AND_OVER_UNDER_2.5_GOALS',
    displayName: '1X2 e over 2,5',
    selections: RESULT
  },
  {
    key: 'MATCH_ODDS_AND_OVER_UNDER_3.5_GOALS',
    displayName: '1X2 e over 3,5',
    selections: RESULT
  }
]

const BY_KEY = new Map(MAGIC_MARKET_DEFINITIONS.map((definition) => [definition.key, definition]))

export function findMagicMarketDefinition(marketKey: string): BetfairMarketDefinition | undefined {
  return BY_KEY.get(marketKey)
}

export function listMagicMarketOptionsForUi(): Array<{ value: string; label: string }> {
  const dynamicKeys = new Set(DYNAMIC_SCORE_MARKET_DEFINITIONS.map((item) => item.key))
  const dynamic = MAGIC_MARKET_DEFINITIONS.filter((item) => dynamicKeys.has(item.key as never)).map(
    (item) => ({
      value: item.key,
      label: item.displayName
    })
  )
  const rest = MAGIC_MARKET_DEFINITIONS.filter((item) => !dynamicKeys.has(item.key as never))
    .map((item) => ({
      value: item.key,
      label: getMarketUILabel(item.key, item.displayName)
    }))
    .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'))
  return [...dynamic, ...rest]
}

export function listMagicSelectionOptionsForUi(
  marketKey: string
): Array<{ value: string; label: string }> {
  const definition = findMagicMarketDefinition(marketKey)
  if (!definition) return []
  return definition.selections.map((selection) => ({
    value: selection.template,
    label: selection.label
  }))
}

export function describeMagicStrategyMarket(market: string, selection: string): string {
  const definition = findMagicMarketDefinition(market)
  const marketLabel = definition
    ? getMarketUILabel(market, definition.displayName)
    : market
  if (market.startsWith('VAR_')) return marketLabel
  const option = definition?.selections.find((item) => item.template === selection)
  const selectionLabel = option?.label ?? getSelectionUILabel(selection)
  return `${marketLabel} · ${selectionLabel}`
}
