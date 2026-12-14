/** Tipos brutos da API Futodds — matches-betfair-live */

export interface FutoddsPressureIndices {
  cg?: number
  h2h?: number
  pi1?: number
  pi2?: number
  pi3?: number
  appm?: number
  cg10?: number
  appm10?: number
}

export interface FutoddsTeamStats {
  xg?: number
  fouls?: number
  goals?: number
  attacks?: number
  corners?: number
  crosses?: number
  corner_h?: number
  injuries?: number
  offsides?: number
  redcards?: number
  ball_safe?: number
  on_target?: number
  penalties?: number
  off_target?: number
  yellowcards?: number
  possession?: number
  shots_blocked?: number
  substitutions?: number
  dangerous_attacks?: number
  total_shots?: number
}

export interface FutoddsPeriodStats {
  attacks?: number
  corners?: number
  on_target?: number
  off_target?: number
  total_shots?: number
  dangerous_attacks?: number
}

export interface FutoddsLastEvents {
  last_goal?: number
  last_corner?: number
}

export interface FutoddsMatch {
  eventId?: string | number
  event_id?: string | number
  betfair_event_id?: string | number
  fixture_id?: string | number
  date?: string
  event_date?: string
  kickoff?: string
  league_id?: number
  league_cc?: string
  country_code?: string
  home_id?: number
  away_id?: number
  home_name?: string
  away_name?: string
  home_team_name?: string
  away_team_name?: string
  home_image_id?: string
  away_image_id?: string
  competition_name?: string
  league_name?: string
  elapsed?: number
  status?: string
  time_status?: string | number
  scores?: string
  ht_score?: string
  home_goals?: number
  away_goals?: number
  pressure_indices?: {
    home?: FutoddsPressureIndices
    away?: FutoddsPressureIndices
    total?: FutoddsPressureIndices
  }
  stats?: {
    home?: FutoddsTeamStats
    away?: FutoddsTeamStats
  }
  last5min_stats?: {
    home?: FutoddsPeriodStats
    away?: FutoddsPeriodStats
    total?: FutoddsPeriodStats
  }
  last10min_stats?: {
    home?: FutoddsPeriodStats
    away?: FutoddsPeriodStats
    total?: FutoddsPeriodStats
  }
  last15min_stats?: {
    home?: FutoddsPeriodStats
    away?: FutoddsPeriodStats
    total?: FutoddsPeriodStats
  }
  last20min_stats?: {
    home?: FutoddsPeriodStats
    away?: FutoddsPeriodStats
    total?: FutoddsPeriodStats
  }
  last_events?: {
    home?: FutoddsLastEvents
    away?: FutoddsLastEvents
  }
}

export interface FutoddsMeta {
  total?: number
  page?: number
  limit?: number
  cached?: boolean
  timestamp?: string
}

export interface FutoddsSuccessResponse {
  success: true
  data: FutoddsMatch[]
  meta?: FutoddsMeta
}

export interface FutoddsErrorResponse {
  success: false
  error: string
  meta?: FutoddsMeta
}

export type FutoddsApiResponse = FutoddsSuccessResponse | FutoddsErrorResponse
