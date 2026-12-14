import type { Strategy } from '@bolt-types/index'
import {
  buildDynamicMarketLabel,
  expandTeamTokens,
  getMarketUILabel,
  getSelectionUILabel,
  marketNameMatchesTemplate,
  resolveStrategyMarketType,
  runnerNameMatchesTemplate,
  teamNamesMatch,
  type MarketResolveContext,
  type TeamContext
} from './betfairTeamNames'
import { BETFAIR_MATCH_ODDS_DRAW_SELECTION_ID } from './betfairConstants'
import {
  DYNAMIC_SCORE_MARKET_DEFINITIONS,
  getDynamicScoreMarketDefinition,
  isDynamicScoreMarket
} from './dynamicScoreMarket'

export type { MarketResolveContext, TeamContext }
export { getMarketUILabel, getSelectionUILabel }

export interface BetfairSelectionOption {
  /** Valor salvo na estratégia — pode conter {TEAM_A}/{TEAM_B} */
  template: string
  /** Rótulo exibido na UI */
  label: string
}

export interface BetfairMarketDefinition {
  /** Chave salva em strategy.market */
  key: string
  displayName: string
  selections: BetfairSelectionOption[]
}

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

function overUnderCornerSelections(line: string): BetfairSelectionOption[] {
  return [
    { template: `Menos de ${line} Escanteios`, label: `Menos de ${line} Escanteios` },
    { template: `Mais de ${line} Escanteios`, label: `Mais de ${line} Escanteios` }
  ]
}

function overUnderCardSelections(line: string): BetfairSelectionOption[] {
  return [
    { template: `Menos de ${line} Cartões`, label: `Menos de ${line} Cartões` },
    { template: `Mais de ${line} Cartões`, label: `Mais de ${line} Cartões` }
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
      const template = `${outcomes[ht]}/${outcomes[ft]}`
      const label = `${labels[ht]} / ${labels[ft]}`
      selections.push({ template, label })
    }
  }

  return selections
}

function teamGoalPlusSelection(teamToken: '{TEAM_A}' | '{TEAM_B}', plus: number): BetfairSelectionOption[] {
  const label = teamToken === '{TEAM_A}' ? 'Time da casa' : 'Time visitante'
  return [{ template: `${teamToken} +${plus}`, label: `${label} +${plus}` }]
}

function teamWinToNilSelection(teamToken: '{TEAM_A}' | '{TEAM_B}'): BetfairSelectionOption[] {
  const label = teamToken === '{TEAM_A}' ? 'Time da casa' : 'Time visitante'
  return [{ template: `${teamToken} Vence Sem Sofrer Gols`, label: `${label} vence sem sofrer gols` }]
}

function buildTeamOverUnderMarkets(
  teamToken: '{TEAM_A}' | '{TEAM_B}',
  lines: string[]
): BetfairMarketDefinition[] {
  const teamLabel = teamToken === '{TEAM_A}' ? 'Time da casa' : 'Time visitante'

  return lines.map((line) => ({
    key: `OVER_UNDER_${teamToken}_${line.replace(',', '.')}_GOALS`,
    displayName: `${teamLabel} Mais/Menos de ${line} Gols`,
    selections: overUnderSelections(line)
  }))
}

function buildTeamGoalPlusMarkets(teamToken: '{TEAM_A}' | '{TEAM_B}'): BetfairMarketDefinition[] {
  const teamLabel = teamToken === '{TEAM_A}' ? 'Time da casa' : 'Time visitante'

  return [1, 2, 3].map((plus) => ({
    key: `TEAM_GOALS_${teamToken}_PLUS_${plus}`,
    displayName: `${teamLabel} +${plus}`,
    selections: teamGoalPlusSelection(teamToken, plus)
  }))
}

const DYNAMIC_SCORE_UI_DEFINITIONS: BetfairMarketDefinition[] =
  DYNAMIC_SCORE_MARKET_DEFINITIONS.map((definition) => ({
    key: definition.key,
    displayName: definition.displayName,
    selections: [{ template: definition.key, label: definition.selectionLabel }]
  }))

