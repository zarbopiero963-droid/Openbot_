import type { ConditionOperator } from '@bolt-types/index'

export interface StrategyFieldGroup {
  id: string
  label: string
  description: string
}

export interface StrategyFieldDefinition {
  key: string
  label: string
  groupId: string
  hint?: string
  unit?: string
  defaultOperator: ConditionOperator
  defaultValue?: number
}

export const STRATEGY_FIELD_GROUPS: StrategyFieldGroup[] = [
  {
    id: 'match',
    label: 'Jogo e placar',
    description: 'Minuto, status e gols do confronto'
  },
  {
    id: 'possession',
    label: 'Posse e volume',
    description: 'Posse de bola, ataques e ataques perigosos'
  },
  {
    id: 'shots',
    label: 'Finalizações',
    description: 'Chutes totais, no alvo e fora do gol'
  },
  {
    id: 'setpieces',
    label: 'Escanteios e cruzamentos',
    description: 'Escanteios, cruzamentos e laterais'
  },
  {
    id: 'discipline',
    label: 'Cartões e faltas',
    description: 'Cartões amarelos, vermelhos e faltas'
  },
  {
    id: 'xg',
    label: 'xG e qualidade',
    description: 'Gols esperados e métricas de qualidade'
  },
  {
    id: 'pressure',
    label: 'Pressão Futodds',
    description: 'Índices PI, CG, H2H e APPM'
  },
  {
    id: 'period',
    label: 'Últimos minutos',
    description: 'Stats agregadas nos últimos 5, 10, 15 e 20 min'
  },
  {
    id: 'events',
    label: 'Últimos eventos',
    description: 'Minutos desde gol ou escanteio'
  },
  {
    id: 'compare',
    label: 'Comparativos',
    description: 'Diferença casa − visitante e totais do jogo'
  },
  {
    id: 'betfair',
    label: 'Betfair',
    description: 'Odd da seleção configurada'
  }
]

