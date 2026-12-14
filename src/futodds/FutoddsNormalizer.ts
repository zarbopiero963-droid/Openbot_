import type { Game, GameStats } from '@bolt-types/index'
import type {
  FutoddsLastEvents,
  FutoddsMatch,
  FutoddsPeriodStats,
  FutoddsPressureIndices,
  FutoddsTeamStats
} from './types'

function setMetric(metrics: Record<string, number>, key: string, value?: number): void {
  if (value !== undefined && Number.isFinite(value)) {
    metrics[key] = value
  }
}

function mapTeamStats(
  metrics: Record<string, number>,
  prefix: string,
  stats?: FutoddsTeamStats
): void {
  if (!stats) return
  setMetric(metrics, `${prefix}_possession`, stats.possession)
  setMetric(metrics, `${prefix}_shots`, stats.total_shots)
  setMetric(metrics, `${prefix}_shots_on_target`, stats.on_target)
  setMetric(metrics, `${prefix}_off_target`, stats.off_target)
  setMetric(metrics, `${prefix}_shots_blocked`, stats.shots_blocked)
  setMetric(metrics, `${prefix}_corners`, stats.corners)
  setMetric(metrics, `${prefix}_attacks`, stats.attacks)
  setMetric(metrics, `${prefix}_dangerous_attacks`, stats.dangerous_attacks)
  setMetric(metrics, `${prefix}_crosses`, stats.crosses)
  setMetric(metrics, `${prefix}_offsides`, stats.offsides)
  setMetric(metrics, `${prefix}_fouls`, stats.fouls)
  setMetric(metrics, `${prefix}_yellowcards`, stats.yellowcards)
  setMetric(metrics, `${prefix}_redcards`, stats.redcards)
  setMetric(metrics, `${prefix}_xg`, stats.xg)
}

function mapPressure(
  metrics: Record<string, number>,
  prefix: string,
  pressure?: FutoddsPressureIndices
): void {
  if (!pressure) return
  setMetric(metrics, `${prefix}_pi1`, pressure.pi1)
  setMetric(metrics, `${prefix}_pi2`, pressure.pi2)
  setMetric(metrics, `${prefix}_pi3`, pressure.pi3)
  setMetric(metrics, `${prefix}_cg`, pressure.cg)
  setMetric(metrics, `${prefix}_h2h`, pressure.h2h)
  setMetric(metrics, `${prefix}_appm`, pressure.appm)
  setMetric(metrics, `${prefix}_cg10`, pressure.cg10)
  setMetric(metrics, `${prefix}_appm10`, pressure.appm10)
}

function mapPeriodStats(
  metrics: Record<string, number>,
  minutes: string,
  side: string,
  stats?: FutoddsPeriodStats
): void {
  if (!stats) return
  const prefix = `last${minutes}`
  setMetric(metrics, `${prefix}_attacks_${side}`, stats.attacks)
  setMetric(metrics, `${prefix}_corners_${side}`, stats.corners)
  setMetric(metrics, `${prefix}_onTarget_${side}`, stats.on_target)
  setMetric(metrics, `${prefix}_offTarget_${side}`, stats.off_target)
  setMetric(metrics, `${prefix}_shots_${side}`, stats.total_shots)
  setMetric(metrics, `${prefix}_dangerousAttacks_${side}`, stats.dangerous_attacks)
}

function mapLastEvents(metrics: Record<string, number>, side: string, events?: FutoddsLastEvents): void {
  if (!events) return
  setMetric(metrics, `last_goal_${side}`, events.last_goal)
  setMetric(metrics, `last_corner_${side}`, events.last_corner)
}

function diff(home?: number, away?: number): number | undefined {
  if (home === undefined || away === undefined) return undefined
  return home - away
}

function total(home?: number, away?: number): number | undefined {
  if (home === undefined && away === undefined) return undefined
  return (home ?? 0) + (away ?? 0)
}

function firstText(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (value === undefined || value === null || typeof value === 'object') continue
    const text = String(value).trim()
    if (text !== '') return text
  }
  return undefined
}

export function resolveMatchEventId(match: FutoddsMatch | Record<string, unknown>): string | undefined {
  const raw = match as Record<string, unknown>
  return firstText(raw.eventId, raw.event_id, raw.betfair_event_id, raw.id, raw.match_id)
}