export const BETFAIR_MARKET_DEFINITIONS: BetfairMarketDefinition[] = [
  ...DYNAMIC_SCORE_UI_DEFINITIONS,
  {
    key: 'MATCH_ODDS',
    displayName: 'Resultado da partida',
    selections: MATCH_RESULT_SELECTIONS
  },
  {
    key: 'CORRECT_SCORE',
    displayName: 'Placar correto',
    selections: CORRECT_SCORE_SELECTIONS
  },
  ...['0,5', '1,5', '2,5', '3,5', '4,5', '5,5', '6,5', '7,5', '8,5'].map((line) => ({
    key: `OVER_UNDER_${line.replace(',', '.')}_GOALS`,
    displayName: `Mais/Menos de ${line} Gols`,
    selections: overUnderSelections(line)
  })),
  {
    key: 'ASIAN_HANDICAP',
    displayName: 'Handicap Asiático',
    selections: MATCH_RESULT_SELECTIONS
  },
  {
    key: 'GOAL_LINES',
    displayName: 'Linhas de gol',
    selections: overUnderSelections('2,5')
  },
  {
    key: 'BOTH_TEAMS_TO_SCORE',
    displayName: 'Ambos os times marcam?',
    selections: BTTS_SELECTIONS
  },
  {
    key: 'HALF_TIME_SCORE',
    displayName: 'Intervalo',
    selections: MATCH_RESULT_SELECTIONS
  },
  ...['0,5', '1,5', '2,5', '3,5'].map((line) => ({
    key: `OVER_UNDER_${line.replace(',', '.')}_GOALS_1ST_HALF`,
    displayName: `${line} gols no primeiro tempo`,
    selections: overUnderSelections(line)
  })),
  {
    key: 'CARDS_SENDING_OFF',
    displayName: 'Cartões expulsando?',
    selections: BTTS_SELECTIONS
  },
  {
    key: 'DOUBLE_CHANCE',
    displayName: 'Chance Dupla',
    selections: [
      { template: '{TEAM_A}/Empate', label: 'Time da casa ou Empate' },
      { template: '{TEAM_B}/Empate', label: 'Time visitante ou Empate' },
      { template: '{TEAM_A}/{TEAM_B}', label: 'Time da casa ou visitante' }
    ]
  },
  {
    key: 'DRAW_NO_BET',
    displayName: 'Empate sem aposta',
    selections: [
      { template: '{TEAM_A}', label: 'Time da casa' },
      { template: '{TEAM_B}', label: 'Time visitante' }
    ]
  },
  {
    key: 'SPECIALS',
    displayName: 'Especiais',
    selections: [{ template: 'Sim', label: 'Sim' }]
  },
  {
    key: 'HALF_TIME_FULL_TIME',
    displayName: 'Intervalo/fim de jogo',
    selections: halfTimeFullTimeSelections()
  },
  {
    key: 'FIRST_GOALSCORER',
    displayName: 'Primeiro marcador do gol',
    selections: [{ template: 'Sem gol', label: 'Sem gol' }]
  },
  {
    key: 'PLAYER_HATTRICK',
    displayName: 'Jogador a Marcar um Hat-Trick?',
    selections: BTTS_SELECTIONS
  },
  {
    key: 'PLAYER_TO_SCORE_2_OR_MORE',
    displayName: 'Jogador marca 2 gols ou mais',
    selections: BTTS_SELECTIONS
  },
  {
    key: 'PLAYER_TO_BE_BOOKED',
    displayName: 'Jogador recebe um cartão',
    selections: BTTS_SELECTIONS
  },
  {
    key: 'PLAYER_SHOTS_ON_TARGET_1_OR_MORE',
    displayName: '1 ou mais chutes no gol do jogador',
    selections: BTTS_SELECTIONS
  },
  {
    key: 'PLAYER_SHOTS_ON_TARGET_2_OR_MORE',
    displayName: '2 ou mais chutes no gol do jogador',
    selections: BTTS_SELECTIONS
  },
  ...buildTeamGoalPlusMarkets('{TEAM_A}'),
  ...buildTeamOverUnderMarkets('{TEAM_A}', ['0,5', '1,5', '2,5']),
  {
    key: '{TEAM_A}_WIN_TO_NIL',
    displayName: 'Time da casa vence sem sofrer gols',
    selections: teamWinToNilSelection('{TEAM_A}')
  },
  {
    key: 'OVER_UNDER_10.5_CORNERS',
    displayName: 'Mais/Menos de 10,5 Escanteios',
    selections: overUnderCornerSelections('10,5')
  },
  {
    key: 'OVER_UNDER_8.5_CORNERS',
    displayName: 'Mais/Menos de 8,5 Escanteios',
    selections: overUnderCornerSelections('8,5')
  },
  {
    key: 'OVER_UNDER_2.5_CARDS',
    displayName: 'Mais/Menos de 2,5 Cartões',
    selections: overUnderCardSelections('2,5')
  },
  {
    key: 'OVER_UNDER_3.5_CARDS',
    displayName: 'Mais/Menos de 3,5 Cartões',
    selections: overUnderCardSelections('3,5')
  },
  ...buildTeamGoalPlusMarkets('{TEAM_B}'),
  ...buildTeamOverUnderMarkets('{TEAM_B}', ['0,5', '1,5', '2,5']),
  {
    key: '{TEAM_B}_WIN_TO_NIL',
    displayName: 'Time visitante vence sem sofrer gols',
    selections: teamWinToNilSelection('{TEAM_B}')
  },
  {
    key: 'TOTAL_CORNERS',
    displayName: 'Número de Escanteios',
    selections: overUnderCornerSelections('10,5')
  },
  {
    key: 'HALF_TIME_CORRECT_SCORE',
    displayName: 'Placar no intervalo',
    selections: CORRECT_SCORE_SELECTIONS
  },
  {
    key: 'TOTAL_CARDS_POINTS',
    displayName: 'Pontos de Cartões',
    selections: overUnderCardSelections('2,5')
  },
  {
    key: 'PENALTY_AWARDED',
    displayName: 'Pênalti tomado?',
    selections: BTTS_SELECTIONS
  },
  {
    key: 'MATCH_ODDS_AND_BOTH_TEAMS_TO_SCORE',
    displayName: 'Resultado da partida e ambos os times marcam',
    selections: MATCH_RESULT_SELECTIONS
  },
  {
    key: 'MATCH_ODDS_AND_OVER_UNDER_2.5_GOALS',
    displayName: 'Resultado da Partida e Mais/Menos de 2,5 Gols',
    selections: MATCH_RESULT_SELECTIONS
  },
  {
    key: 'MATCH_ODDS_AND_OVER_UNDER_3.5_GOALS',
    displayName: 'Resultado da Partida e Mais/Menos de 3,5 Gols',
    selections: MATCH_RESULT_SELECTIONS
  },
  {
    key: 'CORRECT_SCORE_2_HOME',
    displayName: 'Resultado exato 2 Visitado',
    selections: CORRECT_SCORE_SELECTIONS
  },
  {
    key: 'CORRECT_SCORE_2_AWAY',
    displayName: 'Resultado exato 2 Visitante',
    selections: CORRECT_SCORE_SELECTIONS
  },
  {
    key: 'TOTAL_GOALS_EVEN_ODD',
    displayName: 'Total de gols par/Ímpar',
    selections: [
      { template: 'Par', label: 'Par' },
      { template: 'Ímpar', label: 'Ímpar' }
    ]
  }
]

