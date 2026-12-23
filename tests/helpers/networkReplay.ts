import type { DiagnosticNetworkEntry, DiagnosticSessionReport } from '../../src/types/index'
import { NetworkRedactor } from '../../src/browser/networkRedaction'
import { MASK } from '../../src/secrets/redact'

/**
 * RC-G03: answers the requests of a test from a recording, offline. The same requests always receive the same answers, in
 * the order they were recorded; a request that was not recorded, or asked once more than recorded, is an error.
 */
export interface Replay {
  /** Same shape as `fetchJson` / `requestJson` of the sessions. */
  fetchJson(url: string, options?: { method?: string; body?: unknown }): Promise<{ ok: boolean; status?: number; data?: unknown; error?: string }>
  /** What passed on the WebSockets, in order. */
  frames(address: string): Array<Pick<DiagnosticNetworkEntry, 'frame'> & { data?: unknown }>
  /** Recorded and never asked. */
  unused(): string[]
}

export function parseRecording(text: string): DiagnosticSessionReport {
  const report = JSON.parse(text) as DiagnosticSessionReport
  if (report?.format !== 'openbot-network-recording') throw new Error('Not a network recording of OpenBot')
  if (report.version !== 1) throw new Error(`Version ${String(report.version)} of the recording is not supported`)
  if (!Array.isArray(report.entries)) throw new Error('Recording without entries')
  return report
}

const HOME = { betfair: 'https://www.betfair.bet.br', betional: 'https://betional.com', ex96: 'https://ex.96ex.one' }

/** A masked part of the recording may have been anything. */
function matches(recorded: unknown, asked: unknown): boolean {
  if (typeof recorded === 'string' && typeof asked === 'string' && recorded.includes(MASK)) {
    const parts = recorded.split(MASK).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    return new RegExp(`^${parts.join('[^]*')}$`).test(asked)
  }
  if (recorded === MASK) return asked !== undefined
  if (Array.isArray(recorded)) return Array.isArray(asked) && recorded.length === asked.length && recorded.every((item, index) => matches(item, asked[index]))
  if (recorded && typeof recorded === 'object') {
    if (!asked || typeof asked !== 'object' || Array.isArray(asked)) return false
    const names = Object.keys(recorded)
    return names.length === Object.keys(asked).length && names.every((name) => matches((recorded as Record<string, unknown>)[name], (asked as Record<string, unknown>)[name]))
  }
  return recorded === asked
}

function sorted(address: string): string {
  const url = new URL(address)
  url.searchParams.sort()
  return url.toString()
}

export function replay(report: DiagnosticSessionReport): Replay {
  const redactor = new NetworkRedactor()
  const waiting = report.entries.filter((entry) => entry.kind === 'http').sort((a, b) => a.seq - b.seq)
  return {
    async fetchJson(url, options) {
      const method = options?.method ?? (options?.body !== undefined ? 'POST' : 'GET')
      const address = sorted(redactor.url(new URL(url, HOME[report.house]).toString()))
      const body = options?.body === undefined ? undefined : redactor.body(JSON.stringify(options.body)).value
      const index = waiting.findIndex((entry) => entry.method === method && matches(sorted(entry.url), address) && matches(entry.requestBody, body))
      if (index < 0) throw new Error(`Not in the recording: ${method} ${address}`)
      const [entry] = waiting.splice(index, 1)
      if (entry.error) return { ok: false, error: entry.error }
      if (entry.responseBodyNote && entry.responseBodyNote !== 'empty') throw new Error(`The answer was not recorded (${entry.responseBodyNote}): ${method} ${address}`)
      const status = entry.statusCode ?? 0
      return { ok: status >= 200 && status < 300, status, data: structuredClone(entry.responseBody ?? null) }
    },
    frames: (address) => report.entries
      .filter((entry) => entry.kind === 'websocket' && entry.url.includes(address))
      .sort((a, b) => a.seq - b.seq)
      .map(({ frame, requestBody, responseBody }) => ({ frame, data: requestBody ?? responseBody })),
    unused: () => waiting.map((entry) => `${entry.method} ${entry.url}`)
  }
}
