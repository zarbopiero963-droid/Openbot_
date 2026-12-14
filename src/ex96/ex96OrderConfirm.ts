import type { PlaceBetRequest } from '@bolt-types/index'
import { clampOrderDurationSeconds } from '@strategies/orderExecutionOptions'
import type { Ex96CurrentBet } from './ex96Parser'

export const EX96_UNMATCHED_POLL_MS = 500
export const EX96_BET_DELAY_LEAD_MS = 1000
export const EX96_REST_REMAINDER_USD = 7
export const EX96_CANCEL_MAX_ATTEMPTS = 3
export const EX96_CANCEL_RETRY_MS = 2000

/** Janela de espera pós-betDelay, alinhada às outras casas do OpenBot. */
export function ex96UnmatchedWaitMs(orderDurationSeconds?: number): number {
  return clampOrderDurationSeconds(orderDurationSeconds) * 1000
}

export function ex96WaitDeadlineMs(
  betDelaySeconds: number,
  orderDurationSeconds?: number,
  now = Date.now()
): number {
  return now + Math.max(0, betDelaySeconds) * 1000 + ex96UnmatchedWaitMs(orderDurationSeconds)
}

/** Sleep inicial: quase o betDelay inteiro, com lead de 1s para começar a pollar cedo. */
export function ex96BetDelaySleepMs(betDelaySeconds: number): number {
  return Math.max(0, Math.max(0, betDelaySeconds) * 1000 - EX96_BET_DELAY_LEAD_MS)
}

/** Parcial casada com resto pequeno (&lt; US$7): deixa o resto no livro. */
export function shouldRestRemainder(sizeMatched: number, sizeRemaining: number): boolean {
  return sizeMatched > 0 && sizeRemaining > 0 && sizeRemaining < EX96_REST_REMAINDER_USD
}

export function isPlaceEvaluateTimeout(error: string | undefined | null): boolean {
  if (!error) return false
  const text = error.toLowerCase()
  return (
    text.includes('timeout') ||
    text.includes('timed out') ||
    text.includes('navigation') ||
    text.includes('target closed') ||
    text.includes('frame was detached') ||
    text.includes('execution context was destroyed') ||
    text.includes('protocol error')
  )
}

export interface PlaceTimeoutLocal {
  marketId: string
  selectionId: string
  side: 'BACK' | 'LAY'
  odds: number
  stake: number
}

/** Casa offer aberta logo após timeout do placeBets (mesmo mercado/seleção/lado/stake). */
export function matchPlaceTimeoutOffer(
  local: PlaceTimeoutLocal,
  remote: readonly Ex96CurrentBet[],
  alreadySeen: ReadonlySet<string> = new Set()
): Ex96CurrentBet | null {
  const marketId = String(local.marketId)
  const selectionId = String(local.selectionId)
  const side = local.side
  const stake = local.stake
  const odds = local.odds

  const candidates = remote.filter((bet) => {
    if (!bet.offerId || alreadySeen.has(bet.offerId)) return false
    if (String(bet.marketId) !== marketId) return false
    if (String(bet.selectionId) !== selectionId) return false
    if (bet.side !== side) return false
    if (bet.sizeRemaining <= 0 && bet.sizeMatched <= 0) return false
    const placed = bet.sizePlaced || bet.sizeMatched + bet.sizeRemaining
    if (Math.abs(placed - stake) > 0.05 && Math.abs(bet.sizeMatched + bet.sizeRemaining - stake) > 0.05) {
      return false
    }
    const price = bet.price || bet.averagePrice
    if (price > 0 && Math.abs(price - odds) > 0.05) return false
    return true
  })

  if (candidates.length === 0) return null
  return (
    candidates.find((bet) => bet.sizeRemaining > 0) ??
    candidates.sort((a, b) => (b.placedDate ?? 0) - (a.placedDate ?? 0))[0] ??
    null
  )
}

export function placeTimeoutLocalFromRequest(request: PlaceBetRequest): PlaceTimeoutLocal {
  return {
    marketId: request.marketId,
    selectionId: String(request.selectionId),
    side: request.side,
    odds: request.odds,
    stake: request.stake
  }
}
