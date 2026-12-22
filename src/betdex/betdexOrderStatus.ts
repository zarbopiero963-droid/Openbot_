import type { BetSide, BetStatus } from '@bolt-types/index'
import { BETDEX_COMMISSION_RATE, type BdxOrder, type BdxTrade } from './types'

const OPEN = new Set(['Pending', 'Unmatched', 'PartiallyMatched'])
const SETTLED = new Set(['Won', 'Lost', 'HalfWon', 'HalfLost', 'Push'])

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

export function isBetdexOrderOpen(order: Pick<BdxOrder, 'status'>): boolean {
  return OPEN.has(order.status)
}

export function isBetdexOrderSettled(order: Pick<BdxOrder, 'status'>): boolean {
  return SETTLED.has(order.status) || order.status === 'Voided'
}

export function tradesOfOrder(orderId: string, trades: BdxTrade[]): BdxTrade[] {
  const referenced = trades.some((trade) => trade.order?._ids?.length)
  return referenced ? trades.filter((trade) => trade.order?._ids?.includes(orderId)) : trades
}

export function betdexMatchedStake(order: BdxOrder, trades: BdxTrade[]): number {
  const fromTrades = trades.reduce((sum, trade) => sum + Number(trade.stake ?? 0), 0)
  if (fromTrades > 0) return round2(fromTrades)
  const unmatched = Number(order.stakeUnmatched ?? (OPEN.has(order.status) ? order.stake : 0))
  const voided = Number(order.stakeVoided ?? 0)
  return round2(Math.max(0, Number(order.stake) - unmatched - voided))
}

/**
 * RC-C02: quantities for the row. The trades and the order must agree: a trade without its stake, trades that do not
 * add up to what the order says is matched, or a `Matched` order with an open part leave both unknown.
 */
export function betdexQuantities(order: BdxOrder, trades: BdxTrade[]): { matchedStake?: number; remainingStake?: number } {
  const given = order.stakeUnmatched
  const unmatched = typeof given === 'number' && Number.isFinite(given) && given >= 0 ? given : undefined
  const matchedStake = betdexMatchedStake(order, trades)
  if (order.status === 'Matched' && (unmatched ?? 0) >= 0.01) return {}
  if (trades.length > 0) {
    if (trades.some((trade) => !(typeof trade.stake === 'number' && trade.stake >= 0))) return {}
    const whole = unmatched !== undefined || order.status === 'Matched'
    const declared = Number(order.stake) - (unmatched ?? 0) - Number(order.stakeVoided ?? 0)
    if (whole && !(Math.abs(declared - matchedStake) < 0.01)) return {}
  }
  return { matchedStake, remainingStake: isBetdexOrderOpen(order) ? unmatched : 0 }
}

export function betdexAveragePrice(order: BdxOrder, trades: BdxTrade[]): number | undefined {
  const stake = trades.reduce((sum, trade) => sum + Number(trade.stake ?? 0), 0)
  if (stake > 0) {
    return round2(trades.reduce((sum, trade) => sum + Number(trade.price) * Number(trade.stake), 0) / stake)
  }
  return betdexMatchedStake(order, trades) > 0 ? Number(order.price) : undefined
}

/** Status do OpenBot a partir da ordem BetDEX. */
export function classifyBetdexOrder(order: BdxOrder, trades: BdxTrade[]): BetStatus {
  const matched = betdexMatchedStake(order, trades)
  // Closed with nothing matched only when BetDEX says so: no trade, and quantities that leave nothing.
  const nothingMatched = matched === 0 && trades.length === 0
  switch (order.status) {
    case 'Pending':
      return 'PENDING'
    case 'Unmatched':
      return 'UNMATCHED'
    case 'PartiallyMatched':
    case 'Matched':
      return 'ACCEPTED'
    case 'Won':
    case 'Lost':
    case 'HalfWon':
    case 'HalfLost':
    case 'Push':
      return 'SETTLED'
    case 'Voided':
      return 'VOIDED'
    case 'Failed':
      if (nothingMatched) return 'REJECTED'
      // A trade is a real position whatever the status says; without one a missing or odd quantity proves nothing.
      return trades.length > 0 && matched > 0 ? 'ACCEPTED' : 'UNKNOWN'
    case 'Cancelled':
      return matched > 0 ? 'ACCEPTED' : nothingMatched ? 'LAPSED' : 'UNKNOWN'
    default:
      return 'UNKNOWN'
  }
}

