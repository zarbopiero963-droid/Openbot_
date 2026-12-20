import { readFileSync, readdirSync, statSync } from 'fs'
import { join, resolve } from 'path'
import { describe, expect, it, vi } from 'vitest'

const warning = vi.fn()
vi.mock('@logging/index', () => ({
  logger: { warning, info: vi.fn(), debug: vi.fn(), error: vi.fn() }
}))

const geo = await import('../../src/browser/betfairGeolocation')

const SRC = resolve(__dirname, '../../src')

/** Legge un sorgente normalizzando CRLF (checkout Windows). */
function readSource(path: string): string {
  return readFileSync(path, 'utf8').replace(/\r\n/g, '\n')
}

function sourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) out.push(...sourceFiles(full))
    else if (/\.(ts|tsx|js|mjs|cjs)$/.test(name)) out.push(full)
  }
  return out
}

function occurrences(pattern: RegExp): string[] {
  return sourceFiles(SRC).filter((f) => pattern.test(readSource(f)))
}

type RequestHandler = (
  webContents: { getURL: () => string } | null,
  permission: string,
  callback: (granted: boolean) => void,
  details: { requestingUrl?: string }
) => void
type CheckHandler = (webContents: unknown, permission: string, requestingOrigin: string) => boolean

function mockSession() {
  const handlers: { request?: RequestHandler; check?: CheckHandler } = {}
  const session = {
    setPermissionRequestHandler: (h: RequestHandler) => {
      handlers.request = h
    },
    setPermissionCheckHandler: (h: CheckHandler) => {
      handlers.check = h
    }
  }
  geo.setupBetfairSessionPermissions(session as never)
  const request = (permission: string, requestingUrl: string, frameUrl = requestingUrl): boolean => {
    let granted: boolean | undefined
    handlers.request!({ getURL: () => frameUrl }, permission, (g) => (granted = g), { requestingUrl })
    return granted as boolean
  }
  return { request, check: (p: string, o: string) => handlers.check!(null, p, o) }
}

describe('RC-B01 — nessuna geolocalizzazione artificiale (D-GEO-1)', () => {
  it('T-B01-01: nessun setGeolocationOverride nei sorgenti src/', () => {
    expect(occurrences(/setGeolocationOverride/)).toEqual([])
    expect(Object.keys(geo)).not.toContain('applyGeolocationOverride')
  })

  it('T-B01-02: geolocation da origin non in allowlist → negata', () => {
    const { request, check } = mockSession()
    expect(request('geolocation', 'https://example.com/')).toBe(false)
    expect(check('geolocation', 'https://example.com')).toBe(false)
  })

  it('T-B01-03: origin che contiene "betfair" ma non è in allowlist → negata (match esatto hostname)', () => {
    expect(geo.isAllowlistedBetfairOrigin('https://evilbetfair.example/')).toBe(false)
    expect(geo.isAllowlistedBetfairOrigin('https://www.betfair.com.evil.example/')).toBe(false)
    expect(geo.isAllowlistedBetfairOrigin('https://betfair.evil.example/')).toBe(false)
    expect(geo.isAllowlistedBetfairOrigin('http://www.betfair.com/')).toBe(false)
    const { request } = mockSession()
    expect(request('geolocation', 'https://evilbetfair.example/')).toBe(false)
  })

  it('T-B01-03b: nessuna concessione automatica nemmeno per origin Betfair in allowlist', () => {
    warning.mockClear()
    const { request, check } = mockSession()
    expect(geo.isAllowlistedBetfairOrigin('https://www.betfair.bet.br/exchange/plus/')).toBe(true)
    expect(request('geolocation', 'https://www.betfair.bet.br/exchange/plus/')).toBe(false)
    expect(check('geolocation', 'https://www.betfair.com')).toBe(false)
    expect(request('notifications', 'https://www.betfair.com/')).toBe(false)
    expect(warning).toHaveBeenCalled()
  })

  it('T-B01-03c: il check handler nega senza registrare (nessun log ripetitivo), il request handler registra', () => {
    const { request, check } = mockSession()
    warning.mockClear()
    for (let i = 0; i < 5; i++) expect(check('geolocation', 'https://www.betfair.bet.br')).toBe(false)
    expect(warning).not.toHaveBeenCalled()
    expect(request('geolocation', 'https://www.betfair.bet.br/exchange/plus/')).toBe(false)
    expect(warning).toHaveBeenCalledTimes(1)
  })

  it('T-B01-04: Betfair internazionale e Betfair Italia sono configurazioni distinte', () => {
    const intl = new Set(geo.BETFAIR_INTERNATIONAL_HOSTS)
    const br = new Set(geo.BETFAIR_BRAZIL_HOSTS)
    expect([...intl].some((h) => br.has(h))).toBe(false)
    for (const h of geo.BETFAIR_SUPPORTED_HOSTS) expect(h.endsWith('.it')).toBe(false)
    expect(geo.isAllowlistedBetfairOrigin('https://www.betfair.it/exchange/plus/')).toBe(false)
    expect(geo.isAllowlistedBetfairOrigin('https://identitysso.betfair.it/view/login')).toBe(false)
  })

  it('T-B01-05: BrowserManager non usa debugger/Emulation né importa override', () => {
    const bm = readSource(join(SRC, 'browser/BrowserManager.ts'))
    expect(bm).not.toMatch(/debugger\.(attach|sendCommand)/)
    expect(bm).not.toMatch(/Emulation\./)
    expect(bm).not.toMatch(/applyGeolocationOverride|handleGeolocationRequiredPage/)
  })

  it('T-B01-06: pagina geolocation-required → BLOCKED + log, nessun reload automatico', () => {
    warning.mockClear()
    expect(geo.checkGeolocationGate('https://www.betfair.bet.br/geolocation-required', 'test')).toBe(false)
    expect(warning).toHaveBeenCalledTimes(1)
    expect(geo.checkGeolocationGate('https://www.betfair.bet.br/exchange/plus/', 'test')).toBe(true)
    const chrome = readSource(join(SRC, 'browser/externalChrome.ts'))
    const gate = chrome.slice(chrome.indexOf('private async handleGeolocationGate('))
    const end = gate.indexOf('\n  }\n')
    expect(end).toBeGreaterThan(0)
    const body = gate.slice(0, end)
    expect(body).not.toMatch(/goto|reload|loadURL|for \(|while \(/)
  })

  it('T-B01-08: geolocation richiesta da iframe terzo dentro una pagina Betfair → negata', () => {
    const { request } = mockSession()
    expect(request('geolocation', 'https://ads.third-party.example/frame', 'https://www.betfair.com/exchange/plus/')).toBe(false)
  })

  it('T-B01-10: nessun Emulation.*, overridePermissions, coordinate fisse o timezone/locale forzati in src/', () => {
    expect(occurrences(/Emulation\./)).toEqual([])
    expect(occurrences(/overridePermissions/)).toEqual([])
    expect(occurrences(/-23\.55|-46\.63|SAO_PAULO_GEO/)).toEqual([])
    expect(occurrences(/setTimezoneOverride|setLocaleOverride|TZ\s*=\s*['"]America/)).toEqual([])
  })
})
