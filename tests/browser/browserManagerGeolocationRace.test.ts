import { beforeEach, describe, expect, it, vi } from 'vitest'

// RC-B01 / quarta revisione (R4-1): una verifica già in volo (polling, ripristino, login, BrowserView)
// che termina DOPO il blocco non deve riportare lo stato a connected/expired. Test deterministici:
// la verifica del wallet resta sospesa finché il test non la risolve.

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
  isShowingGeolocationRequired: vi.fn(() => false),
  openExchange: vi.fn(async () => ({ url: GEO_URL, geolocationBlocked: true })),
  restorePersistedSession: vi.fn(async () => ({ ok: false, url: 'https://www.betfair.bet.br/exchange/plus/' })),
  syncCookiesToElectronPartition: vi.fn(async () => 0),
  isConfirmedSession: vi.fn(async () => false),
  hasExpiredSessionDialog: vi.fn(async () => false),
  isShowingLoginOrExpired: vi.fn(async () => false),
  dismissExpiredSessionDialog: vi.fn(async () => false)
}

vi.mock('../../src/browser/externalChrome', () => ({
  externalChromeSession: chrome,
  GEOLOCATION_BLOCKED_USER_ERROR: BLOCKED_ERROR,
  isBetfairLoginErrorUrl: () => null
}))

/** Wallet "sospeso": ogni chiamata attende finché il test non chiama release(value). */
let pending: Array<(v: boolean) => void> = []
const canAccessWallet = vi.fn(() => new Promise<boolean>((resolve) => pending.push(resolve)))
function release(value: boolean) {
  const all = pending
  pending = []
  for (const r of all) r(value)
}
async function untilPending() {
  // Attende (al massimo ~2 s) che una verifica del wallet sia effettivamente sospesa.
  for (let i = 0; i < 400 && pending.length === 0; i++) await new Promise((r) => setTimeout(r, 5))
  expect(pending.length).toBeGreaterThan(0)
}

const loginWithBrowser = vi.fn(async () => ({ success: false, error: 'x' }))
vi.mock('../../src/browser/BetfairLoginService', () => ({
  betfairLoginService: { loginWithBrowser }
}))

vi.mock('../../src/betfair/BetfairApiExecutor', () => ({
  betfairApiExecutor: { canAccessWallet }
}))

const { BrowserManager } = await import('../../src/browser/BrowserManager')

function manager() {
  const bm = new BrowserManager()
  const statuses: string[] = []
  bm.subscribe((s) => statuses.push(s.status))
  const stop = () => (bm as unknown as { stopSessionPolling: () => void }).stopSessionPolling()
  return { bm, statuses, stop }
}

