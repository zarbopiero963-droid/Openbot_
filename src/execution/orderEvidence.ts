import type { BetRecord } from '@bolt-types/index'
import type { ProviderOrderMatch } from './OrderReconciliationService'

/** An order as the provider describes it. A field the provider did not give is absent, never copied from our row. */
export type OrderEvidence = Omit<ProviderOrderMatch, 'clientReference' | 'accountKey'> & {
  /** Only when the provider itself answered with our reference, or for a query by our reference. */
  clientReference?: string
  accountKey?: string
  requestedOdds?: number
  /** Creation time at the provider, in ms. */
  createdAt?: number
}

/**
 * A closed order leaves the exposure only when the provider itself says how much was matched: the amount that is
 * missing from its answer may be a real position.
 */
export function closedWithoutMatchedAmount(status: OrderEvidence['status'], matchedStake: number | undefined): boolean {
  return matchedStake === undefined && (status === 'CANCELLED' || status === 'LAPSED' || status === 'REJECTED')
}

/** RC-R02: read-only evidence about one uncertain order. An implementation never sends, changes or closes an order. */
export interface OrderEvidenceSource {
  /** REFERENCE: found by our own reference (an order number also works where the API has it). ORDER_ID: only by its number. */
  readonly evidenceBy: 'REFERENCE' | 'ORDER_ID'
  readonly accountKey?: string
  isConnected(): boolean
  /** null = the provider does not know such an order (not a proof of absence); undefined = no usable answer. */
  readOrderEvidence(bet: Readonly<BetRecord>, externalBetId?: string): Promise<OrderEvidence | null | undefined>
}

/** Stake tolerance used by every recovery of a REAL order. */
const STAKE_TOLERANCE = 0.0100001
/** An order made well before our row is another order. */
const CLOCK_TOLERANCE_MS = 5 * 60_000

/**
 * Why `evidence` cannot be attributed to `bet`, or null when it can. Our own reference is random, so an order
 * that carries it is ours unless something contradicts it. Without it market, selection, side and requested
 * stake must all be present and equal: a missing field never matches.
 */
export function evidenceMismatch(bet: Readonly<BetRecord>, evidence: OrderEvidence, accountKey?: string): string | null {
  if (!evidence.externalBetId.trim()) return 'a casa não informou o número da ordem'
  if (bet.externalBetId && bet.externalBetId !== evidence.externalBetId) return 'o número da ordem não é o registrado na aposta'
  if (accountKey && evidence.accountKey && evidence.accountKey !== accountKey) return 'a ordem é de outra conta'
  if (evidence.clientReference !== undefined && evidence.clientReference !== bet.clientReference) return 'a ordem tem outra referência'
  const strict = !evidence.clientReference
  const differs = <T>(ours: T, theirs: T | undefined): boolean => (theirs === undefined ? strict : theirs !== ours)
  if (evidence.eventId !== undefined && evidence.eventId !== bet.eventId) return 'evento diferente ou não informado'
  if (differs(bet.marketId, evidence.marketId)) return 'mercado diferente ou não informado'
  if (differs(bet.selectionId, evidence.selectionId)) return 'seleção diferente ou não informada'
  if (differs(bet.side, evidence.side)) return 'lado (BACK/LAY) diferente ou não informado'
  if (evidence.requestedStake === undefined ? strict : !(Math.abs(evidence.requestedStake - bet.stake) <= STAKE_TOLERANCE)) {
    return 'stake diferente ou não informada'
  }
  if (evidence.createdAt !== undefined && evidence.createdAt < new Date(bet.placedAt).getTime() - CLOCK_TOLERANCE_MS) {
    return 'a ordem é anterior à aposta'
  }
  return null
}
