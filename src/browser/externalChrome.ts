import { existsSync } from 'fs'
import { delimiter, join } from 'path'
import { app, session as electronSession } from 'electron'
import puppeteer, { type Browser, type CDPSession, type Page } from 'puppeteer-core'
import { logger } from '@logging/index'
import {
  BETFAIR_BR_EXCHANGE_URL,
  BETFAIR_DESKTOP_USER_AGENT,
  isBetfairSiteUrl,
  isBetfairSsoLoginPage,
  resolveBetfairExchangeUrl,
  resolveBetfairLoginUrl
} from '../betfair/betfairSite'
import { isBetfairExchangeUrl } from './sessionDetection'
import { BETFAIR_PARTITION } from './BrowserManager'
import { ACCEPT_COOKIES_SCRIPT, READ_LOGIN_CREDS_SCRIPT, WAIT_SSO_LOGIN_FORM_SCRIPT } from './betfairDomAutomation'
import { DISMISS_EXPIRED_SESSION_SCRIPT, PAGE_SESSION_CHECK_SCRIPT } from './pageSessionCheck'
import { buildWalletServiceUrl } from '../betfair/betfairApiEndpoints'

export function isBetfairLoginErrorUrl(url: string): string | null {
  const lower = url.toLowerCase()
  if (!lower.includes('errorcode=') && !lower.includes('error=')) return null
  if (lower.includes('input_validation_error')) {
    return 'Campos inválidos — preencha e-mail e senha no Chrome e clique em Fazer login no bot'
  }
  if (lower.includes('invalid_credentials') || lower.includes('wrong_password')) {
    return 'E-mail ou senha incorretos'
  }
  return 'Erro no login Betfair — verifique e-mail e senha no Chrome'
}

function cookieSameSiteForElectron(
  sameSite?: string
): 'strict' | 'lax' | 'no_restriction' | undefined {
  if (sameSite === 'Strict') return 'strict'
  if (sameSite === 'Lax') return 'lax'
  if (sameSite === 'None') return 'no_restriction'
  return undefined
}

function cookieSameSiteForCdp(
  sameSite?: string
): 'Strict' | 'Lax' | 'None' | undefined {
  const lower = (sameSite ?? '').toLowerCase()
  if (lower === 'strict') return 'Strict'
  if (lower === 'none' || lower === 'no_restriction') return 'None'
  if (lower === 'lax') return 'Lax'
  return 'Lax'
}

const SESSION_COOKIE_TTL_SEC = 60 * 60 * 24 * 30

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Finds a real Chrome/Chromium executable on Windows, macOS or Linux.
 * Explicit environment overrides take precedence, followed by platform defaults
 * and executable names found on PATH. This keeps the Windows behavior while
 * allowing Debian/Ubuntu servers to use their system Chromium package.
 */
export function findChromeExecutable(): string | null {
  const candidates: string[] = [
    process.env.CHROME_PATH,
    process.env.CHROMIUM_PATH,
    process.env.PUPPETEER_EXECUTABLE_PATH
  ].filter((value): value is string => Boolean(value && value.trim()))

  if (process.platform === 'win32') {
    candidates.push(...[
      process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Chromium', 'Application', 'chrome.exe')
    ].filter((value): value is string => Boolean(value)))
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium'
    )
  } else {
    candidates.push(
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/snap/bin/chromium'
    )
  }

  const pathNames = process.platform === 'win32'
    ? ['chrome.exe', 'chromium.exe']
    : process.platform === 'darwin'
      ? ['Google Chrome', 'Chromium', 'google-chrome', 'chromium']
      : ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']

  for (const directory of (process.env.PATH ?? '').split(delimiter).filter(Boolean)) {
    for (const name of pathNames) candidates.push(join(directory, name))
  }

  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) return candidate
  }
  return null
}

export function getChromeProfileDir(): string {
  return join(app.getPath('userData'), 'chrome-betfair-profile')
}

const USERNAME_SEL = 'input[name="username"], #username'
const PASSWORD_SEL = 'input[name="password"], #password'
const SUBMIT_SELECTORS = [
  'input[type="submit"]',
  'button[type="submit"]',
  '.btn-login',
  '#loginButton',
  'button.login'
]

