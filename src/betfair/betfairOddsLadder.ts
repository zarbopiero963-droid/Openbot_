import type { BetSide } from '@bolt-types/index'

function roundOdds(price: number): number {
  return Number(price.toFixed(2))
}

function ladderBand(price: number): { start: number; size: number; end: number } {
  if (price < 2) return { start: 1.01, size: 0.01, end: 2 }
  if (price < 3) return { start: 2, size: 0.02, end: 3 }
  if (price < 4) return { start: 3, size: 0.05, end: 4 }
  if (price < 6) return { start: 4, size: 0.1, end: 6 }
  if (price < 10) return { start: 6, size: 0.2, end: 10 }
  if (price < 20) return { start: 10, size: 0.5, end: 20 }
  if (price < 30) return { start: 20, size: 1, end: 30 }
  if (price < 50) return { start: 30, size: 2, end: 50 }
  if (price < 100) return { start: 50, size: 5, end: 100 }
  return { start: 100, size: 10, end: 1000 }
}

/** Encaixa o preço no tick válido mais próximo da escada Betfair. */
export function snapToOddsLadder(price: number): number {
  if (!Number.isFinite(price)) return 1.01
  if (price <= 1.01) return 1.01
  if (price >= 1000) return 1000

  const rounded = roundOdds(price)
  const { start, size, end } = ladderBand(rounded)
  const startCents = Math.round(start * 100)
  const sizeCents = Math.round(size * 100)
  const priceCents = Math.round(rounded * 100)
  const steps = Math.round((priceCents - startCents) / sizeCents)
  const snappedCents = startCents + steps * sizeCents
  const minCents = Math.round(start * 100)
  const maxCents = Math.round(end * 100)
  const clamped = Math.min(maxCents, Math.max(minCents, snappedCents))
  return roundOdds(clamped / 100)
}

export function nextTickUp(price: number): number {
  const current = snapToOddsLadder(price)
  if (current < 2) return roundOdds(current + 0.01)
  if (current < 3) return roundOdds(current + 0.02)
  if (current < 4) return roundOdds(current + 0.05)
  if (current < 6) return roundOdds(current + 0.1)
  if (current < 10) return roundOdds(current + 0.2)
  if (current < 20) return roundOdds(current + 0.5)
  if (current < 30) return roundOdds(current + 1)
  if (current < 50) return roundOdds(current + 2)
  if (current < 100) return roundOdds(current + 5)
  if (current < 1000) return roundOdds(current + 10)
  return current
}

export function nextTickDown(price: number): number {
  const current = snapToOddsLadder(price)
  if (current <= 2) return roundOdds(Math.max(1.01, current - 0.01))
  if (current <= 3) return roundOdds(current - 0.02)
  if (current <= 4) return roundOdds(current - 0.05)
  if (current <= 6) return roundOdds(current - 0.1)
  if (current <= 10) return roundOdds(current - 0.2)
  if (current <= 20) return roundOdds(current - 0.5)
  if (current <= 30) return roundOdds(current - 1)
  if (current <= 50) return roundOdds(current - 2)
  if (current <= 100) return roundOdds(current - 5)
  if (current <= 1000) return roundOdds(current - 10)
  return roundOdds(Math.max(1.01, current - 10))
}

export function moveOddsByTicks(
  price: number,
  ticks: number,
  direction: 'up' | 'down'
): number {
  let current = snapToOddsLadder(price)
  if (ticks <= 0) return current

  for (let index = 0; index < ticks; index += 1) {
    current = direction === 'up' ? nextTickUp(current) : nextTickDown(current)
  }

  return current
}

export function applyDisadvantageTicks(
  referenceOdds: number,
  ticks: number,
  side: BetSide
): number {
  const snapped = snapToOddsLadder(referenceOdds)
  if (ticks <= 0) return snapped
  const direction = side === 'BACK' ? 'down' : 'up'
  return moveOddsByTicks(snapped, ticks, direction)
}

export function describeDisadvantageOdds(
  referenceOdds: number,
  ticks: number,
  side: BetSide
): string {
  const snapped = snapToOddsLadder(referenceOdds)
  const original = roundOdds(referenceOdds)

  if (ticks <= 0) {
    if (snapped !== original) {
      return `${snapped.toFixed(2)} (ajustado de ${original.toFixed(2)})`
    }
    return `${snapped.toFixed(2)}`
  }

  const orderOdds = applyDisadvantageTicks(referenceOdds, ticks, side)
  const directionLabel = side === 'BACK' ? 'abaixo' : 'acima'
  const refLabel = snapped !== original ? `${original.toFixed(2)}→${snapped.toFixed(2)}` : original.toFixed(2)
  return `${orderOdds.toFixed(2)} (ref. ${refLabel}, ${ticks} tick(s) ${directionLabel})`
}
