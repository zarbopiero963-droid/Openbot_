import type { BetRecord, OperationMode } from '@bolt-types/index'

export interface BetTotals {
  mode: OperationMode
  /** Matched stake of the settled bets. */
  staked: number
  result: number
  /** Result over matched stake; absent without a matched stake. */
  roi?: number
  /** Settled bets left out because their matched stake or result is not known: never guessed. */
  unknown: number
}

const cents = (value: number): number => Math.round(value * 100) / 100

/** RC-C02: totals of the settled bets on what was really matched. SIMULATION and REAL are never added together. */
export function betTotals(bets: BetRecord[]): BetTotals[] {
  return (['SIMULATION', 'REAL'] as const).flatMap((mode) => {
    const settled = bets.filter((bet) => bet.mode === mode && bet.status === 'SETTLED')
    if (settled.length === 0) return []
    let staked = 0
    let result = 0
    let unknown = 0
    for (const bet of settled) {
      // A settled row with an open part was settled by a version that does not know the quantities, on the whole stake.
      const matched = mode === 'SIMULATION' ? bet.stake : bet.remainingStake === 0 ? bet.matchedStake : undefined
      if (matched === undefined || bet.result === undefined) unknown++
      else {
        staked += matched
        result += bet.result
      }
    }
    return [{ mode, staked: cents(staked), result: cents(result), unknown, ...(staked > 0 ? { roi: result / staked } : {}) }]
  })
}

/** Requested stake split into matched, open and cancelled; null while the bookmaker did not say it. */
export function stakeSplit(bet: BetRecord): { matched: number; open?: number; cancelled?: number } | null {
  if (bet.mode !== 'REAL' || bet.matchedStake === undefined) return null
  const { matchedStake: matched, remainingStake: open } = bet
  return { matched, ...(open === undefined ? {} : { open, cancelled: cents(Math.max(0, bet.stake - matched - open)) }) }
}
