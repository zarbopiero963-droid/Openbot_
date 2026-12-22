import type { BetRecord, Bookmaker, OperationMode } from '@bolt-types/index'

export interface ProviderOrderMatch {
  clientReference: string
  externalBetId: string
  bookmaker: Bookmaker
  accountKey: string
  status: 'ACCEPTED' | 'UNMATCHED' | 'REJECTED' | 'LAPSED' | 'CANCELLED' | 'VOIDED'
  eventId?: string
  marketId?: string
  selectionId?: string
  side?: BetRecord['side']
  matchedStake?: number
  matchedOdds?: number
  /** Still open at the provider; absent when it did not say it. */
  remainingStake?: number
  /** Original requested stake reported by the provider, used to validate REAL recovery identity. */
  requestedStake?: number
}

/** Optional capability: read-only lookup using the exact client reference sent at placement. */
export interface OrderReferenceLookup {
  readonly bookmaker: Bookmaker
  readonly accountKey: string
  readonly referenceLookupMode: OperationMode
  /**
   * `bet` is the persisted row being reconciled (RC-R01): a provider whose reference carries no
   * order identity (Magic Markets `request_uuid`) reads it to attribute the order; the service
   * still validates every identity field of the returned match. Other providers ignore it.
   */
  findOrdersByClientReference(reference: string, bet?: Readonly<BetRecord>): Promise<ProviderOrderMatch[] | null | undefined>
}

export interface ReconciliationStorage {
  getBookmaker(): Bookmaker | null
  getOrdersAwaitingReconciliation(mode: OperationMode): Promise<BetRecord[]>
  applyReconciliationResult(
    betId: string,
    mode: OperationMode,
    status: ProviderOrderMatch['status'],
    externalBetId: string,
    matchedStake?: number,
    matchedOdds?: number,
    accountKey?: string,
    remainingStake?: number
  ): Promise<boolean>
}

/** REAL order still uncertain after this time despite the read-only lookups: not reconcilable (RC-B02). */
export const AMBIGUOUS_ORDER_GRACE_MS = 15 * 60 * 1000

export interface ReconciliationOptions {
  timeoutMs?: number
  backoff?: NotFoundBackoff
}

/**
 * RC-R02 (FU-R01-A): an order the provider keeps answering "not found" for (e.g. purged after some days) is
 * asked for less and less often, from one minute up to one hour, once older than `graceMs`. It stays
 * uncertain and is still reported as `not-found`. In memory: a restart asks again at once.
 */
export class NotFoundBackoff {
  private readonly waiting = new Map<string, { misses: number; until: number }>()

  constructor(private readonly graceMs: number, private readonly now: () => number = Date.now) {}

  isWaiting(betId: string): boolean {
    return (this.waiting.get(betId)?.until ?? 0) > this.now()
  }

  record(bet: BetRecord, notFound: boolean): void {
    if (!notFound || this.now() - new Date(bet.placedAt).getTime() < this.graceMs) {
      this.waiting.delete(bet.id)
      return
    }
    const misses = (this.waiting.get(bet.id)?.misses ?? 0) + 1
    this.waiting.set(bet.id, { misses, until: this.now() + Math.min(60_000 * 2 ** (misses - 1), 3_600_000) })
  }
}

export interface ReconciliationReport {
  scanned: number
  reconciled: number
  unresolved: number
  skipped: number
  expired?: number
  outcomes: Array<{ betId: string; outcome: 'reconciled' | 'not-found' | 'ambiguous' | 'mismatch' | 'unsupported' | 'timeout' | 'error' | 'skipped' }>
}

function matchesExactly(
  bet: BetRecord,
  match: ProviderOrderMatch,
  provider: OrderReferenceLookup,
  storageBookmaker: Bookmaker | null,
  mode: OperationMode
): boolean {
  const identityMatches = Boolean(bet.clientReference?.trim()) &&
    match.clientReference === bet.clientReference &&
    Boolean(match.externalBetId?.trim()) &&
    (!bet.externalBetId || bet.externalBetId === match.externalBetId) &&
    Boolean(provider.accountKey?.trim()) &&
    provider.bookmaker === storageBookmaker &&
    match.bookmaker === provider.bookmaker &&
    match.accountKey === provider.accountKey &&
    Boolean(match.eventId?.trim()) &&
    match.eventId === bet.eventId &&
    match.marketId === bet.marketId &&
    match.selectionId === bet.selectionId &&
    match.side === bet.side

  if (!identityMatches) return false
  if (mode === 'REAL') {
    // Real recovery must also confirm the original stake before changing local state.
    return Number.isFinite(match.requestedStake) &&
      Math.abs(Number(match.requestedStake) - bet.stake) <= 0.0100001
  }
  return true
}

