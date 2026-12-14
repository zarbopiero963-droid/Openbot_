import { maskSensitiveData } from '@logging/index'
import type { WebContents } from 'electron'

export interface NetworkLogEntry {
  id: string
  timestamp: string
  method: string
  url: string
  statusCode?: number
  resourceType?: string
  maskedHeaders?: string
  responseSize?: number
  error?: string
}

const BETFAIR_API_PATTERNS = [
  'betfair.com',
  'betfair.bet.br',
  'bfapi',
  'exchange',
  'placeOrders',
  'listMarket',
  'marketBook',
  'catalogue',
  'accounts'
]

const SENSITIVE_HEADER_KEYS = ['authorization', 'cookie', 'x-authentication', 'x-application']

export class NetworkMonitor {
  private enabled = false
  private entries: NetworkLogEntry[] = []
  private maxEntries = 500
  private webContents: WebContents | null = null
  private listeners: Array<(entry: NetworkLogEntry) => void> = []

  subscribe(listener: (entry: NetworkLogEntry) => void): () => void {
    this.listeners.push(listener)
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener)
    }
  }

  getEntries(): NetworkLogEntry[] {
    return [...this.entries]
  }

  getRecentBetfairApiEntries(limit = 50): NetworkLogEntry[] {
    return this.entries
      .filter((e) => BETFAIR_API_PATTERNS.some((p) => e.url.includes(p)))
      .slice(-limit)
  }

  clear(): void {
    this.entries = []
  }

  isEnabled(): boolean {
    return this.enabled
  }

  attach(webContents: WebContents, debugMode = false): void {
    if (this.webContents === webContents && this.enabled) return

    this.detach()
    this.webContents = webContents
    this.enabled = debugMode

    const ses = webContents.session

    ses.webRequest.onCompleted({ urls: ['*://*/*'] }, (details) => {
      if (!this.isRelevantUrl(details.url)) return

      const entry: NetworkLogEntry = {
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        method: details.method,
        url: maskSensitiveData(details.url),
        statusCode: details.statusCode,
        resourceType: details.resourceType
      }

      this.addEntry(entry)
    })

    ses.webRequest.onErrorOccurred({ urls: ['*://*/*'] }, (details) => {
      if (!this.isRelevantUrl(details.url)) return

      this.addEntry({
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        method: details.method,
        url: maskSensitiveData(details.url),
        error: 'Request failed'
      })
    })

    if (debugMode) {
      ses.webRequest.onBeforeSendHeaders({ urls: ['*://*/*'] }, (details, callback) => {
        if (!this.isRelevantUrl(details.url)) {
          callback({ requestHeaders: details.requestHeaders })
          return
        }

        const masked: Record<string, string> = {}
        for (const [key, value] of Object.entries(details.requestHeaders)) {
          if (SENSITIVE_HEADER_KEYS.includes(key.toLowerCase())) {
            masked[key] = '***MASKED***'
          } else {
            masked[key] = value
          }
        }

        this.addEntry({
          id: crypto.randomUUID(),
          timestamp: new Date().toISOString(),
          method: details.method,
          url: maskSensitiveData(details.url),
          maskedHeaders: JSON.stringify(masked)
        })

        callback({ requestHeaders: details.requestHeaders })
      })
    }
  }

  private isRelevantUrl(url: string): boolean {
    const lower = url.toLowerCase()
    return BETFAIR_API_PATTERNS.some((p) => lower.includes(p.toLowerCase()))
  }

  private addEntry(entry: NetworkLogEntry): void {
    this.entries.push(entry)
    if (this.entries.length > this.maxEntries) {
      this.entries = this.entries.slice(-this.maxEntries)
    }
    for (const listener of this.listeners) {
      listener(entry)
    }
  }

  detach(): void {
    if (!this.webContents) return
    this.webContents.session.webRequest.onCompleted(null)
    this.webContents.session.webRequest.onErrorOccurred(null)
    this.webContents.session.webRequest.onBeforeSendHeaders(null)
    this.webContents = null
    this.enabled = false
  }

  exportReport(): {
    totalEntries: number
    betfairApiEntries: number
    recentUrls: string[]
    generatedAt: string
  } {
    const betfairEntries = this.getRecentBetfairApiEntries(100)
    return {
      totalEntries: this.entries.length,
      betfairApiEntries: betfairEntries.length,
      recentUrls: betfairEntries.map((e) => `${e.method} ${e.url} [${e.statusCode ?? '?'}]`),
      generatedAt: new Date().toISOString()
    }
  }
}

export const networkMonitor = new NetworkMonitor()
