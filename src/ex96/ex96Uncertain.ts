// RC-H05 (D-AMB-5, DT-008): identification of a 96EX offer after an uncertain placement.
// 96EX is an authenticated-browser provider (internal website API, AGENTS.md §3.2): the placeBets
// body carries no client reference that the offer listing returns, so an offer created by an
// uncertain POST can only be recognised by its attributes. Same pattern as Betional (DT-004):
// a read-only snapshot of the existing offer ids taken before the single POST; after an uncertain
// outcome an offer is adopted only when EXACTLY ONE strictly matching offer is absent from a
// COMPLETE snapshot. Anything else stays UNKNOWN; never a second POST, never REJECTED.
import { parseCurrentBets, type Ex96CurrentBet } from './ex96Parser'

/** Page size of the read-only offer listing (`/customer/api/myBets`). A full page is incomplete. */
export const EX96_ORDER_LIST_PAGE_SIZE = 50
export const EX96_ORDER_LIST_PATH =
  `/customer/api/myBets?page=0&size=${EX96_ORDER_LIST_PAGE_SIZE}&betsType=unmatched&betsType=matched`
/** First lookup after the uncertain outcome, then up to 4 lookups 3 s apart (last at ~11 s). */
export const EX96_LOOKUP_INITIAL_DELAY_MS = 2000
export const EX96_LOOKUP_ATTEMPTS = 4
export const EX96_LOOKUP_DELAY_MS = 3000

type RawRecord = Record<string, unknown>

function isRecord(value: unknown): value is RawRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function idText(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value.trim()
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return undefined
}

function numeric(value: unknown): number | undefined {
  const n = typeof value === 'string' && value.trim() ? Number(value) : value
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined
}

export interface Ex96OfferList {
  rows: RawRecord[]
  /** true when the listing provably contains every open/matched offer (no further page). */
  complete: boolean
}

/**
 * Recognised shapes only: a bare array, or a page object with a `content` array. A page object that
 * declares more pages (`last: false`) or more elements than it carries is incomplete. Anything else
 * is unrecognised (null): never read as "no offers".
 */
export function readEx96OfferList(payload: unknown): Ex96OfferList | null {
  let rows: unknown[]
  let declaredIncomplete = false
  if (Array.isArray(payload)) {
    rows = payload
  } else if (isRecord(payload) && Array.isArray(payload.content)) {
    rows = payload.content
    const total = numeric(payload.totalElements)
    if (payload.last === false || (total !== undefined && total > rows.length)) declaredIncomplete = true
  } else {
    return null
  }
  const records = rows.filter(isRecord)
  const complete =
    !declaredIncomplete &&
    records.length === rows.length &&
    rows.length < EX96_ORDER_LIST_PAGE_SIZE &&
    records.every((row) => idText(row.offerId) !== undefined)
  return { rows: records, complete }
}

export interface Ex96OfferSnapshot {
  ids: Set<string>
  complete: boolean
}

export function ex96OfferSnapshot(payload: unknown): Ex96OfferSnapshot {
  const list = readEx96OfferList(payload)
  if (!list) return { ids: new Set(), complete: false }
  const ids = list.rows.map((row) => idText(row.offerId)).filter((id): id is string => id !== undefined)
  return { ids: new Set(ids), complete: list.complete }
}

/** The offer as sent in the single placeBets POST (price already snapped to the ladder). */
export interface Ex96SentOffer {
  marketId: string
  selectionId: string
  side: 'BACK' | 'LAY'
  price: number
  size: number
}

/**
 * Strict identity between a listed offer and the sent one: market, selection and side present in
 * the raw row and equal; requested price equal; placed size equal (within half a cent). Missing
 * fields never match (unlike the permissive pre-RC-H05 matcher, which defaulted side to BACK and
 * accepted 0.05 of tolerance on price and stake).
 */
export function matchesEx96Offer(row: RawRecord, sent: Ex96SentOffer): boolean {
  const side = typeof row.side === 'string' ? row.side.trim().toUpperCase() : ''
  const price = numeric(row.price)
  const placed = numeric(row.sizePlaced)
  const matched = numeric(row.sizeMatched) ?? 0
  const remaining = numeric(row.sizeRemaining) ?? 0
  const sizeOk =
    placed !== undefined
      ? Math.abs(placed - sent.size) < 0.005
      : numeric(row.sizeMatched) !== undefined && Math.abs(matched + remaining - sent.size) < 0.005
  return (
    idText(row.marketId) === String(sent.marketId) &&
    idText(row.selectionId) === String(sent.selectionId) &&
    side === sent.side &&
    price !== undefined && Math.abs(price - sent.price) < 1e-9 &&
    sizeOk
  )
}

export type Ex96OfferLookup =
  | { kind: 'found'; offer: Ex96CurrentBet }
  | { kind: 'none' }
  | { kind: 'ambiguous' }

/**
 * Lookup over one listing: exactly one strictly matching offer that is absent from the complete
 * pre-send snapshot → found. Several fresh matches, or matches without an id, or no complete
 * snapshot → ambiguous. No fresh match → none (which never proves that nothing was created).
 */
export function findNewEx96Offer(
  rows: RawRecord[],
  sent: Ex96SentOffer,
  snapshot: Ex96OfferSnapshot
): Ex96OfferLookup {
  const matches = rows.filter((row) => matchesEx96Offer(row, sent))
  if (matches.length === 0) return { kind: 'none' }
  if (!snapshot.complete) return { kind: 'ambiguous' }
  if (matches.some((row) => idText(row.offerId) === undefined)) return { kind: 'ambiguous' }
  const freshIds = [...new Set(matches.map((row) => idText(row.offerId) as string))].filter((id) => !snapshot.ids.has(id))
  if (freshIds.length === 0) return { kind: 'none' }
  if (freshIds.length > 1) return { kind: 'ambiguous' }
  // Fragments of the same offer (partial matches) are merged as the rest of the provider does.
  const offer = parseCurrentBets(rows.filter((row) => idText(row.offerId) === freshIds[0]))[0]
  return offer ? { kind: 'found', offer } : { kind: 'ambiguous' }
}