export class ExternalChromeSession {
  private browser: Browser | null = null
  private page: Page | null = null
  private networkCdp: CDPSession | null = null
  private readonly profileDir = getChromeProfileDir()
  private readonly executablePath = findChromeExecutable()

  isAvailable(): boolean {
    return this.executablePath !== null
  }

  private async ensurePage(): Promise<Page> {
    if (this.page && !this.page.isClosed()) {
      return this.page
    }

    if (!this.executablePath) {
      throw new Error('Google Chrome/Chromium não encontrado — instale o navegador ou configure CHROME_PATH')
    }

    logger.info(`Abrindo Google Chrome (perfil local: ${this.profileDir})`, 'ExternalChrome')

    this.browser = await puppeteer.launch({
      executablePath: this.executablePath,
      headless: false,
      userDataDir: this.profileDir,
      defaultViewport: { width: 1366, height: 768 },
      args: [
        '--disable-blink-features=AutomationControlled',
        '--disable-notifications',
        '--disable-popup-blocking',
        '--no-first-run',
        '--no-default-browser-check',
        '--window-size=1366,768',
        '--disable-session-crashed-bubble',
        '--hide-crash-restore-bubble',
        '--log-level=3',
        ...(process.platform === 'linux' ? ['--disable-dev-shm-usage'] : [])
      ],
      ignoreDefaultArgs: ['--enable-automation']
    })

    const pages = await this.browser.pages()
    this.page = pages[0] ?? (await this.browser.newPage())
    await this.page.setUserAgent(BETFAIR_DESKTOP_USER_AGENT)
    await this.grantBetfairPermissions()
    await this.applyGeolocation()

    return this.page
  }

  private async grantBetfairPermissions(): Promise<void> {
    if (!this.browser) return
    const origins = [
      'https://www.betfair.bet.br',
      'https://www.betfair.com',
      'https://identitysso.betfair.bet.br',
      'https://identitysso.betfair.com'
    ]
    const context = this.browser.defaultBrowserContext()
    for (const origin of origins) {
      try {
        await context.overridePermissions(origin, ['geolocation', 'notifications'])
      } catch {
        // origem pode não estar registrada ainda
      }
    }
  }

  private async applyGeolocation(): Promise<void> {
    if (!this.page || this.page.isClosed()) return
    try {
      const client = await this.page.createCDPSession()
      await client.send('Emulation.setGeolocationOverride', {
        latitude: -23.5505,
        longitude: -46.6333,
        accuracy: 100
      })
    } catch {
      // geolocalização opcional
    }
  }

