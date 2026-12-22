import { app } from 'electron'
import type { WebContents } from 'electron'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { logger } from '@logging/index'
import { maskSensitiveData } from '@logging/index'
import {
  inferBetfairOperationType,
  isBetfairRelevantUrl,
  maskNetworkPayload,
  parseMaybeJson,
  type DiagnosticOperationType
} from './networkPayloadMask'

export interface DiagnosticNetworkEntry {
  id: string
  requestId: string
  timestamp: string
  method: string
  url: string
  statusCode?: number
  mimeType?: string
  operationType: DiagnosticOperationType
  requestBody?: unknown
  responseBody?: unknown
  responseBodyTruncated?: boolean
  error?: string
  durationMs?: number
  markerLabel?: string
}

export interface DiagnosticRecorderStatus {
  recording: boolean
  startedAt?: string
  label?: string
  entryCount: number
  /** Origem da captura: Google Chrome (Puppeteer CDP). */
  source?: 'chrome' | 'none'
  captured: {
    login: boolean
    balance: boolean
    markets: boolean
    marketBook: boolean
    placeBet: boolean
    cancelBet: boolean
    openBets: boolean
  }
}

export interface DiagnosticSessionReport {
  label?: string
  startedAt: string
  endedAt: string
  recording: boolean
  totalEntries: number
  entries: DiagnosticNetworkEntry[]
  summary: {
    byOperation: Record<DiagnosticOperationType, number>
    placeBetCaptured: boolean
    loginCaptured: boolean
    balanceCaptured: boolean
    marketsCaptured: boolean
    marketBookCaptured: boolean
  }
  generatedAt: string
}

interface PendingRequest {
  requestId: string
  timestamp: string
  method: string
  url: string
  requestBody?: unknown
  operationType: DiagnosticOperationType
  startedAt: number
  statusCode?: number
  mimeType?: string
}

const MAX_BODY_CHARS = 8000
const MAX_ENTRIES = 300

type ResponseBodyFetcher = (
  requestId: string
) => Promise<{ body?: string; base64Encoded?: boolean }>

export class BetfairNetworkRecorder {
  private webContents: WebContents | null = null
  private recording = false
  private captureSource: 'chrome' | 'none' = 'none'
  private entries: DiagnosticNetworkEntry[] = []
  private pending = new Map<string, PendingRequest>()
  private sessionLabel?: string
  private sessionStartedAt?: string
  private listeners: Array<(entry: DiagnosticNetworkEntry) => void> = []
  private fetchResponseBody: ResponseBodyFetcher | null = null

