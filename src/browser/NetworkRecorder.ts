import { randomUUID } from 'crypto'
import type { Page } from 'puppeteer-core'
import type {
  DiagnosticNetworkEntry,
  DiagnosticOperationType,
  DiagnosticRecorderStatus,
  DiagnosticSessionReport,
  RecordableHouse
} from '@bolt-types/index'
import { logger } from '@logging/index'
import { captureNetwork, type CaptureEvent, type NetworkCapture } from './networkCapture'
import { isRecordableUrl, operationOf } from './networkHouses'
import { NetworkRedactor, type RedactedBody } from './networkRedaction'

const MAX_ENTRIES = 1000
/** Characters of all the entries together, as JSON. */
const MAX_TOTAL = 20_000_000
/** Longer answers are not read at all. */
const MAX_RAW_BODY = 5_000_000
/** Of each connection: a price stream repeats the same format. */
const MAX_FRAMES = 300
/** A recording forgotten by the user ends by itself. */
export const MAX_RECORDING_MS = 2 * 60 * 60_000

const OPERATIONS: DiagnosticOperationType[] = [
  'login', 'cookies', 'balance', 'markets', 'marketBook', 'placeBet', 'cancelBet', 'openBets', 'navigation', 'stream', 'marker', 'other'
]

type Headers = Record<string, unknown>
type Draft = Omit<DiagnosticNetworkEntry, 'id'>

interface Pending {
  entry: Draft
  startedAt: number
}

/** One recording: a new one never receives what is still arriving for the previous one. */
class Recording {
  readonly startedAt = new Date().toISOString()
  endedAt: string | undefined
  stoppedBecause: string | undefined
  dropped = 0
  capture: NetworkCapture | null = null
  private entries: Array<{ entry: DiagnosticNetworkEntry; size: number }> = []
  private total = 0
  private seq = 0
  private readonly pending = new Map<string, Pending>()
  private readonly sockets = new Map<string, { url: string; frames: number }>()
  /** Headers added by the browser, cookies included. They may arrive before the request they belong to. */
  private readonly extra = new Map<string, { sent?: Record<string, string>; received?: Record<string, string> }>()
  private readonly redactor = new NetworkRedactor()

  constructor(
    readonly house: RecordableHouse,
    readonly label: string | undefined,
    private readonly onEntry: (entry: DiagnosticNetworkEntry) => void
  ) {}

  get count(): number {
    return this.entries.length
  }

  read(): DiagnosticNetworkEntry[] {
    return this.entries.map(({ entry }) => this.redactor.again(entry))
  }

  has(operation: DiagnosticOperationType): boolean {
    return this.entries.some(({ entry }) => entry.operationType === operation)
  }

  forget(): void {
    this.entries = []
    this.total = 0
    this.dropped = 0
  }

  marker(label: string): DiagnosticNetworkEntry {
    const text = this.redactor.text(label)
    return this.add({ requestId: 'marker', seq: this.seq++, kind: 'marker', timestamp: new Date().toISOString(), method: 'MARKER', url: '', operationType: 'marker', markerLabel: text })
  }

  private add(draft: Draft): DiagnosticNetworkEntry {
    const entry = { id: randomUUID(), ...draft }
    const size = JSON.stringify(entry).length
    this.entries.push({ entry, size })
    this.total += size
    while (this.entries.length > MAX_ENTRIES || this.total > MAX_TOTAL) {
      this.total -= this.entries.shift()!.size
      this.dropped++
    }
    this.onEntry(entry)
    return entry
  }

  event(event: CaptureEvent, params: Record<string, unknown>): void {
    const id = String(params.requestId ?? '')
    switch (event) {
      case 'Network.requestWillBeSent': return this.request(id, params)
      case 'Network.requestWillBeSentExtraInfo': return this.moreHeaders(id, { sent: this.redactor.headers(params.headers as Headers) })
      case 'Network.responseReceived': return this.response(id, params.response)
      case 'Network.responseReceivedExtraInfo': return this.moreHeaders(id, { received: this.redactor.headers(params.headers as Headers) })
      case 'Network.loadingFinished': return void this.finished(id)
      case 'Network.loadingFailed': return this.failed(id, String(params.errorText ?? 'failed'))
      case 'Network.webSocketCreated': return this.socketOpened(id, String(params.url ?? ''))
      case 'Network.webSocketHandshakeResponseReceived': return this.socketAnswered(id, params.response)
      case 'Network.webSocketFrameSent': return this.socketFrame(id, 'sent', params.response)
      case 'Network.webSocketFrameReceived': return this.socketFrame(id, 'received', params.response)
      case 'Network.webSocketFrameError': return this.socketError(id, String(params.errorMessage ?? 'error'))
      case 'Network.webSocketClosed': return this.socketClosed(id)
    }
  }

