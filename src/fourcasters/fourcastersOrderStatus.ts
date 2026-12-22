import type { BetSide, BetStatus } from '@bolt-types/index'
import { americanToDecimal, oppositeDecimal, round2 } from './fourcastersOdds'
import type { FcBetRow, FcBetsByReference, FcMatchedFill, FcUser } from './types'

export interface FourcastersOrderSnapshot {
  status: BetStatus
  /** Ainda há parte da ordem no livro. */
  open: boolean
  /** Stake no padrão do OpenBot (LAY = stake do apostador a favor). */
  matchedStake: number
  /** Odd decimal no padrão do OpenBot (LAY = odd contra). */
  matchedOdds?: number
  profit?: number
  reason: string
}

function num(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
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
  risk: number
  odds: number
}

function averageDecimal(fills: Fill[]): number | undefined {
  const total = fills.reduce((sum, fill) => sum + fill.risk, 0)
  if (!(total > 0)) return undefined
  return fills.reduce((sum, fill) => sum + americanToDecimal(fill.odds) * fill.risk, 0) / total
}

function summarize(fills: Fill[], side: BetSide): { matchedStake: number; matchedOdds?: number } {
  const legDecimal = averageDecimal(fills)
  if (!legDecimal) return { matchedStake: 0 }
  const risk = fills.reduce((sum, fill) => sum + fill.risk, 0)
  return {
    matchedStake: round2(openBotStake(risk, legDecimal, side)),
    matchedOdds: round2(openBotOdds(legDecimal, side))
  }
}

/** Casamentos devolvidos pelo place (`amount` = stake casada daquele preenchimento). */
export function summarizePlaceFills(fills: FcMatchedFill[] | undefined, side: BetSide) {
  return summarize(
    (fills ?? [])
      .map((fill) => ({ risk: num(fill.amount), odds: num(fill.odds) }))
      .filter((fill) => fill.risk > 0 && fill.odds !== 0),
    side
  )
}

function rowFills(rows: FcBetRow[]): Fill[] {
  return rows
    .map((row) => ({ risk: num(row.bet), odds: num(row.odds) }))
    .filter((fill) => fill.risk > 0 && fill.odds !== 0)
}

function isRefund(row: FcBetRow): boolean {
  return Boolean(row.adminRefund) || /refund|push/i.test(String(row.outcome ?? ''))
}

/** Zero when nothing is in the book any more; otherwise not derived: what is left counts as not matched. */
export function fourcastersRemainingStake(snapshot: Pick<FourcastersOrderSnapshot, 'open'>): number | undefined {
  return snapshot.open ? undefined : 0
}

/** Status do OpenBot a partir do que a 4casters tem para o userReference da ordem. */
export function classifyFourcastersBets(bets: FcBetsByReference, side: BetSide): FourcastersOrderSnapshot {
  const open = bets.unmatched.some((row) => !row.cancelled && !row.closed && num(row.remaining ?? row.bet) > 0)
  const fills = [...rowFills(bets.matched), ...rowFills(bets.graded)]
  const { matchedStake, matchedOdds } = summarize(fills, side)

  if (bets.graded.length > 0 && bets.matched.length === 0 && !open) {
    if (bets.graded.every(isRefund)) {
      return { status: 'VOIDED', open, matchedStake, matchedOdds, profit: 0, reason: 'aposta reembolsada pela 4casters' }
    }
    const profit = round2(bets.graded.reduce((sum, row) => sum + num(row.result), 0))
    return { status: 'SETTLED', open, matchedStake, matchedOdds, profit, reason: '' }
  }
  if (fills.length > 0) return { status: 'ACCEPTED', open, matchedStake, matchedOdds, reason: '' }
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
