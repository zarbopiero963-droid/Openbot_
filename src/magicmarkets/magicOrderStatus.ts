import type { BetStatus } from '@bolt-types/index'
import { parseUsdt } from './MagicApi'
import type { MagicOrder } from './types'

/** A Magic deixa `price` nulo enquanto a ordem está open, mesmo com fill parcial. */
export function magicOrderHasFill(order: Pick<MagicOrder, 'status' | 'close_reason' | 'price' | 'stake' | 'bets'>): boolean {
  const reason = (order.close_reason ?? '').trim().toLowerCase()
  if (reason === 'order_filled' || reason === 'filled') return true

  const status = (order.status ?? '').trim().toLowerCase()
  if (status === 'done' || status === 'reconciled') return true

  if (typeof order.price === 'number' && Number.isFinite(order.price) && order.price > 1) return true

  const matchedStake = parseUsdt(order.stake)
  if (matchedStake !== null && matchedStake > 0 && status !== 'open' && status !== 'pending') return true

  return Boolean(
    order.bets?.some((bet) => {
      if (typeof bet.got_price === 'number' && Number.isFinite(bet.got_price) && bet.got_price > 1) {
        return true
      }
      const gotStake = parseUsdt(bet.got_stake)
      return gotStake !== null && gotStake > 0
    })
  )
}

/** Price of the order, or the average of its bets weighted on their matched stakes; undefined when one of them is missing. */
export function matchedPriceFromOrder(order: MagicOrder): number | undefined {
  if (typeof order.price === 'number' && Number.isFinite(order.price) && order.price > 1) {
    return order.price
  }
  const fills = (order.bets ?? [])
    .map((bet) => ({ price: typeof bet.got_price === 'number' && Number.isFinite(bet.got_price) && bet.got_price > 1 ? bet.got_price : undefined, stake: parseUsdt(bet.got_stake) }))
    .filter(({ price, stake }) => stake !== 0 && (price !== undefined || stake !== null))
  const first = fills[0]?.price
  if (first === undefined || fills.some(({ price }) => price === undefined)) return undefined
  if (fills.every(({ price }) => price === first)) return first
  if (fills.some(({ stake }) => stake === null || !(stake > 0))) return undefined
  const total = fills.reduce((sum, { stake }) => sum + (stake ?? 0), 0)
  return Math.round((fills.reduce((sum, { price, stake }) => sum + (price ?? 0) * (stake ?? 0), 0) / total) * 10000) / 10000
}

export function classifyMagicOrder(order: MagicOrder): BetStatus | null {
  if (magicOrderHasFill(order)) {
    const status = (order.status ?? '').trim().toLowerCase()
    if (status === 'reconciled') return 'SETTLED'
    // FU-R01-D: voided only in part, the matched rest is a position until it is settled.
    return status === 'full_void' ? 'VOIDED' : 'ACCEPTED'
  }
  // The rest may be a position and the answer does not say how much.
  if ((order.status ?? '').trim().toLowerCase() === 'partial_void') return 'UNKNOWN'
  return mapMagicOrderStatus(order.status ?? '', order.close_reason, order.closed)
}

export function mapMagicOrderStatus(
  status: string,
  closeReason?: string | null,
  closed?: boolean
): BetStatus | null {
  const value = status.trim().toLowerCase()
  const reason = (closeReason ?? '').trim().toLowerCase()

  if (
    reason === 'timed_out' ||
    reason === 'timeout' ||
    reason === 'expired' ||
    reason === 'duration'
  ) {
    return 'LAPSED'
  }

  if (value === 'failed') return 'REJECTED'

  if (
    reason === 'cancelled' ||
    reason === 'canceled' ||
    reason === 'user' ||
    reason === 'user_cancelled' ||
    reason === 'user_canceled'
  ) {
    return 'CANCELLED'
  }

  if (
    value === 'full_void' ||
    value === 'partial_void' ||
    reason === 'void' ||
    reason === 'voided'
  ) {
    return 'VOIDED'
  }

  if (value === 'open' || value === 'pending') {
    return closed ? 'LAPSED' : 'UNMATCHED'
  }

  if (value === 'reconciled') return 'SETTLED'
  if (value === 'done') return 'ACCEPTED'
  if (value === 'cancelled' || value === 'canceled') return 'CANCELLED'
  if (value === 'closed' || value === 'expired' || value === 'lapsed') return 'LAPSED'
  if (closed) return 'LAPSED'
  return null
}

export function describeMagicCloseReason(closeReason?: string | null): string | undefined {
  const reason = (closeReason ?? '').trim().toLowerCase()
  if (reason === 'timed_out' || reason === 'timeout' || reason === 'expired' || reason === 'duration') {
    return 'tempo esgotado sem correspondência'
  }
  if (reason === 'cancelled' || reason === 'canceled' || reason === 'user' || reason.includes('cancel')) {
    return 'ordem cancelada'
  }
  if (reason === 'void' || reason === 'voided') return 'ordem anulada'
  if (!reason) return 'não correspondida'
  return closeReason ?? undefined
}