export const BETFAIR_MARKET_TYPE_LABELS: Record<string, string> = Object.fromEntries(
  BETFAIR_MARKET_DEFINITIONS.map((definition) => [definition.key, definition.displayName])
)

const LEGACY_MARKET_MAP: Record<string, { market: string; selection: string }> = {
  MATCH_ODDS: { market: 'MATCH_ODDS', selection: 'Empate' },
  BOTH_TEAMS_SCORE: { market: 'BOTH_TEAMS_TO_SCORE', selection: 'Sim' },
  OVER_0_5: { market: 'OVER_UNDER_0.5_GOALS', selection: 'Mais de 0,5 gols' },
  OVER_1_5: { market: 'OVER_UNDER_1.5_GOALS', selection: 'Mais de 1,5 gols' },
  OVER_2_5: { market: 'OVER_UNDER_2.5_GOALS', selection: 'Mais de 2,5 gols' },
  OVER_3_5: { market: 'OVER_UNDER_3.5_GOALS', selection: 'Mais de 3,5 gols' }
}

export function resolveMarketDisplayName(
  marketKey: string,
  teams?: TeamContext,
  apiMarketName?: string
): string {
  const catalogName = getBetfairDisplayName(marketKey, teams)
  if (catalogName && catalogName !== marketKey) {
    return catalogName
  }

  if (!apiMarketName) return catalogName

  const stripped = apiMarketName
    .split(/\s[—–-]\s/)
    .pop()
    ?.trim()

  return stripped && stripped.length > 0 ? stripped : apiMarketName
}

