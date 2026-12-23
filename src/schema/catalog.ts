import type { DiagnosticNetworkEntry, DiagnosticSessionReport, DiagnosticUnrecorded, RecordableHouse } from '@bolt-types/index'
import { MASK } from '../secrets/redact'
import { REGISTRY, endpointOf } from './registry'
import { isRecord, violations, type Json } from './shape'

/**
 * RC-G04: what a recording of the user (RC-G03) says about the addresses of a house. Every line comes from traffic that
 * was recorded; nothing is completed or guessed. It holds names and kinds, never the values that were exchanged, and is
 * for who writes an adapter: OpenBot does not decide anything on it.
 */
/** AUTHORIZATION: the header was there, with a scheme that the recording does not show. */
export type AuthModel = 'SESSION_COOKIE' | 'SESSION_TOKEN' | 'API_KEY' | 'BEARER_TOKEN' | 'CSRF_TOKEN' | 'BASIC' | 'AUTHORIZATION'

export interface CatalogEndpoint {
  channel: 'HTTP' | 'WS'
  method: string
  host: string
  /** `{}` in place of what changes from one request to another. */
  path: string
  parameters: string[]
  seen: number
  statuses: number[]
  operations: string[]
  /** What the requests carried. Empty: nothing recognised, not "no authentication". */
  auth: AuthModel[]
  /** READ: asks and changes nothing by its method. REFERENCE: it writes, with a reference of the client. NOT_SHOWN: it writes, and nothing shows that it can be repeated. */
  idempotency: 'READ' | 'REFERENCE' | 'NOT_SHOWN' | 'STREAM'
  /** Names, in the request (`?`, `>`) or in the answer (`<`), that divide a list in parts. */
  pagination: string[]
  errorCodes: string[]
  request: Record<string, string>
  response: Record<string, string>
  /** Name in the registry; null: no code of OpenBot uses it. */
  known: string | null
  /** Declared fields that some recorded answer did not hold. */
  changed: string[]
}

export interface TextToReview { seq: number; where: string; text: string }

export interface Catalog {
  format: 'openbot-endpoint-catalog'
  version: 1
  house: RecordableHouse
  recordedAt: string
  dropped: number
  /** Null: an older recording, which does not say it. */
  notRecorded: DiagnosticUnrecorded[] | null
  endpoints: CatalogEndpoint[]
  /** Used by the code and never seen in this recording. */
  notSeen: string[]
  /** Free texts still to be read by a person, without their content. */
  toReview: number
}

const PAGING = /^(limit|offset|cursor|nextCursor|next_cursor|fromRecord|recordCount|moreAvailable|totalElements|totalPages|pageSize|pageNumber|numberOfElements|hasMore|has_more)$/
/** Also the stake of an order, a screen of the site or a price: only beside another name of these, and with a value that fits. */
const PAGING_BESIDE: Record<string, (value: unknown) => boolean> = {
  page: isCount, size: isCount, last: (value) => typeof value === 'boolean', first: (value) => typeof value === 'boolean', next: (value) => value === null || typeof value === 'string'
}
const REFERENCE = /^(customerRef|customerOrderRef|clientReference|client_reference|clientOrderId|client_order_id|betUuid|requestUuid|request_uuid|idempotency[-_]?key|x-idempotency-key|x-request-id)$/i
const SESSION_TOKEN = /^(x-authentication|x-auth-token|x-session(-token|-id)?|session-?token)$/i
const API_KEY = /^(_ak|api[-_]?key|app[-_]?key|x-api-key|x-application|x-app-key)$/i
const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)
const unique = (items: string[]): string[] => [...new Set(items)].sort(byText)

/** An identifier: masked, or with a digit unless it is a version ("v1", "v1.0"). */
function varies(part: string): boolean {
  return /[@\s]/.test(part) || part.includes(MASK) || (/\d/.test(part) && !/^v\d+(\.\d+)?$/i.test(part)) || part.length > 40
}