  subscribe(listener: (entry: DiagnosticNetworkEntry) => void): () => void {
    this.listeners.push(listener)
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener)
    }
  }

  attach(webContents: WebContents): void {
    if (this.webContents === webContents) return
    void this.detach()
    this.webContents = webContents
  }

  async detach(): Promise<void> {
    if (this.recording) {
      await this.stopRecording()
    }
    this.webContents = null
  }

  isRecording(): boolean {
    return this.recording
  }

  getEntries(): DiagnosticNetworkEntry[] {
    return [...this.entries]
  }

  getRecentEntries(limit = 50): DiagnosticNetworkEntry[] {
    return this.entries.slice(-limit)
  }

  clear(): void {
    this.entries = []
    this.pending.clear()
  }

  getStatus(): DiagnosticRecorderStatus {
    const captured = {
      login: false,
      balance: false,
      markets: false,
      marketBook: false,
      placeBet: false,
      cancelBet: false,
      openBets: false
    }

    for (const entry of this.entries) {
      if (entry.operationType === 'login') captured.login = true
      if (entry.operationType === 'balance') captured.balance = true
      if (entry.operationType === 'markets') captured.markets = true
      if (entry.operationType === 'marketBook') captured.marketBook = true
      if (entry.operationType === 'placeBet') captured.placeBet = true
      if (entry.operationType === 'cancelBet') captured.cancelBet = true
      if (entry.operationType === 'openBets') captured.openBets = true
    }

    return {
      recording: this.recording,
      startedAt: this.sessionStartedAt,
      label: this.sessionLabel,
      entryCount: this.entries.length,
      source: this.recording ? this.captureSource : this.captureSource === 'chrome' ? 'chrome' : 'none',
      captured
    }
  }

  addMarker(label: string): DiagnosticNetworkEntry {
    const entry: DiagnosticNetworkEntry = {
      id: crypto.randomUUID(),
      requestId: `marker-${Date.now()}`,
      timestamp: new Date().toISOString(),
      method: 'MARKER',
      url: maskSensitiveData(label),
      operationType: 'marker',
      markerLabel: label
    }
    this.addEntry(entry)
    return entry
  }

  /** Grava tráfego Betfair do Google Chrome (CDP), não do BrowserView embutido. */
  async startRecording(label?: string): Promise<void> {
    if (this.recording) return

    const { externalChromeSession } = await import('./externalChrome')
    if (!externalChromeSession.isAvailable()) {
      throw new Error('Google Chrome não encontrado — instale Chrome para usar o modo aprendizado')
    }

    this.entries = []
    this.pending.clear()
    this.sessionLabel = label?.trim() || undefined
    this.sessionStartedAt = new Date().toISOString()
    this.recording = true
    this.captureSource = 'chrome'
    this.fetchResponseBody = (requestId) => externalChromeSession.getNetworkResponseBody(requestId)

    try {
      await externalChromeSession.startNetworkCapture((method, params) => {
        void this.handleCdpMessage(method, params)
      })
    } catch (err) {
      this.recording = false
      this.captureSource = 'none'
      this.fetchResponseBody = null
      throw err
    }

    logger.info(
      `Modo aprendizado (Chrome) iniciado${this.sessionLabel ? `: ${this.sessionLabel}` : ''}`,
      'BetfairNetworkRecorder'
    )
  }

  async stopRecording(): Promise<void> {
    if (!this.recording) return

    this.recording = false
    this.pending.clear()
    this.fetchResponseBody = null

    try {
      const { externalChromeSession } = await import('./externalChrome')
      await externalChromeSession.stopNetworkCapture()
    } catch {
      // chrome pode ter fechado
    }

    logger.info(
      `Modo aprendizado parado — ${this.entries.length} requisição(ões) capturada(s)`,
      'BetfairNetworkRecorder'
    )
  }

  buildReport(): DiagnosticSessionReport {
    const byOperation = {} as Record<DiagnosticOperationType, number>
    const operationTypes: DiagnosticOperationType[] = [
      'login',
      'cookies',
      'balance',
      'markets',
      'marketBook',
      'placeBet',
      'cancelBet',
      'openBets',
      'navigation',
      'marker',
      'other'
    ]

    for (const type of operationTypes) {
      byOperation[type] = 0
    }

    for (const entry of this.entries) {
      byOperation[entry.operationType] += 1
    }

    const status = this.getStatus()

    return {
      label: this.sessionLabel,
      startedAt: this.sessionStartedAt ?? new Date().toISOString(),
      endedAt: new Date().toISOString(),
      recording: this.recording,
      totalEntries: this.entries.length,
      entries: [...this.entries],
      summary: {
        byOperation,
        placeBetCaptured: status.captured.placeBet,
        loginCaptured: status.captured.login,
        balanceCaptured: status.captured.balance,
        marketsCaptured: status.captured.markets,
        marketBookCaptured: status.captured.marketBook
      },
      generatedAt: new Date().toISOString()
    }
  }

  exportToFile(): { path: string; report: DiagnosticSessionReport } {
    const report = this.buildReport()
    const dir = join(app.getPath('userData'), 'diagnostics')
    mkdirSync(dir, { recursive: true })

    const safeLabel = (this.sessionLabel ?? 'session')
      .replace(/[^\w-]+/g, '_')
      .slice(0, 40)
    const filename = `betfair-diagnostic-${safeLabel}-${Date.now()}.json`
    const filePath = join(dir, filename)

    writeFileSync(filePath, JSON.stringify(report, null, 2), { encoding: 'utf8', mode: 0o600 })
    logger.info(`Diagnóstico exportado: ${filePath}`, 'BetfairNetworkRecorder')

    return { path: filePath, report }
  }

  private addEntry(entry: DiagnosticNetworkEntry): void {
    this.entries.push(entry)
    if (this.entries.length > MAX_ENTRIES) {
      this.entries = this.entries.slice(-MAX_ENTRIES)
    }

    for (const listener of this.listeners) {
      listener(entry)
    }
  }

  private async handleCdpMessage(
    method: string,
    params: Record<string, unknown>
  ): Promise<void> {
    if (!this.recording) return

    switch (method) {
      case 'Network.requestWillBeSent':
        this.onRequestWillBeSent(params)
        break
      case 'Network.responseReceived':
        this.onResponseReceived(params)
        break
      case 'Network.loadingFinished':
        await this.onLoadingFinished(params.requestId as string)
        break
      case 'Network.loadingFailed':
        this.onLoadingFailed(params.requestId as string, String(params.errorText ?? 'failed'))
        break
      default:
        break
    }
  }

  private onRequestWillBeSent(params: Record<string, unknown>): void {
    const requestId = String(params.requestId ?? '')
    const request = params.request as { url?: string; method?: string; postData?: string } | undefined
    if (!requestId || !request?.url) return
    if (!isBetfairRelevantUrl(request.url)) return

    const postData = request.postData
    const operationType = inferBetfairOperationType(
      request.url,
      request.method ?? 'GET',
      postData
    )

    this.pending.set(requestId, {
      requestId,
      timestamp: new Date().toISOString(),
      method: request.method ?? 'GET',
      url: maskSensitiveData(request.url),
      requestBody: postData ? maskNetworkPayload(parseMaybeJson(postData)) : undefined,
      operationType,
      startedAt: Date.now()
    })
  }

  private onResponseReceived(params: Record<string, unknown>): void {
    const requestId = String(params.requestId ?? '')
    const pending = this.pending.get(requestId)
    if (!pending) return

    const response = params.response as { status?: number; mimeType?: string } | undefined
    pending.statusCode = response?.status
    pending.mimeType = response?.mimeType
  }

  private async onLoadingFinished(requestId: string): Promise<void> {
    const pending = this.pending.get(requestId)
    if (!pending) return
    this.pending.delete(requestId)

    let responseBody: unknown = '[corpo não disponível]'
    let truncated = false

    try {
      if (!this.fetchResponseBody) {
        throw new Error('fetcher ausente')
      }
      const bodyResult = await this.fetchResponseBody(requestId)

      const raw = bodyResult.base64Encoded
        ? Buffer.from(bodyResult.body ?? '', 'base64').toString('utf8')
        : bodyResult.body ?? ''

      if (raw.length > MAX_BODY_CHARS) {
        truncated = true
        responseBody = maskNetworkPayload(parseMaybeJson(raw.slice(0, MAX_BODY_CHARS)))
      } else if (raw) {
        responseBody = maskNetworkPayload(parseMaybeJson(raw))
      } else {
        responseBody = '[vazio]'
      }
    } catch {
      responseBody = '[corpo não disponível]'
    }

    this.addEntry({
      id: crypto.randomUUID(),
      requestId,
      timestamp: pending.timestamp,
      method: pending.method,
      url: pending.url,
      statusCode: pending.statusCode,
      mimeType: pending.mimeType,
      operationType: pending.operationType,
      requestBody: pending.requestBody,
      responseBody,
      responseBodyTruncated: truncated,
      durationMs: Date.now() - pending.startedAt
    })
  }

  private onLoadingFailed(requestId: string, error: string): void {
    const pending = this.pending.get(requestId)
    if (!pending) return
    this.pending.delete(requestId)

    this.addEntry({
      id: crypto.randomUUID(),
      requestId,
      timestamp: pending.timestamp,
      method: pending.method,
      url: pending.url,
      statusCode: pending.statusCode,
      mimeType: pending.mimeType,
      operationType: pending.operationType,
      requestBody: pending.requestBody,
      error: maskSensitiveData(error),
      durationMs: Date.now() - pending.startedAt
    })
  }
}

export const betfairNetworkRecorder = new BetfairNetworkRecorder()
