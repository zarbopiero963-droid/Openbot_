import { SignIns } from '../execution/accountMemory'
import { join } from 'path'
import { app } from 'electron'
import { type Browser, type Frame, type Page } from 'puppeteer-core'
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
import { EX96_DOMAINS, isOfficialUrl } from '../browser/officialLinks'
import type { BetfairBrowserStatus, BetfairLoginResult, NotSentReason } from '@bolt-types/index'
import { isLoginStatusShell } from './ex96AuthGate'
import { EX96_EXCHANGE_URL, EX96_HOME_URL, EX96_HOST, EX96_ORIGIN, buildEx96EventUrl } from './ex96Constants'

type StatusListener = (status: BetfairBrowserStatus) => void

interface HttpResult {
  status: number
  text: string
  error?: string
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function getEx96ProfileDir(): string {
  return join(app.getPath('userData'), 'chrome-ex96-profile')
}

export class Ex96Session {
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
    const profileDir = getEx96ProfileDir()
    logger.info(`Abrindo Google Chrome da 96EX (perfil: ${profileDir})`, 'Ex96Session')
    this.browser = await launchHouseChrome(executablePath, profileDir)
    const pages = await this.browser.pages()
    this.page = pages[0] ?? (await this.browser.newPage())
    watchProviderAccess(this.page, EX96_DOMAINS)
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

  /** RC-G03: the page to record. It is never opened for this. */
  networkPage(): Page {
    return recordablePage(this.page, '96EX')
  }

  private async ensureExchangePage(): Promise<Page> {
    const page = await this.ensurePage()
    const url = page.url()
    if (!isOfficialUrl(url, EX96_DOMAINS) || !/game_play2\/Exchange/i.test(url)) {
      await openHousePage(page, EX96_EXCHANGE_URL, '96EX', 1500)
    }
    return page
  }

  private async getExchangeFrame(mayOpen = true): Promise<Frame> {
    // After a refusal of the house only a user action opens the page again.
    const openIfMissing = mayOpen && !this.accessDenied
    const page = await this.ensurePage()
    // Before any other page: opening one would hide the refusal.
    assertProviderAccess(page, '96EX')
    if (openIfMissing) await this.ensureExchangePage()
    const deadline = Date.now() + 15000
    while (Date.now() < deadline) {
      const frame =
        page.frames().find((item) => {
          try {
            return isOfficialUrl(item.url(), [EX96_HOST])
          } catch {
            return false
          }
        }) ?? null
      if (frame) return frame
      if (!openIfMissing) break
      await delay(400)
    }
    if (openIfMissing) {
      await openHousePage(page, EX96_EXCHANGE_URL, '96EX', 1200)
      const frame = page.frames().find((item) => {
        try {
          return isOfficialUrl(item.url(), [EX96_HOST])
        } catch {
          return false
        }
      })
      if (frame) return frame
    }
    if (this.accessDenied) throw new Error(this.accessDenied)
    throw new Error(`Exchange ${EX96_HOST} não encontrada no Chrome — abra a 96EX e faça login`)
  }

  async ensureSession(): Promise<BetfairBrowserStatus> {
    if (this.accessDenied) return this.getStatus() // only the user opens the house again
    try {
      await this.ensureExchangePage()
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
      await this.markingRefusal(async () => {
        await openHousePage(page, EX96_HOME_URL, '96EX', 800)
        await openHousePage(page, EX96_EXCHANGE_URL, '96EX', 1000)
      })
    } catch (err) {
      if (err instanceof ProviderAccessDeniedError) return this.getStatus()
      throw err
    } finally {
      await page.bringToFront().catch(() => undefined) // janela já pode estar na frente
    }
    await this.checkSession()
    return this.getStatus()
  }

  async openEvent(eventId: string): Promise<void> {
    const page = await this.ensurePage()
    try {
      await this.markingRefusal(() => openHousePage(page, buildEx96EventUrl(eventId), '96EX', 800))
    } finally {
      await page.bringToFront().catch(() => undefined) // janela já pode estar na frente
    }
  }

