import type { Game, StrategyCondition } from '@bolt-types/index'
import { getFieldLabel } from './strategyFieldCatalog'

const FIELD_TO_METRIC_KEY: Record<string, string> = {
  possessionHome: 'home_possession',
  possessionAway: 'away_possession',
  shotsHome: 'home_shots',
  shotsAway: 'away_shots',
  shotsOnTargetHome: 'home_shots_on_target',
  shotsOnTargetAway: 'away_shots_on_target',
  offTargetHome: 'home_off_target',
  offTargetAway: 'away_off_target',
  shotsBlockedHome: 'home_shots_blocked',
  shotsBlockedAway: 'away_shots_blocked',
  cornersHome: 'home_corners',
  cornersAway: 'away_corners',
  attacksHome: 'home_attacks',
  attacksAway: 'away_attacks',
  dangerousAttacksHome: 'home_dangerous_attacks',
  dangerousAttacksAway: 'away_dangerous_attacks',
  crossesHome: 'home_crosses',
  crossesAway: 'away_crosses',
  offsidesHome: 'home_offsides',
  offsidesAway: 'away_offsides',
  foulsHome: 'home_fouls',
  foulsAway: 'away_fouls',
  yellowcardsHome: 'home_yellowcards',
  yellowcardsAway: 'away_yellowcards',
  redcardsHome: 'home_redcards',
  redcardsAway: 'away_redcards',
  xgHome: 'home_xg',
  xgAway: 'away_xg',
  xgTotal: 'xg_total',
  pressureHomePi2: 'pressure_home_pi2',
  pressureAwayPi2: 'pressure_away_pi2',
  pressureHomePi3: 'pressure_home_pi3',
  pressureAwayPi3: 'pressure_away_pi3',
  pressureHomeCg: 'pressure_home_cg',
  pressureAwayCg: 'pressure_away_cg',
  pressureHomeH2h: 'pressure_home_h2h',
  pressureAwayH2h: 'pressure_away_h2h',
  pressureHomeAppm: 'pressure_home_appm',
  pressureAwayAppm: 'pressure_away_appm',
  lastGoalHome: 'last_goal_home',
  lastGoalAway: 'last_goal_away',
  lastCornerHome: 'last_corner_home',
  lastCornerAway: 'last_corner_away',
  possessionDiff: 'possession_diff',
  shotsDiff: 'shots_diff',
  shotsOnTargetDiff: 'shots_on_target_diff',
  cornersDiff: 'corners_diff',
  attacksDiff: 'attacks_diff',
  dangerousAttacksDiff: 'dangerous_attacks_diff',
  pressureDiff: 'pressure_diff',
  xgDiff: 'xg_diff',
  totalShots: 'total_shots',
  totalCorners: 'total_corners',
  totalAttacks: 'total_attacks',
  totalGoals: 'total_goals',
  goalDiff: 'goal_diff'
}

function readMetric(game: Game, metricKey: string): number | undefined {
  const value = game.probabilities?.[metricKey]
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

export function getFieldValue(game: Game, field: string): number | string | boolean | undefined {
  switch (field) {
    case 'minute':
      return game.minute
    case 'homeScore':
      return game.homeScore
    case 'awayScore':
      return game.awayScore
    case 'pressureHome':
      return game.stats?.pressure?.home ?? game.probabilities?.pressureHome
    case 'pressureAway':
      return game.stats?.pressure?.away ?? game.probabilities?.pressureAway
    case 'pressureTotal':
      return game.probabilities?.pressureTotal
    case 'shotsHome':
      return game.stats?.shots?.home
    case 'shotsAway':
      return game.stats?.shots?.away
    case 'shotsOnTargetHome':
      return game.stats?.shotsOnTarget?.home
    case 'shotsOnTargetAway':
      return game.stats?.shotsOnTarget?.away
    case 'attacksHome':
      return game.stats?.attacks?.home
    case 'attacksAway':
      return game.stats?.attacks?.away
    case 'dangerousAttacksHome':
      return game.stats?.dangerousAttacks?.home
    case 'dangerousAttacksAway':
      return game.stats?.dangerousAttacks?.away
    case 'cornersHome':
      return game.stats?.corners?.home
    case 'cornersAway':
      return game.stats?.corners?.away
    case 'possessionHome':
      return game.stats?.possession?.home
    case 'possessionAway':
      return game.stats?.possession?.away
    case 'xgHome':
      return game.probabilities?.xgHome
    case 'xgAway':
      return game.probabilities?.xgAway
    default:
      break
  }

  const metricKey = FIELD_TO_METRIC_KEY[field]
  if (metricKey) {
    return readMetric(game, metricKey)
  }

  if (field.startsWith('last')) {
    const snakeKey = field
      .replace(/Home$/, '_home')
      .replace(/Away$/, '_away')
      .replace(/Total$/, '_total')
    return readMetric(game, snakeKey)
  }

  if (field.startsWith('prob_')) {
    return game.probabilities?.[field.replace('prob_', '')]
  }

  return game.probabilities?.[field]
}

function toNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  return undefined
}