describe('RC-B01 — race: verifiche in volo che terminano dopo il blocco (R4-1)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    pending = []
    chrome.hasOpenPage.mockReturnValue(false)
    chrome.isShowingGeolocationRequired.mockReturnValue(false)
  })

  it('tick di checkSession in volo + open() BLOCKED → resta error, mai connected', async () => {
    const { bm, statuses } = manager()
    const tick = bm.checkSession()
    await untilPending()
    await bm.open()
    expect(bm.isGeolocationBlocked()).toBe(true)
    release(true)
    await tick
    expect(bm.getStatus()).toMatchObject({ status: 'error', error: BLOCKED_ERROR })
    expect(await bm.checkSession()).toBe('error')
    expect(statuses).not.toContain('connected')
  })

  it('tick in volo che rileva "expired" dopo il blocco → resta error', async () => {
    fakeSession.cookies.get.mockResolvedValueOnce([
      { name: 'ssoid', value: 'x', domain: '.betfair.bet.br', path: '/' }
    ] as never)
    const { bm, statuses } = manager()
    const tick = bm.checkSession()
    await untilPending()
    await bm.open()
    release(false)
    await tick
    expect(bm.getStatus().status).toBe('error')
    expect(statuses).not.toContain('expired')
  })

  it('preparePersistedSession con fallback wallet in volo + blocco → resta error', async () => {
    const { bm, statuses } = manager()
    const restore = bm.preparePersistedSession()
    await untilPending()
    await bm.open()
    release(true)
    await restore
    expect(bm.getStatus().status).toBe('error')
    expect(statuses).not.toContain('connected')
  })

  it('updateSessionFromView in volo + blocco → resta error', async () => {
    const { bm, statuses } = manager()
    const priv = bm as unknown as { view: unknown; updateSessionFromView: () => Promise<void> }
    priv.view = { webContents: { getURL: () => 'https://www.betfair.bet.br/exchange/plus/' } }
    const update = priv.updateSessionFromView()
    await untilPending()
    await bm.open()
    release(true)
    await update
    expect(bm.getStatus().status).toBe('error')
    expect(statuses).not.toContain('connected')
  })

  it('controprova: senza blocco il tick in volo porta normalmente a connected', async () => {
    const { bm, statuses, stop } = manager()
    const tick = bm.checkSession()
    await untilPending()
    release(true)
    expect(await tick).toBe('connected')
    expect(statuses).toContain('connected')
    stop()
  })

  it('R5-1: open() dopo il blocco con gate ancora BLOCKED → il blocco resta attivo durante il gate, mai connecting/connected', async () => {
    const { bm, statuses } = manager()
    await bm.open()
    statuses.length = 0
    await bm.open()
    expect(statuses).not.toContain('connecting')
    expect(statuses).not.toContain('connected')
    expect(bm.getStatus()).toMatchObject({ status: 'error', error: BLOCKED_ERROR })
  })

  it('controprova: open() dopo il blocco con gate superato → blocco tolto, verifica normale', async () => {
    const { bm, statuses, stop } = manager()
    await bm.open()
    chrome.openExchange.mockResolvedValueOnce({ url: 'https://www.betfair.bet.br/exchange/plus/', geolocationBlocked: false })
    statuses.length = 0
    const reopen = bm.open()
    await untilPending()
    release(true)
    await reopen
    expect(bm.isGeolocationBlocked()).toBe(false)
    expect(statuses).toEqual(['connecting', 'connected'])
    stop()
  })

  it('R5-1: tick in volo + blocco + nuovo open() con gate sospeso → nessun connected nella finestra', async () => {
    const { bm, statuses } = manager()
    const tick = bm.checkSession()
    await untilPending()
    await bm.open()
    let releaseGate!: (v: { url: string; geolocationBlocked: boolean }) => void
    chrome.openExchange.mockImplementationOnce(
      () => new Promise((resolve) => (releaseGate = resolve))
    )
    const reopen = bm.open()
    release(true)
    await tick
    expect(bm.getStatus().status).toBe('error')
    expect(statuses).not.toContain('connected')
    releaseGate({ url: GEO_URL, geolocationBlocked: true })
    await reopen
    expect(statuses).not.toContain('connected')
    expect(bm.getStatus()).toMatchObject({ status: 'error', error: BLOCKED_ERROR })
  })

  it('R5-1: tick in volo che rileva expired durante il nuovo gate → nessun auto-relogin né expired', async () => {
    fakeSession.cookies.get.mockResolvedValueOnce([
      { name: 'ssoid', value: 'x', domain: '.betfair.bet.br', path: '/' }
    ] as never)
    const { bm, statuses } = manager()
    bm.setAutoReloginEnabled(true)
    ;(bm as unknown as { sessionWasConnected: boolean }).sessionWasConnected = true
    const tick = bm.checkSession()
    await untilPending()
    await bm.open()
    let releaseGate!: (v: { url: string; geolocationBlocked: boolean }) => void
    chrome.openExchange.mockImplementationOnce(
      () => new Promise((resolve) => (releaseGate = resolve))
    )
    const reopen = bm.open()
    release(false)
    await tick
    expect(loginWithBrowser).not.toHaveBeenCalled()
    expect(statuses).not.toContain('expired')
    releaseGate({ url: GEO_URL, geolocationBlocked: true })
    await reopen
    expect(loginWithBrowser).not.toHaveBeenCalled()
  })

  it('R5-1: reopenExchangeIfVisible e preparePersistedSession con gate sospeso restano BLOCKED (BrowserView e checkSession concorrenti inerti)', async () => {
    chrome.hasOpenPage.mockReturnValue(true)
    const { bm, statuses } = manager()
    await bm.open()
    let releaseGate!: (v: { url: string; geolocationBlocked: boolean }) => void
    chrome.openExchange.mockImplementationOnce(() => new Promise((resolve) => (releaseGate = resolve)))
    const tick = (bm as unknown as { updateSessionFromView: () => Promise<void> }).updateSessionFromView()
    const reopen = bm.reopenExchangeIfVisible()
    releaseGate({ url: GEO_URL, geolocationBlocked: true })
    await Promise.all([tick, reopen])
    let releaseRestore!: (v: { ok: boolean; url: string; geolocationBlocked?: boolean }) => void
    chrome.restorePersistedSession.mockImplementationOnce(() => new Promise((resolve) => (releaseRestore = resolve)))
    const restore = bm.preparePersistedSession()
    await Promise.resolve()
    expect(await bm.checkSession()).toBe('error')
    releaseRestore({ ok: false, url: GEO_URL, geolocationBlocked: true })
    await restore
    expect(statuses).not.toContain('connected')
    expect(bm.getStatus().status).toBe('error')
  })

})