/** A part of an address as a person reads it. */
function readable(part: string): string {
  try { return decodeURIComponent(part) } catch { return part }
}

function pathOf(url: URL, known?: string | null, house?: RecordableHouse): string {
  // The code knows which parts change, even without a digit.
  if (known && house) return REGISTRY[house][known].path
  return url.pathname.split('/').map((part) => {
    return varies(readable(part)) ? '{}' : part
  }).join('/')
}

function kindOf(value: unknown): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'list'
  if (value === MASK) return 'masked'
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return 'numeric text'
  return typeof value === 'string' ? 'text' : typeof value
}

/** Names and kinds of a body: "offers[].stake" → "number". */
function names(value: unknown, path: string, into: Map<string, Set<string>>): void {
  if (value === undefined) return
  if (path) {
    const kinds = into.get(path) ?? new Set()
    into.set(path, kinds.add(kindOf(value)))
  }
  if (Array.isArray(value)) for (const item of value) names(item, `${path}[]`, into)
  else if (isRecord(value)) for (const [name, item] of Object.entries(value)) names(item, `${path}${path ? '.' : ''}${varies(name) ? '{}' : name}`, into)
}

function described(values: unknown[]): Record<string, string> {
  const found = new Map<string, Set<string>>()
  for (const value of values) names(value, isRecord(value) ? '' : '(corpo)', found)
  return Object.fromEntries([...found].sort(([a], [b]) => byText(a, b)).map(([path, kinds]) => [path, [...kinds].sort(byText).join(' | ')]))
}

function parsed(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try { return JSON.parse(value) } catch { return value }
}

/** The messages in a body or in a frame: 96EX wraps them in the frames of SockJS. */
function messages(entry: DiagnosticNetworkEntry, body: unknown): unknown[] {
  if (body === undefined) return []
  if (entry.kind !== 'websocket') return [body]
  if (typeof body === 'string') {
    // What is not JSON inside the frame is kept as it is: it may be a text to read.
    const inner = body[0] === 'a' ? parsed(body.slice(1)) : undefined
    return Array.isArray(inner) ? inner.map(parsed) : body.length > 1 ? [parsed(body)] : []
  }
  return Array.isArray(body) ? body.map(parsed) : [body]
}

function authOf(entries: DiagnosticNetworkEntry[]): AuthModel[] {
  const found = new Set<AuthModel>()
  for (const entry of entries) {
    for (const [name, value] of Object.entries(entry.requestHeaders ?? {})) {
      if (/^cookie$/i.test(name)) found.add('SESSION_COOKIE')
      else if (/csrf|xsrf/i.test(name)) found.add('CSRF_TOKEN')
      else if (API_KEY.test(name)) found.add('API_KEY')
      else if (/^(proxy-)?authorization$/i.test(name)) found.add(/^basic /i.test(value) ? 'BASIC' : /^bearer /i.test(value) ? 'BEARER_TOKEN' : 'AUTHORIZATION')
      else if (SESSION_TOKEN.test(name)) found.add('SESSION_TOKEN')
    }
    if ([...new URL(entry.url).searchParams.keys()].some((name) => API_KEY.test(name))) found.add('API_KEY')
  }
  return [...found].sort(byText)
}

const leaf = (path: string): string => path.split(/[.[\]]+/).filter(Boolean).at(-1) ?? ''

function isCount(value: unknown): boolean {
  return (typeof value === 'number' || typeof value === 'string') && /^\d+$/.test(String(value))
}

/** Paths of the names that divide a list in parts. */
function pagingOf(value: unknown, path = ''): string[] {
  // Inside a list the same names are data of the row.
  if (!isRecord(value)) return []
  const names = Object.keys(value)
  const fits = names.filter((name) => PAGING.test(name) || (Object.hasOwn(PAGING_BESIDE, name) && PAGING_BESIDE[name](value[name])))
  // A numbered page is one also alone.
  const own = fits.filter((name) => PAGING.test(name) || name === 'page' || fits.length > 1)
  return [...own.map((name) => path + name), ...names.flatMap((name) => pagingOf(value[name], `${path}${varies(name) ? '{}' : name}.`))]
}

