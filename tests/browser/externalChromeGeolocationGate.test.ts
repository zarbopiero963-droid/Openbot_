import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// RC-B01 / revisione M1: flussi Chrome esterno con pagina "geolocation-required".
// Page puppeteer simulata: nessun Chrome reale, nessuna rete.

vi.mock('@logging/index', () => ({
  logger: { warning: vi.fn(), info: vi.fn(), debug: vi.fn(), error: vi.fn() },
  maskSensitiveData: (value: unknown) => value
}))

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/openbot-test-userdata' },
  session: { fromPartition: () => ({ cookies: { get: async () => [] } }) },
  BrowserView: class {},
  BrowserWindow: class {},
  shell: {}
}))

vi.mock('puppeteer-core', () => ({
  default: {
    launch: () => {
      throw new Error('Chrome reale non consentito nei test')
    }
  }
}))

const { ExternalChromeSession } = await import('../../src/browser/externalChrome')

const GEO_URL = 'https://www.betfair.bet.br/exchange/plus/geolocation-required'
const EXCHANGE_URL = 'https://www.betfair.bet.br/exchange/plus/'

function mockPage(urlAfterGoto: string) {
  let current = 'about:blank'
  const page = {
    url: vi.fn(() => current),
    goto: vi.fn(async () => {
      current = urlAfterGoto
      return null
    }),
    reload: vi.fn(async () => null),
    evaluate: vi.fn(async () => null),
    isClosed: vi.fn(() => false),
    bringToFront: vi.fn(async () => undefined),
    setGeolocation: vi.fn(async () => undefined),
    createCDPSession: vi.fn(async () => ({ send: vi.fn(async () => ({ cookies: [] })) }))
  }
  return page
}

function sessionWith(page: ReturnType<typeof mockPage>) {
  const chrome = new ExternalChromeSession()
  ;(chrome as unknown as { page: unknown }).page = page
  return chrome
}

async function settle<T>(promise: Promise<T>): Promise<T> {
  await vi.runAllTimersAsync()
  return promise
}

describe('RC-B01 — gate geolocation-required nei flussi Chrome esterno', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('openExchange propaga BLOCKED, un solo goto e nessun reload/override', async () => {
    const page = mockPage(GEO_URL)
    const chrome = sessionWith(page)
    const result = await settle(chrome.openExchange(EXCHANGE_URL))
    expect(result).toEqual({ url: GEO_URL, geolocationBlocked: true })
    expect(page.goto).toHaveBeenCalledTimes(1)
    expect(page.reload).not.toHaveBeenCalled()
    expect(page.setGeolocation).not.toHaveBeenCalled()
    expect(page.createCDPSession).not.toHaveBeenCalled()
  })

  it('openExchange senza pagina geolocation-required non è BLOCKED', async () => {
    const page = mockPage(EXCHANGE_URL)
    const result = await settle(sessionWith(page).openExchange(EXCHANGE_URL))
    expect(result).toEqual({ url: EXCHANGE_URL, geolocationBlocked: false })
  })

  it('restorePersistedSession segnala geolocationBlocked senza verificare la sessione', async () => {
    const page = mockPage(GEO_URL)
    const chrome = sessionWith(page)
    const confirmed = vi.spyOn(chrome, 'isConfirmedSession')
    const wallet = vi.spyOn(chrome, 'checkWalletFromPage')
    const result = await settle(chrome.restorePersistedSession(EXCHANGE_URL))
    expect(result).toEqual({ ok: false, url: GEO_URL, geolocationBlocked: true })
    expect(page.goto).toHaveBeenCalledTimes(1)
    expect(page.reload).not.toHaveBeenCalled()
    expect(confirmed).not.toHaveBeenCalled()
    expect(wallet).not.toHaveBeenCalled()
  })

  it('isShowingGeolocationRequired legge solo l\'URL, senza navigare né ricaricare', () => {
    const page = mockPage(GEO_URL)
    const chrome = sessionWith(page)
    expect(chrome.isShowingGeolocationRequired()).toBe(false)
    page.url.mockReturnValue(GEO_URL)
    expect(chrome.isShowingGeolocationRequired()).toBe(true)
    page.url.mockReturnValue(EXCHANGE_URL)
    expect(chrome.isShowingGeolocationRequired()).toBe(false)
    expect(page.goto).not.toHaveBeenCalled()
    expect(page.reload).not.toHaveBeenCalled()
  })

  it('completePostLogin si ferma con messaggio utente, senza goto dopo il gate', async () => {
    const page = mockPage(GEO_URL)
    page.url.mockReturnValue(GEO_URL)
    const chrome = sessionWith(page)
    const result = await settle(chrome.completePostLogin(EXCHANGE_URL))
    expect(result.ok).toBe(false)
    expect(result.error).toMatch(/localização/)
    expect(page.goto).not.toHaveBeenCalled()
    expect(page.reload).not.toHaveBeenCalled()
  })
})
