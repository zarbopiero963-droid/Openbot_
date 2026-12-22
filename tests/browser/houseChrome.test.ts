import { existsSync, readdirSync, readFileSync } from 'fs'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// RC-B05 / issue #78: how the external Chrome of the three browser houses starts, and what OpenBot does when a
// house refuses the page. Puppeteer is a stub: no browser and no network (level 1).
const p = vi.hoisted(() => ({
  launches: [] as Array<Record<string, unknown>>,
  gotos: [] as string[],
  status: 200,
  reply: (_url: string): unknown => ({ ok: false, status: 401 }),
  frames: true,
  frameUrl: 'https://ex.96ex.one/x',
  setUrl: (_url: string) => {}
}))
vi.mock('puppeteer-core', () => ({
  default: {
    launch: async (options: Record<string, unknown>) => {
      p.launches.push(options)
      let url = 'about:blank'
      p.setUrl = (value) => { url = value }
      let onResponse: (response: unknown) => void = () => {}
      const main = { url: () => url }
      const respond = (status: number, frame: unknown, navigation = true) =>
        onResponse({ status: () => status, frame: () => frame, request: () => ({ isNavigationRequest: () => navigation }) })
      const page = {
        url: () => url,
        mainFrame: () => main,
        frames: () => (p.frames ? [main, { url: () => p.frameUrl, evaluate: async (_fn: unknown, _origin: string, path: string) => p.reply(path) }] : [main]),
        isClosed: () => false,
        on: (name: string, fn: typeof onResponse) => { if (name === 'response') onResponse = fn },
        goto: async (target: string) => {
          p.gotos.push(target)
          url = target
          respond(302, main)
          respond(p.status, main)
          // A subframe and a data request of the page do not decide whether the house refused the page.
          respond(p.status === 200 ? 403 : 200, { url: () => 'https://frame.example/' })
          respond(p.status === 200 ? 403 : 200, main, false)
        },
        evaluate: async (_fn: unknown, target?: unknown) => p.reply(String(target)),
        waitForSelector: async () => { throw new Error('no form') },
        bringToFront: async () => {},
        setUserAgent: async () => {},
        createCDPSession: async () => ({ send: async () => ({ cookies: [] }) }),
        cookies: async () => []
      }
      return { pages: async () => [page], newPage: async () => page, close: async () => {} }
    }
  }
}))
vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/openbot-test-userdata', isPackaged: true },
  session: { fromPartition: () => ({
    cookies: { get: async () => [], on: vi.fn(), set: vi.fn(), flushStore: async () => {} }, flushStorageData: vi.fn(),
    setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn()
  }) },
  BrowserView: class {}, BrowserWindow: class {}, shell: {}
}))
vi.mock('@logging/index', () => ({
  logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() },
  maskSensitiveData: (value: unknown) => value
}))
vi.mock('../../src/betfair/BetfairApiExecutor', () => ({ betfairApiExecutor: { canAccessWallet: async () => false } }))

type Session = {
  open(): Promise<{ status: string; error?: string }>
  loginWithBrowser(): Promise<{ success: boolean; error?: string }>
  checkSession(): Promise<string>
  setAutoReloginEnabled(enabled: boolean): void
  getStatus(): { status: string; error?: string }
}
const houses = {
  Betfair: async (): Promise<Session> => {
    const { browserManager } = await import('../../src/browser/BrowserManager')
    const { betfairBrowser } = await import('../../src/browser/BetfairBrowser')
    return { open: () => browserManager.open(), loginWithBrowser: () => betfairBrowser.loginWithBrowser(), checkSession: () => browserManager.checkSession(),
      setAutoReloginEnabled: (enabled) => browserManager.setAutoReloginEnabled(enabled), getStatus: () => browserManager.getStatus() }
  },
  Betional: async (): Promise<Session> => new (await import('../../src/betional/BetionalSession')).BetionalSession(),
  '96EX': async (): Promise<Session> => new (await import('../../src/ex96/Ex96Session')).Ex96Session()
}
const names = Object.keys(houses) as Array<keyof typeof houses>

