import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// RC-B01 / terza revisione (M-A): un login "riuscito" (ramo alreadyLoggedIn o completo) con la
// pagina Chrome ancora "geolocation-required" NON toglie il BLOCKED e non promuove a connected.
// BetfairLoginService REALE; externalChrome, wallet ed Electron simulati.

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
  hasOpenPage: vi.fn(() => true),
  isShowingGeolocationRequired: vi.fn(() => true),
  openExchange: vi.fn(async () => ({ url: GEO_URL, geolocationBlocked: true })),
  syncCookiesToElectronPartition: vi.fn(async () => 0),
  isConfirmedSession: vi.fn(async () => true),
  hasExpiredSessionDialog: vi.fn(async () => false),
  isShowingLoginOrExpired: vi.fn(async () => false),
  dismissExpiredSessionDialog: vi.fn(async () => false),
  ensureLoginPageReady: vi.fn(async () => ({ ok: true, keptCurrentPage: true, alreadyLoggedIn: true })),
  waitLoginForm: vi.fn(async () => true),
  submitLoginSeleniumStyle: vi.fn(async () => ({ ok: true })),
  completePostLogin: vi.fn(async () => ({ ok: true, url: GEO_URL })),
  getLoginPageError: vi.fn(() => null)
}

vi.mock('../../src/browser/externalChrome', () => ({
  externalChromeSession: chrome,
  GEOLOCATION_BLOCKED_USER_ERROR: BLOCKED_ERROR,
  isBetfairLoginErrorUrl: () => null
}))

const canAccessWallet = vi.fn(async () => true)
vi.mock('../../src/betfair/BetfairApiExecutor', () => ({
  betfairApiExecutor: { canAccessWallet }
}))

const { browserManager } = await import('../../src/browser/BrowserManager')
const { BetfairBrowser } = await import('../../src/browser/BetfairBrowser')

function stopPolling() {
  ;(browserManager as unknown as { stopSessionPolling: () => void }).stopSessionPolling()
}

describe('RC-B01 — login riuscito con pagina geolocation-required (terza revisione M-A)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    chrome.isShowingGeolocationRequired.mockReturnValue(true)
    chrome.ensureLoginPageReady.mockResolvedValue({ ok: true, keptCurrentPage: true, alreadyLoggedIn: true })
  })
  afterEach(() => {
    stopPolling()
    vi.useRealTimers()
  })

  async function login() {
    const statuses: string[] = []
    const unsub = browserManager.subscribe((s) => statuses.push(s.status))
    const promise = new BetfairBrowser().loginWithBrowser()
    // Avanza solo i ritardi del login (non il polling periodico di 20 s).
    await vi.advanceTimersByTimeAsync(10_000)
    const result = await promise
    unsub()
    return { result, statuses }
  }

  it('ramo alreadyLoggedIn mentre BLOCKED: resta BLOCKED, mai connected, esito con messaggio', async () => {
    await browserManager.open()
    expect(browserManager.isGeolocationBlocked()).toBe(true)
    const { result, statuses } = await login()
    expect(result).toMatchObject({ success: false, error: BLOCKED_ERROR })
    expect(browserManager.isGeolocationBlocked()).toBe(true)
    expect(browserManager.getStatus()).toMatchObject({ status: 'error', error: BLOCKED_ERROR })
    expect(statuses).not.toContain('connected')
  })

  it('login completo riuscito ma pagina geolocation-required (anche senza blocco precedente) → BLOCKED', async () => {
    await browserManager.disconnectSession().catch(() => undefined)
    expect(browserManager.isGeolocationBlocked()).toBe(false)
    chrome.ensureLoginPageReady.mockResolvedValue({ ok: true, keptCurrentPage: false, alreadyLoggedIn: false } as never)
    const { result, statuses } = await login()
    expect(result).toMatchObject({ success: false, error: BLOCKED_ERROR })
    expect(browserManager.isGeolocationBlocked()).toBe(true)
    expect(statuses).not.toContain('connected')
  })

  it('controprova: login riuscito con pagina normale → connected e blocco tolto', async () => {
    await browserManager.open()
    chrome.isShowingGeolocationRequired.mockReturnValue(false)
    const { result, statuses } = await login()
    expect(result.success).toBe(true)
    expect(browserManager.isGeolocationBlocked()).toBe(false)
    expect(statuses).toContain('connected')
  })
})
