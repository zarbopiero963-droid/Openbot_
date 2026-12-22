import type { BetSide, MarketLiquidityLevel } from '@bolt-types/index'
import { quotedMeetsLimit } from '@strategies/orderExecutionOptions'

export type SimulationBookLevel = MarketLiquidityLevel

export interface SimulationBookSnapshot {
  marketId: string
  eventId: string
  selectionId: string
  status: string
  capturedAt: string
  /** Account of the house in use when the order was made, where the house gives one. */
  account?: string
  /** Wait simulated before this snapshot: delay of the house and latency. */
  delayMs?: number
  /** Prices available to a LAY order. */
  layOffers: SimulationBookLevel[]
  /** Prices available to a BACK order. */
  backOffers: SimulationBookLevel[]
}

export interface SimulationLimitOrder {
  side: BetSide
  limitOdds: number
  stake: number
}

export interface SimulationFill {
  odds: number
  stake: number
  capturedAt: string
}

export interface SimulationMatchResult {
  status: 'ACCEPTED' | 'UNMATCHED' | 'REJECTED'
  requestedStake: number
  matchedStake: number
  remainingStake: number
  averageMatchedOdds?: number
  fills: SimulationFill[]
  reason?: string
}

const MONEY_EPSILON = 0.0000001

function validLevel(level: SimulationBookLevel): boolean {
  return Number.isFinite(level.odds) && level.odds > 1 &&
    Number.isFinite(level.available) && level.available > 0
}

function normalizeQuantity(value: number): number {
  // Remove binary floating-point noise without imposing an assumed currency precision.
  return Number(value.toPrecision(15))
}

/**
 * Deterministic price-time matching against one immutable read-only book snapshot.
 * No randomness, provider writes, or hidden liquidity assumptions are used.
 * BACK takes the prices available to back, at or above its limit; LAY the prices available to lay, at or below
 * its limit (RC-D01). Levels are sorted by best executable price before matching. A level is left out when what
 * remains of the order is less than its minimum stake.
 */
export function matchSimulationLimitOrder(
  order: SimulationLimitOrder,
  book: SimulationBookSnapshot
): SimulationMatchResult {
  if (!Number.isFinite(order.limitOdds) || order.limitOdds <= 1 ||
      !Number.isFinite(order.stake) || order.stake <= 0) {
    return {
      status: 'REJECTED', requestedStake: order.stake, matchedStake: 0,
      remainingStake: Math.max(0, order.stake || 0), fills: [], reason: 'Invalid odds or stake'
    }
  }
  if (!book.marketId.trim() || !book.eventId.trim() || !book.selectionId.trim() ||
      !book.capturedAt.trim() || !/^(OPEN|ACTIVE|TRADING)$/i.test(book.status.trim())) {
    return {
      status: 'REJECTED', requestedStake: order.stake, matchedStake: 0,
      remainingStake: order.stake, fills: [], reason: 'Market snapshot is incomplete or not tradable'
    }
  }

  const levels = (order.side === 'BACK' ? book.backOffers : book.layOffers).filter(validLevel).slice().sort((a, b) =>
    order.side === 'BACK' ? b.odds - a.odds : a.odds - b.odds
  )
  let remaining = normalizeQuantity(order.stake)
  const fills: SimulationFill[] = []

  for (const level of levels) {
    const crosses = quotedMeetsLimit(order.side, order.limitOdds, level.odds)
    if (!crosses || remaining <= MONEY_EPSILON) continue
    if (level.minStake !== undefined && !(remaining >= level.minStake - MONEY_EPSILON)) continue

    const quantity = Math.min(remaining, level.available, normalizeQuantity(Math.min(remaining, level.available)))
    if (quantity <= 0) continue
    fills.push({ odds: level.odds, stake: quantity, capturedAt: book.capturedAt })
    remaining = normalizeQuantity(Math.max(0, remaining - quantity))
  }

  const matchedStake = normalizeQuantity(fills.reduce((sum, fill) => sum + fill.stake, 0))
  const averageMatchedOdds = matchedStake > 0
    ? Number((fills.reduce((sum, fill) => sum + fill.odds * fill.stake, 0) / matchedStake).toFixed(4))
    : undefined

  return {
    status: matchedStake > 0 && remaining <= MONEY_EPSILON ? 'ACCEPTED' : 'UNMATCHED',
    requestedStake: normalizeQuantity(order.stake),
    matchedStake,
    remainingStake: remaining,
    averageMatchedOdds,
    fills,
    reason: remaining > MONEY_EPSILON ? 'Insufficient immediately available liquidity' : undefined
  }
}
