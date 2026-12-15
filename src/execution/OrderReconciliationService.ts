import type { BetRecord, Bookmaker, OperationMode } from '@bolt-types/index'

export interface ProviderOrderMatch {
  externalBetId: string
  bookmaker: Bookmaker
  accountKey: string
  status: 'ACCEPTED' | 'UNMATCHED' | 'REJECTED'
  strategyId: string
  eventId: string
  marketId: string
  selectionId: string
  side: BetRecord['side']
}

/** Optional capability. It must perform a read-only lookup by a stable client reference. */
export interface OrderReferenceLookup {
  readonly bookmaker: Bookmaker
  readonly accountKey: string
  findOrdersByClientReference(reference: string): Promise<ProviderOrderMatch[] | null>
}

export interface ReconciliationStorage {
  getBookmaker(): Bookmaker | null
  getOrdersAwaitingReconciliation(mode: OperationMode): Promise<BetRecord[]>
  applyReconciliationResult(
    betId: string,
    mode: OperationMode,
    status: ProviderOrderMatch['status'],
    externalBetId: string
  ): Promise<boolean>
}

export interface ReconciliationOptions {
  timeoutMs?: number
}

export interface ReconciliationReport {
  scanned: number
  reconciled: number
  unresolved: number
  skipped: number
  outcomes: Array<{ betId: string; outcome: 'reconciled' | 'not-found' | 'ambiguous' | 'mismatch' | 'unsupported' | 'timeout' | 'error' | 'skipped' }>
}

function matchesExactly(bet: BetRecord, match: ProviderOrderMatch, provider: OrderReferenceLookup, storageBookmaker: Bookmaker | null): boolean {
  return Boolean(match.externalBetId?.trim()) &&
    Boolean(provider.accountKey?.trim()) &&
    provider.bookmaker === storageBookmaker &&
    match.bookmaker === provider.bookmaker &&
    match.accountKey === provider.accountKey &&
    match.strategyId === bet.strategyId &&
    match.eventId === bet.eventId &&
    match.marketId === bet.marketId &&
    match.selectionId === bet.selectionId &&
    match.side === bet.side
}

async function lookupWithTimeout(
  provider: OrderReferenceLookup,
  reference: string,
  timeoutMs: number
): Promise<ProviderOrderMatch[] | null | 'timeout'> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      provider.findOrdersByClientReference(reference),
      new Promise<'timeout'>((resolve) => { timer = setTimeout(() => resolve('timeout'), timeoutMs) })
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/**
 * Reconciles only SIMULATION rows. A local persisted bet id is the stable client
 * reference; it is never assumed to be a provider bet id. Unsupported providers,
 * missing results, ambiguous results and mismatches remain PENDING/UNKNOWN.
 * Re-running after a crash repeats only this read-only lookup, never placeBet.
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
    if (mode !== 'SIMULATION') throw new Error('Order reconciliation is restricted to SIMULATION mode')
    if (!expectedAccountKey.trim()) throw new Error('Expected provider account key is required')

    const pending = await storage.getOrdersAwaitingReconciliation('SIMULATION')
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
      if (bet.mode !== 'SIMULATION' || !['PENDING', 'UNKNOWN'].includes(bet.status)) {
        report.skipped++
        report.outcomes.push({ betId: bet.id, outcome: 'skipped' })
        continue
      }
      if (!provider || typeof provider.findOrdersByClientReference !== 'function' || !provider.accountKey?.trim() || provider.accountKey !== expectedAccountKey || provider.bookmaker !== storage.getBookmaker()) {
        report.unresolved++
        report.outcomes.push({ betId: bet.id, outcome: 'unsupported' })
        continue
      }

      try {
        const result = await lookupWithTimeout(provider, bet.id, timeoutMs)
        if (result === 'timeout') {
          report.unresolved++
          report.outcomes.push({ betId: bet.id, outcome: 'timeout' })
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
        if (!matchesExactly(bet, match, provider, storage.getBookmaker())) {
          report.unresolved++
          report.outcomes.push({ betId: bet.id, outcome: 'mismatch' })
          continue
        }
        const applied = await storage.applyReconciliationResult(bet.id, 'SIMULATION', match.status, match.externalBetId)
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