export function findMarketDefinition(marketKey: string): BetfairMarketDefinition | undefined {
  return BETFAIR_MARKET_DEFINITIONS.find((definition) => definition.key === marketKey)
}

export function listMarketOptionsForUi(): Array<{ value: string; label: string }> {
  const dynamicKeys = new Set(DYNAMIC_SCORE_MARKET_DEFINITIONS.map((d) => d.key))
  const dynamic = DYNAMIC_SCORE_UI_DEFINITIONS.map((definition) => ({
    value: definition.key,
    label: definition.displayName
  }))
  const rest = BETFAIR_MARKET_DEFINITIONS.filter((definition) => !dynamicKeys.has(definition.key as never))
    .map((definition) => ({
      value: definition.key,
      label: getMarketUILabel(definition.key, definition.displayName)
    }))
    .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'))

  return [...dynamic, ...rest]
}

export function listSelectionOptionsForUi(
  marketKey: string
): Array<{ value: string; label: string }> {
  const definition = findMarketDefinition(marketKey)
  if (!definition) return []

  return definition.selections.map((selection) => ({
    value: selection.template,
    label: selection.label
  }))
}

export function normalizeStrategyMarketSelection(strategy: Strategy): Strategy {
  const legacy = LEGACY_MARKET_MAP[strategy.market]
  const market = legacy?.market ?? strategy.market
  const definition = findMarketDefinition(market)
  const dynamic = getDynamicScoreMarketDefinition(market)
  const selection =
    dynamic?.key ??
    strategy.selection ??
    legacy?.selection ??
    definition?.selections[0]?.template ??
    'Empate'

  return { ...strategy, market, selection }
}

export function getBetfairDisplayName(marketKey: string, teams?: TeamContext): string {
  if (isDynamicScoreMarket(marketKey)) {
    return getDynamicScoreMarketDefinition(marketKey)?.displayName ?? marketKey
  }

  const resolvedType = teams ? resolveStrategyMarketType(marketKey, teams) : marketKey
  const dynamic = buildDynamicMarketLabel(resolvedType, teams)
  if (dynamic) return dynamic

  const definition = findMarketDefinition(marketKey)
  if (definition) {
    return expandTeamTokens(definition.displayName, teams)
  }

  return marketKey
}

export function marketMatchesDefinition(
  market: { name: string; type: string },
  marketKey: string,
  teams?: TeamContext
): boolean {
  const resolvedType = teams ? resolveStrategyMarketType(marketKey, teams) : marketKey

  if (market.type === resolvedType || market.type === marketKey) return true

  const definition = findMarketDefinition(marketKey)
  if (definition) {
    const expectedName = getBetfairDisplayName(marketKey, teams)
    if (namesMatchDisplay(market.name, expectedName)) return true

    if (marketNameMatchesTemplate(market.name, definition.displayName, teams)) {
      return true
    }
  }

  const dynamicLabel = buildDynamicMarketLabel(market.type, teams)
  if (dynamicLabel && definition && namesMatchDisplay(market.name, dynamicLabel)) {
    return true
  }

  return false
}

