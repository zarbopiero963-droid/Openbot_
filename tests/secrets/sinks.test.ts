import { afterEach, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ saved: [] as unknown[] }))
vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] }, safeStorage: {}, app: {} }))
vi.mock('@futodds/index', () => ({ futoddsClient: {} }))
vi.mock('@storage/index', () => ({
  storageManager: {
    getTipSource: async () => ({ id: 's1', label: 'x', url: 'https://tips.invalid/a.csv', enabled: true, pollIntervalSeconds: 60 }),
    saveTipSource: async (source: unknown) => { h.saved.push(source) }
  }
}))
import type { WebContents } from 'electron'
import { NetworkMonitor } from '../../src/browser/NetworkMonitor'
import { tipsService } from '../../src/tips/TipsService'

const S = 'SYNTHETICvalue42'
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

it('T-B06-04: the error of a tip source is stored without the token it repeats', async () => {
  for (const name of ['log', 'warn', 'error'] as const) vi.spyOn(console, name).mockImplementation(() => {})
  vi.stubGlobal('fetch', async () => { throw new Error(`cannot reach https://tips.invalid/a.csv?token=${S}`) })
  await (tipsService as unknown as { fetchSource(id: string): Promise<void> }).fetchSource('s1')
  expect(h.saved).toEqual([expect.objectContaining({ lastError: 'cannot reach https://tips.invalid/a.csv?token=***MASKED***' })])
})

it('T-B06-01: network diagnostics mask the headers by name and by content', () => {
  let beforeSend: ((details: object, callback: (reply: object) => void) => void) | undefined
  const webRequest = { onCompleted: vi.fn(), onErrorOccurred: vi.fn(), onBeforeSendHeaders: (_filter: unknown, fn: typeof beforeSend) => { beforeSend = fn } }
  const monitor = new NetworkMonitor()
  monitor.attach({ session: { webRequest } } as unknown as WebContents, true)
  const requestHeaders = { Cookie: S, 'X-Application': S, Referer: `https://h.invalid/?ssoid=${S}`, Accept: 'text/csv' }
  const reply = vi.fn()
  beforeSend!({ url: `https://www.betfair.com/exchange/catalogue?token=${S}`, method: 'GET', requestHeaders }, reply)
  expect(reply).toHaveBeenCalledWith({ requestHeaders })
  expect(monitor.getEntries()).toHaveLength(1)
  expect(JSON.stringify(monitor.getEntries())).not.toContain(S)
  expect(JSON.parse(monitor.getEntries()[0].maskedHeaders!)).toEqual({ Cookie: '***MASKED***', 'X-Application': '***MASKED***', Referer: 'https://h.invalid/?ssoid=***MASKED***', Accept: 'text/csv' })
})
