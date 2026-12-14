import type { BetSide } from '@bolt-types/index'

const LADDER: Array<{ below: number; step: number }> = [
  { below: 2, step: 0.01 },
  { below: 3, step: 0.02 },
  { below: 4, step: 0.05 },
  { below: 6, step: 0.1 },
  { below: 10, step: 0.2 },
  { below: 20, step: 0.5 },
  { below: 30, step: 1 },
  { below: 50, step: 2 },
  { below: 100, step: 5 },
  { below: Number.POSITIVE_INFINITY, step: 10 }
]

function roundOdds(price: number): number {
  return Number(price.toFixed(2))
}

export function betionalTickStep(price: number): number {
  if (!Number.isFinite(price) || price <= 1) return 0.01
  return LADDER.find((band) => price < band.below)?.step ?? 10
}

/** Encaixa o preço no tick válido mais próximo da escada decimal da Betional. */
export function snapToBetionalLadder(price: number): number {
  if (!Number.isFinite(price)) return 1.01
  if (price <= 1.01) return 1.01
  const step = betionalTickStep(price)
  const snapped = Math.round((price + Number.EPSILON) / step) * step
  return Number(Math.max(1.01, snapped).toFixed(2))
}

export function nextBetionalTickUp(price: number): number {
  const current = snapToBetionalLadder(price)
  const step = betionalTickStep(current)
  return roundOdds(current + step)
}

export function nextBetionalTickDown(price: number): number {
  const current = snapToBetionalLadder(price)
  const probe = Math.max(1.01, current - 0.0001)
  const step = betionalTickStep(probe)
  return roundOdds(Math.max(1.01, current - step))
}

export function applyBetionalDisadvantageTicks(
  referenceOdds: number,
  ticks: number,
  side: BetSide
): number {
  let current = snapToBetionalLadder(referenceOdds)
  const count = Math.max(0, Math.floor(ticks))
  for (let index = 0; index < count; index += 1) {
    current = side === 'BACK' ? nextBetionalTickDown(current) : nextBetionalTickUp(current)
  }
  return current
}

export function describeBetionalDisadvantageOdds(
  referenceOdds: number,
  ticks: number,
  side: BetSide
): string {
  const snapped = snapToBetionalLadder(referenceOdds)
  const original = roundOdds(referenceOdds)
  if (ticks <= 0) {
    if (snapped !== original) return `${snapped.toFixed(2)} (ajustado de ${original.toFixed(2)})`
    return snapped.toFixed(2)
  }
  const orderOdds = applyBetionalDisadvantageTicks(referenceOdds, ticks, side)
  const directionLabel = side === 'BACK' ? 'abaixo' : 'acima'
  const refLabel = snapped !== original ? `${original.toFixed(2)}→${snapped.toFixed(2)}` : original.toFixed(2)
  return `${orderOdds.toFixed(2)} (ref. ${refLabel}, ${ticks} tick(s) ${directionLabel})`
}