function namesMatchDisplay(left: string, right: string): boolean {
  return left.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim() ===
    right.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
}

export function findRunnerByTemplate(
  selections: Array<{ id: string; name: string; backOdds?: number; layOdds?: number }>,
  selectionTemplate: string,
  teams?: TeamContext
): { id: string; name: string; backOdds?: number; layOdds?: number } | null {
  const candidates = [
    selectionTemplate,
    expandTeamTokens(selectionTemplate, teams),
    selectionTemplate.replace(/\s*\/\s*/g, '/'),
    expandTeamTokens(selectionTemplate, teams).replace(/\s*\/\s*/g, '/')
  ]

  for (const candidate of candidates) {
    const match = selections.find((selection) =>
      runnerNameMatchesTemplate(selection.name, candidate, teams)
    )
    if (match) return match
  }

  if (teams && (selectionTemplate === '{TEAM_A}' || selectionTemplate === '{TEAM_B}')) {
    const targetTeam =
      selectionTemplate === '{TEAM_A}' ? teams.homeTeam : teams.awayTeam
    const fuzzy = selections.find((selection) => teamNamesMatch(selection.name, targetTeam))
    if (fuzzy) return fuzzy
  }

  const normalizedTemplate = selectionTemplate.replace(/\s*\/\s*/g, ' / ').trim()
  const fuzzyName = selections.find((selection) =>
    namesMatchDisplay(selection.name, expandTeamTokens(normalizedTemplate, teams))
  )
  if (fuzzyName) return fuzzyName

  // MATCH_ODDS: Time A/B por posição (casa / visitante / empate), mesmo sem contexto de times
  if (selectionTemplate === '{TEAM_A}' || selectionTemplate === '{TEAM_B}') {
    return findTeamRunnerByPosition(selections, selectionTemplate)
  }

  return null
}

function findTeamRunnerByPosition(
  selections: Array<{ id: string; name: string; backOdds?: number; layOdds?: number }>,
  teamToken: '{TEAM_A}' | '{TEAM_B}'
): { id: string; name: string; backOdds?: number; layOdds?: number } | null {
  const teamRunners = selections.filter(
    (selection) =>
      selection.id !== BETFAIR_MATCH_ODDS_DRAW_SELECTION_ID &&
      !/empate|draw|the draw/i.test(selection.name)
  )

  if (teamToken === '{TEAM_A}') return teamRunners[0] ?? null
  if (teamToken === '{TEAM_B}') return teamRunners[1] ?? null
  return null
}

export function findStrategyMarketDefinition(strategyMarket: string): BetfairMarketDefinition | undefined {
  return findMarketDefinition(strategyMarket)
}

export const STRATEGY_MARKET_DEFINITIONS = BETFAIR_MARKET_DEFINITIONS

export function marketMatchesStrategyDefinition(
  market: { name: string; type: string },
  definition: BetfairMarketDefinition,
  teams?: TeamContext
): boolean {
  return marketMatchesDefinition(market, definition.key, teams)
}

export function findRunnerByDefinition(
  selections: Array<{ id: string; name: string; backOdds?: number; layOdds?: number }>,
  definition: BetfairMarketDefinition,
  side: 'BACK' | 'LAY',
  teams?: TeamContext,
  selectionTemplate?: string
): { id: string; name: string; backOdds?: number; layOdds?: number } | null {
  if (selectionTemplate) {
    return findRunnerByTemplate(selections, selectionTemplate, teams)
  }

  const templates =
    side === 'BACK'
      ? definition.selections.map((selection) => selection.template)
      : definition.selections.map((selection) => selection.template)

  for (const template of templates) {
    const match = findRunnerByTemplate(selections, template, teams)
    if (match) return match
  }

  return null
}
