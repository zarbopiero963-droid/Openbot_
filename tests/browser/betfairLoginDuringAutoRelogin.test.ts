import { beforeEach, describe, expect, it, vi } from 'vitest'

// RC-B05, FU-B01-A and FU-B01-B. The external Chrome and the login steps are fakes (level 1).
const geo = 'MSG-BLOCKED-GEO'
const chrome = {
  isAvailable: () => true, isShowingRefusal: () => false, hasOpenPage: () => true, isShowingLoginOrExpired: async () => true,
  isShowingGeolocationRequired: vi.fn(() => false), dismissExpiredSessionDialog: vi.fn(async () => false),
  hasExpiredSessionDialog: async () => false, isConfirmedSession: async () => true, close: async () => {},
  openExchange: async () => ({ url: 'x', geolocationBlocked: true }), syncCookiesToElectronPartition: async () => 0
}
vi.mock('@logging/index', () => ({ logger: { warning: vi.fn(), info: vi.fn(), debug: vi.fn(), error: vi.fn() }, maskSensitiveData: (v: unknown) => v }))
vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/openbot-test-userdata' },
  session: { fromPartition: () => ({ cookies: { get: async () => [], on: vi.fn(), flushStore: async () => {} }, flushStorageData: vi.fn(), setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn() }) },
  BrowserView: class {}, BrowserWindow: class {}, shell: {}
}))
vi.mock('../../src/browser/externalChrome', () => ({ externalChromeSession: chrome, GEOLOCATION_BLOCKED_USER_ERROR: geo, isBetfairLoginErrorUrl: () => null }))
type Result = { success: boolean; error?: string; accessDenied?: boolean }
const login = vi.fn<() => Promise<Result>>()
vi.mock('../../src/browser/BetfairLoginService', () => ({ betfairLoginService: { loginWithBrowser: () => login() } }))
vi.mock('../../src/betfair/BetfairApiExecutor', () => ({ betfairApiExecutor: { canAccessWallet: async () => true } }))

const { browserManager } = await import('../../src/browser/BrowserManager')
const { betfairBrowser } = await import('../../src/browser/BetfairBrowser')
const internals = browserManager as unknown as { maybeAutoRelogin(status: string): Promise<void>; lastAutoReloginAt: number; markGeolocationBlocked(): void }

let finish: (result: Result) => void
/** Starts the automatic login and leaves it waiting inside the login service. */
async function automaticLogin() {
  login.mockImplementationOnce(() => new Promise<Result>((resolve) => { finish = resolve }))
  internals.lastAutoReloginAt = 0
  browserManager.setAutoReloginEnabled(true)
  const run = internals.maybeAutoRelogin('expired')
  await vi.waitFor(() => expect(login).toHaveBeenCalledTimes(1))
  return run
}

beforeEach(async () => {
  login.mockReset().mockResolvedValue({ success: true })
  await browserManager.disconnectSession()
})