async function settle<T>(promise: Promise<T>): Promise<T> {
  let done = false
  const finished = promise.finally(() => { done = true })
  finished.catch(() => {})
  while (!done) await vi.advanceTimersByTimeAsync(500)
  return finished
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.resetModules()
  vi.stubEnv('CHROME_PATH', process.execPath) // any existing file: the launch is a stub
  Object.assign(p, { launches: [], gotos: [], status: 200, reply: () => ({ ok: false, status: 401, text: '' }), frames: true, frameUrl: 'https://ex.96ex.one/x' })
})
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('FU-B01-D (#78) — Chrome does not hide the automation', () => {
  it.each(names)('%s: no hiding option, the defaults of the browser are kept, own profile', async (name) => {
    const session = await houses[name]()
    await settle(session.open())
    expect(p.launches).toHaveLength(1)
    const { args, ignoreDefaultArgs, userDataDir, headless } = p.launches[0] as { args: string[]; ignoreDefaultArgs?: unknown; userDataDir: string; headless: boolean }
    expect(args.filter((arg) => /AutomationControlled|disable-blink-features|enable-automation|user-agent/i.test(arg))).toEqual([])
    expect(ignoreDefaultArgs).toBeUndefined()
    expect(headless).toBe(false)
    expect(userDataDir).toContain({ Betfair: 'chrome-betfair-profile', Betional: 'chrome-betional-profile', '96EX': 'chrome-ex96-profile' }[name])
  })

  it('no other starting point, and nothing that hides the automation, in the sources', () => {
    const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)])
    const sources = files('src').filter((file) => /\.tsx?$/.test(file) && existsSync(file)).map((file) => [file.replace(/\\/g, '/'), readFileSync(file, 'utf8')] as const)
    expect(sources.filter(([, text]) => /puppeteer\.launch|puppeteer\.connect/.test(text)).map(([file]) => file)).toEqual(['src/browser/chromeLaunch.ts'])
    expect(sources.filter(([, text]) => /AutomationControlled|enable-automation|ignoreDefaultArgs|navigator\.webdriver|evaluateOnNewDocument/.test(text)).map(([file]) => file)).toEqual([])
  })
})

describe('#78 — the house refuses the page', () => {
  it.each(names.flatMap((name) => [403, 429, 451].map((status) => [name, status] as const)))('%s HTTP %i: login stopped, reason shown, no automatic retry', async (name, status) => {
    const session = await houses[name]()
    p.status = status
    session.setAutoReloginEnabled(true)
    const result = await settle(session.loginWithBrowser())
    expect(result).toMatchObject({ success: false, error: expect.stringContaining(`${name} recusou o acesso (HTTP ${status})`) })
    expect(session.getStatus()).toMatchObject({ status: 'error', error: result.error })

    p.gotos = []
    p.frames = false
    Object.assign((session as unknown as { sessionWasConnected?: boolean }), { sessionWasConnected: true })
    for (let minutes = 0; minutes < 6; minutes++) {
      await settle(session.checkSession())
      await vi.advanceTimersByTimeAsync(60_000)
    }
    expect(p.gotos).toEqual([])
    expect(session.getStatus().error).toBe(result.error)
  })

  it.each(names)('%s: refusal while opening the house is shown; the next user action tries again', async (name) => {
    const session = await houses[name]()
    p.status = 403
    expect(await settle(session.open())).toMatchObject({ status: 'error', error: expect.stringContaining('HTTP 403') })
    p.status = 200
    p.gotos = []
    await settle(session.open())
    expect(p.gotos.length).toBeGreaterThan(0)
    expect((await settle(session.loginWithBrowser())).error).not.toContain('recusou')
  })

  it.each(names)('%s: refusals of subframes and data requests are not a refusal of the page', async (name) => {
    const session = await houses[name]()
    expect((await settle(session.open())).error ?? '').not.toContain('recusou')
  })

  it.each(names)('%s: after a refusal the automatic login works again once the user has acted and the session came back', async (name) => {
    const session = await houses[name]()
    const loggedOut = () => (name === 'Betfair' ? 'session_expired' : { ok: false, status: 401, text: '' })
    const autoLogins = async () => {
      p.reply = loggedOut
      if (name === 'Betfair') p.setUrl('https://www.betfair.com/exchange/plus/') // an open login page is not loaded again
      p.gotos = []
      session.setAutoReloginEnabled(true)
      for (let minutes = 0; minutes < 4; minutes++) {
        await settle(session.checkSession())
        await vi.advanceTimersByTimeAsync(60_000)
      }
      return p.gotos.length
    }
    const connect = async () => {
      p.status = 200
      p.reply = () => (name === 'Betional' ? { ok: true, status: 200, data: { authenticated: true } } : name === '96EX' ? { status: 200, text: 'true' } : 'logged_in')
      expect(await settle(session.checkSession())).toBe('connected')
      expect(session.getStatus().error).toBeUndefined()
    }
    await settle(session.open())
    await connect()
    expect(await autoLogins()).toBeGreaterThan(0)

    // Refused while opening: nothing automatic, also after the refusal has ended.
    p.status = 403
    await settle(session.open())
    p.status = 200
    expect(await autoLogins()).toBe(0)
    // The house confirms the session again: automatic logins are allowed again.
    await connect()
    expect(await autoLogins()).toBeGreaterThan(0)

    // Refused, then the user logs in or opens the house: allowed again, even if that attempt does not connect.
    for (const act of [() => session.loginWithBrowser(), () => session.open()] as Array<() => Promise<unknown>>) {
      session.setAutoReloginEnabled(false)
      await vi.advanceTimersByTimeAsync(180_000) // no automatic login in progress
      p.status = 403
      await settle(session.open())
      p.status = 200
      p.reply = loggedOut
      await settle(act())
      expect(await autoLogins()).toBeGreaterThan(0)
    }
  })

  it('Betfair: refused on the event page and on the exchange after the login', async () => {
    const { externalChromeSession } = await import('../../src/browser/externalChrome')
    p.status = 403
    await expect(settle(externalChromeSession.openUrl('https://www.betfair.com/exchange/plus/'))).rejects.toThrow('HTTP 403')
    p.setUrl('https://www.betfair.com/account')
    p.status = 200
    await settle(externalChromeSession.openExchange())
    p.setUrl('https://other.example/')
    p.status = 403
    await expect(settle(externalChromeSession.completePostLogin())).rejects.toThrow('HTTP 403')
  })

  it.each(['Betional', '96EX'] as const)('%s: refusal while preparing the session', async (name) => {
    const session = await houses[name]() as Session & { ensureSession(): Promise<{ status: string; error?: string }> }
    p.status = 403
    expect(await settle(session.ensureSession())).toMatchObject({ status: 'error', error: expect.stringContaining('HTTP 403') })
  })

  it('96EX: refusal found when the exchange page is opened again for a request', async () => {
    const session = await houses['96EX']() as Session & { requestJson(path: string): Promise<{ ok: boolean; notSent?: boolean; error?: string }> }
    await settle(session.open())
    p.status = 403
    p.frames = false
    expect(await settle(session.requestJson('/x'))).toMatchObject({ ok: false, notSent: true, error: expect.stringContaining('HTTP 403') })
  })

  it('Betfair: a refusal while restoring the session at startup is shown', async () => {
    const { browserManager } = await import('../../src/browser/BrowserManager')
    p.status = 403
    await settle(browserManager.preparePersistedSession())
    expect(browserManager.getStatus()).toMatchObject({ status: 'error', error: expect.stringContaining('HTTP 403') })
  })

  it('96EX: a refusal found by a request is certainly not sent and stops the next openings', async () => {
    const session = await houses['96EX']() as Session & { requestJson(path: string): Promise<{ ok: boolean; notSent?: boolean }> }
    p.status = 403
    p.frames = false
    expect(await settle(session.requestJson('/x'))).toMatchObject({ ok: false, notSent: true })
    expect(p.gotos).toHaveLength(1)
    expect(await settle(session.requestJson('/x'))).toMatchObject({ ok: false, notSent: true })
    expect(p.gotos).toHaveLength(1)
  })
})

