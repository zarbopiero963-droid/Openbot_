import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// RC-B01 / seconda revisione (M-1, M-2, m-1, m-2): BLOCKED dal login (manuale e automatico),
// verifica esplicita dell'utente in sola lettura, nessun polling mentre BLOCKED.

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
  openUrl: vi.fn(async () => GEO_URL),
  restorePersistedSession: vi.fn(async () => ({ ok: false, url: GEO_URL, geolocationBlocked: true })),
  syncCookiesToElectronPartition: vi.fn(async () => 0),
  isConfirmedSession: vi.fn(async () => false),
  hasExpiredSessionDialog: vi.fn(async () => false),
  isShowingLoginOrExpired: vi.fn(async () => true),
  dismissExpiredSessionDialog: vi.fn(async () => false)
}

vi.mock('../../src/browser/externalChrome', () => ({
  externalChromeSession: chrome,
  GEOLOCATION_BLOCKED_USER_ERROR: BLOCKED_ERROR,
  isBetfairLoginErrorUrl: () => null
}))

const loginWithBrowser = vi.fn(async () => ({ success: false, error: BLOCKED_ERROR }))
vi.mock('../../src/browser/BetfairLoginService', () => ({
  betfairLoginService: { loginWithBrowser }
}))

const canAccessWallet = vi.fn(async () => false)
vi.mock('../../src/betfair/BetfairApiExecutor', () => ({
  betfairApiExecutor: { canAccessWallet }
}))

const { BrowserManager, browserManager } = await import('../../src/browser/BrowserManager')
const { BetfairBrowser } = await import('../../src/browser/BetfairBrowser')

type Internals = { startSessionPolling: () => void; stopSessionPolling: () => void; sessionWasConnected: boolean }

function manager(bm = new BrowserManager()) {
  const internals = bm as unknown as Internals
  const polling = vi.spyOn(internals, 'startSessionPolling')
  const statuses: string[] = []
  bm.subscribe((s) => statuses.push(s.status))
  return { bm, internals, polling, statuses }
}

describe('RC-B01 — BLOCKED dal login e verifica esplicita (seconda revisione)', () => {
  let now = 1_000_000
  beforeEach(() => {
    vi.clearAllMocks()
    chrome.hasOpenPage.mockReturnValue(true)
    chrome.isShowingGeolocationRequired.mockReturnValue(true)
    chrome.isConfirmedSession.mockResolvedValue(false)
    canAccessWallet.mockResolvedValue(false)
    loginWithBrowser.mockResolvedValue({ success: false, error: BLOCKED_ERROR })
    now = 1_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('M-1: auto-relogin fermato da geolocation-required → BLOCKED, mai connected, nessun nuovo login dopo il cooldown', async () => {
    const { bm, internals, statuses } = manager()
    bm.setAutoReloginEnabled(true)
    internals.sessionWasConnected = true
    await bm.checkSession()
    expect(loginWithBrowser).toHaveBeenCalledTimes(1)
    expect(bm.isGeolocationBlocked()).toBe(true)
    expect(bm.getStatus()).toMatchObject({ status: 'error', error: BLOCKED_ERROR })

    // Wallet ora raggiungibile e cooldown scaduto: nessuna promozione né nuovo login.
    chrome.isConfirmedSession.mockResolvedValue(true)
    canAccessWallet.mockResolvedValue(true)
    now += 3 * 60_000
    expect(await bm.checkSession()).toBe('error')
    expect(loginWithBrowser).toHaveBeenCalledTimes(1)
    expect(statuses).not.toContain('connected')
  })

  it('M-1: login manuale (BetfairBrowser.loginWithBrowser) fermato da geolocation-required → BLOCKED', async () => {
    const browser = new BetfairBrowser()
    const result = await browser.loginWithBrowser()
    expect(result).toMatchObject({ success: false, error: BLOCKED_ERROR })
    expect(browserManager.isGeolocationBlocked()).toBe(true)
    expect(browser.isGeolocationBlocked()).toBe(true)
    expect(browserManager.getStatus()).toMatchObject({ status: 'error', error: BLOCKED_ERROR })
    chrome.isConfirmedSession.mockResolvedValue(true)
    expect(await browser.checkSession()).toBe('error')
  })

  it('controprova M-1: altri errori di login non impostano BLOCKED', () => {
    const { bm } = manager()
    bm.applyLoginResult({ success: false, error: 'E-mail ou senha incorretos' })
    bm.applyLoginResult({ success: true })
    expect(bm.isGeolocationBlocked()).toBe(false)
  })

  it('M-2: "Verificar" con pagina ancora geolocation-required → resta BLOCKED, nessuna navigazione', async () => {
    const { bm, statuses } = manager()
    await bm.open()
    chrome.isConfirmedSession.mockResolvedValue(true)
    expect(await bm.verifySessionByUser()).toBe('error')
    expect(bm.isGeolocationBlocked()).toBe(true)
    expect(chrome.openExchange).toHaveBeenCalledTimes(1)
    expect(chrome.openUrl).not.toHaveBeenCalled()
    expect(statuses).not.toContain('connected')
  })

  it('M-2: "Verificar" con Chrome chiuso → resta BLOCKED (fail-closed)', async () => {
    const { bm } = manager()
    await bm.open()
    chrome.hasOpenPage.mockReturnValue(false)
    canAccessWallet.mockResolvedValue(true)
    expect(await bm.verifySessionByUser()).toBe('error')
    expect(bm.isGeolocationBlocked()).toBe(true)
  })

  it('M-2: "Verificar" dopo che l\'utente ha risolto nel Chrome → blocco tolto e verifica normale', async () => {
    const { bm, internals } = manager()
    await bm.open()
    chrome.isShowingGeolocationRequired.mockReturnValue(false)
    chrome.isConfirmedSession.mockResolvedValue(true)
    expect(await bm.verifySessionByUser()).toBe('connected')
    expect(bm.isGeolocationBlocked()).toBe(false)
    expect(chrome.openExchange).toHaveBeenCalledTimes(1)
    internals.stopSessionPolling()
  })

  it('m-1: eventi BrowserView (updateSessionFromView) non promuovono a connected mentre BLOCKED', async () => {
    const { bm, statuses } = manager()
    await bm.open()
    const view = { webContents: { getURL: () => 'https://www.betfair.bet.br/exchange/plus/' } }
    const priv = bm as unknown as { view: unknown; updateSessionFromView: () => Promise<void> }
    priv.view = view
    chrome.isConfirmedSession.mockResolvedValue(true)
    canAccessWallet.mockResolvedValue(true)
    await priv.updateSessionFromView()
    expect(bm.getStatus().status).toBe('error')
    expect(statuses).not.toContain('connected')
    expect(canAccessWallet).not.toHaveBeenCalled()
  })

  it('m-2: openEvent non riavvia il polling mentre BLOCKED', async () => {
    const { bm, polling } = manager()
    await bm.open()
    await bm.openEvent('https://www.betfair.bet.br/exchange/plus/football')
    expect(polling).not.toHaveBeenCalled()
  })
})
