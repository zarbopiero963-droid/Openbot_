import { beforeEach, describe, expect, it, vi } from 'vitest'

// RC-B01 / revisione M1: BrowserManager propaga BLOCKED (stato `error` con messaggio),
// senza fallback wallet, senza polling e senza nuovi tentativi.

vi.mock('@logging/index', () => ({
  logger: { warning: vi.fn(), info: vi.fn(), debug: vi.fn(), error: vi.fn() },
  maskSensitiveData: (value: unknown) => value
}))

const fakeSession = {
  cookies: { get: vi.fn(async () => []), on: vi.fn(), flushStore: vi.fn(async () => undefined) },
  flushStorageData: vi.fn(),
  setPermissionRequestHandler: vi.fn(),
  setPermissionCheckHandler: vi.fn()
}

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/openbot-test-userdata' },
  session: { fromPartition: () => fakeSession },
  BrowserView: class {},
  BrowserWindow: class {},
  shell: {}
}))

const GEO_URL = 'https://www.betfair.bet.br/exchange/plus/geolocation-required'
const BLOCKED_ERROR = 'MSG-BLOCKED-GEO'

const chrome = {
  isAvailable: vi.fn(() => true),
  hasOpenPage: vi.fn(() => false),
  openExchange: vi.fn(async () => ({ url: GEO_URL, geolocationBlocked: true })),
  restorePersistedSession: vi.fn(async () => ({ ok: false, url: GEO_URL, geolocationBlocked: true })),
  syncCookiesToElectronPartition: vi.fn(async () => 0),
  isConfirmedSession: vi.fn(async () => true),
  hasExpiredSessionDialog: vi.fn(async () => false),
  isShowingLoginOrExpired: vi.fn(async () => false)
}

vi.mock('../../src/browser/externalChrome', () => ({
  externalChromeSession: chrome,
  GEOLOCATION_BLOCKED_USER_ERROR: BLOCKED_ERROR,
  isBetfairLoginErrorUrl: () => null
}))

const { BrowserManager } = await import('../../src/browser/BrowserManager')

type Internals = {
  confirmWalletSession: () => Promise<boolean>
  startSessionPolling: () => void
}

function manager() {
  const bm = new BrowserManager()
  const internals = bm as unknown as Internals
  const wallet = vi.spyOn(internals, 'confirmWalletSession')
  const polling = vi.spyOn(internals, 'startSessionPolling')
  const statuses: string[] = []
  bm.subscribe((s) => statuses.push(s.status))
  return { bm, wallet, polling, statuses }
}

describe('RC-B01 — BrowserManager con capability BLOCKED (geolocation-required)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    chrome.hasOpenPage.mockReturnValue(false)
  })

  it('preparePersistedSession: nessun fallback wallet, stato error con messaggio', async () => {
    const { bm, wallet, polling, statuses } = manager()
    await bm.preparePersistedSession()
    expect(chrome.restorePersistedSession).toHaveBeenCalledTimes(1)
    expect(wallet).not.toHaveBeenCalled()
    expect(polling).not.toHaveBeenCalled()
    expect(statuses).not.toContain('connected')
    expect(bm.getStatus()).toMatchObject({ status: 'error', error: BLOCKED_ERROR, url: GEO_URL })
    expect(bm.isGeolocationBlocked()).toBe(true)
  })

  it('open(): stato error, nessun checkSession/polling/sync e un solo openExchange', async () => {
    const { bm, wallet, polling, statuses } = manager()
    const status = await bm.open()
    expect(status).toMatchObject({ status: 'error', error: BLOCKED_ERROR })
    expect(chrome.openExchange).toHaveBeenCalledTimes(1)
    expect(chrome.syncCookiesToElectronPartition).not.toHaveBeenCalled()
    expect(wallet).not.toHaveBeenCalled()
    expect(polling).not.toHaveBeenCalled()
    expect(statuses).not.toContain('connected')
  })

  it('checkSession non promuove a connected finché BLOCKED', async () => {
    const { bm, wallet, statuses } = manager()
    await bm.open()
    expect(await bm.checkSession()).toBe('error')
    expect(wallet).not.toHaveBeenCalled()
    expect(statuses).not.toContain('connected')
  })

  it('reopenExchangeIfVisible: stato error, nessuna sincronizzazione né verifica', async () => {
    chrome.hasOpenPage.mockReturnValue(true)
    const { bm, wallet, statuses } = manager()
    await bm.reopenExchangeIfVisible()
    expect(chrome.openExchange).toHaveBeenCalledTimes(1)
    expect(chrome.syncCookiesToElectronPartition).not.toHaveBeenCalled()
    expect(wallet).not.toHaveBeenCalled()
    expect(statuses).not.toContain('connected')
    expect(bm.getStatus()).toMatchObject({ status: 'error', error: BLOCKED_ERROR })
  })

  it('startDiagnosticRecording: errore con messaggio, nessuna registrazione', async () => {
    const { bm, polling } = manager()
    await expect(bm.startDiagnosticRecording('x')).rejects.toThrow(BLOCKED_ERROR)
    expect(chrome.openExchange).toHaveBeenCalledTimes(1)
    expect(polling).not.toHaveBeenCalled()
    expect(bm.getDiagnosticRecorderStatus().recording).toBe(false)
  })

  it('controprova: senza BLOCKED il ripristino resta il flusso esistente (connected)', async () => {
    chrome.restorePersistedSession.mockResolvedValueOnce({ ok: true, url: 'https://www.betfair.bet.br/exchange/plus/' } as never)
    const { bm, statuses } = manager()
    await bm.preparePersistedSession()
    expect(statuses).toContain('connected')
    expect(bm.isGeolocationBlocked()).toBe(false)
    ;(bm as unknown as { stopSessionPolling: () => void }).stopSessionPolling()
  })
})
