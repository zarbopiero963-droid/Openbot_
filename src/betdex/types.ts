import type { NotSentReason } from '@bolt-types/index'
export const BETDEX_API_BASE = 'https://prod.api.btdx.io'
export const BETDEX_CURRENCY = 'USDC'
/** Comissão da BetDEX sobre o lucro líquido por mercado (FAQ da API). */
export const BETDEX_COMMISSION_RATE = 0.01

/** Referência a outros documentos na resposta (`{ _ref, _ids }`). */
export interface BdxDocRef {
  _ref?: string
  _ids?: string[]
}

export interface BdxEvent {
  id: string
  name: string
  eventGroup?: BdxDocRef
  participants?: BdxDocRef
  active?: boolean
  expectedStartTime?: string | null
  actualStartTime?: string | null
  actualEndTime?: string | null
}

export type BdxMarketStatus =
  | 'Initializing'
  | 'Open'
  | 'Locking'
  | 'Locked'
  | 'Settling'
  | 'Settled'
  | 'Voiding'
  | 'Voided'
  | 'Closed'

export interface BdxMarket {
  id: string
  event?: BdxDocRef
  name?: string
  marketType?: BdxDocRef
  marketValue?: string | null
  marketDiscriminator?: string | null
  currencyId?: string
  inPlayStatus?: 'NotApplicable' | 'PrePlay' | 'InPlay'
  /** Seconds an order is held in play. */
  inPlayDelay?: number | null
  published?: boolean
  suspended?: boolean
  status?: BdxMarketStatus | string
  marketOutcomes?: BdxDocRef
}

export interface BdxOutcome {
  id: string
  title: string
  ordering: number
}

export interface BdxPrice {
  side: 'For' | 'Against'
  outcomeId: string
  price: number
  amount?: number
  liquidity?: number
}

export interface BdxMarketPrices {
  marketId: string
  prices: BdxPrice[]
}

export type BdxOrderStatus =
  | 'Cancelled'
  | 'Failed'
  | 'Matched'
  | 'PartiallyMatched'
  | 'Pending'
  | 'Unmatched'
  | 'Won'
  | 'Lost'
  | 'Voided'
  | 'HalfWon'
  | 'HalfLost'
  | 'Push'

export interface BdxOrder {
  id: string
  market?: BdxDocRef
  walletId?: string
  side?: 'For' | 'Against'
  outcomeId?: string
  outcomeTitle?: string
  price: number
  stake: number
  stakeUnmatched?: number
  stakeVoided?: number
  status: BdxOrderStatus | string
  reference?: string
  createdAt?: string
  cancellationReason?: string | null
}

export interface BdxTrade {
  id: string
  order?: BdxDocRef
  side?: 'For' | 'Against'
  price: number
  stake: number
  profitLoss?: number | null
}

export interface BdxBalance {
  currencyId: string
  balance: number
  balanceAvailable?: number
}

export interface BdxOrderDoc {
  orders: BdxOrder[]
  trades: BdxTrade[]
  markets: BdxMarket[]
}

export interface BdxCreateOrder {
  walletId: string
  marketId: string
  side: 'For' | 'Against'
  outcomeId: string
  price: number
  stake: number
  keepWhenInPlay: boolean
  matchBehavior: 'RetainUnmatched' | 'CancelUnmatched'
  reference: string
}

export type BdxResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string; blockedReason?: NotSentReason }

export interface BetdexCredentials {
  walletId: string
  apiKey: string
}
