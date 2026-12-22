import type { BetSide, MarketLiquidityLevel } from '@bolt-types/index'

/**
 * Levels a paper order may take, best price first. A level without a known price or size is left out. A price
 * published twice counts once, with the smaller size: a repeated row must never add liquidity.
 */
export function executableLevels(levels: Array<{ odds?: number; available?: number }>, side: BetSide): MarketLiquidityLevel[] {
  const sizes = new Map<number, number>()
  for (const { odds, available } of levels) {
    if (typeof odds !== 'number' || typeof available !== 'number') continue
    if (!(Number.isFinite(odds) && odds > 1 && Number.isFinite(available) && available > 0)) continue
    sizes.set(odds, Math.min(available, sizes.get(odds) ?? available))
  }
  return [...sizes].map(([odds, available]) => ({ odds, available })).sort((a, b) => (side === 'BACK' ? b.odds - a.odds : a.odds - b.odds))
}

/** RC-D05: largest age of the prices and sizes a paper order is matched on, limit included. Approved by the owner on 20/12/2026. */
export const MAX_SNAPSHOT_AGE_MS = 5000

/**
 * RC-D05: the delay a house publishes, in ms. One that is there but is not a number becomes NaN, which the simulator
 * refuses: an order must not be matched at once because the delay could not be read. Not in the answer = nothing said.
 */
export function publishedOrderDelay(value: unknown, unitMs = 1): { orderDelayMs?: number } {
  if (value === undefined) return {}
  return { orderDelayMs: typeof value === 'number' ? value * unitMs : NaN }
}
