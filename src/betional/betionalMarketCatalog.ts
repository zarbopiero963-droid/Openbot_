import type { BetfairMarketDefinition, BetfairSelectionOption } from '@betfair/betfairMarketCatalog'
import { getMarketUILabel, getSelectionUILabel } from '@betfair/betfairTeamNames'
import { DYNAMIC_SCORE_MARKET_DEFINITIONS } from '@betfair/dynamicScoreMarket'

const MATCH_RESULT_SELECTIONS: BetfairSelectionOption[] = [
  { template: '{TEAM_A}', label: 'Time da casa' },
  { template: '{TEAM_B}', label: 'Time visitante' },
  { template: 'Empate', label: 'Empate' }
]

const BTTS_SELECTIONS: BetfairSelectionOption[] = [
  { template: 'Sim', label: 'Sim' },
  { template: 'Não', label: 'Não' }
]

function overUnderSelections(line: string): BetfairSelectionOption[] {
  return [
    { template: `Menos de ${line} gols`, label: `Menos de ${line} gols` },
    { template: `Mais de ${line} gols`, label: `Mais de ${line} gols` }
  ]
}

const CORRECT_SCORE_SELECTIONS: BetfairSelectionOption[] = [
  '0 - 0',
  '0 - 1',
  '0 - 2',
  '0 - 3',
  '1 - 0',
  '1 - 1',
  '1 - 2',
  '1 - 3',
  '2 - 0',
  '2 - 1',
  '2 - 2',
  '2 - 3',
  '3 - 0',
  '3 - 1',
  '3 - 2',
  '3 - 3',
  'Qualquer outra vitória em casa',
  'Qualquer Outra Vitória de Visitante',
  'Any Other Draw'
].map((score) => ({ template: score, label: score }))

function halfTimeFullTimeSelections(): BetfairSelectionOption[] {
  const outcomes = ['{TEAM_A}', 'Empate', '{TEAM_B}'] as const
  const labels = ['Time da casa', 'Empate', 'Time visitante'] as const
  const selections: BetfairSelectionOption[] = []
  for (let ht = 0; ht < outcomes.length; ht += 1) {
    for (let ft = 0; ft < outcomes.length; ft += 1) {
      selections.push({
        template: `${outcomes[ht]}/${outcomes[ft]}`,
        label: `${labels[ht]} / ${labels[ft]}`
      })
    }
  }
  return selections
}

function formatHandicapLine(line: number): string {
  if (line === 0) return '0'
  const text = Number.isInteger(line) ? String(line) : String(line)
  return line > 0 ? `+${text}` : text
}

function handicapSelections(): BetfairSelectionOption[] {
  const lines: number[] = []
  for (let line = -3.5; line <= 3.5 + 1e-9; line += 0.25) {
    lines.push(Number(line.toFixed(2)))
  }
  const selections: BetfairSelectionOption[] = []
  for (const line of lines) {
    const signed = formatHandicapLine(line)
    selections.push({ template: `{TEAM_A} ${signed}`, label: `Time da casa ${signed}` })
    selections.push({ template: `{TEAM_B} ${signed}`, label: `Time visitante ${signed}` })
  }
  return selections
}

const BETIONAL_DYNAMIC_SCORE_DEFINITIONS: BetfairMarketDefinition[] = DYNAMIC_SCORE_MARKET_DEFINITIONS.filter(
  (definition) => definition.period === 'FT'
).map((definition) => ({
  key: definition.key,
  displayName: definition.displayName,
  selections: [{ template: definition.key, label: definition.selectionLabel }]
}))

export const BETIONAL_MARKET_DEFINITIONS: BetfairMarketDefinition[] = [
  ...BETIONAL_DYNAMIC_SCORE_DEFINITIONS,
  { key: 'MATCH_ODDS', displayName: 'Resultado da partida', selections: MATCH_RESULT_SELECTIONS },
  { key: 'CORRECT_SCORE', displayName: 'Placar correto', selections: CORRECT_SCORE_SELECTIONS },
  ...['0,5', '1,5', '2,5', '3,5', '4,5', '5,5', '6,5', '7,5', '8,5'].map((line) => ({
    key: `OVER_UNDER_${line.replace(',', '.')}_GOALS`,
    displayName: `Mais/Menos de ${line} Gols`,
    selections: overUnderSelections(line)
  })),
  { key: 'ASIAN_HANDICAP', displayName: 'Handicap Asiático', selections: handicapSelections() },
  { key: 'BOTH_TEAMS_TO_SCORE', displayName: 'Ambos os times marcam?', selections: BTTS_SELECTIONS },
  { key: 'HALF_TIME_FULL_TIME', displayName: 'Intervalo/fim de jogo', selections: halfTimeFullTimeSelections() }
]

const BY_KEY = new Map(BETIONAL_MARKET_DEFINITIONS.map((definition) => [definition.key, definition]))

export function findBetionalMarketDefinition(marketKey: string): BetfairMarketDefinition | undefined {
  return BY_KEY.get(marketKey)
}

export function listBetionalMarketOptionsForUi(): Array<{ value: string; label: string }> {
  const dynamicKeys = new Set(BETIONAL_DYNAMIC_SCORE_DEFINITIONS.map((item) => item.key))
  const dynamic = BETIONAL_DYNAMIC_SCORE_DEFINITIONS.map((item) => ({
    value: item.key,
    label: item.displayName
  }))
  const rest = BETIONAL_MARKET_DEFINITIONS.filter((item) => !dynamicKeys.has(item.key))
    .map((item) => ({
      value: item.key,
      label: getMarketUILabel(item.key, item.displayName)
    }))
    .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'))
  return [...dynamic, ...rest]
}

export function listBetionalSelectionOptionsForUi(
  marketKey: string
): Array<{ value: string; label: string }> {
  return (findBetionalMarketDefinition(marketKey)?.selections ?? []).map((selection) => ({
    value: selection.template,
    label: selection.label
  }))
}

export function describeBetionalStrategyMarket(market: string, selection: string): string {
  const definition = findBetionalMarketDefinition(market)
  const marketLabel = definition ? getMarketUILabel(market, definition.displayName) : market
  if (market.startsWith('VAR_')) return marketLabel
  const option = definition?.selections.find((item) => item.template === selection)
  return `${marketLabel} · ${option?.label ?? getSelectionUILabel(selection)}`
}

export const BETIONAL_MIN_STAKE_USD = 1
export const BETIONAL_COMMISSION = 0.0525
