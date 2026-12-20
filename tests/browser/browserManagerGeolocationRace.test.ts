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
  for (let i = 0; i < 50 && pending.length === 0; i++) await Promise.resolve()
  expect(pending.length).toBeGreaterThan(0)
}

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

  it('controprova: open() dopo il blocco riparte da connecting (sblocco esplicito con nuovo gate)', async () => {
    const { bm, statuses } = manager()
    await bm.open()
    chrome.openExchange.mockResolvedValueOnce({ url: GEO_URL, geolocationBlocked: true })
    statuses.length = 0
    await bm.open()
    expect(statuses[0]).toBe('connecting')
    expect(bm.getStatus().status).toBe('error')
  })
})