describe('RC-B01 — sesta revisione (M-1): blocco durante gli await del login automatico', () => {
  type Internals = {
    maybeAutoRelogin: (status: string) => Promise<void>
    sessionCheckTimer?: unknown
  }
  const internals = (bm: unknown) => bm as Internals

  beforeEach(() => {
    vi.clearAllMocks()
    pending = []
    chrome.hasOpenPage.mockReturnValue(true)
    chrome.isShowingGeolocationRequired.mockReturnValue(false)
    loginWithBrowser.mockImplementation(async () => ({ success: false, error: 'x' }))
  })

  function deferred<T>() {
    let resolve!: (v: T) => void
    const promise = new Promise<T>((r) => (resolve = r))
    return { promise, resolve }
  }

  it('blocco durante isShowingLoginOrExpired → nessun dismiss né loginWithBrowser, stato error', async () => {
    const { bm, statuses } = manager()
    bm.setAutoReloginEnabled(true)
    const gate = deferred<boolean>()
    chrome.isShowingLoginOrExpired.mockImplementationOnce(() => gate.promise)
    const run = internals(bm).maybeAutoRelogin('expired')
    await bm.open()
    gate.resolve(true)
    await run
    expect(chrome.dismissExpiredSessionDialog).not.toHaveBeenCalled()
    expect(loginWithBrowser).not.toHaveBeenCalled()
    expect(bm.getStatus()).toMatchObject({ status: 'error', error: BLOCKED_ERROR })
    expect(statuses).not.toContain('connected')
  })

  it('blocco durante dismissExpiredSessionDialog → loginWithBrowser mai chiamato', async () => {
    const { bm } = manager()
    bm.setAutoReloginEnabled(true)
    chrome.isShowingLoginOrExpired.mockResolvedValueOnce(true)
    const dismiss = deferred<boolean>()
    chrome.dismissExpiredSessionDialog.mockImplementationOnce(() => dismiss.promise)
    const run = internals(bm).maybeAutoRelogin('expired')
    for (let i = 0; i < 50 && chrome.dismissExpiredSessionDialog.mock.calls.length === 0; i++) await Promise.resolve()
    expect(chrome.dismissExpiredSessionDialog).toHaveBeenCalledTimes(1)
    await bm.open()
    dismiss.resolve(true)
    await run
    expect(loginWithBrowser).not.toHaveBeenCalled()
    expect(bm.getStatus()).toMatchObject({ status: 'error', error: BLOCKED_ERROR })
  })

  it('blocco durante il login automatico → il login riuscito non toglie il blocco', async () => {
    const { bm, statuses } = manager()
    bm.setAutoReloginEnabled(true)
    chrome.isShowingLoginOrExpired.mockResolvedValueOnce(true)
    const loginGate = deferred<void>()
    loginWithBrowser.mockImplementationOnce(async () => {
      await loginGate.promise
      await bm.updateSessionAfterLogin()
      return { success: true }
    })
    const run = internals(bm).maybeAutoRelogin('expired')
    for (let i = 0; i < 50 && loginWithBrowser.mock.calls.length === 0; i++) await Promise.resolve()
    expect(loginWithBrowser).toHaveBeenCalledTimes(1)
    await bm.open()
    loginGate.resolve()
    await run
    expect(bm.isGeolocationBlocked()).toBe(true)
    expect(bm.getStatus()).toMatchObject({ status: 'error', error: BLOCKED_ERROR })
    expect(statuses).not.toContain('connected')
    expect(internals(bm).sessionCheckTimer).toBeUndefined()
  })

  it('controprova: senza blocco il login automatico procede e chiama loginWithBrowser una volta', async () => {
    const { bm } = manager()
    bm.setAutoReloginEnabled(true)
    chrome.isShowingLoginOrExpired.mockResolvedValueOnce(true)
    await internals(bm).maybeAutoRelogin('expired')
    expect(chrome.dismissExpiredSessionDialog).toHaveBeenCalledTimes(1)
    expect(loginWithBrowser).toHaveBeenCalledTimes(1)
  })

  it('m-1: Verificar che toglie il blocco con sessione connected fa ripartire il polling', async () => {
    const { bm, stop } = manager()
    await bm.open()
    expect(bm.isGeolocationBlocked()).toBe(true)
    expect(internals(bm).sessionCheckTimer).toBeUndefined()
    const verify = bm.verifySessionByUser()
    await untilPending()
    release(true)
    expect(await verify).toBe('connected')
    expect(bm.isGeolocationBlocked()).toBe(false)
    expect(internals(bm).sessionCheckTimer).toBeDefined()
    stop()
  })

  it('login dell\'utente avviato PRIMA del blocco → al termine il blocco resta', async () => {
    chrome.hasOpenPage.mockReturnValue(false)
    const { bm, statuses } = manager()
    bm.beginUserLogin()
    await bm.open()
    expect(bm.isGeolocationBlocked()).toBe(true)
    await bm.updateSessionAfterLogin()
    expect(bm.isGeolocationBlocked()).toBe(true)
    expect(bm.getStatus()).toMatchObject({ status: 'error', error: BLOCKED_ERROR })
    expect(statuses).not.toContain('connected')
    expect(internals(bm).sessionCheckTimer).toBeUndefined()
  })

  it('controprova: login dell\'utente avviato DOPO il blocco, pagina normale → blocco tolto', async () => {
    chrome.hasOpenPage.mockReturnValue(false)
    const { bm, stop } = manager()
    await bm.open()
    bm.beginUserLogin()
    const done = bm.updateSessionAfterLogin()
    await untilPending()
    release(true)
    await done
    expect(bm.isGeolocationBlocked()).toBe(false)
    expect(bm.getStatus().status).toBe('connected')
    stop()
  })

  it('Verificar con disconnessione durante la verifica → il polling non riparte', async () => {
    const { bm } = manager()
    await bm.open()
    const verify = bm.verifySessionByUser()
    await untilPending()
    const disc = bm.disconnectSession().catch(() => undefined)
    release(true)
    await verify
    await disc
    expect(internals(bm).sessionCheckTimer).toBeUndefined()
  })
})
