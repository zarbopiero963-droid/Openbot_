import { SignIns } from '../execution/accountMemory'
import { join } from 'path'
import { app } from 'electron'
import { type Browser, type Page } from 'puppeteer-core'
import { logger } from '@logging/index'
import { realGate, type MutationKind } from '@execution/realGate'
import { schemaGuard } from '../schema/SchemaGuard'
import { findChromeExecutable } from '../browser/externalChrome'
import {
  assertLoginNotRefused,
  assertProviderAccess,
  forgetRefusedWrites,
  isAccessDenied,
  launchHouseChrome,
  openHousePage,
  recordablePage,
  ProviderAccessDeniedError,
  watchProviderAccess
} from '../browser/chromeLaunch'
import { BETIONAL_DOMAINS, isOfficialUrl, officialUrl } from '../browser/officialLinks'
import type { BetfairBrowserStatus, BetfairLoginResult, NotSentReason } from '@bolt-types/index'

export const BETIONAL_HOME_URL = 'https://betional.com/'
export const BETIONAL_EVENT_PATH = '/sport/football/event/'

type StatusListener = (status: BetfairBrowserStatus) => void

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function getBetionalProfileDir(): string {
  return join(app.getPath('userData'), 'chrome-betional-profile')
}

export function buildBetionalEventUrl(eventId: string): string {
  return `https://betional.com/sport/football/event/${encodeURIComponent(eventId)}`
}

export class BetionalSession {
  private browser: Browser | null = null
  private page: Page | null = null
  private status: BetfairBrowserStatus = { status: 'disconnected', visible: false }
  private listeners = new Set<StatusListener>()
  private readonly signIns = new SignIns()
  private autoReloginEnabled = false
  private autoReloginInFlight = false
  private lastAutoReloginAt = 0
  /** RC-B05 (#78): the house refused the page; no automatic login until the user acts. */
  private accessDenied: string | undefined
  private sessionWasConnected = false
  private pollTimer: ReturnType<typeof setInterval> | null = null
  private static readonly AUTO_RELOGIN_COOLDOWN_MS = 2 * 60_000