export function evaluateCondition(game: Game, condition: StrategyCondition): boolean {
  const actual = getFieldValue(game, condition.field)
  const expected = condition.value

  if (actual === undefined || actual === null) return false

  const actualNum = toNumber(actual)
  const expectedNum = toNumber(expected)

  if (actualNum !== undefined && expectedNum !== undefined) {
    switch (condition.operator) {
      case '>=':
        return actualNum >= expectedNum
      case '<=':
        return actualNum <= expectedNum
      case '>':
        return actualNum > expectedNum
      case '<':
        return actualNum < expectedNum
      case '=':
        return actualNum === expectedNum
      case '!=':
        return actualNum !== expectedNum
    }
  }

  switch (condition.operator) {
    case '=':
      return String(actual) === String(expected)
    case '!=':
      return String(actual) !== String(expected)
    default:
      return false
  }
}

export function describeConditionValue(game: Game, field: string): string {
  const value = getFieldValue(game, field)
  if (value === undefined || value === null) return 'ausente'
  return String(value)
}

export function findFailedCondition(
  game: Game,
  conditions: StrategyCondition[],
  odd?: number
): StrategyCondition | null {
  for (const condition of conditions) {
    if (condition.field === 'odd') {
      if (!evaluateOddCondition(odd, condition)) return condition
      continue
    }
    if (!evaluateCondition(game, condition)) return condition
  }
  return null
}

export function hasOddRange(minOdds?: number, maxOdds?: number): boolean {
  return minOdds !== undefined || maxOdds !== undefined
}

export function formatOddRangeExpected(minOdds?: number, maxOdds?: number): string {
  if (minOdds !== undefined && maxOdds !== undefined) return `${minOdds}–${maxOdds}`
  if (minOdds !== undefined) return `≥ ${minOdds}`
  if (maxOdds !== undefined) return `≤ ${maxOdds}`
  return ''
}

export function isOddInRange(
  odd: number | undefined,
  minOdds?: number,
  maxOdds?: number
): boolean {
  if (!hasOddRange(minOdds, maxOdds)) return true
  if (odd === undefined || odd <= 0) return false
  if (minOdds !== undefined && odd < minOdds) return false
  if (maxOdds !== undefined && odd > maxOdds) return false
  return true
}

export function describeOddRangeFailure(
  odd: number | undefined,
  minOdds: number,
  maxOdds: number
): string {
  return `odd fora da faixa ${minOdds}–${maxOdds} (atual: ${odd ?? 'ausente'})`
}

export function evaluateOddCondition(odd: number | undefined, condition: StrategyCondition): boolean {
  if (odd === undefined) return false
  const expectedNum = toNumber(condition.value)
  if (expectedNum === undefined) return false

  switch (condition.operator) {
    case '>=':
      return odd >= expectedNum
    case '<=':
      return odd <= expectedNum
    case '>':
      return odd > expectedNum
    case '<':
      return odd < expectedNum
    case '=':
      return odd === expectedNum
    case '!=':
      return odd !== expectedNum
    default:
      return false
  }
}

export interface ConditionCheckResult {
  field: string
  label: string
  operator: string
  expected: number | string | boolean
  actual: string
  passed: boolean
}

export function evaluateConditionResults(
  game: Game,
  conditions: StrategyCondition[],
  odd?: number,
  oddLabel = 'Odd Betfair'
): ConditionCheckResult[] {
  return conditions.map((condition) => {
    const label =
      condition.field === 'odd' ? oddLabel : getFieldLabel(condition.field)
    const passed =
      condition.field === 'odd'
        ? evaluateOddCondition(odd, condition)
        : evaluateCondition(game, condition)
    const actual =
      condition.field === 'odd'
        ? odd !== undefined && odd > 0
          ? String(odd)
          : 'ausente'
        : describeConditionValue(game, condition.field)

    return {
      field: condition.field,
      label,
      operator: condition.operator,
      expected: condition.value,
      actual,
      passed
    }
  })
}

export function evaluateOddRangeCheck(
  odd: number | undefined,
  minOdds?: number,
  maxOdds?: number
): ConditionCheckResult | null {
  if (!hasOddRange(minOdds, maxOdds)) return null

  const passed = isOddInRange(odd, minOdds, maxOdds)

  return {
    field: 'oddRange',
    label: 'Faixa de odd',
    operator: 'entre',
    expected: formatOddRangeExpected(minOdds, maxOdds),
    actual: odd !== undefined && odd > 0 ? String(odd) : 'ausente',
    passed
  }
}

export function formatConditionCheckLine(result: ConditionCheckResult): string {
  const status = result.passed ? 'APROVADO' : 'REPROVADO'
  return `  ${status} — ${result.label} ${result.operator} ${result.expected} (atual: ${result.actual})`
}
