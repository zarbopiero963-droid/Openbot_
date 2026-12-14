import type { BetSide } from '@bolt-types/index'

/** A 4casters só aceita ordem no livro se quem for tomar arriscar pelo menos isto (USD). */
export const FOURCASTERS_MIN_BOOK_COUNTERPART = 10

/** Comissão de quem toma liquidez (padrão da conta; vem em `commissionCharged`). */
export const FOURCASTERS_TAKER_COMMISSION = 0.01

/**
 * Quanto o outro lado arrisca contra a ordem que fica no livro.
 * A favor: stake × (odd − 1). Contra: a própria stake a favor.
 */
export function fourcastersBookCounterpart(stake: number, odd: number, side: BetSide): number {
  if (side === 'LAY') return stake
  return stake * Math.max(0, odd - 1)
}

/** Menor stake inteira para a ordem poder ficar no livro nesta odd; undefined se a odd não permite. */
export function fourcastersMinStakeForBook(odd: number, side: BetSide): number | undefined {
  if (side === 'LAY') return FOURCASTERS_MIN_BOOK_COUNTERPART
  if (!(odd > 1)) return undefined
  return Math.ceil(FOURCASTERS_MIN_BOOK_COUNTERPART / (odd - 1) - 1e-9)
}