describe('only pages of the house are used', () => {
  it.each(['https://betional.com.evil.example/', 'http://betional.com/', 'x'])('Betional: event link %s refused before Chrome starts', async (url) => {
    const { BetionalSession } = await import('../../src/betional/BetionalSession')
    await expect(new BetionalSession().openEvent(url)).rejects.toThrow('Link da Betional inválido')
    expect(p.launches).toHaveLength(0)
  })

  it.each(['https://betfair.com.evil.example/', 'http://www.betfair.com/', 'betfair'])('Betfair: event link %s refused before Chrome starts', async (url) => {
    const { externalChromeSession } = await import('../../src/browser/externalChrome')
    await expect(externalChromeSession.openUrl(url)).rejects.toThrow('URL Betfair inválida')
    expect(p.launches).toHaveLength(0)
  })

  it('Betional: a request never runs in a lookalike page', async () => {
    const { BetionalSession } = await import('../../src/betional/BetionalSession')
    const session = new BetionalSession()
    await settle(session.open())
    p.gotos = []
    p.setUrl('https://betional.com.evil.example/')
    await settle(session.fetchJson('/api/auth/session'))
    expect(p.gotos).toEqual(['https://betional.com/'])
  })

  it('96EX: a request never runs in a lookalike page or frame', async () => {
    const session = await houses['96EX']() as Session & { requestJson(path: string): Promise<{ ok: boolean; notSent?: boolean }> }
    await settle(session.open())
    p.gotos = []
    p.setUrl('https://96ex.one.evil.example/game_play2/Exchange')
    await settle(session.requestJson('/x'))
    expect(p.gotos).toEqual(['https://96ex.one/pt/game_play2/Exchange'])
    p.frameUrl = 'https://ex.96ex.one.evil.example/'
    expect(await settle(session.requestJson('/x'))).toMatchObject({ ok: false, notSent: true })
  })
})
