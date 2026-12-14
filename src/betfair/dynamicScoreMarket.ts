/** Mercados dinâmicos cujo linha Over/Under depende do placar atual. */

export const DYNAMIC_SCORE_MARKET_KEYS = [
  'VAR_OVER_LIMIT',
  'VAR_UNDER_LIMIT',
  'VAR_OVER_A_FRENTE',
  'VAR_UNDER_A_FRENTE',
  'VAR_OVER_LIMIT_HT',
  'VAR_UNDER_LIMIT_HT',
  'VAR_OVER_A_FRENTE_HT',
  'VAR_UNDER_A_FRENTE_HT'
] as const

export type DynamicScoreMarketKey = (typeof DYNAMIC_SCORE_MARKET_KEYS)[number]

export interface DynamicScoreMarketDefinition {
  key: DynamicScoreMarketKey
  /** Rótulo na UI de estratégias */
  displayName: string
  /** Descrição curta (seleção única) */
  selectionLabel: string
  side: 'OVER' | 'UNDER'
  /** 0.5 = limite; 1.5 = a frente (FT e HT) */
  lineOffset: 0.5 | 1.5
  period: 'FT' | 'HT'
}

export interface ResolvedDynamicScoreMarket {
  /** Chave concreta do catálogo Betfair (ex.: OVER_UNDER_2.5_GOALS) */
  marketKey: string
  selection: string
  line: number
  lineLabel: string
  displayName: string
}

const FT_MAX_LINE = 8.5
const HT_MAX_LINE = 3.5

export const DYNAMIC_SCORE_MARKET_DEFINITIONS: DynamicScoreMarketDefinition[] = [
  {
    key: 'VAR_OVER_LIMIT',
    displayName: 'Over limite (dinâmico pelo placar)',
    selectionLabel: 'Mais de (placar + 0,5)',
    side: 'OVER',
    lineOffset: 0.5,
    period: 'FT'
  },
  {
    key: 'VAR_UNDER_LIMIT',
    displayName: 'Under limite (dinâmico pelo placar)',
    selectionLabel: 'Menos de (placar + 0,5)',
    side: 'UNDER',
    lineOffset: 0.5,
    period: 'FT'
  },
  {
    key: 'VAR_OVER_A_FRENTE',
    displayName: 'Over a frente (dinâmico pelo placar)',
    selectionLabel: 'Mais de (placar + 1,5)',
    side: 'OVER',
    lineOffset: 1.5,
    period: 'FT'
  },
  {
    key: 'VAR_UNDER_A_FRENTE',
    displayName: 'Under a frente (dinâmico pelo placar)',
    selectionLabel: 'Menos de (placar + 1,5)',
    side: 'UNDER',
    lineOffset: 1.5,
    period: 'FT'
  },
  {
    key: 'VAR_OVER_LIMIT_HT',
    displayName: 'Over limite HT (dinâmico pelo placar)',
    selectionLabel: 'Mais de (placar + 0,5) no 1º tempo',
    side: 'OVER',
    lineOffset: 0.5,
    period: 'HT'
  },
  {
    key: 'VAR_UNDER_LIMIT_HT',
    displayName: 'Under limite HT (dinâmico pelo placar)',
    selectionLabel: 'Menos de (placar + 0,5) no 1º tempo',
    side: 'UNDER',
    lineOffset: 0.5,
    period: 'HT'
  },
  {
    key: 'VAR_OVER_A_FRENTE_HT',
    displayName: 'Over a frente HT (dinâmico pelo placar)',
    selectionLabel: 'Mais de (placar + 1,5) no 1º tempo',
    side: 'OVER',
    lineOffset: 1.5,
    period: 'HT'
  },
  {
    key: 'VAR_UNDER_A_FRENTE_HT',
    displayName: 'Under a frente HT (dinâmico pelo placar)',
    selectionLabel: 'Menos de (placar + 1,5) no 1º tempo',
    side: 'UNDER',
    lineOffset: 1.5,
    period: 'HT'
  }
]

const BY_KEY = new Map(
  DYNAMIC_SCORE_MARKET_DEFINITIONS.map((definition) => [definition.key, definition])
)

export function isDynamicScoreMarket(marketKey: string): marketKey is DynamicScoreMarketKey {
  return BY_KEY.has(marketKey as DynamicScoreMarketKey)
}

export function getDynamicScoreMarketDefinition(
  marketKey: string
): DynamicScoreMarketDefinition | undefined {
  return BY_KEY.get(marketKey as DynamicScoreMarketKey)
}

function formatLineLabel(line: number): string {
  return String(line).replace('.', ',')
}

function buildConcreteMarketKey(line: number, period: 'FT' | 'HT'): string {
  const lineKey = String(line)
  return period === 'HT'
    ? `OVER_UNDER_${lineKey}_GOALS_1ST_HALF`
    : `OVER_UNDER_${lineKey}_GOALS`
}

function buildSelection(side: 'OVER' | 'UNDER', lineLabel: string): string {
  return side === 'OVER' ? `Mais de ${lineLabel} gols` : `Menos de ${lineLabel} gols`
}

/**
 * Ex.: placar 1x1 (2 gols) → Over limite = Over 2.5; Over a frente = Over 3.5.
 * HT usa a mesma lógica de offset, nos mercados de 1º tempo.
 */
export function resolveDynamicScoreMarket(
  marketKey: string,
  homeScore = 0,
  awayScore = 0
): ResolvedDynamicScoreMarket | null {
  const definition = getDynamicScoreMarketDefinition(marketKey)
  if (!definition) return null

  const totalGoals = Math.max(0, Math.floor(homeScore) + Math.floor(awayScore))
  const line = totalGoals + definition.lineOffset
  const maxLine = definition.period === 'HT' ? HT_MAX_LINE : FT_MAX_LINE

  if (line < 0.5 || line > maxLine) {
    return null
  }

  // Garante linhas .5 (0.5, 1.5, …) — placar inteiro + offset .5/.5
  if (Math.abs(line % 1 - 0.5) > 1e-9) {
    return null
  }

  const lineLabel = formatLineLabel(line)
  const concreteKey = buildConcreteMarketKey(line, definition.period)
  const selection = buildSelection(definition.side, lineLabel)

  return {
    marketKey: concreteKey,
    selection,
    line,
    lineLabel,
    displayName:
      definition.period === 'HT'
        ? `${lineLabel} gols no primeiro tempo · ${selection}`
        : `Mais/Menos de ${lineLabel} Gols · ${selection}`
  }
}