  async openLoginPage(siteUrl?: string, force = false): Promise<string> {
    const page = await this.ensurePage()
    const loginUrl = resolveBetfairLoginUrl(siteUrl)
    const current = page.url()

    if (isBetfairLoginErrorUrl(current)) {
      force = true
    }

    if (!force && isBetfairSsoLoginPage(current) && !isBetfairLoginErrorUrl(current)) {
      return current
    }

    logger.info(`Chrome: navegando para ${loginUrl}`, 'ExternalChrome')
    await page.goto(loginUrl, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await delay(3000)
    await this.acceptCookies(page)
    return page.url()
  }

  async ensureLoginPageReady(siteUrl?: string): Promise<{
    ok: boolean
    keptCurrentPage: boolean
    alreadyLoggedIn?: boolean
  }> {
    const page = await this.ensurePage()
    const dismissedExpired = await this.dismissExpiredSessionDialog()
    if (dismissedExpired) {
      logger.info('Chrome: modal de sessão expirada fechado — segue para login', 'ExternalChrome')
      await delay(800)
    }
    const current = page.url()

    if (isBetfairExchangeUrl(current) && !isBetfairSsoLoginPage(current)) {
      if (await this.isConfirmedSession()) {
        logger.info('Chrome: sessão já ativa na Exchange — não abre login', 'ExternalChrome')
        return { ok: true, keptCurrentPage: true, alreadyLoggedIn: true }
      }
    }

    if (isBetfairSsoLoginPage(current) && !isBetfairLoginErrorUrl(current)) {
      logger.info('Chrome: login já aberto — não recarrega a página', 'ExternalChrome')
      return { ok: true, keptCurrentPage: true }
    }

    await this.openLoginPage(siteUrl, Boolean(isBetfairLoginErrorUrl(current)))
    return { ok: true, keptCurrentPage: false }
  }

  private async acceptCookies(page: Page): Promise<void> {
    try {
      await page.evaluate(ACCEPT_COOKIES_SCRIPT)
      await delay(1500)
    } catch {
      // banner pode não existir
    }
  }

  async waitLoginForm(page?: Page): Promise<boolean> {
    const target = page ?? (await this.ensurePage())
    try {
      const result = await target.evaluate(WAIT_SSO_LOGIN_FORM_SCRIPT)
      return Boolean((result as { ok?: boolean })?.ok)
    } catch {
      return false
    }
  }

  /**
   * Login como bot_betfair: lê credenciais dos campos, digita com teclado (TypeSlowly) e clica submit.
   */
  async submitLoginSeleniumStyle(): Promise<{ ok: boolean; error?: string }> {
    const page = await this.ensurePage()

    try {
      await page.waitForSelector(USERNAME_SEL, { timeout: 30000 })
      await page.waitForSelector(PASSWORD_SEL, { timeout: 30000 })

      const creds = (await page.evaluate(READ_LOGIN_CREDS_SCRIPT)) as {
        ok?: boolean
        username?: string
        password?: string
        error?: string
      }

      if (!creds?.ok || !creds.username || !creds.password) {
        return { ok: false, error: creds?.error ?? 'CREDENTIALS_NOT_AUTOFILLED' }
      }

      logger.info('Chrome: digitando credenciais (TypeSlowly)', 'ExternalChrome')

      await page.click(USERNAME_SEL)
      await page.keyboard.press('Control+A')
      await page.keyboard.type(creds.username, { delay: 30 })
      await delay(500)

      await page.click(PASSWORD_SEL)
      await page.keyboard.press('Control+A')
      await page.keyboard.type(creds.password, { delay: 30 })
      await delay(500)

      let clicked = false
      for (const selector of SUBMIT_SELECTORS) {
        try {
          await page.waitForSelector(selector, { timeout: 2000 })
          await page.click(selector)
          clicked = true
          logger.info(`Chrome: submit via ${selector}`, 'ExternalChrome')
          break
        } catch {
          // tenta próximo seletor
        }
      }

      if (!clicked) {
        await page.click(PASSWORD_SEL)
        await page.keyboard.press('Enter')
        logger.info('Chrome: submit via Enter na senha', 'ExternalChrome')
      }

      return { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  }

  async waitLeaveLogin(timeoutMs = 60000): Promise<boolean> {
    const page = await this.ensurePage()
    const deadline = Date.now() + timeoutMs

    while (Date.now() < deadline) {
      const url = page.url()
      const lower = url.toLowerCase()

      if (isBetfairLoginErrorUrl(url)) {
        return false
      }

      if (!lower.includes('identitysso') && !lower.includes('/view/login')) {
        if (!lower.includes('errorcode') && !lower.includes('error=')) {
          return true
        }
        return false
      }
      await delay(500)
    }
    return false
  }

  async openUrl(url: string): Promise<string> {
    if (!isBetfairSiteUrl(url)) {
      throw new Error('URL Betfair inválida')
    }

    const page = await this.ensurePage()
    await this.grantBetfairPermissions()
    await this.applyGeolocation()
    try {
      await page.bringToFront()
    } catch {
      // janela já pode estar na frente
    }
    logger.info(`Chrome: navegando para ${url}`, 'ExternalChrome')
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await delay(800)
    await this.acceptCookies(page)
    return page.url()
  }

  async openExchange(siteUrl?: string): Promise<string> {
    const page = await this.ensurePage()
    const exchangeUrl = resolveBetfairExchangeUrl(siteUrl) || BETFAIR_BR_EXCHANGE_URL
    await this.grantBetfairPermissions()
    await this.applyGeolocation()
    logger.info(`Chrome: abrindo Exchange ${exchangeUrl}`, 'ExternalChrome')
    await page.goto(exchangeUrl, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await delay(2000)
    await this.acceptCookies(page)
    await this.handleGeolocationGate(exchangeUrl)
    return page.url()
  }

  /**
   * Após o SSO: aceita cookies, geolocalização e confirma sessão na Exchange no Chrome real.
   */
  async completePostLogin(siteUrl?: string): Promise<{ ok: boolean; url: string; error?: string }> {
    const page = await this.ensurePage()
    const exchangeUrl = resolveBetfairExchangeUrl(siteUrl) || BETFAIR_BR_EXCHANGE_URL
    await this.grantBetfairPermissions()
    await this.applyGeolocation()

    const leftLogin = await this.waitLeaveLogin(60000)
    if (!leftLogin && isBetfairSsoLoginPage(page.url())) {
      return { ok: false, url: page.url(), error: 'Login não saiu da tela SSO no Chrome' }
    }

    await this.handleGeolocationGate(exchangeUrl)

    if (!isBetfairExchangeUrl(page.url()) || isBetfairSsoLoginPage(page.url())) {
      await page.goto(exchangeUrl, { waitUntil: 'domcontentloaded', timeout: 60000 })
      await delay(2500)
    }

    await this.acceptCookies(page)
    await this.applyGeolocation()
    await this.handleGeolocationGate(exchangeUrl)
    await delay(1500)

    const url = page.url()
    if (url.toLowerCase().includes('geolocation-required')) {
      return {
        ok: false,
        url,
        error: 'Betfair pediu localização no Chrome — permita o acesso e clique em Verificar'
      }
    }

    const pageState = await this.readPageSessionState()
    const walletOk = await this.checkWalletFromPage()

    if (pageState === 'logged_in' || walletOk) {
      logger.info(`Chrome: sessão confirmada na Exchange (${pageState}, wallet=${walletOk})`, 'ExternalChrome')
      return { ok: true, url }
    }

    if (pageState === 'login_form' || pageState === 'session_expired' || isBetfairSsoLoginPage(url)) {
      return { ok: false, url, error: 'Chrome ainda mostra login — complete o acesso e tente de novo' }
    }

    return {
      ok: false,
      url,
      error: 'Sessão não confirmada no Chrome após o login'
    }
  }

  private async handleGeolocationGate(exchangeUrl: string, maxAttempts = 4): Promise<void> {
    const page = await this.ensurePage()
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const url = page.url().toLowerCase()
      if (!url.includes('geolocation-required')) return

      logger.info(
        `Chrome: Betfair pediu geolocalização — tentativa ${attempt}/${maxAttempts}`,
        'ExternalChrome'
      )
      await this.applyGeolocation()
      await delay(2500)
      try {
        await page.goto(exchangeUrl, { waitUntil: 'domcontentloaded', timeout: 45000 })
        await delay(2000)
        await this.acceptCookies(page)
      } catch {
        // segue
      }
    }
  }

  private async readPageSessionState(): Promise<string> {
    const page = await this.ensurePage()
    try {
      const state = await page.evaluate(PAGE_SESSION_CHECK_SCRIPT)
      return typeof state === 'string' ? state : 'unknown'
    } catch {
      return 'unknown'
    }
  }

  async checkWalletFromPage(): Promise<boolean> {
    const result = await this.fetchJson(buildWalletServiceUrl(), { method: 'GET' })
    if (!result.ok) return false
    const text = typeof result.data === 'string' ? result.data : JSON.stringify(result.data ?? '')
    return /amount|balance|available|wallet/i.test(text)
  }

  hasOpenPage(): boolean {
    return Boolean(this.page && !this.page.isClosed())
  }

  async isConfirmedSession(): Promise<boolean> {
    if (!this.hasOpenPage()) return false
    const state = await this.readPageSessionState()
    if (state === 'logged_in') return true
    if (state === 'login_form' || state === 'session_expired') return false
    return this.checkWalletFromPage()
  }

  async hasExpiredSessionDialog(): Promise<boolean> {
    if (!this.hasOpenPage()) return false
    const state = await this.readPageSessionState()
    return state === 'session_expired'
  }

  async isShowingLoginOrExpired(): Promise<boolean> {
    if (!this.hasOpenPage()) return false
    const state = await this.readPageSessionState()
    return state === 'session_expired' || state === 'login_form'
  }

  async dismissExpiredSessionDialog(): Promise<boolean> {
    if (!this.hasOpenPage() || !this.page) return false
    try {
      const dismissed = await this.page.evaluate(DISMISS_EXPIRED_SESSION_SCRIPT)
      return Boolean(dismissed)
    } catch {
      return false
    }
  }

  async fetchJson(
    url: string,
    options?: { method?: string; body?: unknown }
  ): Promise<{ ok: boolean; status?: number; data?: unknown; error?: string }> {
    if (!this.hasOpenPage()) {
      return { ok: false, error: 'CHROME_NOT_OPEN' }
    }

    const page = this.page as Page
    const method = options?.method ?? (options?.body !== undefined ? 'POST' : 'GET')
    const body = options?.body !== undefined ? JSON.stringify(options.body) : undefined

    try {
      return (await page.evaluate(
        async (targetUrl: string, httpMethod: string, serializedBody?: string) => {
          try {
            const response = await fetch(targetUrl, {
              method: httpMethod,
              credentials: 'include',
              headers: {
                Accept: 'application/json, text/plain, */*',
                'Content-Type': 'application/json'
              },
              body: serializedBody
            })
            const text = await response.text()
            try {
              return { ok: response.ok, status: response.status, data: JSON.parse(text) }
            } catch {
              return { ok: response.ok, status: response.status, data: text }
            }
          } catch (err) {
            return { ok: false, error: String(err) }
          }
        },
        url,
        method,
        body
      )) as { ok: boolean; status?: number; data?: unknown; error?: string }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  }

  getLoginPageError(): string | null {
    if (!this.page || this.page.isClosed()) return null
    return isBetfairLoginErrorUrl(this.page.url())
  }

  async restorePersistedSession(siteUrl?: string): Promise<{ ok: boolean; url: string }> {
    const exchangeUrl = resolveBetfairExchangeUrl(siteUrl) || BETFAIR_BR_EXCHANGE_URL
    const page = await this.ensurePage()
    await this.grantBetfairPermissions()
    await this.applyGeolocation()
    await this.injectCookiesFromElectron()

    logger.info(`Chrome: restaurando Exchange ${exchangeUrl}`, 'ExternalChrome')
    await page.goto(exchangeUrl, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await delay(2500)
    await this.acceptCookies(page)
    await this.handleGeolocationGate(exchangeUrl)

    const confirmed = await this.isConfirmedSession()
    if (confirmed) {
      await this.syncCookiesToElectronPartition()
      logger.info('Chrome: sessão restaurada sem novo login', 'ExternalChrome')
      return { ok: true, url: page.url() }
    }

    logger.info('Chrome: perfil aberto mas sessão Betfair não está ativa', 'ExternalChrome')
    return { ok: false, url: page.url() }
  }

  async injectCookiesFromElectron(): Promise<number> {
    if (!this.page || this.page.isClosed()) return 0
    const ses = electronSession.fromPartition(BETFAIR_PARTITION)
    const stored = await ses.cookies.get({})
    const betfairCookies = stored.filter((cookie) => (cookie.domain ?? '').includes('betfair'))
    if (betfairCookies.length === 0) return 0

    try {
      const client = await this.page.createCDPSession()
      const expiresFallback = Math.floor(Date.now() / 1000) + SESSION_COOKIE_TTL_SEC
      await client.send('Network.setCookies', {
        cookies: betfairCookies.map((cookie) => ({
          name: cookie.name,
          value: cookie.value,
          domain: cookie.domain,
          path: cookie.path || '/',
          secure: Boolean(cookie.secure),
          httpOnly: Boolean(cookie.httpOnly),
          sameSite: cookieSameSiteForCdp(cookie.sameSite),
          expires: cookie.expirationDate && cookie.expirationDate > 0 ? cookie.expirationDate : expiresFallback
        }))
      })
      logger.info(`Cookies restaurados no Chrome: ${betfairCookies.length}`, 'ExternalChrome')
      return betfairCookies.length
    } catch (err) {
      logger.warning(
        `Falha ao injetar cookies no Chrome: ${err instanceof Error ? err.message : String(err)}`,
        'ExternalChrome'
      )
      return 0
    }
  }

  async syncCookiesToElectronPartition(): Promise<number> {
    const page = await this.ensurePage()
    const ses = electronSession.fromPartition(BETFAIR_PARTITION)
    const expiresFallback = Math.floor(Date.now() / 1000) + SESSION_COOKIE_TTL_SEC
    let cookies: Array<{
      name: string
      value: string
      domain: string
      path?: string
      secure?: boolean
      httpOnly?: boolean
      sameSite?: string
      expires?: number
    }> = []

    try {
      const client = await page.createCDPSession()
      const result = (await client.send('Network.getAllCookies')) as {
        cookies: typeof cookies
      }
      cookies = result.cookies.filter((cookie) => cookie.domain?.includes('betfair'))
    } catch {
      cookies = (await page.cookies()).filter((cookie) => cookie.domain?.includes('betfair'))
    }

    let synced = 0
    for (const cookie of cookies) {
      const host = cookie.domain.startsWith('.') ? cookie.domain.slice(1) : cookie.domain
      const scheme = cookie.secure ? 'https' : 'http'
      const cookieUrl = `${scheme}://${host}${cookie.path || '/'}`
      const expires = cookie.expires && cookie.expires > 0 ? cookie.expires : expiresFallback

      try {
        await ses.cookies.set({
          url: cookieUrl,
          name: cookie.name,
          value: cookie.value,
          domain: cookie.domain,
          path: cookie.path || '/',
          secure: Boolean(cookie.secure),
          httpOnly: Boolean(cookie.httpOnly),
          sameSite: cookieSameSiteForElectron(cookie.sameSite),
          expirationDate: expires
        })
        synced++
      } catch {
        // cookie individual pode falhar
      }
    }

    logger.info(`Cookies sincronizados do Chrome para o bot: ${synced}`, 'ExternalChrome')
    return synced
  }

  async close(): Promise<void> {
    await this.stopNetworkCapture()
    try {
      if (this.browser) {
        await this.browser.close()
      }
    } catch {
      // ignora
    }
    this.browser = null
    this.page = null
  }

  /**
   * Captura Network.* via CDP na aba Betfair do Chrome (modo aprendizado).
   */
  async startNetworkCapture(
    onEvent: (method: string, params: Record<string, unknown>) => void
  ): Promise<void> {
    await this.stopNetworkCapture()
    const page = await this.ensurePage()
    const client = await page.createCDPSession()
    await client.send('Network.enable', {
      maxResourceBufferSize: 10_485_760,
      maxTotalBufferSize: 52_428_800
    })

    const methods = [
      'Network.requestWillBeSent',
      'Network.responseReceived',
      'Network.loadingFinished',
      'Network.loadingFailed'
    ] as const

    for (const method of methods) {
      client.on(method, (params) => {
        onEvent(method, (params ?? {}) as unknown as Record<string, unknown>)
      })
    }

    this.networkCdp = client
    logger.info('Chrome: captura de rede (CDP) ativa', 'ExternalChrome')
  }

  async getNetworkResponseBody(
    requestId: string
  ): Promise<{ body?: string; base64Encoded?: boolean }> {
    if (!this.networkCdp) {
      throw new Error('Captura de rede do Chrome inativa')
    }
    return (await this.networkCdp.send('Network.getResponseBody', { requestId })) as {
      body?: string
      base64Encoded?: boolean
    }
  }

  async stopNetworkCapture(): Promise<void> {
    if (!this.networkCdp) return
    try {
      await this.networkCdp.send('Network.disable')
    } catch {
      // sessão pode ter caído
    }
    try {
      await this.networkCdp.detach()
    } catch {
      // já desconectado
    }
    this.networkCdp = null
    logger.info('Chrome: captura de rede (CDP) encerrada', 'ExternalChrome')
  }

  isNetworkCaptureActive(): boolean {
    return this.networkCdp !== null
  }
}

export const externalChromeSession = new ExternalChromeSession()
