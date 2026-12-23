import type { DiagnosticNetworkEntry, DiagnosticSessionReport, DiagnosticUnrecorded, RecordableHouse } from '@bolt-types/index'
import { decodeSockJsFrame } from '../ex96/ex96Parser'
import { MASK } from '../secrets/redact'
import { REGISTRY, endpointOf } from './registry'
import { isRecord, violations } from './shape'

/**
 * RC-G04: what a recording of the user (RC-G03) says about the addresses of a house. Every line comes from traffic that
 * was recorded; nothing is completed or guessed. It holds names and kinds, never the values that were exchanged, and is
 * for who writes an adapter: OpenBot does not decide anything on it.
 */
export type AuthModel = 'SESSION_COOKIE' | 'API_KEY' | 'BEARER_TOKEN' | 'CSRF_TOKEN' | 'BASIC'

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

const PAGING = /^(page|size|limit|offset|cursor|next|nextCursor|next_cursor|fromRecord|recordCount|moreAvailable|last|first|totalElements|totalPages|pageSize|pageNumber|numberOfElements|hasMore|has_more)$/
const REFERENCE = /^(customerRef|customerOrderRef|clientReference|client_reference|clientOrderId|client_order_id|betUuid|requestUuid|request_uuid|idempotency[-_]?key|x-idempotency-key|x-request-id)$/i
const API_KEY = /^(_ak|api[-_]?key|app[-_]?key|x-api-key|x-application|x-app-key)$/i
const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)
const unique = (items: string[]): string[] => [...new Set(items)].sort(byText)

/** An identifier: masked, or with a digit unless it is a version ("v1", "v1.0"). */
function varies(part: string): boolean {
  return /[@\s]/.test(part) || part.includes(MASK) || (/\d/.test(part) && !/^v\d+(\.\d+)?$/i.test(part)) || part.length > 40
}

function pathOf(url: URL, known?: string | null, house?: RecordableHouse): string {
  // The code knows which parts change, even without a digit.
  if (known && house) return REGISTRY[house][known].path
  return url.pathname.split('/').map((part) => {
    let text = part
    try { text = decodeURIComponent(part) } catch { /* as it is */ }
    return varies(text) ? '{}' : part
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
  if (typeof body === 'string') return body[0] === 'a' ? decodeSockJsFrame(body) : body.length > 1 ? [parsed(body)] : []
  return Array.isArray(body) ? body.map(parsed) : [body]
}

function authOf(entries: DiagnosticNetworkEntry[]): AuthModel[] {
  const found = new Set<AuthModel>()
  for (const entry of entries) {
    for (const [name, value] of Object.entries(entry.requestHeaders ?? {})) {
      if (/^cookie$/i.test(name)) found.add('SESSION_COOKIE')
      else if (/csrf|xsrf/i.test(name)) found.add('CSRF_TOKEN')
      else if (API_KEY.test(name)) found.add('API_KEY')
      else if (/^(proxy-)?authorization$/i.test(name)) found.add(/^basic/i.test(value) ? 'BASIC' : 'BEARER_TOKEN')
    }
    if ([...new URL(entry.url).searchParams.keys()].some((name) => API_KEY.test(name))) found.add('API_KEY')
  }
  return [...found].sort(byText)
}

const leaf = (path: string): string => path.split(/[.[\]]+/).filter(Boolean).at(-1) ?? ''

function codesOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(codesOf)
  if (!isRecord(value)) return []
  return Object.entries(value).flatMap(([name, item]) => {
    if (/^(code|error|errorCode|error_code|status)$/i.test(name) && (typeof item === 'number' || (typeof item === 'string' && /^[A-Z]+(_[A-Z]+)*$/.test(item)))) return [String(item)]
    return codesOf(item)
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
    const parameters = unique(entries.flatMap((entry) => [...new URL(entry.url).searchParams.keys()]))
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
        ...parameters.filter((name) => PAGING.test(name)).map((name) => `?${name}`),
        ...Object.keys(request).filter((path) => PAGING.test(leaf(path))).map((path) => `>${path}`),
        // Beside a list: the same names inside a row are data of the row.
        ...Object.keys(response).filter((path) => !path.includes('[') && PAGING.test(leaf(path))).map((path) => `<${path}`)
      ]),
      errorCodes: unique(entries.filter((entry) => !good.includes(entry)).flatMap((entry) => messages(entry, entry.responseBody)).flatMap(codesOf)),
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
    const rest = value.replaceAll(MASK, '').trim()
    // A code of the house in capitals is not a sentence, wherever it is.
    if (rest !== '' && (/\s/.test(rest) || (PROSE.test(leaf(where)) && !/^[A-Z]+(_[A-Z]+)*$/.test(rest)))) add(seq, where, value)
  }
  if (report.label) add(-1, 'label', report.label)
  for (const entry of report.entries) {
    if (entry.markerLabel) add(entry.seq, 'markerLabel', entry.markerLabel)
    if (entry.error && !/^net::ERR_[A-Z_]+$/.test(entry.error)) add(entry.seq, 'error', entry.error)
    if (entry.url) for (const [name, value] of new URL(entry.url).searchParams) visit(entry.seq, value, `url?${name}`)
    for (const body of messages(entry, entry.requestBody)) visit(entry.seq, body, 'requestBody')
    for (const body of messages(entry, entry.responseBody)) visit(entry.seq, body, 'responseBody')
  }
  return found
}