describe('T-B05-FU-01 (FU-B01-A) — user login while an automatic one is running', () => {
  it('fails: the user gets a clear message, no second login starts, and the next click works', async () => {
    void automaticLogin()
    await vi.waitFor(() => expect(login).toHaveBeenCalledTimes(1))
    const user = betfairBrowser.loginWithBrowser()
    finish({ success: false, error: 'senha recusada' })
    const result = await user
    expect(result.success).toBe(false)
    expect(result.error).toBe('Um login automático já estava em andamento e não foi concluído: senha recusada. Clique em Fazer login para tentar de novo.')
    expect(login).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(browserManager.getAutoRelogin()).toBeNull())
    expect(await betfairBrowser.loginWithBrowser()).toEqual({ success: true })
    expect(login).toHaveBeenCalledTimes(2)
  })

  it('succeeds: the user gets the same success', async () => {
    void automaticLogin()
    await vi.waitFor(() => expect(login).toHaveBeenCalledTimes(1))
    const user = betfairBrowser.loginWithBrowser()
    finish({ success: true })
    expect(await user).toEqual({ success: true })
    expect(login).toHaveBeenCalledTimes(1)
  })

  it('a geolocation block during the automatic login stays, and the user is told', async () => {
    void automaticLogin()
    await vi.waitFor(() => expect(login).toHaveBeenCalledTimes(1))
    internals.markGeolocationBlocked()
    const user = betfairBrowser.loginWithBrowser()
    finish({ success: true })
    expect(await user).toEqual({ success: false, error: geo })
    expect(browserManager.isGeolocationBlocked()).toBe(true)
  })

  it('disconnected meanwhile: its end does not release a second automatic login', async () => {
    void automaticLogin()
    await vi.waitFor(() => expect(login).toHaveBeenCalledTimes(1))
    const first = browserManager.getAutoRelogin()!
    const finishFirst = finish
    await browserManager.disconnectSession()
    login.mockImplementationOnce(() => new Promise<Result>((resolve) => { finish = resolve }))
    internals.lastAutoReloginAt = 0
    browserManager.setAutoReloginEnabled(true)
    void internals.maybeAutoRelogin('expired')
    await vi.waitFor(() => expect(login).toHaveBeenCalledTimes(2))
    const second = browserManager.getAutoRelogin()
    finishFirst({ success: false })
    await first
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(browserManager.getAutoRelogin()).toBe(second)
    internals.lastAutoReloginAt = 0
    await internals.maybeAutoRelogin('expired')
    expect(login).toHaveBeenCalledTimes(2)
    finish({ success: true })
    await vi.waitFor(() => expect(browserManager.getAutoRelogin()).toBeNull())
  })

  it('cancelled before the login: clear message, no login', async () => {
    let dismissed!: (value: boolean) => void
    chrome.dismissExpiredSessionDialog.mockImplementationOnce(() => new Promise((resolve) => { dismissed = resolve }))
    internals.lastAutoReloginAt = 0
    browserManager.setAutoReloginEnabled(true)
    void internals.maybeAutoRelogin('expired')
    await vi.waitFor(() => expect(browserManager.getAutoRelogin()).not.toBeNull())
    const user = betfairBrowser.loginWithBrowser()
    await browserManager.disconnectSession()
    dismissed(true)
    expect((await user).error).toContain('cancelado')
    expect(login).not.toHaveBeenCalled()
  })
})

describe('T-B05-FU-02 (FU-B01-B) — the epoch of a user login ends with it', () => {
  it.each([
    ['failed', async () => ({ success: false, error: 'x' })],
    ['thrown', async () => { throw new Error('x') }]
  ])('user login %s, then a login not started by the user: the block stays', async (_name, outcome) => {
    internals.markGeolocationBlocked()
    login.mockImplementationOnce(outcome as () => Promise<Result>)
    await betfairBrowser.loginWithBrowser().catch(() => {})
    await browserManager.updateSessionAfterLogin()
    expect(browserManager.isGeolocationBlocked()).toBe(true)
    expect(browserManager.getStatus().status).toBe('error')
  })

  it('counter-proof: a successful user login after the block removes it', async () => {
    internals.markGeolocationBlocked()
    login.mockImplementationOnce(async () => { await browserManager.updateSessionAfterLogin(); return { success: true } })
    expect(await betfairBrowser.loginWithBrowser()).toEqual({ success: true })
    expect(browserManager.isGeolocationBlocked()).toBe(false)
  })
})

describe('#78 — access refused by the house', () => {
  it('no automatic login until the user acts; a session confirmed again clears the message', async () => {
    login.mockResolvedValueOnce({ success: false, error: 'recusou', accessDenied: true })
    await betfairBrowser.loginWithBrowser()
    expect(browserManager.getStatus()).toMatchObject({ status: 'error', error: 'recusou' })
    browserManager.setAutoReloginEnabled(true)
    internals.lastAutoReloginAt = 0
    await internals.maybeAutoRelogin('expired')
    expect(login).toHaveBeenCalledTimes(1)
    expect(await browserManager.checkSession()).toBe('connected')
    expect(browserManager.getStatus().error).toBeUndefined()
    await internals.maybeAutoRelogin('expired')
    expect(login).toHaveBeenCalledTimes(2)
  })
})
