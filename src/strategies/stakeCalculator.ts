import type { AppSettings, StrategyStake } from '@bolt-types/index'

/** Stake de estratégia: apenas reais inteiros (5, 6, 10...). */
export function normalizeFixedStake(value: number): number {
  if (!Number.isFinite(value)) return 1
  return Math.max(1, Math.round(value))
}

export function calculateStake(
  stake: StrategyStake,
  balance: number,
  settings: AppSettings
): number {
  let amount = 0

  if (stake.type === 'FIXED') {
    amount = normalizeFixedStake(stake.value)
  } else if (stake.type === 'PERCENT_BANKROLL') {
    amount = (balance * stake.value) / 100
  }

  if (amount > settings.maxStake) {
    amount = settings.maxStake
  }

  return Math.round(amount * 100) / 100
}
