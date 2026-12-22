import type { NotSentReason } from '@bolt-types/index'
/**
 * RC-H03 (D-AMB-2, I-04): stable Magic Markets `request_uuid` and the documented outcomes used
 * to resolve an uncertain order placement. Official source: magicmarkets.com/llms-full.txt
 * (sections "Idempotency", "Errors", POST /v2/orders/, GET /v2/orders/tracked/{uuid}/):
 * - "Retrying the same request with the same UUID will not create a duplicate order";
 * - a reused `request_uuid` → HTTP 400 `order_already_created`, `data.order_id` = existing order;
 * - GET /v2/orders/tracked/{uuid}/ → 200 with the order, 404 "No order with this request_uuid";
 * - POST /v2/orders/ 400 `validation_error` / `no_available_customer_credit`: request refused.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const HEX32_RE = /^[0-9a-f]{32}$/i

/**
 * The `request_uuid` sent to Magic Markets is the persisted client reference itself (a UUID), so
 * the same order identity survives a crash or restart. A legacy 32-hex reference is accepted in
 * its dashed form. Anything else is invalid: the order is not sent.
 */
export function magicRequestUuid(clientReference: string | undefined): string | null {
  const ref = clientReference?.trim() ?? ''
  if (UUID_RE.test(ref)) return ref.toLowerCase()
  if (HEX32_RE.test(ref)) {
    const h = ref.toLowerCase()
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
  }
  return null
}

/** Documented error code: the `request_uuid` was already used and `data.order_id` is that order. */
export const MAGIC_ORDER_ALREADY_CREATED = 'order_already_created'

/**
 * Documented POST /v2/orders/ refusals (HTTP 400) that create no order. They are treated as a
 * certain rejection only together with a tracked lookup that answers 404 for the same UUID.
 */
export const MAGIC_DOCUMENTED_ORDER_REFUSALS: ReadonlySet<string> = new Set(['validation_error', 'no_available_customer_credit'])

export interface MagicCreateOrderOutcome<T> {
  ok: boolean
  /** HTTP status; 0 = no response (transport error). */
  status: number
  /** RC-B02: stopped by the kill switch. */
  blockedReason?: NotSentReason
  /** Envelope `code` of an error response, when present. */
  code?: string
  order?: T
  error?: string
  /** True only when the code proves no HTTP request was attempted (no API key): RC-G01 NOT_SENT. */
  notSent?: boolean
}

export type MagicTrackedLookup<T> =
  | { kind: 'found'; order: T }
  | { kind: 'not-found' }
  | { kind: 'error'; status: number }
