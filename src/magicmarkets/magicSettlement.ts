import { parseUsdt } from './MagicApi'
import type { MagicOrder } from './types'

export type MagicFinalScore = { home: number; away: number }
export type MagicWinLossCell = 'w' | 'l' | 'p' | 'v'

/**
 * Liquidação Magic (docs oficiais):
 * - status `done` = matched, NÃO settled
 * - `profit_loss` final chega depois que o evento termina
 * - status `reconciled` / bets[].reconciled = liquidado
 * - `GET /v2/sports/{sport}/bet_types/{bet_type}/` → winloss_grid[home][away]
 * - `current_score` é o placar na hora da ORDEM, não o resultado final
 */

export function extractFinalScore(order: MagicOrder): MagicFinalScore | undefined {
  const result = order.event_info?.result
  if (!result || typeof result !== 'object') return undefined
  const home = Number((result as { ft_home?: unknown }).ft_home)
  const away = Number((result as { ft_away?: unknown }).ft_away)
  if (!Number.isFinite(home) || !Number.isFinite(away) || home < 0 || away < 0) {
    return undefined
  }
  return { home, away }
}

/** Evento já deve ter acabado — só então o profit_loss da ordem done é o final. */
export function isMagicEventFinished(order: MagicOrder, nowMs = Date.now()): boolean {
  if ((order.status ?? '').trim().toLowerCase() === 'reconciled') return true
  if (extractFinalScore(order)) return true
  if (order.bets?.some((bet) => bet.reconciled === true)) return true

  const start =
    order.event_info?.start_time ??
    (order.event_info as { date?: string } | null | undefined)?.date
  if (start) {
    const kickoff = Date.parse(start)
    // partida + 2h30 cobre 90'+acréscimos; placar FT costuma já existir
    if (Number.isFinite(kickoff) && nowMs - kickoff >= 2.5 * 60 * 60 * 1000) return true
  }
  return false
}

/**
 * P/L confiável segundo a API:
 * 1) ordem/bets reconciliados
 * 2) evento acabou e profit_loss já veio (docs: “final profit_loss lands after the event”)
 * 3) prejuízo negativo em ordem fechada (nunca é o “lucro potencial” do fill)
 */
export function extractTrustedSettledProfit(
  order: MagicOrder,
  options?: { eventFinished?: boolean }
): number | undefined {
  const status = (order.status ?? '').trim().toLowerCase()
  const orderPnL = parseUsdt(order.profit_loss)
  const eventFinished = options?.eventFinished ?? isMagicEventFinished(order)

  if (status === 'reconciled' && orderPnL !== null) {
    return orderPnL
  }

  const bets = order.bets ?? []
  let reconciledSum = 0
  let reconciledCount = 0
  let pending = false
  const open = !order.closed && status !== 'done' && status !== 'reconciled'
  for (const bet of bets) {
    const code = (bet.status?.code ?? '').trim().toLowerCase()
    const settled = bet.reconciled === true || code === 'settled' || code === 'reconciled'
    const pnl = parseUsdt(bet.profit_loss)
    if (!settled || pnl === null) {
      // RC-C02: a bet that is matched, or still may be, and has no result yet: the sum is not the result of the order.
      const stake = parseUsdt(bet.got_stake)
      if ((stake ?? 0) > 0 || (stake === null && ((bet.got_price ?? 0) > 1 || (open && code !== 'failed')))) pending = true
      continue
    }
    reconciledSum += pnl
    reconciledCount += 1
  }
  if (reconciledCount > 0 && !pending) return reconciledSum

  if (eventFinished && orderPnL !== null && (status === 'done' || status === 'reconciled' || order.closed)) {
    return orderPnL
  }

  if (orderPnL !== null && orderPnL < 0 && (status === 'done' || order.closed)) {
    return orderPnL
  }

  return undefined
}

export function outcomeFromWinlossGrid(
  grid: string[][] | undefined,
  home: number,
  away: number
): MagicWinLossCell | undefined {
  if (!grid?.length) return undefined
  const row = grid[home]
  if (!row) return undefined
  const cell = String(row[away] ?? '')
    .trim()
    .toLowerCase()
  if (cell === 'w' || cell === 'l' || cell === 'p' || cell === 'v') return cell
  return undefined
}

export function profitFromWinlossCell(
  cell: MagicWinLossCell,
  side: 'BACK' | 'LAY',
  odds: number,
  stake: number
): number | undefined {
  if (stake <= 0 || odds <= 1) return 0
  if (cell === 'p' || cell === 'v') return 0
  const won = cell === 'w'
  if (side === 'BACK') {
    return round2(won ? stake * (odds - 1) : -stake)
  }
  return round2(won ? -stake * (odds - 1) : stake)
}

export function parseMagicMarketId(marketId: string): {
  sport: string
  eventId: string
  betType: string
} | undefined {
  const parts = marketId.split('|')
  if (parts.length < 3) return undefined
  const sport = parts[0]?.trim() || 'fb'
  const eventId = parts[1]?.trim()
  const betType = parts.slice(2).join('|').trim()
  if (!eventId || !betType) return undefined
  return { sport, eventId, betType }
}

export function magicEventIdFromMarketId(marketId: string): string | undefined {
  return parseMagicMarketId(marketId)?.eventId
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}