const queryOf = (entry: DiagnosticNetworkEntry): Json => Object.fromEntries(new URL(entry.url).searchParams)

const ERROR_NAME = /^(error|errorCode|error_code|exceptionCode|exceptionName|exceptionname)$/i
/** A constant, or a name made of words that say an error. Any other text could be of the person. */
const ERROR_TEXT = /^([A-Z]+(_[A-Z0-9]+)*|(?=.*(Error|Exception|Invalid|Suspended|Closed|Failed|Denied|Refused|Rejected|Exceeded|NotFound|Required|Expired|Unauthorized|Forbidden|Unavailable|Insufficient|Duplicate|Timeout))([A-Z][a-z]+){1,6})$/

/** `failed`: the whole answer is an error, and any code in it is one. Otherwise only those that a field calls an error. */
function codesOf(value: unknown, failed: boolean): string[] {
  if (Array.isArray(value)) return value.flatMap((item) => codesOf(item, failed))
  if (!isRecord(value)) return []
  return Object.entries(value).flatMap(([name, item]) => {
    const names = ERROR_NAME.test(name) || (failed && /^(code|status|statusCode)$/i.test(name))
    if (names && (typeof item === 'number' || (typeof item === 'string' && ERROR_TEXT.test(item)))) return /^(SUCCESS|OK|NONE|0)$/.test(String(item)) ? [] : [String(item)]
    return codesOf(item, failed || ERROR_NAME.test(name))
  })
}

export function catalogOf(report: DiagnosticSessionReport): Catalog {
  const groups = new Map<string, DiagnosticNetworkEntry[]>()
  for (const entry of report.entries) {
    if (entry.kind === 'marker') continue
    const url = new URL(entry.url)
    const known = endpointOf(report.house, entry.method, entry.url) ?? ''
    const key = [entry.kind === 'websocket' ? 'WS' : 'HTTP', entry.method, url.hostname, pathOf(url, known, report.house), known].join(' ')
    groups.set(key, [...(groups.get(key) ?? []), entry])
  }
  const endpoints = [...groups].sort(([a], [b]) => byText(a, b)).map(([, entries]): CatalogEndpoint => {
    const [first] = entries
    const url = new URL(first.url)
    const stream = first.kind === 'websocket'
    const known = endpointOf(report.house, first.method, first.url) ?? null
    const request = described(entries.flatMap((entry) => messages(entry, entry.requestBody)))
    const good = entries.filter((entry) => stream || ((entry.statusCode ?? 0) >= 200 && (entry.statusCode ?? 0) < 300))
    const answers = good.flatMap((entry) => messages(entry, entry.responseBody))
    const response = described(answers)
    const parameters = unique(entries.flatMap((entry) => [...new URL(entry.url).searchParams.keys()].map((name) => (/\s/.test(name.trim()) ? '{}' : name))))
    const sent = [...Object.keys(request).map(leaf), ...parameters, ...entries.flatMap((entry) => Object.keys(entry.requestHeaders ?? {}))]
    const shape = known ? REGISTRY[report.house][known].answer : undefined
    return {
      channel: stream ? 'WS' : 'HTTP',
      method: first.method,
      host: url.hostname,
      path: pathOf(url, known, report.house),
      parameters,
      seen: stream ? new Set(entries.map((entry) => entry.requestId)).size : entries.length,
      statuses: [...new Set(entries.flatMap((entry) => (entry.statusCode === undefined ? [] : [entry.statusCode])))].sort((a, b) => a - b),
      operations: unique(entries.map((entry) => entry.operationType)),
      auth: authOf(entries),
      idempotency: stream ? 'STREAM' : /^(GET|HEAD|OPTIONS)$/.test(first.method) ? 'READ' : sent.some((name) => REFERENCE.test(name)) ? 'REFERENCE' : 'NOT_SHOWN',
      pagination: unique([
        ...entries.flatMap((entry) => pagingOf(queryOf(entry))).map((name) => `?${name}`),
        ...entries.flatMap((entry) => messages(entry, entry.requestBody)).flatMap((body) => pagingOf(body)).map((path) => `>${path}`),
        ...answers.flatMap((body) => pagingOf(body)).map((path) => `<${path}`)
      ]),
      errorCodes: unique(entries.flatMap((entry) => messages(entry, entry.responseBody).flatMap((body) => codesOf(body, !good.includes(entry))))),
      request,
      response,
      known,
      changed: shape ? unique(answers.filter((answer) => typeof answer === 'object' && answer !== null).flatMap((answer) => violations(shape, answer))) : []
    }
  })
  const seen = new Set(endpoints.map((endpoint) => endpoint.known))
  return {
    format: 'openbot-endpoint-catalog',
    version: 1,
    house: report.house,
    recordedAt: report.startedAt,
    dropped: report.dropped,
    notRecorded: report.notRecorded ?? null,
    endpoints,
    notSeen: Object.keys(REGISTRY[report.house]).filter((name) => !seen.has(name)).sort(byText),
    toReview: textsToReview(report).length
  }
}