export function normalizeMatch(match: FutoddsMatch): Game {
  const homeStats = match.stats?.home
  const awayStats = match.stats?.away
  const metrics: Record<string, number> = {}

  mapTeamStats(metrics, 'home', homeStats)
  mapTeamStats(metrics, 'away', awayStats)
  mapPressure(metrics, 'pressure_home', match.pressure_indices?.home)
  mapPressure(metrics, 'pressure_away', match.pressure_indices?.away)
  mapPressure(metrics, 'pressure_total', match.pressure_indices?.total)

  mapPeriodStats(metrics, '5', 'home', match.last5min_stats?.home)
  mapPeriodStats(metrics, '5', 'away', match.last5min_stats?.away)
  mapPeriodStats(metrics, '5', 'total', match.last5min_stats?.total)
  mapPeriodStats(metrics, '10', 'home', match.last10min_stats?.home)
  mapPeriodStats(metrics, '10', 'away', match.last10min_stats?.away)
  mapPeriodStats(metrics, '10', 'total', match.last10min_stats?.total)
  mapPeriodStats(metrics, '15', 'home', match.last15min_stats?.home)
  mapPeriodStats(metrics, '15', 'away', match.last15min_stats?.away)
  mapPeriodStats(metrics, '15', 'total', match.last15min_stats?.total)
  mapPeriodStats(metrics, '20', 'home', match.last20min_stats?.home)
  mapPeriodStats(metrics, '20', 'away', match.last20min_stats?.away)
  mapPeriodStats(metrics, '20', 'total', match.last20min_stats?.total)

  mapLastEvents(metrics, 'home', match.last_events?.home)
  mapLastEvents(metrics, 'away', match.last_events?.away)

  const pressureHome = match.pressure_indices?.home?.pi1
  const pressureAway = match.pressure_indices?.away?.pi1
  const pressureTotal = match.pressure_indices?.total?.pi1

  setMetric(metrics, 'total_goals', total(match.home_goals, match.away_goals))
  setMetric(metrics, 'goal_diff', diff(match.home_goals, match.away_goals))
  setMetric(metrics, 'possession_diff', diff(homeStats?.possession, awayStats?.possession))
  setMetric(metrics, 'shots_diff', diff(homeStats?.total_shots, awayStats?.total_shots))
  setMetric(metrics, 'shots_on_target_diff', diff(homeStats?.on_target, awayStats?.on_target))
  setMetric(metrics, 'corners_diff', diff(homeStats?.corners, awayStats?.corners))
  setMetric(metrics, 'attacks_diff', diff(homeStats?.attacks, awayStats?.attacks))
  setMetric(metrics, 'dangerous_attacks_diff', diff(homeStats?.dangerous_attacks, awayStats?.dangerous_attacks))
  setMetric(metrics, 'pressure_diff', diff(pressureHome, pressureAway))
  setMetric(metrics, 'xg_diff', diff(homeStats?.xg, awayStats?.xg))
  setMetric(metrics, 'total_shots', total(homeStats?.total_shots, awayStats?.total_shots))
  setMetric(metrics, 'total_corners', total(homeStats?.corners, awayStats?.corners))
  setMetric(metrics, 'total_attacks', total(homeStats?.attacks, awayStats?.attacks))
  setMetric(metrics, 'xg_total', total(homeStats?.xg, awayStats?.xg))

  const stats: GameStats = {
    possession: {
      home: homeStats?.possession ?? 0,
      away: awayStats?.possession ?? 0
    },
    shots: {
      home: homeStats?.total_shots ?? 0,
      away: awayStats?.total_shots ?? 0
    },
    shotsOnTarget: {
      home: homeStats?.on_target ?? 0,
      away: awayStats?.on_target ?? 0
    },
    corners: {
      home: homeStats?.corners ?? 0,
      away: awayStats?.corners ?? 0
    },
    attacks: {
      home: homeStats?.attacks ?? 0,
      away: awayStats?.attacks ?? 0
    },
    dangerousAttacks: {
      home: homeStats?.dangerous_attacks ?? 0,
      away: awayStats?.dangerous_attacks ?? 0
    },
    pressure: {
      home: pressureHome ?? 0,
      away: pressureAway ?? 0
    }
  }

  const probabilities: Record<string, number> = { ...metrics }

  if (pressureTotal !== undefined) probabilities.pressureTotal = pressureTotal
  if (pressureHome !== undefined) probabilities.pressureHome = pressureHome
  if (pressureAway !== undefined) probabilities.pressureAway = pressureAway
  if (homeStats?.xg !== undefined) probabilities.xgHome = homeStats.xg
  if (awayStats?.xg !== undefined) probabilities.xgAway = awayStats.xg

  const raw = match as Record<string, unknown>
  return {
    id: resolveMatchEventId(match) ?? '',
    fixtureId: firstText(match.fixture_id, raw.fixtureId),
    homeTeam:
      firstText(match.home_name, match.home_team_name, raw.home, raw.homeTeam, raw.home_team) ?? '',
    awayTeam:
      firstText(match.away_name, match.away_team_name, raw.away, raw.awayTeam, raw.away_team) ?? '',
    competition: firstText(match.competition_name, match.league_name, raw.league),
    countryCode: firstText(
      match.country_code,
      match.league_cc,
      raw.cc,
      raw.country,
      raw.countryCode
    )?.toUpperCase(),
    kickoffAt: firstText(
      match.date,
      match.event_date,
      match.kickoff,
      raw.start_time,
      raw.startTime,
      raw.commence_time,
      raw.match_date
    ),
    minute: match.elapsed,
    homeScore: match.home_goals,
    awayScore: match.away_goals,
    stats,
    probabilities,
    status: firstText(match.status, match.time_status) ?? 'UNKNOWN'
  }
}

export function normalizeMatches(matches: FutoddsMatch[]): Game[] {
  return matches
    .map((match) => normalizeMatch(match))
    .filter((game) => game.id !== '' && game.homeTeam !== '' && game.awayTeam !== '')
}