/**
 * Status reported to the E03 read-only recovery for a BetDEX order. It is derived from
 * {@link classifyBetdexOrder} so recovery and settlement can never disagree: a Cancelled
 * order that still carries matched stake is ACCEPTED (the matched exposure is kept open for
 * settlement), never closed. SETTLED stays ACCEPTED so the settlement service books the
 * result once; an unknown provider status returns undefined (fail closed).
 */
export function betdexRecoveryStatus(
  order: BdxOrder,
  trades: BdxTrade[]
): 'ACCEPTED' | 'UNMATCHED' | 'REJECTED' | 'LAPSED' | 'VOIDED' | undefined {
  switch (classifyBetdexOrder(order, trades)) {
    case 'ACCEPTED':
    case 'SETTLED':
      return 'ACCEPTED'
    case 'PENDING':
    case 'UNMATCHED':
      return 'UNMATCHED'
    case 'LAPSED':
      return 'LAPSED'
    case 'VOIDED':
      return 'VOIDED'
    case 'REJECTED':
      return 'REJECTED'
    default:
      return undefined
  }
}

/** Motivos oficiais de cancelamento (FAQ da API) em português. */
export function describeBetdexCancellation(reason: string | null | undefined): string {
  const value = String(reason ?? '').trim()
  if (!value) return 'ordem encerrada sem correspondência'
  if (/CancelUnmatched/i.test(value)) return 'sem liquidez na odd pedida (só tomar)'
  if (/^Requested$/i.test(value)) return 'cancelada (tempo da ordem esgotado ou pedido manual)'
  if (/went in-play/i.test(value)) return 'cancelada quando o jogo começou'
  if (/status locked/i.test(value)) return 'cancelada quando o mercado travou'
  if (/Unmatched at settlement/i.test(value)) return 'sem correspondência até a liquidação'
  if (/Stale heartbeat/i.test(value)) return 'cancelada por heartbeat'
  if (/TIMEOUT/i.test(value)) return 'falha de processamento na BetDEX (timeout)'
  return value
}

/**
 * P/L final da ordem liquidada, já com a comissão de 1% sobre lucro.
 * Usa o `profitLoss` dos trades (vem da BetDEX); sem ele, calcula pelo status.
 */
export function betdexSettledProfit(
  order: BdxOrder,
  trades: BdxTrade[],
  side: BetSide
): number | undefined {
  if (order.status === 'Voided' || order.status === 'Push') return 0
  if (!SETTLED.has(order.status)) return undefined
  // RC-C02: a sum that lacks a trade, or the result of one, is not the result of the order.
  const { matchedStake: matched } = betdexQuantities(order, trades)
  if (matched === undefined) return undefined

  const fromTrades = trades
    .map((trade) => trade.profitLoss)
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value))

  if (fromTrades.length > 0 && fromTrades.length < trades.length) return undefined

  let gross: number
  if (fromTrades.length > 0) {
    gross = fromTrades.reduce((sum, value) => sum + value, 0)
  } else {
    const price = betdexAveragePrice(order, trades) ?? Number(order.price)
    const win = side === 'LAY' ? matched : matched * (price - 1)
    const loss = side === 'LAY' ? -matched * (price - 1) : -matched
    const byStatus: Record<string, number> = { Won: win, HalfWon: win / 2, Lost: loss, HalfLost: loss / 2 }
    gross = byStatus[order.status] ?? 0
  }

  const net = gross > 0 ? gross * (1 - BETDEX_COMMISSION_RATE) : gross
  return round2(net)
}