  private request(id: string, params: Record<string, unknown>): void {
    const request = params.request as { url: string; method: string; headers?: Headers; postData?: string; hasPostData?: boolean }
    // A redirect goes on with the same id: what ends here is the request before it.
    const before = this.pending.get(id)
    if (before && params.redirectResponse) {
      this.response(id, params.redirectResponse)
      this.complete(id, { note: 'empty' })
    }
    if (!isRecordableUrl(this.house, request.url)) return
    const operationType = operationOf(this.house, request.url, request.method, request.postData)
    const type = Object.entries(request.headers ?? {}).find(([name]) => name.toLowerCase() === 'content-type')?.[1]
    // Always read: what a login sends is not written, but is recognised anywhere else.
    const body = this.redactor.body(request.postData, String(type ?? ''))
    const recorded: RedactedBody = operationType === 'login' ? { note: 'omitted' } : body
    this.pending.set(id, {
      startedAt: Date.now(),
      entry: {
        requestId: id,
        seq: this.seq++,
        kind: 'http',
        timestamp: new Date().toISOString(),
        method: request.method,
        url: this.redactor.url(request.url),
        requestHeaders: this.redactor.headers(request.headers),
        ...(request.postData === undefined && !request.hasPostData ? {} : { requestBody: recorded.value, requestBodyNote: request.postData === undefined ? 'unavailable' : recorded.note }),
        operationType
      }
    })
  }

  private response(id: string, response: unknown): void {
    const pending = this.pending.get(id)
    if (!pending) return
    const { status, mimeType, headers } = response as { status?: number; mimeType?: string; headers?: Headers }
    Object.assign(pending.entry, { statusCode: status, mimeType, responseHeaders: this.redactor.headers(headers) })
  }

  private moreHeaders(id: string, headers: { sent?: Record<string, string>; received?: Record<string, string> }): void {
    this.extra.set(id, { ...this.extra.get(id), ...headers })
    // Of the requests of other sites nothing else is known here: they are never written, and not kept for long.
    if (this.extra.size > MAX_ENTRIES) this.extra.delete(this.extra.keys().next().value!)
  }

  private complete(id: string, body: RedactedBody | { note: 'unavailable' }, error?: string): void {
    const pending = this.pending.get(id)
    if (!pending) return
    this.pending.delete(id)
    const { entry, startedAt } = pending
    const extra = this.extra.get(id)
    this.extra.delete(id)
    this.add({
      ...entry,
      ...(extra?.sent ? { requestHeaders: { ...entry.requestHeaders, ...extra.sent } } : {}),
      ...(extra?.received ? { responseHeaders: { ...entry.responseHeaders, ...extra.received } } : {}),
      ...(error === undefined ? { responseBody: 'value' in body ? body.value : undefined, responseBodyNote: body.note } : { error: this.redactor.text(error) }),
      durationMs: Date.now() - startedAt
    })
  }

  private async finished(id: string): Promise<void> {
    const pending = this.pending.get(id)
    if (!pending) {
      this.extra.delete(id)
      return
    }
    let raw: string | undefined
    try {
      const answer = await this.capture?.body(id)
      raw = answer?.base64Encoded ? Buffer.from(answer.body ?? '', 'base64').toString('utf8') : answer?.body
    } catch { /* the browser no longer has it */ }
    if (this.endedAt) return
    if (raw === undefined) return this.complete(id, { note: 'unavailable' })
    if (raw.length > MAX_RAW_BODY) return this.complete(id, { note: 'omitted' })
    const body = this.redactor.body(raw, pending.entry.mimeType)
    this.complete(id, pending.entry.operationType === 'login' ? { note: 'omitted' } : body)
  }

  private failed(id: string, error: string): void {
    this.complete(id, { note: 'unavailable' }, error)
    this.extra.delete(id)
  }

  private socketOpened(id: string, url: string): void {
    if (!isRecordableUrl(this.house, url)) return
    this.sockets.set(id, { url: this.redactor.url(url), frames: 0 })
  }

  private socketEntry(id: string, frame: DiagnosticNetworkEntry['frame'], over: Partial<Draft> = {}): void {
    const socket = this.sockets.get(id)
    if (!socket) return
    this.add({ requestId: id, seq: this.seq++, kind: 'websocket', timestamp: new Date().toISOString(), method: 'WS', url: socket.url, operationType: 'stream', frame, ...over })
  }

  private socketAnswered(id: string, response: unknown): void {
    const { status, headers, requestHeaders } = response as { status?: number; headers?: Headers; requestHeaders?: Headers }
    this.socketEntry(id, 'open', { statusCode: status, responseHeaders: this.redactor.headers(headers), requestHeaders: this.redactor.headers(requestHeaders) })
  }

  private socketFrame(id: string, frame: 'sent' | 'received', response: unknown): void {
    const socket = this.sockets.get(id)
    if (!socket) return
    if (++socket.frames > MAX_FRAMES) {
      this.dropped++
      return
    }
    const { opcode, payloadData } = response as { opcode?: number; payloadData?: string }
    // 1 = text. A binary frame has no names to recognise.
    const { value, note } = opcode === 1 && (payloadData?.length ?? 0) <= MAX_RAW_BODY ? this.redactor.frame(payloadData ?? '') : { value: undefined, note: 'omitted' as const }
    this.socketEntry(id, frame, frame === 'sent' ? { requestBody: value, requestBodyNote: note } : { responseBody: value, responseBodyNote: note })
  }