/** Fields written for a person, where a secret nobody named may be repeated even as a single word. */
const PROSE = /(message|msg|mensagem|description|descricao|detail|details|reason|motivo|text|texto|title|titulo|note|error|erro|exception|label)$/i

/**
 * FU-G03-C: the redaction recognises a secret by its name or by its form. One that was never seen with a name and is
 * repeated inside a sentence stays readable: every free text is listed, to be read by a person before the recording
 * becomes a fixture or its catalogue is published.
 */
export function textsToReview(report: DiagnosticSessionReport): TextToReview[] {
  const found: TextToReview[] = []
  const add = (seq: number, where: string, text: string): void => { found.push({ seq, where, text }) }
  const visit = (seq: number, value: unknown, where: string): void => {
    if (Array.isArray(value)) return value.forEach((item) => visit(seq, item, `${where}[]`))
    if (isRecord(value)) {
      return Object.entries(value).forEach(([name, item]) => {
        if (/\s/.test(name.trim())) add(seq, `${where} (nome)`, name)
        visit(seq, item, `${where}.${name}`)
      })
    }
    if (typeof value !== 'string') return
    // JSON written inside a text.
    const inner = parsed(value)
    if (typeof inner === 'object' && inner !== null) return visit(seq, inner, where)
    const rest = value.replaceAll(MASK, '').trim()
    // A code of the house in capitals is not a sentence, wherever it is. A body that is only text has no name that says what it is.
    if (rest !== '' && (/\s/.test(rest) || ((PROSE.test(leaf(where)) || /^(request|response)Body(\[\])*$/.test(where)) && !/^[A-Z]+(_[A-Z]+)*$/.test(rest)))) add(seq, where, value)
  }
  if (report.label) add(-1, 'label', report.label)
  for (const entry of report.entries) {
    if (entry.markerLabel) add(entry.seq, 'markerLabel', entry.markerLabel)
    if (entry.error && !/^net::ERR_[A-Z_]+$/.test(entry.error)) add(entry.seq, 'error', entry.error)
    if (entry.url) {
      const url = new URL(entry.url)
      for (const part of url.pathname.split('/')) if (/\s/.test(readable(part).trim())) add(entry.seq, 'url', readable(part))
      for (const [name, value] of url.searchParams) {
        if (/\s/.test(name.trim())) add(entry.seq, 'url? (nome)', name)
        visit(entry.seq, value, `url?${name}`)
      }
    }
    for (const body of messages(entry, entry.requestBody)) visit(entry.seq, body, 'requestBody')
    for (const body of messages(entry, entry.responseBody)) visit(entry.seq, body, 'responseBody')
  }
  return found
}
