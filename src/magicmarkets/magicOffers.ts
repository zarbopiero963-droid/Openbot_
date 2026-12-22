import type { BetSide, MarketLiquidityLevel } from '@bolt-types/index'
import { nextTickUp, snapToOddsLadder } from '@betfair/betfairOddsLadder'
import { magicSideFromBetType, magicUsdtAmount } from './magicOrderRecovery'
import type { MagicOffer } from './types'

/**
 * RC-D01: prices of GET /v2/offers/ in the convention of the app. Official source:
 * magicmarkets.com/llms-full.txt («Order prices», GET /v2/offers/).
 *
 * `for` and `against` are two markets, and the price of both is the odds on the bet itself: higher is
 * better, the stake is what is lost. The app writes a LAY with the odds of the outcome and the stake of
 * the backer. The same bet at the price p with the stake s is a LAY at p / (p - 1) with the stake s * (p - 1).
 */

/** LAY odds of an `against` price, on the odds ladder of the app and never better than the real ones. */
export function layOddsFromAgainst(price: number): number {
  const exact = price / (price - 1)
  const snapped = snapToOddsLadder(exact)
  return snapped < exact - 1e-9 ? nextTickUp(snapped) : snapped
}

/** Odds in the convention of the app for a price of the given side; undefined for a price not on the ladder (from 1.01). */
export function appOdds(side: BetSide, price: unknown): number | undefined {
  if (typeof price !== 'number' || !Number.isFinite(price) || price < 1.01) return undefined
  return side === 'LAY' ? layOddsFromAgainst(price) : price
}

/**
 * `updated_ts`: Unix seconds, to the minute, since when the price has not changed. It is not the age of the answer:
 * a price that stands for hours is a valid one, which only «may no longer be available» (official documentation).
 */
function unchangedSince(seconds: unknown): { unchangedSince?: string } {
  return typeof seconds === 'number' && seconds > 0 && seconds < 1e11 ? { unchangedSince: new Date(seconds * 1000).toISOString() } : {}
}

/**
 * The levels an order on this offer can take, one for each price. A level without a readable USDT `max`
 * is left out: its size is not known. So is one whose `min` is given but cannot be read.
 */
export function magicOfferLevels(offer: MagicOffer): { side: BetSide; levels: MarketLiquidityLevel[] } | undefined {
  const side = magicSideFromBetType(offer.bet_type)
  if (!side) return undefined
  const levels: MarketLiquidityLevel[] = []
  for (const { effective, updated_ts: updated } of Array.isArray(offer.price_list) ? offer.price_list : []) {
    const odds = appOdds(side, effective?.price)
    if (!odds) continue
    const max = magicUsdtAmount(effective?.max)
    if (!max) continue
    const hasMin = effective?.min !== null && effective?.min !== undefined
    const min = hasMin ? magicUsdtAmount(effective?.min) : 0
    if (min === undefined) continue
    // For a LAY the amounts of the provider are the risk: the same risk, written as the stake of the backer.
    const unit = side === 'LAY' ? odds - 1 : 1
    levels.push({ odds, available: max / unit, ...(min > 0 ? { minStake: min / unit } : {}), ...unchangedSince(updated) })
  }
  return { side, levels }
}