export const STRATEGY_FIELD_DEFINITIONS: StrategyFieldDefinition[] = [
  { key: 'minute', label: 'Minuto do jogo', groupId: 'match', unit: 'min', defaultOperator: '>=', defaultValue: 0 },
  { key: 'homeScore', label: 'Gols — time da casa', groupId: 'match', defaultOperator: '=', defaultValue: 0 },
  { key: 'awayScore', label: 'Gols — visitante', groupId: 'match', defaultOperator: '=', defaultValue: 0 },
  { key: 'totalGoals', label: 'Total de gols', groupId: 'match', defaultOperator: '>=', defaultValue: 0 },
  { key: 'goalDiff', label: 'Diferença de gols (casa − visitante)', groupId: 'match', defaultOperator: '>=', defaultValue: 0 },

  { key: 'possessionHome', label: 'Posse — casa', groupId: 'possession', unit: '%', defaultOperator: '>=', defaultValue: 50 },
  { key: 'possessionAway', label: 'Posse — visitante', groupId: 'possession', unit: '%', defaultOperator: '>=', defaultValue: 50 },
  { key: 'attacksHome', label: 'Ataques — casa', groupId: 'possession', defaultOperator: '>=', defaultValue: 0 },
  { key: 'attacksAway', label: 'Ataques — visitante', groupId: 'possession', defaultOperator: '>=', defaultValue: 0 },
  { key: 'dangerousAttacksHome', label: 'Ataques perigosos — casa', groupId: 'possession', defaultOperator: '>=', defaultValue: 0 },
  { key: 'dangerousAttacksAway', label: 'Ataques perigosos — visitante', groupId: 'possession', defaultOperator: '>=', defaultValue: 0 },

  { key: 'shotsHome', label: 'Finalizações — casa', groupId: 'shots', defaultOperator: '>=', defaultValue: 0 },
  { key: 'shotsAway', label: 'Finalizações — visitante', groupId: 'shots', defaultOperator: '>=', defaultValue: 0 },
  { key: 'shotsOnTargetHome', label: 'Finalizações no alvo — casa', groupId: 'shots', defaultOperator: '>=', defaultValue: 0 },
  { key: 'shotsOnTargetAway', label: 'Finalizações no alvo — visitante', groupId: 'shots', defaultOperator: '>=', defaultValue: 0 },
  { key: 'offTargetHome', label: 'Finalizações fora — casa', groupId: 'shots', defaultOperator: '>=', defaultValue: 0 },
  { key: 'offTargetAway', label: 'Finalizações fora — visitante', groupId: 'shots', defaultOperator: '>=', defaultValue: 0 },
  { key: 'shotsBlockedHome', label: 'Chutes bloqueados — casa', groupId: 'shots', defaultOperator: '>=', defaultValue: 0 },
  { key: 'shotsBlockedAway', label: 'Chutes bloqueados — visitante', groupId: 'shots', defaultOperator: '>=', defaultValue: 0 },

  { key: 'cornersHome', label: 'Escanteios — casa', groupId: 'setpieces', defaultOperator: '>=', defaultValue: 0 },
  { key: 'cornersAway', label: 'Escanteios — visitante', groupId: 'setpieces', defaultOperator: '>=', defaultValue: 0 },
  { key: 'crossesHome', label: 'Cruzamentos — casa', groupId: 'setpieces', defaultOperator: '>=', defaultValue: 0 },
  { key: 'crossesAway', label: 'Cruzamentos — visitante', groupId: 'setpieces', defaultOperator: '>=', defaultValue: 0 },
  { key: 'offsidesHome', label: 'Impedimentos — casa', groupId: 'setpieces', defaultOperator: '>=', defaultValue: 0 },
  { key: 'offsidesAway', label: 'Impedimentos — visitante', groupId: 'setpieces', defaultOperator: '>=', defaultValue: 0 },

  { key: 'foulsHome', label: 'Faltas — casa', groupId: 'discipline', defaultOperator: '>=', defaultValue: 0 },
  { key: 'foulsAway', label: 'Faltas — visitante', groupId: 'discipline', defaultOperator: '>=', defaultValue: 0 },
  { key: 'yellowcardsHome', label: 'Cartões amarelos — casa', groupId: 'discipline', defaultOperator: '>=', defaultValue: 0 },
  { key: 'yellowcardsAway', label: 'Cartões amarelos — visitante', groupId: 'discipline', defaultOperator: '>=', defaultValue: 0 },
  { key: 'redcardsHome', label: 'Cartões vermelhos — casa', groupId: 'discipline', defaultOperator: '>=', defaultValue: 0 },
  { key: 'redcardsAway', label: 'Cartões vermelhos — visitante', groupId: 'discipline', defaultOperator: '>=', defaultValue: 0 },

  { key: 'xgHome', label: 'xG — casa', groupId: 'xg', defaultOperator: '>=', defaultValue: 0 },
  { key: 'xgAway', label: 'xG — visitante', groupId: 'xg', defaultOperator: '>=', defaultValue: 0 },
  { key: 'xgTotal', label: 'xG — total do jogo', groupId: 'xg', defaultOperator: '>=', defaultValue: 0 },

  { key: 'pressureHome', label: 'Pressão PI1 — casa', groupId: 'pressure', defaultOperator: '>=', defaultValue: 0 },
  { key: 'pressureAway', label: 'Pressão PI1 — visitante', groupId: 'pressure', defaultOperator: '>=', defaultValue: 0 },
  { key: 'pressureTotal', label: 'Pressão PI1 — total', groupId: 'pressure', defaultOperator: '>=', defaultValue: 0 },
  { key: 'pressureHomePi2', label: 'Pressão PI2 — casa', groupId: 'pressure', defaultOperator: '>=', defaultValue: 0 },
  { key: 'pressureAwayPi2', label: 'Pressão PI2 — visitante', groupId: 'pressure', defaultOperator: '>=', defaultValue: 0 },
  { key: 'pressureHomePi3', label: 'Pressão PI3 — casa', groupId: 'pressure', defaultOperator: '>=', defaultValue: 0 },
  { key: 'pressureAwayPi3', label: 'Pressão PI3 — visitante', groupId: 'pressure', defaultOperator: '>=', defaultValue: 0 },
  { key: 'pressureHomeCg', label: 'Pressão CG — casa', groupId: 'pressure', defaultOperator: '>=', defaultValue: 0 },
  { key: 'pressureAwayCg', label: 'Pressão CG — visitante', groupId: 'pressure', defaultOperator: '>=', defaultValue: 0 },
  { key: 'pressureHomeH2h', label: 'Pressão H2H — casa', groupId: 'pressure', defaultOperator: '>=', defaultValue: 0 },
  { key: 'pressureAwayH2h', label: 'Pressão H2H — visitante', groupId: 'pressure', defaultOperator: '>=', defaultValue: 0 },
  { key: 'pressureHomeAppm', label: 'Pressão APPM — casa', groupId: 'pressure', defaultOperator: '>=', defaultValue: 0 },
  { key: 'pressureAwayAppm', label: 'Pressão APPM — visitante', groupId: 'pressure', defaultOperator: '>=', defaultValue: 0 },

  ...buildPeriodFields('5', '5 min'),
  ...buildPeriodFields('10', '10 min'),
  ...buildPeriodFields('15', '15 min'),
  ...buildPeriodFields('20', '20 min'),

  { key: 'lastGoalHome', label: 'Minutos desde último gol — casa', groupId: 'events', unit: 'min', defaultOperator: '<=', defaultValue: 10 },
  { key: 'lastGoalAway', label: 'Minutos desde último gol — visitante', groupId: 'events', unit: 'min', defaultOperator: '<=', defaultValue: 10 },
  { key: 'lastCornerHome', label: 'Minutos desde último escanteio — casa', groupId: 'events', unit: 'min', defaultOperator: '<=', defaultValue: 5 },
  { key: 'lastCornerAway', label: 'Minutos desde último escanteio — visitante', groupId: 'events', unit: 'min', defaultOperator: '<=', defaultValue: 5 },

  { key: 'possessionDiff', label: 'Diferença de posse (casa − visitante)', groupId: 'compare', unit: '%', defaultOperator: '>=', defaultValue: 0 },
  { key: 'shotsDiff', label: 'Diferença de finalizações (casa − visitante)', groupId: 'compare', defaultOperator: '>=', defaultValue: 0 },
  { key: 'shotsOnTargetDiff', label: 'Diferença no alvo (casa − visitante)', groupId: 'compare', defaultOperator: '>=', defaultValue: 0 },
  { key: 'cornersDiff', label: 'Diferença de escanteios (casa − visitante)', groupId: 'compare', defaultOperator: '>=', defaultValue: 0 },
  { key: 'attacksDiff', label: 'Diferença de ataques (casa − visitante)', groupId: 'compare', defaultOperator: '>=', defaultValue: 0 },
  { key: 'dangerousAttacksDiff', label: 'Diferença ataques perigosos (casa − visitante)', groupId: 'compare', defaultOperator: '>=', defaultValue: 0 },
  { key: 'pressureDiff', label: 'Diferença pressão PI1 (casa − visitante)', groupId: 'compare', defaultOperator: '>=', defaultValue: 0 },
  { key: 'xgDiff', label: 'Diferença xG (casa − visitante)', groupId: 'compare', defaultOperator: '>=', defaultValue: 0 },
  { key: 'totalShots', label: 'Total de finalizações', groupId: 'compare', defaultOperator: '>=', defaultValue: 0 },
  { key: 'totalCorners', label: 'Total de escanteios', groupId: 'compare', defaultOperator: '>=', defaultValue: 0 },
  { key: 'totalAttacks', label: 'Total de ataques', groupId: 'compare', defaultOperator: '>=', defaultValue: 0 },

  { key: 'odd', label: 'Odd da seleção Betfair', groupId: 'betfair', defaultOperator: '>=', defaultValue: 1.5 }
]

