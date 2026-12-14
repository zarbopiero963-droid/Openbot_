import type { Strategy, Tip } from '@bolt-types/index'

export function shouldUseTipPrice(strategy: Strategy): boolean {
  return Boolean(strategy.useImportedTips && strategy.useTipPrice)
}

/** Odd usada na faixa, nos ticks e no envio da ordem. */
export function pickEntryOdds(
  strategy: Strategy,
  tip: Tip | undefined,
  betfairOdds: number
): number {
  if (shouldUseTipPrice(strategy)) {
    return tip && tip.price > 0 ? tip.price : 0
  }
  return betfairOdds > 0 ? betfairOdds : 0
}
