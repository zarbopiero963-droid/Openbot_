export const MAGIC_API_BASE = 'https://magicmarkets.com/v2'

export type MagicStakeTuple = ['USDT', number] | (string | number)[]

export interface MagicEnvelope<T> {
  status?: string
  code?: string
  data?: T
}

export interface MagicOffer {
  sport?: string
  event_id?: string
  bet_type?: string
  market_type?: string
  in_running?: boolean
  price_list?: Array<{
    /** Unix seconds, to the minute, since when this price has not changed (offers only). */
    updated_ts?: number
    effective?: {
      price?: number
      min?: MagicStakeTuple | null
      max?: MagicStakeTuple | null
    }
  }>
}

export interface MagicBetslip {
  betslip_id?: string
  sport?: string
  event_id?: string
  bet_type?: string
  expiry_ts?: number
  is_open?: boolean
  price_list?: MagicOffer['price_list']
  live_score?: { home?: number; away?: number } | null
}

export interface MagicOrder {
  order_id?: number
  /** Open set (docs): `normal`, `lay`, `parlay` via this API; `brokerage`, `cashout`, `custom` from other channels. */
  order_type?: string
  status?: string
  bet_type?: string
  sport?: string
  want_price?: number
  /** Requested stake of the order (docs: StakeTuple, e.g. ["USDT", 10.0]). */
  want_stake?: MagicStakeTuple | null
  closed?: boolean
  close_reason?: string | null
  price?: number | null
  stake?: MagicStakeTuple | null
  profit_loss?: MagicStakeTuple | null
  current_score?: number[] | null
  event_info?: {
    event_id?: string
    event_name?: string
    home_team?: string
    away_team?: string
    start_time?: string
    result?: {
      ft_home?: number | null
      ft_away?: number | null
      ht_home?: number | null
      ht_away?: number | null
    } | null
  } | null
  bets?: Array<{
    status?: { code?: string; reason?: string }
    got_price?: number | null
    got_stake?: MagicStakeTuple | null
    want_stake?: MagicStakeTuple | null
    profit_loss?: MagicStakeTuple | null
    reconciled?: boolean | null
    event_id?: string | null
  }>
}

export interface MagicResolvedSelection {
  sport: string
  eventId: string
  betType: string
  selectionName: string
  marketName: string
}