function buildPeriodFields(
  minutes: string,
  labelPrefix: string
): StrategyFieldDefinition[] {
  const sides = [
    { suffix: 'Home', label: 'casa' },
    { suffix: 'Away', label: 'visitante' },
    { suffix: 'Total', label: 'total' }
  ]
  const metrics = [
    { key: 'attacks', label: 'ataques' },
    { key: 'corners', label: 'escanteios' },
    { key: 'onTarget', label: 'finalizações no alvo' },
    { key: 'offTarget', label: 'finalizações fora' },
    { key: 'shots', label: 'finalizações' },
    { key: 'dangerousAttacks', label: 'ataques perigosos' }
  ]

  const fields: StrategyFieldDefinition[] = []
  for (const metric of metrics) {
    for (const side of sides) {
      fields.push({
        key: `last${minutes}_${metric.key}${side.suffix}`,
        label: `Últimos ${labelPrefix}: ${metric.label} — ${side.label}`,
        groupId: 'period',
        defaultOperator: '>=',
        defaultValue: 0
      })
    }
  }
  return fields
}

export const CONDITION_OPERATORS: ConditionOperator[] = ['>=', '<=', '>', '<', '=', '!=']

export function findFieldDefinition(key: string): StrategyFieldDefinition | undefined {
  return STRATEGY_FIELD_DEFINITIONS.find((field) => field.key === key)
}

export function getFieldLabel(key: string): string {
  return findFieldDefinition(key)?.label ?? key
}

export function getFieldsForGroup(groupId: string): StrategyFieldDefinition[] {
  return STRATEGY_FIELD_DEFINITIONS.filter((field) => field.groupId === groupId)
}
