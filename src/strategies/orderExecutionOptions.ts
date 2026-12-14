import type { BetSide, ExchangeMode } from '@bolt-types/index'

export const DEFAULT_ORDER_DURATION_SECONDS = 15
export const MIN_ORDER_DURATION_SECONDS = 5
export const MAX_ORDER_DURATION_SECONDS = 300

export function normalizeExchangeMode(value: unknown): ExchangeMode {
  if (value === 'take_only' || value === 'dark' || value === 'make_and_take') {
    return value
  }
  return 'make_and_take'
}

export function clampOrderDurationSeconds(value: unknown): number {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n)) return DEFAULT_ORDER_DURATION_SECONDS
  return Math.min(MAX_ORDER_DURATION_SECONDS, Math.max(MIN_ORDER_DURATION_SECONDS, n))
}

export function describeExchangeMode(mode: ExchangeMode | undefined): string {
  switch (normalizeExchangeMode(mode)) {
    case 'take_only':
      return 'só tomar liquidez'
    case 'dark':
      return 'oculta'
    default:
      return 'tomar e deixar no livro'
  }
}

/** BACK toma odd >= limite; LAY toma odd <= limite. */
export function quotedMeetsLimit(side: BetSide, limit: number, quoted: number): boolean {
  if (!(limit > 1) || !(quoted > 1)) return false
  if (side === 'LAY') return quoted <= limit + 1e-9
  return quoted >= limit - 1e-9
}