  async requestJson(
    path: string,
    options?: { method?: string; body?: unknown; openIfMissing?: boolean; timeoutMs?: number; mutation?: MutationKind }
  ): Promise<{ ok: boolean; status?: number; data?: unknown; error?: string; rawText?: string; notSent?: boolean; blockedReason?: NotSentReason }> {
    let frame: Frame
    try {
      frame = await this.getExchangeFrame(options?.openIfMissing ?? true)
    } catch (err) {
      if (err instanceof ProviderAccessDeniedError) this.fail(err)
      // RC-H05: no exchange frame → the request was never handed to the page: provably not sent.
      return { ok: false, error: err instanceof Error ? err.message : String(err), notSent: true }
    }
    try {
      const method = options?.method ?? (options?.body !== undefined ? 'POST' : 'GET')
      const timeoutMs = options?.timeoutMs ?? 20000
      const hasBody = options?.body !== undefined
      // RC-B02: obtaining the frame above may take over a minute, so the caller's check is not enough.
      // Every write here is an order; no await between this check and evaluate.
      // RC-G04: the same for a format found changed meanwhile. A cancellation goes on.
      const changed = method === 'GET' || options?.mutation === 'cancel' ? null : schemaGuard.blockOrder('ex96')
      const blocked = changed ?? (method !== 'GET' ? realGate.blockMutation(`96EX ${method} ${path}`, options?.mutation) : null)
      if (blocked) return { ok: false, error: blocked.message, notSent: true, blockedReason: blocked.reason }
      const result = (await frame.evaluate(
        async (
          origin: string,
          apiPath: string,
          httpMethod: string,
          serializedBody: string | null,
          timeout: number
        ) => {
          try {
            const doc = (globalThis as unknown as { document: { cookie: string } }).document
            const match = doc.cookie.match(/(?:^|; )CSRF-TOKEN=([^;]*)/)
            const csrf = match ? decodeURIComponent(match[1]) : ''
            const headers: Record<string, string> = {
              Accept: 'application/json, text/plain, */*',
              'x-device': 'DESKTOP'
            }
            if (serializedBody !== null) headers['Content-Type'] = 'application/json'
            if (csrf) headers['X-CSRF-TOKEN'] = csrf
            const ctrl = typeof AbortController === 'function' ? new AbortController() : null
            const timer = ctrl ? setTimeout(() => ctrl.abort(), timeout) : null
            try {
              const response = await fetch(`${origin}${apiPath}`, {
                method: httpMethod,
                credentials: 'include',
                headers,
                body: serializedBody ?? undefined,
                signal: ctrl?.signal
              })
              return { status: response.status, text: await response.text() }
            } finally {
              if (timer) clearTimeout(timer)
            }
          } catch (err) {
            return { status: 0, text: '', error: String(err) }
          }
        },
        EX96_ORIGIN,
        path,
        method,
        hasBody ? JSON.stringify(options?.body) : null,
        timeoutMs
      )) as HttpResult

      if (result.error) return { ok: false, status: result.status, error: result.error, rawText: result.text }
      if (isLoginStatusShell(result.text) && path.includes('login/status')) {
        return { ok: false, status: result.status, error: 'shell', rawText: result.text }
      }
      let data: unknown = null
      if (result.text) {
        try {
          data = JSON.parse(result.text)
        } catch {
          data = result.text
        }
      }
      return { ok: result.status >= 200 && result.status < 300, status: result.status, data, rawText: result.text }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  }

  async evaluateInExchange<T>(script: string, openIfMissing = true): Promise<T> {
    const frame = await this.getExchangeFrame(openIfMissing)
    return (await frame.evaluate(script)) as T
  }

  async checkSession(): Promise<BetfairBrowserStatus['status']> {
    if (!this.page || this.page.isClosed()) {
      if (this.status.status !== 'disconnected') this.setStatus('disconnected', { error: undefined })
      return this.status.status
    }
    // #78: nothing is asked to the house while its refusal is on screen; a page reloaded by the user ends it.
    if (isAccessDenied(this.page)) return this.status.status
    const result = await this.requestJson('/customer/api/account/login/status', { openIfMissing: true })
    if (result.notSent && this.accessDenied) return this.status.status
    if (result.ok && (result.data === true || result.data === 'true')) {
      this.setStatus('connected', { error: undefined, url: this.page.url() })
      return 'connected'
    }
    if (result.error === 'shell' || result.status === 401 || result.status === 403 || this.sessionWasConnected) {
      // shell / 401: tenta provar sessão com myBets
      const probe = await this.requestJson('/customer/api/myBets?page=0&size=1&betsType=unmatched', {
        openIfMissing: false
      })
      if (probe.ok) {
        this.setStatus('connected', { error: undefined, url: this.page.url() })
        return 'connected'
      }
      this.setStatus('expired', { error: this.accessDenied, url: this.page.url() })
      await this.maybeAutoRelogin()
      return this.status.status
    }
    this.setStatus('disconnected', { error: this.accessDenied, url: this.page?.url() })
    return 'disconnected'
  }

  private async maybeAutoRelogin(): Promise<void> {
    if (!this.autoReloginEnabled || this.autoReloginInFlight || this.accessDenied) return
    if (Date.now() - this.lastAutoReloginAt < Ex96Session.AUTO_RELOGIN_COOLDOWN_MS) return
    this.autoReloginInFlight = true
    this.lastAutoReloginAt = Date.now()
    logger.info('Sessão 96EX expirada — iniciando login automático', 'Ex96Session')
    try {
      const result = await this.loginWithBrowser()
      if (!result.success) {
        logger.warning(`Login automático da 96EX falhou: ${result.error ?? 'erro'}`, 'Ex96Session')
      }
    } finally {
      this.autoReloginInFlight = false
    }
  }

  async loginWithBrowser(): Promise<BetfairLoginResult> {
    this.accessDenied = undefined
    this.setStatus('connecting', { error: undefined })
    try {
      const page = await this.ensurePage()
      await openHousePage(page, EX96_HOME_URL, '96EX', 1500)

      const already = await this.requestJson('/customer/api/account/login/status')
      if (already.ok && (already.data === true || already.data === 'true')) {
        await openHousePage(page, EX96_EXCHANGE_URL, '96EX', 800)
        this.setStatus('connected', { error: undefined })
        return { success: true, url: page.url() }
      }
      this.stopIfDenied()

      await page.evaluate(() => {
        type El = { textContent: string | null; click: () => void }
        const doc = (globalThis as unknown as { document: { querySelectorAll: (sel: string) => El[] } }).document
        const buttons = [...doc.querySelectorAll('button, a')]
        const target = buttons.find((element) => {
          const label = (element.textContent ?? '').trim().toLowerCase()
          return label === 'entrar' || label === 'login' || label === 'log in' || label === 'sign in'
        })
        target?.click()
      })
      await delay(800)

      const passwordReady = await page
        .waitForSelector('input[type="password"]', { timeout: 15000 })
        .then(() => true)
        .catch(() => false)
      if (!passwordReady) {
        assertProviderAccess(page, '96EX')
        this.setStatus('error', { error: 'Formulário de login da 96EX não apareceu' })
        return { success: false, error: 'Formulário de login da 96EX não apareceu no Chrome' }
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
          error: 'Salve usuário e senha da 96EX no Chrome e clique em Fazer login'
        })
        return {
          success: false,
          error:
            'Usuário e senha da 96EX não foram preenchidos pelo Chrome. Salve-os no gerenciador do Chrome e tente de novo.'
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
        await delay(700)
        const check = await this.requestJson('/customer/api/account/login/status')
        if (check.ok && (check.data === true || check.data === 'true')) {
          await openHousePage(page, EX96_EXCHANGE_URL, '96EX', 800)
          this.setStatus('connected', { error: undefined })
          logger.info('Sessão 96EX confirmada no Chrome', 'Ex96Session')
          return { success: true, url: page.url() }
        }
        const probe = await this.requestJson('/customer/api/myBets?page=0&size=1&betsType=unmatched', {
          openIfMissing: false
        })
        if (probe.ok) {
          // The session is confirmed: only a refusal of the page changes the outcome.
          await openHousePage(page, EX96_EXCHANGE_URL, '96EX', 800).catch((err) => {
            if (err instanceof ProviderAccessDeniedError) throw err
          })
          this.setStatus('connected', { error: undefined })
          return { success: true, url: page.url() }
        }
        this.stopIfDenied()
      }

      assertLoginNotRefused(page, '96EX')
      this.setStatus('error', { error: 'Login da 96EX não confirmou a sessão' })
      return { success: false, error: 'Login da 96EX não confirmou a sessão. Verifique usuário e senha no Chrome.' }
    } catch (err) {
      return { success: false, error: this.fail(err) }
    }
  }

  async disconnectSession(): Promise<void> {
    this.setAutoReloginEnabled(false)
    this.sessionWasConnected = false
    if (this.page && !this.page.isClosed()) {
      try {
        const client = await this.page.createCDPSession()
        const result = (await client.send('Network.getAllCookies')) as {
          cookies: Array<{ name: string; domain: string }>
        }
        for (const cookie of result.cookies) {
          if ((cookie.domain ?? '').includes('96ex')) {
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

export const ex96Session = new Ex96Session()
