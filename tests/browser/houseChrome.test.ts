import { existsSync, readdirSync, readFileSync } from 'fs'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// RC-B05 / issue #78: how the external Chrome of the three browser houses starts, and what OpenBot does when a
// house refuses the page. Puppeteer is a stub: no browser and no network (level 1).
const p = vi.hoisted(() => ({
  launches: [] as Array<Record<string, unknown>>,
  gotos: [] as string[],
  status: 200,
  reply: (_url: string, _script?: unknown): unknown => ({ ok: false, status: 401 }),
  /** The refusal has no content: Chromium shows its own error page (checked with a real Chromium). */
  empty: false,
  /** Status by address, before `status`. */
  statuses: {} as Record<string, number>,
  sent: [] as string[],
  submits: 0,
  form: false,
  closed: false,
  wallet: 0,
  /** What the house does when the credentials are sent. */
  onSubmit: () => {},
  /** The page changes by itself or by the user: same events as a navigation. */
  load: (_url: string, _status: number, _method?: string) => {},
  /** A request made by the scripts of the page. */
  data: (_url: string, _status: number, _method: string) => {},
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
      const respond = (status: number, frame: unknown, navigation = true, address = url, method = 'GET') =>
        onResponse({ status: () => status, frame: () => frame, request: () => ({ isNavigationRequest: () => navigation, method: () => method, url: () => address }) })
      p.load = (target, status, method) => {
        url = p.empty && status !== 200 ? 'chrome-error://chromewebdata/' : target
        respond(status, main, true, target, method)
      }
      p.data = (target, status, method) => respond(status, main, false, target, method)
      const submit = () => { p.submits++; p.onSubmit() }
      const page = {
        url: () => url,
        mainFrame: () => main,
        frames: () => (p.frames ? [main, { url: () => p.frameUrl, evaluate: async (_fn: unknown, _origin: string, path: string) => p.reply(path) }] : [main]),
        isClosed: () => p.closed,
        on: (name: string, fn: typeof onResponse) => { if (name === 'response') onResponse = fn },
        goto: async (target: string) => {
          p.gotos.push(target)
          respond(302, main)
          p.load(target, p.statuses[target] ?? p.status)
          // A subframe and a data request of the page do not decide whether the house refused the page.
          respond(p.status === 200 ? 403 : 200, { url: () => 'https://frame.example/' })
          respond(p.status === 200 ? 403 : 200, main, false)
        },
        evaluate: async (fn: unknown, target?: unknown, method?: unknown) => {
          const script = String(fn)
          if (method !== undefined) p.sent.push(`${method} ${target} from ${url}`)
          if (script.includes('submit.click()')) { submit(); return true }
          if (script.includes('authenticator')) return false // no second factor asked
          if (script.includes('username: user')) return { username: 'u', password: 'p' }
          return p.reply(String(target), fn)
        },
        waitForSelector: async () => { if (!p.form) throw new Error('no form') },
        locator: () => ({ fill: async () => {} }),
        keyboard: { type: async () => {}, press: async () => {} },
        click: async () => submit(),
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
    cookies: { get: async () => [], on: vi.fn(), set: vi.fn(), flushStore: async () => {} }, flushStorageData: vi.fn(), clearAuthCache: async () => {}, clearCache: async () => {},
    setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn()
  }) },
  BrowserView: class {}, BrowserWindow: class {}, shell: {}
}))
vi.mock('@logging/index', () => ({
  logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() },
  maskSensitiveData: (value: unknown) => value
}))
vi.mock('../../src/betfair/BetfairApiExecutor', () => ({ betfairApiExecutor: { canAccessWallet: async () => { p.wallet++; return false } } }))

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
  Object.assign(p, { launches: [], gotos: [], status: 200, reply: () => ({ ok: false, status: 401, text: '' }), frames: true, frameUrl: 'https://ex.96ex.one/x', empty: false, statuses: {}, sent: [], submits: 0, form: false, closed: false, wallet: 0, onSubmit: () => {} })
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
      p.load(name === 'Betfair' ? 'https://www.betfair.com/exchange/plus/' : name === 'Betional' ? 'https://betional.com/' : 'https://96ex.one/pt/game_play2/Exchange', 200) // the user reloads the page in Chrome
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

  it.each(names)('%s: after a refusal the login of the user opens the page again, and a new refusal is recognised again', async (name) => {
    const session = await houses[name]()
    p.status = 403
    await settle(session.loginWithBrowser())
    p.gotos = []
    expect(await settle(session.loginWithBrowser())).toMatchObject({ success: false, error: expect.stringContaining('HTTP 403') })
    expect(p.gotos.length).toBeGreaterThan(0)
    p.gotos = []
    p.status = 200
    expect((await settle(session.loginWithBrowser())).error).not.toContain('recusou')
    expect(p.gotos.length).toBeGreaterThan(0)
  })

  it.each(names.flatMap((name) => [true, false].map((empty) => [name, empty] as const)))('%s: refused page (without content: %s), 10 minutes of session checks ask the house nothing', async (name, empty) => {
    const session = await houses[name]()
    p.empty = empty
    p.frames = false
    p.status = 429
    await settle(session.open())
    const { error } = session.getStatus()
    expect(error).toContain('HTTP 429')
    session.setAutoReloginEnabled(true)
    p.gotos = []
    p.sent = []
    for (let minutes = 0; minutes < 10; minutes++) {
      await settle(session.checkSession())
      await vi.advanceTimersByTimeAsync(60_000)
    }
    expect([p.gotos, p.sent]).toEqual([[], []])
    expect(session.getStatus()).toMatchObject({ status: 'error', error })
  })

  /** Login pages with the form filled by Chrome; the session is never confirmed. */
  const loginPage = async (name: keyof typeof houses) => {
    const session = await houses[name]()
    const dom = await import('../../src/browser/betfairDomAutomation')
    p.form = true
    p.reply = (_target, script) => script === dom.WAIT_SSO_LOGIN_FORM_SCRIPT ? { ok: true }
      : script === dom.READ_LOGIN_CREDS_SCRIPT ? { ok: true, username: 'u', password: 'p' }
        : name === 'Betfair' && typeof script === 'string' ? 'login_form' : { ok: false, status: 401, text: '' }
    return session
  }
  const twentyMinutes = async (session: Session) => {
    session.setAutoReloginEnabled(true)
    const { browserManager } = await import('../../src/browser/BrowserManager')
    for (const target of [session, browserManager]) Object.assign(target, { sessionWasConnected: true })
    for (let minutes = 0; minutes < 20; minutes++) {
      await settle(session.checkSession())
      await vi.advanceTimersByTimeAsync(60_000)
    }
  }
  const home = { Betfair: 'https://identitysso.betfair.bet.br', Betional: 'https://betional.com', '96EX': 'https://96ex.one' }

  it.each(names.flatMap((name) => [
    [name, 'page refused at another address', () => p.load(`${home[name]}/api/login`, 429, 'POST')],
    [name, 'page refused at the login address', () => p.load(`${home[name]}/view/login`, 429, 'POST')],
    [name, 'page refused, then another page by itself', () => { p.load(`${home[name]}/api/login`, 429, 'POST'); p.load(`${home[name]}/view/login`, 200) }],
    [name, 'sent to a refused page', () => p.load(`${home[name]}/blocked`, 429)],
    [name, 'page refused, then the house by itself', () => { p.load(`${home[name]}/api/login`, 429, 'POST'); p.load({ Betfair: 'https://www.betfair.bet.br/exchange/plus/', Betional: 'https://betional.com/', '96EX': 'https://96ex.one/pt/game_play2/Exchange' }[name], 200) }],
    [name, 'answer to a script of the page', () => p.data(`${home[name]}/api/login`, 429, 'POST')]
  ] as const))('%s: credentials refused (%s): the reason is shown and they are sent only once', async (name, _case, onSubmit) => {
    const session = await loginPage(name)
    p.onSubmit = onSubmit
    const result = await settle(session.loginWithBrowser())
    expect(result).toMatchObject({ success: false, error: expect.stringContaining(`${name} recusou o acesso (HTTP 429)`) })
    expect(p.submits).toBe(1)
    await twentyMinutes(session)
    expect(p.submits).toBe(1)
    expect(session.getStatus().error).toBe(result.error)
  })

  it.each(names)('%s: counter-proof, credentials not confirmed without a refusal: the automatic login goes on', async (name) => {
    const session = await loginPage(name)
    // Not refusals of the house: a read, another site, a wrong password.
    p.onSubmit = () => { p.data(`${home[name]}/x`, 429, 'GET'); p.data('https://stats.example/x', 429, 'POST'); p.data(`${home[name]}/api/login`, 401, 'POST') }
    expect((await settle(session.loginWithBrowser())).error).not.toContain('recusou')
    await twentyMinutes(session)
    expect(p.submits).toBeGreaterThan(1)
  })

  it.each(names)('%s: a refusal of an earlier write does not explain a later login', async (name) => {
    const session = await loginPage(name)
    p.onSubmit = () => p.data(`${home[name]}/api/login`, 429, 'POST')
    await settle(session.loginWithBrowser())
    p.onSubmit = () => {}
    expect((await settle(session.loginWithBrowser())).error).not.toContain('recusou')
  })

  it.each(['Betional', '96EX'] as const)('%s: refused after the click that opens the login form', async (name) => {
    const session = await houses[name]()
    p.reply = (_target, script) => { if (String(script).includes('target?.click()')) p.load(`${home[name]}/login`, 403); return { ok: false, status: 401, text: '' } }
    expect(await settle(session.loginWithBrowser())).toMatchObject({ success: false, error: expect.stringContaining('HTTP 403') })
    expect(session.getStatus().error).toContain('HTTP 403')
  })

  it('Betfair: refused while waiting for the login form or for its fields', async () => {
    const dom = await import('../../src/browser/betfairDomAutomation')
    const session = await houses.Betfair()
    p.reply = (_target, script) => { if (script === dom.WAIT_SSO_LOGIN_FORM_SCRIPT) p.load(`${home.Betfair}/view/login`, 403); return {} }
    expect((await settle(session.loginWithBrowser())).error).toContain('HTTP 403')
    p.reply = (_target, script) => { if (script === dom.WAIT_SSO_LOGIN_FORM_SCRIPT) { setTimeout(() => p.load(`${home.Betfair}/view/login`, 403), 100); return { ok: true } } return {} }
    expect((await settle(session.loginWithBrowser())).error).toContain('HTTP 403')
  })

  it('96EX: home served and exchange refused during the login: stopped with the reason', async () => {
    const session = await loginPage('96EX')
    p.statuses = { 'https://96ex.one/pt/game_play2/Exchange': 403 }
    const result = await settle(session.loginWithBrowser())
    expect(result.error).toContain('96EX recusou o acesso (HTTP 403)')
    expect(session.getStatus()).toMatchObject({ status: 'error', error: result.error })
    expect(p.submits).toBe(0)
  })

  it('96EX: exchange refused after the session was confirmed', async () => {
    for (const viaProbe of [false, true]) {
      const session = await loginPage('96EX')
      p.onSubmit = () => {
        p.statuses = { 'https://96ex.one/pt/game_play2/Exchange': 403 }
        p.reply = (path) => ({ status: path.includes(viaProbe ? 'myBets' : 'login/status') ? 200 : 401, text: 'true' })
      }
      expect((await settle(session.loginWithBrowser())).error).toContain('HTTP 403')
      expect(session.getStatus().status).toBe('error')
      p.statuses = {}
    }
  })

  it.each(names)('%s: credentials are never typed in a refused page, even when it shows a form', async (name) => {
    const session = await loginPage(name)
    p.status = 403
    expect((await settle(session.loginWithBrowser())).error).toContain('HTTP 403')
    expect(p.submits).toBe(0)
  })

  it('96EX: home refused: the exchange is not opened', async () => {
    const session = await houses['96EX']()
    p.status = 403
    await settle(session.open())
    expect(p.gotos).toEqual(['https://96ex.one/pt/'])
  })

  it.each(['Betional', '96EX'] as const)('%s: a refused login stops at once, without waiting for the confirmation', async (name) => {
    const session = await loginPage(name)
    let refusedAt = 0
    p.onSubmit = () => { refusedAt = Date.now(); p.load(`${home[name]}/api/login`, 429, 'POST') }
    await settle(session.loginWithBrowser())
    expect(Date.now() - refusedAt).toBeLessThan(3000)
  })

  it.each(['Betional', '96EX'] as const)('%s: refused when a session check opens the page again: the status is the refusal, not an expired session', async (name) => {
    const session = await houses[name]()
    await settle(session.open())
    Object.assign(session, { sessionWasConnected: true })
    p.load('https://other.example/', 200)
    p.frames = false
    p.status = 403
    p.gotos = []
    expect(await settle(session.checkSession())).toBe('error')
    expect(p.gotos).toHaveLength(1)
    expect(session.getStatus().error).toContain('HTTP 403')
  })

  it('96EX: nothing is sent from a refused page, even with the exchange frame, nor opened again from another page', async () => {
    const session = await houses['96EX']() as Session & { requestJson(path: string): Promise<{ notSent?: boolean; error?: string }> }
    p.status = 403
    await settle(session.open())
    p.gotos = []
    expect(await settle(session.requestJson('/x'))).toMatchObject({ notSent: true, error: expect.stringContaining('HTTP 403') })
    p.load('https://other.example/', 200)
    p.frames = false
    expect(await settle(session.requestJson('/x'))).toMatchObject({ notSent: true, error: expect.stringContaining('HTTP 403') })
    expect(p.gotos).toEqual([])
  })

  it('Betfair: Chrome closed after a refusal: the session checks ask the house nothing', async () => {
    const session = await houses.Betfair()
    p.status = 403
    await settle(session.open())
    p.closed = true
    p.wallet = 0
    expect(await settle(session.checkSession())).toBe('error')
    expect(p.wallet).toBe(0)
  })

  it('Betional: an order never leaves from a refused page and is certainly not sent', async () => {
    const { realGate } = await import('../../src/execution/realGate')
    vi.spyOn(realGate, 'blockMutation').mockReturnValue(null)
    const session = await houses.Betional() as Session & { fetchJson(url: string, options?: object): Promise<{ notSent?: boolean; error?: string }> }
    await settle(session.open())
    const post = () => settle(session.fetchJson('/api/orders', { method: 'POST', body: {} }))
    await post()
    expect(p.sent.filter((line) => line.startsWith('POST'))).toHaveLength(1) // counter-proof
    p.sent = []
    // Refused by the navigation before the order, with and without content, and then while already refused.
    for (const empty of [false, true]) {
      await settle(session.open())
      p.empty = empty
      p.status = 403
      p.load('https://other.example/', 200)
      expect(await post()).toMatchObject({ notSent: true, error: expect.stringContaining('HTTP 403') })
      p.gotos = []
      expect(await post()).toMatchObject({ notSent: true, error: expect.stringContaining('HTTP 403') })
      p.load('https://other.example/', 200)
      expect(await post()).toMatchObject({ notSent: true, error: expect.stringContaining('HTTP 403') })
      expect(p.gotos).toEqual([])
      p.status = 200
    }
    expect(p.sent.filter((line) => line.startsWith('POST'))).toEqual([])
  })

  it.each(names)('%s: refused event page: the reason becomes the status', async (name) => {
    const session = await houses[name]() as Session & { openEvent(url: string): Promise<unknown> }
    const { browserManager } = await import('../../src/browser/BrowserManager')
    p.status = 403
    const opened = name === 'Betfair' ? browserManager.openEvent('https://www.betfair.com/exchange/plus/')
      : session.openEvent(name === 'Betional' ? 'https://betional.com/sport/football/event/1' : '1')
    await expect(settle(opened)).rejects.toThrow('HTTP 403')
    expect(session.getStatus()).toMatchObject({ status: 'error', error: expect.stringContaining('HTTP 403') })
  })

  it('Betfair: refused while changing site or starting the diagnostic recording', async () => {
    const { browserManager } = await import('../../src/browser/BrowserManager')
    p.status = 403
    await expect(settle(browserManager.pageToRecord())).rejects.toThrow('HTTP 403')
    expect(browserManager.isAccessDenied()).toBe(true)
    p.status = 200
    await settle(browserManager.open())
    p.status = 403
    await expect(settle(browserManager.reopenExchangeIfVisible())).rejects.toThrow('HTTP 403')
    expect(browserManager.isAccessDenied()).toBe(true)
  })

  it.each(['Betional', '96EX'] as const)('%s: a refused or closed page is not recorded (RC-G03)', async (name) => {
    const session = await houses[name]() as Session & { networkPage(): unknown }
    await settle(session.open())
    expect(session.networkPage()).toBeTruthy()
    p.status = 403
    await settle(session.open())
    expect(() => session.networkPage()).toThrow('HTTP 403')
    p.status = 200
    await settle(session.open())
    p.closed = true
    expect(() => session.networkPage()).toThrow(`Abra a ${name}`)
    p.closed = false
  })

  it.each(names)('%s: disconnecting removes the refusal and its message', async (name) => {
    const { browserManager } = await import('../../src/browser/BrowserManager')
    const session = (name === 'Betfair' ? browserManager : await houses[name]()) as Session & { disconnectSession(): Promise<void>; isAccessDenied(): boolean }
    p.status = 403
    await settle(session.open())
    expect(session.isAccessDenied()).toBe(true)
    await settle(session.disconnectSession())
    expect(session.isAccessDenied()).toBe(false)
    await settle(session.checkSession())
    expect(session.getStatus().status).toBe('disconnected')
    expect(session.getStatus().error).toBeUndefined()
  })

  it.each(['Betional', '96EX'] as const)('%s: after a refusal, preparing the session does not open the house', async (name) => {
    const session = await houses[name]() as Session & { ensureSession(): Promise<{ error?: string }> }
    p.status = 403
    p.empty = true
    await settle(session.open())
    p.gotos = []
    expect((await settle(session.ensureSession())).error).toContain('HTTP 403')
    expect(p.gotos).toEqual([])
  })

  it('a navigation that fails after an earlier refusal is not reported as a refusal', async () => {
    const { openHousePage } = await import('../../src/browser/chromeLaunch')
    const session = await houses.Betional()
    p.status = 403
    await settle(session.open())
    const page = (session as unknown as { page: { goto: unknown } }).page
    page.goto = async () => { throw new Error('net::ERR_FAILED') }
    await expect(settle(openHousePage(page as never, 'https://betional.com/', 'Betional', 0))).rejects.toThrow('net::ERR_FAILED')
    page.goto = async () => { p.load('https://betional.com/', 403); throw new Error('net::ERR_FAILED') }
    await expect(settle(openHousePage(page as never, 'https://betional.com/', 'Betional', 0))).rejects.toThrow('HTTP 403')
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
