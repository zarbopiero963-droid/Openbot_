/**
 * Shared helpers for uncertain placement outcomes (RC-G01; adapted from upstream I-02).
 * They never place, retry or cancel an order: adapters use them to decide that an outcome is
 * uncertain and to run a bounded read-only lookup before reporting UNKNOWN.
 */

/** Read-only lookup: a value = order found; null = lookup succeeded but nothing found; undefined = lookup failed. */
export type ReconcileLookup<T> = () => Promise<T | null | undefined>

/**
 * - found: the order was located by the read-only lookup.
 * - not-found: every lookup succeeded and returned nothing. This is NOT proof that the order does
 *   not exist (listings may lag or be incomplete): the caller must keep the row UNKNOWN.
 * - lookup-failed: at least one lookup failed or threw and nothing was found: UNKNOWN.
 */
export type ReconcilePollResult<T> =
  | { outcome: 'found'; value: T; attempts: number }
  | { outcome: 'not-found'; attempts: number }
  | { outcome: 'lookup-failed'; attempts: number }

export interface ReconcilePollOptions {
  /** Number of lookups, 1–10 (default 4). */
  attempts?: number
  /** Delay between lookups in ms, 0–60000 (default 1500). */
  delayMs?: number
  sleep?: (ms: number) => Promise<void>
}

export async function pollReconcileLookup<T>(
  lookup: ReconcileLookup<T>,
  options: ReconcilePollOptions = {}
): Promise<ReconcilePollResult<T>> {
  const attempts = options.attempts ?? 4
  const delayMs = options.delayMs ?? 1500
  if (!Number.isInteger(attempts) || attempts < 1 || attempts > 10) throw new RangeError('attempts must be an integer between 1 and 10')
  if (!Number.isFinite(delayMs) || delayMs < 0 || delayMs > 60_000) throw new RangeError('delayMs must be between 0 and 60000')
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))

  let failures = 0
  for (let i = 0; i < attempts; i++) {
    if (i > 0) await sleep(delayMs)
    let hit: T | null | undefined
    try {
      hit = await lookup()
    } catch {
      hit = undefined
    }
    if (hit !== null && hit !== undefined) return { outcome: 'found', value: hit, attempts: i + 1 }
    if (hit === undefined) failures++
  }
  return failures > 0 ? { outcome: 'lookup-failed', attempts } : { outcome: 'not-found', attempts }
}

/** HTTP status 0 / 408 / ≥500 or a transport error message: the provider may have processed the request. */
export function isTransportUncertainty(status: number | undefined | null, error?: string | null): boolean {
  if (status === 0 || status === 408 || (typeof status === 'number' && status >= 500)) return true
  if (!error) return false
  const text = error.toLowerCase()
  return [
    'timeout', 'timed out', 'network', 'fetch failed', 'econnreset', 'econnrefused', 'enotfound',
    'eai_again', 'socket', 'aborted', 'connection reset', 'connection closed'
  ].some((pattern) => text.includes(pattern))
}