  private socketError(id: string, error: string): void {
    this.socketEntry(id, 'error', { error: this.redactor.text(error) })
  }

  private socketClosed(id: string): void {
    this.socketEntry(id, 'closed')
    this.sockets.delete(id)
  }
}

/**
 * RC-G03: records the HTTP and WebSocket traffic of the page of a house, only while the user asks for it. Never started by
 * OpenBot, not kept across a restart, redacted before anything is stored, one recording at a time.
 */
export class NetworkRecorder {
  private current: Recording | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private starting = false
  private readonly listeners = new Set<(entry: DiagnosticNetworkEntry) => void>()

  subscribe(listener: (entry: DiagnosticNetworkEntry) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  isRecording(): boolean {
    return this.current !== null && this.current.endedAt === undefined
  }

  async start(house: RecordableHouse, page: Page, label?: string): Promise<void> {
    if (this.isRecording() || this.starting) throw new Error('Já existe uma gravação em andamento')
    this.starting = true
    try {
      const text = label?.trim().slice(0, 80)
      const recording = new Recording(house, text ? new NetworkRedactor().text(text) : undefined, (entry) => {
        for (const listener of this.listeners) listener(entry)
      })
      recording.capture = await captureNetwork(
        page,
        (event, params) => {
          try {
            recording.event(event, params)
          } catch (error) {
            // An unexpected event must not stop the browser of the user. Its content is not logged.
            recording.dropped++
            logger.debug(`Evento de rede ignorado (${event}): ${error instanceof Error ? error.name : 'erro'}`, 'NetworkRecorder')
          }
        },
        () => void this.finish(recording, 'o Chrome da casa foi fechado')
      )
      if (recording.endedAt) {
        await recording.capture.stop()
        throw new Error(`Gravação não iniciada: ${recording.stoppedBecause}`)
      }
      this.current = recording
      this.timer = setTimeout(() => void this.finish(recording, 'limite de 2 horas'), MAX_RECORDING_MS)
      logger.info(`Gravação de rede iniciada (${house})`, 'NetworkRecorder')
    } finally {
      this.starting = false
    }
  }

  async stop(): Promise<void> {
    if (this.current) await this.finish(this.current)
  }

  private async finish(recording: Recording, reason?: string): Promise<void> {
    if (recording.endedAt) return
    recording.endedAt = new Date().toISOString()
    recording.stoppedBecause = reason
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    logger.info(`Gravação de rede encerrada (${recording.house})${reason ? `: ${reason}` : ''} — ${recording.count} registro(s)`, 'NetworkRecorder')
    await recording.capture?.stop()
  }

  /** Forgets what was recorded. A recording in progress goes on, from nothing. */
  clear(): void {
    const recording = this.current
    if (!recording) return
    if (recording.endedAt) this.current = null
    else recording.forget()
  }

  /** The house changes: nothing of one is shown in the other. */
  async discard(): Promise<void> {
    await this.stop()
    this.current = null
  }

  addMarker(label: string): DiagnosticNetworkEntry {
    if (!this.isRecording()) throw new Error('Nenhuma gravação em andamento')
    return this.current!.marker(String(label).slice(0, 80))
  }

  getEntries(): DiagnosticNetworkEntry[] {
    return this.current?.read() ?? []
  }

  getStatus(): DiagnosticRecorderStatus {
    const recording = this.current
    const has = (operation: DiagnosticOperationType): boolean => recording?.has(operation) ?? false
    return {
      recording: this.isRecording(),
      ...(recording ? { house: recording.house, startedAt: recording.startedAt } : {}),
      ...(recording?.label ? { label: recording.label } : {}),
      ...(recording?.stoppedBecause ? { stoppedBecause: recording.stoppedBecause } : {}),
      entryCount: recording?.count ?? 0,
      dropped: recording?.dropped ?? 0,
      captured: {
        login: has('login'), balance: has('balance'), markets: has('markets'), marketBook: has('marketBook') || has('stream'),
        placeBet: has('placeBet'), cancelBet: has('cancelBet'), openBets: has('openBets')
      }
    }
  }

  report(): DiagnosticSessionReport {
    const recording = this.current
    if (!recording) throw new Error('Nenhuma gravação para exportar')
    const entries = this.getEntries()
    return {
      format: 'openbot-network-recording',
      version: 1,
      house: recording.house,
      ...(recording.label ? { label: recording.label } : {}),
      startedAt: recording.startedAt,
      endedAt: recording.endedAt ?? new Date().toISOString(),
      dropped: recording.dropped,
      byOperation: Object.fromEntries(OPERATIONS.map((type) => [type, entries.filter((entry) => entry.operationType === type).length])) as Record<DiagnosticOperationType, number>,
      entries
    }
  }
}

export const networkRecorder = new NetworkRecorder()