async function lookupWithTimeout(
  provider: OrderReferenceLookup,
  bet: BetRecord,
  timeoutMs: number
): Promise<ProviderOrderMatch[] | null | undefined | 'timeout'> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      provider.findOrdersByClientReference(bet.clientReference as string, bet),
      new Promise<'timeout'>((resolve) => { timer = setTimeout(() => resolve('timeout'), timeoutMs) })
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/**
 * Reconciles persisted uncertain rows only through a mode-matched read-only lookup.
 * SIM recovery remains local; REAL recovery is enabled only for adapters with a native
 * client-reference lookup and exact account/order identity plus requested-stake validation.
 * This service has no placement or cancellation capability. Unsupported providers, missing
 * results, ambiguous results and mismatches remain PENDING/UNKNOWN. Re-running after a crash
 * repeats only the read-only lookup, never placeBet.
 */
export class OrderReconciliationService {
  async reconcile(
    storage: ReconciliationStorage,
    provider: OrderReferenceLookup | null | undefined,
    mode: OperationMode,
    expectedAccountKey: string,
    options: ReconciliationOptions = {}
  ): Promise<ReconciliationReport> {
    const report: ReconciliationReport = { scanned: 0, reconciled: 0, unresolved: 0, skipped: 0, outcomes: [] }
    if (mode !== 'SIMULATION' && mode !== 'REAL') throw new Error('Unsupported reconciliation mode')
    if (!expectedAccountKey.trim()) throw new Error('Expected provider account key is required')

    const pending = await storage.getOrdersAwaitingReconciliation(mode)
    report.scanned = pending.length
    const timeoutMs = Math.max(1, options.timeoutMs ?? 3000)
    const seen = new Set<string>()

    for (const bet of pending) {
      if (seen.has(bet.id)) {
        report.skipped++
        report.outcomes.push({ betId: bet.id, outcome: 'skipped' })
        continue
      }
      seen.add(bet.id)
      if (bet.mode !== mode || !['PENDING', 'UNKNOWN'].includes(bet.status)) {
        report.skipped++
        report.outcomes.push({ betId: bet.id, outcome: 'skipped' })
        continue
      }
      if (!bet.clientReference?.trim() || !provider || typeof provider.findOrdersByClientReference !== 'function' || provider.referenceLookupMode !== mode || !provider.accountKey?.trim() || provider.accountKey !== expectedAccountKey || provider.bookmaker !== storage.getBookmaker()) {
        report.unresolved++
        report.outcomes.push({ betId: bet.id, outcome: 'unsupported' })
        continue
      }

      if (options.backoff?.isWaiting(bet.id)) {
        report.unresolved++
        report.outcomes.push({ betId: bet.id, outcome: 'not-found' })
        continue
      }

      try {
        const result = await lookupWithTimeout(provider, bet, timeoutMs)
        options.backoff?.record(bet, result === null || (Array.isArray(result) && result.length === 0))
        if (result === 'timeout') {
          report.unresolved++
          report.outcomes.push({ betId: bet.id, outcome: 'timeout' })
          continue
        }
        if (result === undefined) {
          report.unresolved++
          report.outcomes.push({ betId: bet.id, outcome: 'error' })
          continue
        }
        if (result === null || result.length === 0) {
          report.unresolved++
          report.outcomes.push({ betId: bet.id, outcome: 'not-found' })
          continue
        }
        if (result.length !== 1) {
          report.unresolved++
          report.outcomes.push({ betId: bet.id, outcome: 'ambiguous' })
          continue
        }
        const match = result[0]
        if (!matchesExactly(bet, match, provider, storage.getBookmaker(), mode)) {
          report.unresolved++
          report.outcomes.push({ betId: bet.id, outcome: 'mismatch' })
          continue
        }
        const applied = await storage.applyReconciliationResult(
          bet.id, mode, match.status, match.externalBetId, match.matchedStake, match.matchedOdds, provider.accountKey, match.remainingStake
        )
        if (applied) {
          report.reconciled++
          report.outcomes.push({ betId: bet.id, outcome: 'reconciled' })
        } else {
          report.unresolved++
          report.outcomes.push({ betId: bet.id, outcome: 'error' })
        }
      } catch {
        report.unresolved++
        report.outcomes.push({ betId: bet.id, outcome: 'error' })
      }
    }
    return report
  }
}

export const orderReconciliationService = new OrderReconciliationService()
