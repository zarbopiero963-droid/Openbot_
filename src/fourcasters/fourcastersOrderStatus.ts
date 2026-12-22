import type { BetSide, BetStatus } from '@bolt-types/index'
import { americanToDecimal, oppositeDecimal, round2 } from './fourcastersOdds'
import type { FcBetRow, FcBetsByReference, FcMatchedFill, FcUser } from './types'

export interface FourcastersOrderSnapshot {
  status: BetStatus
  /** Ainda há parte da ordem no livro. */
  open: boolean
  /** Stake no padrão do OpenBot (LAY = stake do apostador a favor). Absent when a matched row does not give its amount or price. */
  matchedStake?: number
  /** Zero only when 4casters says that the rest is closed; absent = not known. */
  remainingStake?: number
  /** Odd decimal no padrão do OpenBot (LAY = odd contra). */
  matchedOdds?: number
  profit?: number
  reason: string
}

function num(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

function amount(value: unknown): number {
  return value === null || value === undefined || value === '' ? NaN : Number(value)
}

/** Odd decimal da ordem enviada → odd do OpenBot (LAY guarda a odd contra). */
export function openBotOdds(legDecimal: number, side: BetSide): number {
  return side === 'LAY' ? oppositeDecimal(legDecimal) : legDecimal
}

/**
 * Risco casado (o que foi arriscado na 4casters) → stake do OpenBot.
 * No LAY o risco é a responsabilidade; a stake a favor é o ganho do lado enviado.
 */
export function openBotStake(risk: number, legDecimal: number, side: BetSide): number {
  return side === 'LAY' ? risk * (legDecimal - 1) : risk
}

interface Fill {
  /** NaN when not given. */
  risk: number
  odds: number
}

const isFill = (fill: Fill): boolean => fill.risk > 0 && fill.odds !== 0

function averageDecimal(fills: Fill[]): number | undefined {
  const total = fills.reduce((sum, fill) => sum + fill.risk, 0)
  if (!(total > 0)) return undefined
  return fills.reduce((sum, fill) => sum + americanToDecimal(fill.odds) * fill.risk, 0) / total
}

/** RC-C02: the sum of a list where a row lacks its amount or price is not known. No usable row at all: zero. */
function summarize(rows: Fill[], side: BetSide): { matchedStake?: number; matchedOdds?: number } {
  const fills = rows.filter(isFill)
  const legDecimal = averageDecimal(fills)
  if (!legDecimal) return { matchedStake: 0 }
  if (rows.some((row) => !isFill(row) && row.risk !== 0)) return {}
  const risk = fills.reduce((sum, fill) => sum + fill.risk, 0)
  return {
    matchedStake: round2(openBotStake(risk, legDecimal, side)),
    matchedOdds: round2(openBotOdds(legDecimal, side))
  }
}

/** Casamentos devolvidos pelo place (`amount` = stake casada daquele preenchimento). */
export function summarizePlaceFills(fills: FcMatchedFill[] | undefined, side: BetSide) {
  return summarize(
    (fills ?? []).map((fill) => ({ risk: amount(fill.amount), odds: num(fill.odds) })),
    side
  )
}

function rowFills(rows: FcBetRow[]): Fill[] {
  return rows.map((row) => ({ risk: amount(row.bet), odds: num(row.odds) }))
}

function isRefund(row: FcBetRow): boolean {
  return Boolean(row.adminRefund) || /refund|push/i.test(String(row.outcome ?? ''))
}

/** Status do OpenBot a partir do que a 4casters tem para o userReference da ordem. */
export function classifyFourcastersBets(bets: FcBetsByReference, side: BetSide): FourcastersOrderSnapshot {
  // A row in the book without its amount is still in the book.
  const open = bets.unmatched.some((row) => !row.cancelled && !row.closed && amount(row.remaining ?? row.bet) !== 0)
  const rows = [...rowFills(bets.matched), ...rowFills(bets.graded)]
  const { matchedStake, matchedOdds } = summarize(rows, side)
  // The book row missing from the answer is not proof that the rest is closed: the row itself must say it.
  const remainingStake = !open && bets.unmatched.length > 0 ? 0 : undefined

  if (bets.graded.length > 0 && bets.matched.length === 0 && !open) {
    if (bets.graded.every(isRefund)) {
      return { status: 'VOIDED', open, matchedStake, matchedOdds, profit: 0, reason: 'aposta reembolsada pela 4casters' }
    }
    // A result that is missing is not zero: settled only when every row gives it.
    const known = bets.graded.every((row) => isRefund(row) || Number.isFinite(amount(row.result)))
    const profit = known ? round2(bets.graded.reduce((sum, row) => sum + num(row.result), 0)) : undefined
    return { status: 'SETTLED', open, matchedStake, matchedOdds, profit, reason: '' }
  }
  if (rows.some(isFill)) return { status: 'ACCEPTED', open, matchedStake, remainingStake, matchedOdds, reason: '' }
  // Rows of a matched order without a usable amount: not "nothing matched".
  if (rows.some((row) => row.risk !== 0)) return { status: 'UNKNOWN', open, reason: 'a 4casters não informou quanto foi casado' }
  if (open) return { status: 'UNMATCHED', open, matchedStake: 0, reason: '' }
  return { status: 'LAPSED', open, matchedStake: 0, reason: 'ordem encerrada sem correspondência' }
}

/**
 * Saldo livre. `displayBalance` não desconta apostas casadas: a responsabilidade vem à parte
 * em `liability` (negativa). Ordens só abertas no livro não entram em nenhum dos dois.
 */
export function availableBalance(user: FcUser): number {
  const liability = Math.min(0, num(user.liability))
  return round2(num(user.displayBalance) + liability + Math.max(0, num(user.creditLimit)))
}

/** Erros por ordem do place (`errorType`) em português. */
export function describeFourcastersPlaceError(error: string, errorType?: string, label = '4casters'): string {
  if (errorType === 'rejected_liability' || /insufficient balance/i.test(error)) {
    return `saldo insuficiente na ${label}`
  }
  if (errorType === 'rejected_order_too_small' || /other side less than/i.test(error)) {
    return `ordem pequena demais para ficar no livro (a ${label} exige US$ 10 do outro lado)`
  }
  if (/fill and kill has no matches|fill or kill has no matches/i.test(error)) {
    return 'sem liquidez na odd pedida (só tomar)'
  }
  if (/fill or kill matched but not fully/i.test(error)) return 'liquidez insuficiente para a stake inteira'
  if (/game not found/i.test(error)) return `jogo não encontrado na ${label}`
  if (errorType === 'system_error') return `falha interna da ${label} (${error})`
  return error || `ordem recusada pela ${label}`
}
