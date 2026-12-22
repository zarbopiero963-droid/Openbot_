import type { NotSentReason } from '@bolt-types/index'
export const FOURCASTERS_API_BASE = 'https://api.4casters.io'
export const FOURCASTERS_CURRENCY = 'USD'

export type FcMarketType = 'moneyline' | 'spread' | 'total' | 'moneyline1x2'
export type FcOrderType = 'limit' | 'post' | 'postArb' | 'fillAndKill' | 'fillOrKill'

export interface FcParticipant {
  id: string
  longName?: string
  shortName?: string
  homeAway?: 'home' | 'away'
}

/** Oferta no livro. `odds` é a odd americana de quem toma; `sumUntaken` é quanto dá para arriscar nela. */
export interface FcBookOrder {
  id?: string
  type?: FcMarketType
  odds: number
  bet?: number
  sumUntaken?: number
  participantID?: string | null
  spread?: number | null
  total?: number | null
  OU?: 'over' | 'under'
  market?: string
  side?: 'yes' | 'no' | string
}

export type FcBookByLine = Record<string, FcBookOrder[]>

/** Jogo do livro aninhado (`/exchange/getSingleOrderbook`). */
export interface FcGame {
  id: string
  parentGameID?: string | null
  league?: string
  sport?: string
  start?: string
  ended?: boolean
  live?: boolean
  isMarketOpen?: boolean
  isYesNo?: boolean
  isSpecials?: boolean
  eventName?: string | null
  periodName?: string
  cheapDataUID?: string
  participants?: FcParticipant[]
  awayMoneylines?: FcBookOrder[]
  homeMoneylines?: FcBookOrder[]
  awaySpreads?: FcBookByLine
  homeSpreads?: FcBookByLine
  over?: FcBookByLine
  under?: FcBookByLine
  homeMoneylines1x2?: { homeYes?: FcBookOrder[]; homeNo?: FcBookOrder[] }
  awayMoneylines1x2?: { awayYes?: FcBookOrder[]; awayNo?: FcBookOrder[] }
  draw1x2?: { drawYes?: FcBookOrder[]; drawNo?: FcBookOrder[] }
}

/** Offer of the flat book: it names its own market, line and side (OpenAPI `OrderbookOrder`). */
export interface FcFlatOrder extends FcBookOrder {
  gameID?: string
  /** Present only on the orders of the caller. */
  createdBy?: string
  mockOrder?: boolean
}

/** Game of the flat book (`/exchange/v2/getOrderbook`). */
export interface FcFlatGame
  extends Pick<FcGame, 'id' | 'league' | 'start' | 'ended' | 'live' | 'isMarketOpen' | 'participants'> {
  /** How long an order that matches waits, in play; null = not in play, or not known yet. */
  liveDelayMs?: number | null
  awayMoneylines?: FcFlatOrder[]
  homeMoneylines?: FcFlatOrder[]
  awaySpreads?: FcFlatOrder[]
  homeSpreads?: FcFlatOrder[]
  over?: FcFlatOrder[]
  under?: FcFlatOrder[]
  homeMoneylines1x2?: FcFlatOrder[]
  awayMoneylines1x2?: FcFlatOrder[]
  draw1x2?: FcFlatOrder[]
}

export interface FcSingleOrderbook {
  game?: FcGame
  childGames?: FcGame[]
  propGames?: FcGame[]
}

export interface FcUser {
  id?: string
  username?: string
  displayBalance?: number
  liability?: number
  creditLimit?: number
  maxLiability?: number
  commissionCharged?: number
  closed?: boolean
  isLocked?: boolean
}

export interface FcPlaceOrder {
  gameID: string
  type: FcMarketType
  side: string
  market?: string
  odds: number
  bet: number
  number?: number
  orderType: FcOrderType
  expirationMinutes?: number
  userReference: string
}

export interface FcMatchedFill {
  amount?: number
  odds?: number
  risk?: number
  win?: number
  orderID?: string
  txID?: string
  wagerRequestID?: string
}

export interface FcUnmatchedOffer {
  orderID?: string
  offered?: number
  odds?: number
}

export type FcPlaceResult =
  | { matched?: FcMatchedFill[]; unmatched?: FcUnmatchedOffer; error?: undefined }
  | { error: string; errorType?: string }

/** Linha de `getBetByUserReference` (aberta, casada ou liquidada). */
export interface FcBetRow {
  id?: string | { _id?: string; error?: string }
  txID?: string
  bet?: number
  odds?: number
  filled?: number
  offered?: number
  remaining?: number
  risk?: string | number
  win?: string | number
  fee?: string | number
  result?: string | number
  outcome?: string
  cancelled?: boolean
  closed?: boolean
  adminRefund?: boolean
  /** Documented on unmatched/matched rows (OpenAPI UnmatchedOrder/MatchedBet); absent on graded rows. */
  userReference?: string
  type?: string
  /** Game of the row: id string or object, depending on the endpoint. */
  game?: string | { id?: string; _id?: string } | null
}

export interface FcBetsByReference {
  unmatched: FcBetRow[]
  matched: FcBetRow[]
  graded: FcBetRow[]
}

/** `notSent`: the request failed before reaching the network (proof that nothing was sent). */
export type FcResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string; notSent?: boolean; blockedReason?: NotSentReason }

/**
 * Credenciais da marca. `apiKey` é o modo atual (chave gerada na conta, enviada crua em `Authorization`).
 * `username`/`password`/`token` são o login legado, mantido só para ler arquivos já gravados.
 */
export interface FourcastersCredentials {
  apiKey?: string
  username?: string
  password?: string
  token?: string
}
