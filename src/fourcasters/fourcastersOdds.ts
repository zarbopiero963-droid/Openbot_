/** Odd americana (−110, +150) → decimal. */
export function americanToDecimal(american: number): number {
  if (!Number.isFinite(american) || american === 0) return NaN
  return american > 0 ? 1 + american / 100 : 1 + 100 / -american
}

/**
 * Decimal → odd americana inteira, arredondada a favor de quem aposta
 * (nunca pede odd pior que a decimal informada).
 */
export function decimalToAmerican(decimal: number): number {
  if (!(decimal > 1)) return NaN
  const raw = decimal >= 2 ? (decimal - 1) * 100 : -100 / (decimal - 1)
  const rounded = Math.ceil(raw - 1e-9)
  if (rounded > -100 && rounded < 100) return 100
  return rounded
}

/** Odd decimal do lado contrário (lay em D = back do oposto em D/(D−1)). */
export function oppositeDecimal(decimal: number): number {
  return decimal / (decimal - 1)
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100
}
