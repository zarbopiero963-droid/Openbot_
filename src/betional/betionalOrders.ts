import type { BetSide, BetStatus, PersistenceType, PlaceBetRequest } from '@bolt-types/index'
import { snapToBetionalLadder } from './betionalOdds'
import { BETIONAL_MIN_STAKE_USD } from './betionalMarketCatalog'

export interface BetionalOffer {
  runnerId: string
  eventId: string
  marketId: string
  side: 'back' | 'lay'
  odds: number
  stake: number
  keepInPlay: boolean
}

export interface BetionalOrderBody {
  oddsType: 'DECIMAL'
  exchangeType: 'back-lay'
  offers: BetionalOffer[]
}

export function parseBetionalMarketRef(marketId: string): { eventId: string; marketId: string } | null {
  const [eventId, rawMarketId] = marketId.split('|')
  if (!eventId || !rawMarketId) return null
  return { eventId, marketId: rawMarketId }
}

export function buildBetionalOrderBody(input: {
  runnerId: string
  eventId: string
  marketId: string
  side: BetSide
  odds: number
  stake: number
  keepInPlay: boolean
}): BetionalOrderBody {
  return {
    oddsType: 'DECIMAL',
    exchangeType: 'back-lay',
    offers: [
      {
        runnerId: input.runnerId,
        eventId: input.eventId,
        marketId: input.marketId,
        side: input.side === 'LAY' ? 'lay' : 'back',
        odds: snapToBetionalLadder(input.odds),
        stake: Math.round(input.stake * 100) / 100,
        keepInPlay: input.keepInPlay
      }
    ]
  }
}

export function betionalStakeError(stake: number): string | null {
  if (!Number.isFinite(stake) || stake < BETIONAL_MIN_STAKE_USD) {
    return `Stake mínima da Betional é US$ ${BETIONAL_MIN_STAKE_USD.toFixed(2)}`
  }
  return null
}

export function keepInPlayFromPersistence(persistence?: PersistenceType): boolean {
  return persistence === 'PERSIST'
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function asId(value: unknown): string | undefined {
  if (typeof value === 'string' && value.length > 0) return value
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return undefined
}

export interface BetionalOrderState {
  id?: string
  status: 'failed' | 'cancelled' | 'matched' | 'partial' | 'sending' | 'open'
  matchedRatio: number
  stake: number
  stakeMatched: number
  odds?: number
  delaySeconds: number | null
  rawStatus: string
}

export function readBetionalOffers(payload: unknown): Record<string, unknown>[] {
  const root = asRecord(payload)
  const offers = root?.offers
  if (Array.isArray(offers)) {
    return offers.map(asRecord).filter((item): item is Record<string, unknown> => item !== null)
  }
  if (Array.isArray(payload)) {
    return payload.map(asRecord).filter((item): item is Record<string, unknown> => item !== null)
  }
  if (root && (root.id || root.status)) return [root]
  const nested = asRecord(root?.order) ?? asRecord(root?.offer)
  return nested ? [nested] : []
}

export function classifyBetionalOrder(offer: Record<string, unknown>): BetionalOrderState {
  const stake = asNumber(offer.stake) ?? 0
  const stakeMatched = asNumber(offer.stakeMatched ?? offer['stake-matched']) ?? 0
  const matchedRatio = stake > 0 ? Math.min(1, Math.max(0, stakeMatched / stake)) : 0
  const rawStatus = typeof offer.status === 'string' ? offer.status : ''
  const status = rawStatus.toLowerCase()
  const delay = asNumber(offer.delay)
  let classified: BetionalOrderState['status']
  if (status === 'failed' || status === 'flushed') classified = 'failed'
  else if (status === 'cancelled') classified = 'cancelled'
  else if (status === 'matched' || matchedRatio >= 1) classified = 'matched'
  else if (matchedRatio > 0) classified = 'partial'
  else if (status === 'pending' || status === 'delayed' || status === 'review' || status.length === 0) {
    classified = 'sending'
  } else classified = 'open'

  return {
    id: asId(offer.id),
    status: classified,
    matchedRatio,
    stake,
    stakeMatched,
    odds: asNumber(offer.odds) ?? undefined,
    delaySeconds: delay,
    rawStatus
  }
}

export function betStatusFromBetional(state: BetionalOrderState): BetStatus {
  switch (state.status) {
    case 'failed':
      return 'REJECTED'
    case 'cancelled':
      return 'CANCELLED'
    case 'matched':
      return 'ACCEPTED'
    case 'partial':
      return state.matchedRatio > 0 ? 'ACCEPTED' : 'UNMATCHED'
    case 'sending':
    case 'open':
      return 'UNMATCHED'
    default:
      return 'UNKNOWN'
  }
}

export function orderFromPlaceRequest(
  request: PlaceBetRequest
): { eventId: string; marketId: string; runnerId: string } | null {
  const ref = parseBetionalMarketRef(request.marketId)
  if (!ref || !request.selectionId) return null
  return { eventId: ref.eventId, marketId: ref.marketId, runnerId: request.selectionId }
}