  subscribe(listener: StatusListener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getStatus(): BetfairBrowserStatus {
    return { ...this.status }
  }

  isConnected(): boolean {
    return this.status.status === 'connected'
  }

  /** #78: the house refused the page and the user has not acted yet. */
  isAccessDenied(): boolean {
    return this.accessDenied !== undefined
  }

  setAutoReloginEnabled(enabled: boolean): void {
    this.autoReloginEnabled = enabled
    if (!enabled) this.autoReloginInFlight = false
  }

  /** RC-G05: changes when the user signs out or the session expires. */
  get account(): string {
    return this.signIns.account
  }

  private setStatus(next: BetfairBrowserStatus['status'], extra?: Partial<BetfairBrowserStatus>): void {
    this.signIns.onStatus(this.status.status, next)
    this.status = {
      ...this.status,
      status: next,
      lastCheckedAt: new Date().toISOString(),
      visible: Boolean(this.page && !this.page.isClosed()),
      opened: Boolean(this.page && !this.page.isClosed()),
      ...extra
    }
    if (next === 'connected') {
      this.sessionWasConnected = true
      this.accessDenied = undefined
    }
    for (const listener of this.listeners) listener(this.getStatus())
  }

  private fail(err: unknown): string {
    const message = err instanceof Error ? err.message : String(err)
    if (err instanceof ProviderAccessDeniedError) this.accessDenied = message
    this.setStatus('error', { error: message })
    return message
  }

  /** Runs what opens a page: a refusal of the house becomes the status shown to the user; every error is thrown. */
  private async markingRefusal<T>(open: () => Promise<T>): Promise<T> {
    try {
      return await open()
    } catch (err) {
      if (err instanceof ProviderAccessDeniedError) this.fail(err)
      throw err
    }
  }

  /** Stops a login as soon as one of its requests met a refusal, keeping the reason. */
  private stopIfDenied(): void {
    if (this.accessDenied) throw new ProviderAccessDeniedError(this.accessDenied)
  }

  private async ensurePage(): Promise<Page> {
    if (this.page && !this.page.isClosed()) return this.page
    const executablePath = findChromeExecutable()
    if (!executablePath) throw new Error('Google Chrome/Chromium não encontrado — instale o navegador ou configure CHROME_PATH')
    const profileDir = getBetionalProfileDir()
    logger.info(`Abrindo Google Chrome da Betional (perfil: ${profileDir})`, 'BetionalSession')
    this.browser = await launchHouseChrome(executablePath, profileDir)
    const pages = await this.browser.pages()
    this.page = pages[0] ?? (await this.browser.newPage())
    watchProviderAccess(this.page, BETIONAL_DOMAINS)
    this.startPolling()
    return this.page
  }

  private startPolling(): void {
    if (this.pollTimer) return
    this.pollTimer = setInterval(() => {
      void this.checkSession()
    }, 30_000)
  }

  private stopPolling(): void {
    if (!this.pollTimer) return
    clearInterval(this.pollTimer)
    this.pollTimer = null
  }

  async ensureSession(): Promise<BetfairBrowserStatus> {
    if (this.accessDenied) return this.getStatus() // only the user opens the house again
    try {
      const page = await this.ensurePage()
      if (!isOfficialUrl(page.url(), BETIONAL_DOMAINS)) {
        await openHousePage(page, BETIONAL_HOME_URL, 'Betional', 1500)
      }
      await this.checkSession()
    } catch (err) {
      this.fail(err)
    }
    return this.getStatus()
  }

  async open(): Promise<BetfairBrowserStatus> {
    this.accessDenied = undefined
    const page = await this.ensurePage()
    try {
      await this.markingRefusal(() => openHousePage(page, BETIONAL_HOME_URL, 'Betional', 1000))
    } catch (err) {
      if (err instanceof ProviderAccessDeniedError) return this.getStatus()
      throw err
    } finally {
      await page.bringToFront().catch(() => undefined) // janela já pode estar na frente
    }
    await this.checkSession()
    return this.getStatus()
  }

  async openEvent(url: string): Promise<void> {
    const target = officialUrl(url, BETIONAL_DOMAINS)
    if (!target) throw new Error('Link da Betional inválido.')
    const page = await this.ensurePage()
    try {
      await this.markingRefusal(() => openHousePage(page, target, 'Betional', 800))
    } finally {
      await page.bringToFront().catch(() => undefined) // janela já pode estar na frente
    }
  }

  /** RC-G03: the page to record. It is never opened for this. */
  networkPage(): Page {
    return recordablePage(this.page, 'Betional')
  }

  /** A page of the house from which a request may leave. After a refusal only a user action opens it again. */
  private async ensureHousePage(): Promise<Page> {
    const page = await this.ensurePage()
    assertProviderAccess(page, 'Betional')
    if (!isOfficialUrl(page.url(), BETIONAL_DOMAINS)) {
      if (this.accessDenied) throw new Error(this.accessDenied)
      await openHousePage(page, BETIONAL_HOME_URL, 'Betional', 800)
    }
    return page
  }

  async fetchJson(
    url: string,
    /** `sessionOnly`: a write that is not an order (logout), allowed with the kill switch ON. */
    options?: { method?: string; body?: unknown; sessionOnly?: boolean; mutation?: MutationKind }
  ): Promise<{ ok: boolean; status?: number; data?: unknown; error?: string; notSent?: boolean; blockedReason?: NotSentReason }> {
    let page: Page
    try {
      page = await this.markingRefusal(() => this.ensureHousePage())
    } catch (err) {
      // No page of the house: the request was never handed to it, so it is certainly not sent.
      return { ok: false, error: err instanceof Error ? err.message : String(err), notSent: true }
    }
    try {
      const method = options?.method ?? (options?.body !== undefined ? 'POST' : 'GET')
      const body = options?.body !== undefined ? JSON.stringify(options.body) : undefined
      // RC-B02: opening Chrome and navigating above may take a minute, so the caller's check is not
      // enough. Every write is an order unless declared otherwise; no await between here and evaluate.
      // RC-G04: the same for a format found changed meanwhile. A cancellation goes on.
      const write = method !== 'GET' && !options?.sessionOnly
      const changed = write && options?.mutation !== 'cancel' ? schemaGuard.blockOrder('betional') : null
      const blocked = changed ?? (write ? realGate.blockMutation(`Betional ${method} ${url}`, options?.mutation) : null)
      if (blocked) return { ok: false, error: blocked.message, notSent: true, blockedReason: blocked.reason }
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
              return { ok: response.ok, status: response.status, data: text ? JSON.parse(text) : null }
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

  async checkSession(): Promise<BetfairBrowserStatus['status']> {
    if (!this.page || this.page.isClosed()) {
      if (this.status.status !== 'disconnected') this.setStatus('disconnected', { error: undefined })
      return this.status.status
    }
    // #78: nothing is asked to the house while its refusal is on screen; a page reloaded by the user ends it.
    if (isAccessDenied(this.page)) return this.status.status
    const result = await this.fetchJson('/api/auth/session')
    if (result.notSent && this.accessDenied) return this.status.status
    const data = result.data && typeof result.data === 'object' ? (result.data as { authenticated?: boolean }) : null
    if (result.ok && data?.authenticated === true) {
      this.setStatus('connected', { error: undefined, url: this.page.url() })
      return 'connected'
    }
    if (result.status === 401 || this.sessionWasConnected) {
      this.setStatus('expired', { error: this.accessDenied, url: this.page.url() })
      await this.maybeAutoRelogin()
      return this.status.status
    }
    this.setStatus('disconnected', { error: this.accessDenied, url: this.page?.url() })
    return 'disconnected'
  }

  private async maybeAutoRelogin(): Promise<void> {
    if (!this.autoReloginEnabled || this.autoReloginInFlight || this.accessDenied) return
    if (Date.now() - this.lastAutoReloginAt < BetionalSession.AUTO_RELOGIN_COOLDOWN_MS) return
    this.autoReloginInFlight = true
    this.lastAutoReloginAt = Date.now()
    logger.info('Sessão Betional expirada — iniciando login automático', 'BetionalSession')
    try {
      const result = await this.loginWithBrowser()
      if (!result.success) {
        logger.warning(`Login automático da Betional falhou: ${result.error ?? 'erro'}`, 'BetionalSession')
      }
    } finally {
      this.autoReloginInFlight = false
    }
  }

  private async pageNeedsChallenge(): Promise<boolean> {
    if (!this.page || this.page.isClosed()) return false
    try {
      return await this.page.evaluate(() => {
        const doc = (globalThis as unknown as { document: { body?: { innerText?: string } } }).document
        const text = doc.body?.innerText?.toLowerCase() ?? ''
        return (
          text.includes('authenticator') ||
          text.includes('two-factor') ||
          text.includes('2fa') ||
          text.includes('verification code') ||
          text.includes('código') ||
          text.includes('codigo') ||
          text.includes('approve this device') ||
          text.includes('device approval') ||
          text.includes('aprovação') ||
          text.includes('aprovacao') ||
          text.includes('not been approved')
        )
      })
    } catch {
      return false
    }
  }

  async loginWithBrowser(): Promise<BetfairLoginResult> {
    this.accessDenied = undefined
    this.setStatus('connecting', { error: undefined })
    try {
      const page = await this.ensurePage()
      await openHousePage(page, BETIONAL_HOME_URL, 'Betional', 1500)
      const current = await this.fetchJson('/api/auth/session')
      const session = current.data && typeof current.data === 'object' ? (current.data as { authenticated?: boolean }) : null
      if (current.ok && session?.authenticated === true) {
        this.setStatus('connected', { error: undefined })
        return { success: true, url: page.url() }
      }

      await page.evaluate(() => {
        type El = { textContent: string | null; click: () => void }
        const doc = (globalThis as unknown as { document: { querySelectorAll: (sel: string) => El[] } }).document
        const buttons = [...doc.querySelectorAll('button, a')]
        const target = buttons.find((element) => {
          const label = (element.textContent ?? '').trim().toLowerCase()
          return (
            label === 'entrar' ||
            label === 'login' ||
            label === 'log in' ||
            label === 'sign in' ||
            label === 'iniciar sessão' ||
            label === 'iniciar sessao'
          )
        })
        target?.click()
      })
      await delay(800)

      const passwordReady = await page
        .waitForSelector('input[type="password"]', { timeout: 15000 })
        .then(() => true)
        .catch(() => false)
      if (!passwordReady) {
        assertProviderAccess(page, 'Betional')
        this.setStatus('error', { error: 'Formulário de login da Betional não apareceu' })
        return { success: false, error: 'Formulário de login da Betional não apareceu no Chrome' }
      }

      await page.evaluate(() => {
        type El = {
          closest: (sel: string) => El | null
          querySelector: (sel: string) => El | null
          focus: () => void
        }
        const doc = (globalThis as unknown as { document: El }).document
        const password = doc.querySelector('input[type="password"]')
        const form = password?.closest('form') ?? doc
        const user = form.querySelector(
          'input[type="text"], input[type="email"], input[name="login"], input[name="username"], input[autocomplete="username"]'
        )
        user?.focus()
      })
      await delay(1200)

      const creds = await page.evaluate(() => {
        type El = {
          closest: (sel: string) => El | null
          querySelector: (sel: string) => El | null
          value?: string
        }
        const doc = (globalThis as unknown as { document: El }).document
        const password = doc.querySelector('input[type="password"]')
        const form = password?.closest('form') ?? doc
        const user = form.querySelector(
          'input[type="text"], input[type="email"], input[name="login"], input[name="username"], input[autocomplete="username"]'
        )
        return { username: user?.value?.trim() ?? '', password: password?.value ?? '' }
      })

      if (!creds.username || !creds.password) {
        this.setStatus('disconnected', {
          error: 'Salve usuário e senha da Betional no Chrome e clique em Fazer login'
        })
        return {
          success: false,
          error: 'Usuário e senha da Betional não foram preenchidos pelo Chrome. Salve-os no gerenciador do Chrome e tente de novo.'
        }
      }

      const userSelector =
        'input[type="text"], input[type="email"], input[name="login"], input[name="username"], input[autocomplete="username"]'
      await page.locator(userSelector).fill('')
      await page.keyboard.type(creds.username, { delay: 30 })
      await delay(300)
      await page.locator('input[type="password"]').fill('')
      await page.keyboard.type(creds.password, { delay: 30 })
      await delay(300)

      forgetRefusedWrites(page)
      const submitted = await page.evaluate(() => {
        type El = {
          closest: (sel: string) => El | null
          querySelector: (sel: string) => El | null
          querySelectorAll: (sel: string) => El[]
          textContent: string | null
          click: () => void
        }
        const doc = (globalThis as unknown as { document: El }).document
        const password = doc.querySelector('input[type="password"]')
        const form = password?.closest('form')
        const submit =
          form?.querySelector('button[type="submit"], input[type="submit"]') ??
          [...(form?.querySelectorAll('button') ?? [])].find((button) =>
            /entrar|login|sign in|log in/i.test(button.textContent ?? '')
          )
        if (submit) {
          submit.click()
          return true
        }
        return false
      })
      if (!submitted) await page.keyboard.press('Enter')

      const deadline = Date.now() + 25000
      while (Date.now() < deadline) {
        if (await this.pageNeedsChallenge()) {
          this.setStatus('connecting', {
            error: 'A Betional pediu código ou aprovação de dispositivo. Conclua no Chrome e clique em Verificar sessão.'
          })
          return {
            success: false,
            requiresTwoFactor: true,
            error: 'A Betional pediu código ou aprovação de dispositivo. Conclua o acesso na janela do Chrome e clique em Verificar sessão.'
          }
        }
        const check = await this.fetchJson('/api/auth/session')
        const data = check.data && typeof check.data === 'object' ? (check.data as { authenticated?: boolean }) : null
        if (check.ok && data?.authenticated === true) {
          this.setStatus('connected', { error: undefined })
          logger.info('Sessão Betional confirmada no Chrome', 'BetionalSession')
          return { success: true, url: page.url() }
        }
        this.stopIfDenied()
        await delay(700)
      }

      assertLoginNotRefused(page, 'Betional')
      this.setStatus('error', { error: 'Login da Betional não confirmou a sessão' })
      return { success: false, error: 'Login da Betional não confirmou a sessão. Verifique usuário e senha no Chrome.' }
    } catch (err) {
      return { success: false, error: this.fail(err) }
    }
  }

  async disconnectSession(): Promise<void> {
    this.setAutoReloginEnabled(false)
    this.sessionWasConnected = false
    if (this.page && !this.page.isClosed()) {
      try {
        await this.fetchJson('/api/auth/logout', { method: 'POST', body: {}, sessionOnly: true })
      } catch {
        // logout é melhor esforço
      }
      try {
        const client = await this.page.createCDPSession()
        const result = (await client.send('Network.getAllCookies')) as {
          cookies: Array<{ name: string; domain: string }>
        }
        for (const cookie of result.cookies) {
          if ((cookie.domain ?? '').includes('betional')) {
            await client.send('Network.deleteCookies', { name: cookie.name, domain: cookie.domain })
          }
        }
      } catch {
        // cookies podem já ter saído
      }
    }
    this.accessDenied = undefined
    this.setStatus('disconnected', { error: undefined })
  }

  async close(): Promise<void> {
    this.stopPolling()
    this.setAutoReloginEnabled(false)
    try {
      if (this.browser) await this.browser.close()
    } catch {
      // ignora
    }
    this.browser = null
    this.page = null
    this.status = { status: 'disconnected', visible: false }
  }
}

export const betionalSession = new BetionalSession()
