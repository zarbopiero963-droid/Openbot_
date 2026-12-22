import {
  BrowserView,
  BrowserWindow,
  session as electronSession,
  type Session
} from 'electron'
import { logger } from '@logging/index'
import {
  detectSessionState,
  type DetectedSessionState
} from './sessionDetection'
import { networkMonitor } from './NetworkMonitor'
import {
  DEFAULT_BETFAIR_EXCHANGE_URL,
  resolveBetfairLoginUrl,
  isBetfairSsoLoginPage,
  isBetfairMobileLoginUrl,
  BETFAIR_MOBILE_USER_AGENT
} from '../betfair/betfairSite'
import {
  externalChromeSession,
  GEOLOCATION_BLOCKED_USER_ERROR,
  isBetfairLoginErrorUrl
} from './externalChrome'
import {
  checkPageSessionState,
  hasBetfairSessionCookies,
  isBetfairExchangeUrl,
  isBetfairLoginUrl
} from './sessionDetection'
import { acceptCookiesOnPage } from './betfairDomAutomation'
import { installBrowserPasswordSave } from './betfairBrowserPassword'
import { setupBetfairSessionPermissions } from './betfairGeolocation'
import { ProviderAccessDeniedError } from './chromeLaunch'
import { areDevToolsAllowed } from './devTools'
import { openOfficialLinkFromPage } from './officialLinks'
import type { BetfairLoginResult } from './BetfairLoginService'
import {
  betfairNetworkRecorder,
  type DiagnosticNetworkEntry,
  type DiagnosticRecorderStatus,
  type DiagnosticSessionReport
} from './BetfairNetworkRecorder'

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export type BrowserSessionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'expired'
  | 'error'

export interface BrowserStatus {
  status: BrowserSessionStatus
  url?: string
  lastCheckedAt?: string
  error?: string
  visible: boolean
  opened?: boolean
}

export interface BrowserBounds {
  x: number
  y: number
  width: number
  height: number
}

export const BETFAIR_PARTITION = 'persist:betfair'

export class BrowserManager {
  private view: BrowserView | null = null
  private mainWindow: BrowserWindow | null = null
  private betfairUrl = DEFAULT_BETFAIR_EXCHANGE_URL
  private status: BrowserStatus = { status: 'disconnected', visible: false }
  private sessionCheckTimer?: ReturnType<typeof setInterval>
  private sessionWasConnected = false
  private autoReloginEnabled = false
  private autoReloginInFlight = false
  /** RC-B05 (FU-B01-A): the automatic login in progress; null when none. Resolves to null when it was cancelled. */
  private autoRelogin: Promise<BetfairLoginResult | null> | null = null
  /** RC-B05 (#78): the house refused the page; no automatic login until the user acts. */
  private accessDenied = false
  private lastAutoReloginAt = 0
  /** RC-B01: Betfair ha mostrato "geolocation-required" — capability BLOCKED fino a nuova azione utente. */
  private geolocationBlocked = false
  /**
   * RC-B01: epoca delle verifiche di sessione. Incrementata a ogni blocco e a ogni azione
   * esplicita che riesegue il gate: una verifica partita in un'epoca precedente non scrive
   * più lo stato (nessuna race con polling, ripristino, login o BrowserView).
   */
  private statusEpoch = 0
  /** RC-B01: epoca in cui è stato registrato l'ultimo blocco. */
  private geolocationBlockedAtEpoch = 0
  /** RC-B01: epoca dell'ultimo login avviato esplicitamente dall'utente (beginUserLogin). */
  private userLoginStartedAtEpoch = -1
  private static readonly SESSION_POLL_MS = 20_000
  private static readonly AUTO_RELOGIN_COOLDOWN_MS = 2 * 60_000
  private listeners: Array<(status: BrowserStatus) => void> = []
  private networkDebug = false
  private attachedWindowId: number | null = null
  private sessionPersistenceReady = false
  private cookieFlushTimer?: ReturnType<typeof setTimeout>

  getStatus(): BrowserStatus {
    return {
      ...this.status,
      opened: this.status.status === 'connected'
    }
  }

  subscribe(listener: (status: BrowserStatus) => void): () => void {
    this.listeners.push(listener)
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener)
    }
  }

  setMainWindow(window: BrowserWindow): void {
    this.mainWindow = window

    if (this.attachedWindowId === window.id) return

    this.attachedWindowId = window.id
    window.setMaxListeners(20)
    window.on('resize', () => {
      if (this.status.visible) {
        window.webContents.send('betfair:sync-bounds')
      }
    })
    window.once('closed', () => {
      if (this.attachedWindowId === window.id) {
        this.attachedWindowId = null
        this.mainWindow = null
        this.detach()
      }
    })
  }

  setBetfairUrl(url: string): void {
    this.betfairUrl = url
  }

  getBetfairUrl(): string {
    return this.betfairUrl
  }

  async persistSessionData(): Promise<void> {
    const ses = this.getSession()
    try {
      ses.flushStorageData()
      await ses.cookies.flushStore()
      await delay(150)
      ses.flushStorageData()
      await ses.cookies.flushStore()
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      logger.warning(`Falha ao persistir sessão Betfair: ${message}`, 'BrowserManager')
    }
  }

  private async resolveStartupUrl(): Promise<string> {
    return this.betfairUrl
  }

  /**
   * RC-B01: la pagina "geolocation-required" blocca la capability. Stato `error` con
   * messaggio all'utente; nessun fallback wallet, nessun polling, nessun nuovo tentativo.
   */
  private markGeolocationBlocked(url?: string): void {
    this.geolocationBlockedAtEpoch = ++this.statusEpoch
    this.geolocationBlocked = true
    this.stopSessionPolling()
    this.setStatus('error', { error: GEOLOCATION_BLOCKED_USER_ERROR, ...(url ? { url } : {}) })
    logger.warning('Betfair: capability BLOCKED (geolocation-required) — aguardando ação do usuário', 'BrowserManager')
  }

  /** #78: the house refused the page and the user has not acted yet. */
  isAccessDenied(): boolean {
    return this.accessDenied
  }

  isGeolocationBlocked(): boolean {
    return this.geolocationBlocked
  }

  /**
   * RC-B01: registra l'avvio di un login esplicito dell'utente. Al termine del login il blocco
   * si toglie solo se era già presente quando l'utente ha avviato il login (azione successiva
   * al blocco); un blocco arrivato durante il login resta attivo.
   */
  beginUserLogin(): void {
    this.userLoginStartedAtEpoch = this.statusEpoch
    this.accessDenied = false
  }

  /** RC-B05 (FU-B01-B): the user login is over; a later automatic login must not use it to remove a block. */
  endUserLogin(): void {
    this.userLoginStartedAtEpoch = -1
  }

  /** RC-B05 (FU-B01-A): the automatic login in progress, if any. */
  getAutoRelogin(): Promise<BetfairLoginResult | null> | null {
    return this.autoRelogin
  }

  private markAccessDenied(error: string): void {
    this.accessDenied = true
    this.setStatus('error', { error })
    logger.warning(`Betfair: ${error}`, 'BrowserManager')
  }

  /** Opens a page: a refusal of the house becomes the status shown to the user; every error is thrown. */
  private async markingRefusal<T>(open: () => Promise<T>): Promise<T> {
    try {
      return await open()
    } catch (err) {
      if (err instanceof ProviderAccessDeniedError) this.markAccessDenied(err.message)
      throw err
    }
  }

  /**
   * RC-B01: un login (manuale o automatico) fermato da "geolocation-required" rende
   * la capability BLOCKED (nessun fallback wallet, nessun nuovo login automatico).
   */
  applyLoginResult(result: { success: boolean; error?: string; url?: string; accessDenied?: boolean }): void {
    if (!result.success && result.accessDenied && result.error) {
      this.markAccessDenied(result.error)
      return
    }
    if (!result.success && result.error === GEOLOCATION_BLOCKED_USER_ERROR) {
      this.markGeolocationBlocked(result.url)
    }
  }

  /**
   * Verifica esplicita dell'utente ("Verificar"). Se BLOCKED rilegge in sola lettura
   * l'URL della pagina Chrome (nessuna navigazione né ricarica): il blocco si toglie
   * solo se la pagina non è più "geolocation-required"; altrimenti resta `error`.
   */
  async verifySessionByUser(): Promise<BrowserSessionStatus> {
    if (this.geolocationBlocked) {
      if (!externalChromeSession.hasOpenPage() || externalChromeSession.isShowingGeolocationRequired()) {
        logger.info('Verificar: Betfair ainda exige localização — capability BLOCKED', 'BrowserManager')
        return this.status.status
      }
      const epoch = ++this.statusEpoch
      this.geolocationBlocked = false
      logger.info('Verificar: página de localização não está mais aberta — nova verificação', 'BrowserManager')
      const status = await this.checkSession()
      // m-1: dopo lo sblocco esplicito il polling riprende come dopo un open() riuscito,
      // salvo che nel frattempo un'altra azione (blocco, disconnessione, login) abbia preso il controllo.
      if (!this.geolocationBlocked && epoch === this.statusEpoch) this.startSessionPolling()
      return status
    }
    return this.checkSession()
  }

  /** Se o Chrome já estiver aberto, leva a Exchange para o site configurado. */
  async reopenExchangeIfVisible(): Promise<void> {
    if (!externalChromeSession.hasOpenPage()) return
    const epoch = ++this.statusEpoch
    const opened = await this.markingRefusal(() => externalChromeSession.openExchange(this.betfairUrl))
    if (opened.geolocationBlocked) {
      this.markGeolocationBlocked(opened.url)
      return
    }
    if (epoch !== this.statusEpoch) return
    // Il blocco si toglie solo dopo l'esito positivo del nuovo gate.
    this.geolocationBlocked = false
    await externalChromeSession.syncCookiesToElectronPartition()
    await this.persistSessionData()
    await this.checkSession()
  }

  async preparePersistedSession(): Promise<void> {
    const ses = this.getSession()
    const cookies = await ses.cookies.get({})
    const betfairCookies = cookies.filter((c) =>
      (c.domain ?? '').includes('betfair')
    )

    logger.info(
      `Partition Betfair: ${betfairCookies.length} cookie(s) restaurados do disco`,
      'BrowserManager'
    )

    const epoch = ++this.statusEpoch
    const stale = (): boolean => epoch !== this.statusEpoch
    try {
      if (externalChromeSession.isAvailable()) {
        const restored = await externalChromeSession.restorePersistedSession(this.betfairUrl)
        if (restored.geolocationBlocked) {
          // Nessun fallback wallet: la capability resta BLOCKED.
          this.markGeolocationBlocked(restored.url)
          return
        }
        if (stale()) return
        // Il blocco si toglie solo dopo l'esito positivo del nuovo gate.
        this.geolocationBlocked = false
        if (restored.ok) {
          this.setStatus('connected', { url: restored.url })
          this.startSessionPolling()
          logger.info('Sessão Betfair restaurada no Chrome (sem novo login)', 'BrowserManager')
          return
        }
      }

      if (stale()) return
      this.geolocationBlocked = false
      const walletOk = await this.confirmWalletSession()
      if (stale()) return
      if (walletOk) {
        this.setStatus('connected', { url: await this.resolveStartupUrl() })
        logger.info('Sessão Betfair restaurada (cookies + wallet)', 'BrowserManager')
        this.startSessionPolling()
        return
      }

      if (betfairCookies.length === 0) {
        this.setStatus('disconnected')
        return
      }

      this.setStatus('expired', { url: await this.resolveStartupUrl() })
      logger.info(
        'Cookies Betfair presentes mas sessão não confirmada — use Fazer login (Chrome) ou Iniciar bot',
        'BrowserManager'
      )
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (err instanceof ProviderAccessDeniedError && !stale()) this.markAccessDenied(message)
      logger.warning(`Falha ao verificar sessão Betfair: ${message}`, 'BrowserManager')
    }
  }

  /** Abre login mobile no Google Chrome (perfil local) ou no navegador embutido como fallback. */
  async navigateToLoginPage(force = false): Promise<string> {
    if (externalChromeSession.isAvailable()) {
      if (force) {
        return externalChromeSession.openLoginPage(this.betfairUrl, true)
      }
      await externalChromeSession.ensureLoginPageReady(this.betfairUrl)
      return resolveBetfairLoginUrl(this.betfairUrl)
    }

    const view = this.ensureView()
    const webContents = view.webContents
    const loginUrl = resolveBetfairLoginUrl(this.betfairUrl)
    const currentUrl = webContents.getURL()

    if (!force && isBetfairMobileLoginUrl(currentUrl) && !isBetfairLoginErrorUrl(currentUrl)) {
      return currentUrl
    }

    logger.info(`Navegando para login mobile Betfair: ${loginUrl}`, 'BrowserManager')
    webContents.setUserAgent(BETFAIR_MOBILE_USER_AGENT)
    await webContents.loadURL(loginUrl)
    await delay(1200)
    const brand = this.betfairUrl.includes('betfair.bet.br') ? 'betfair.bet.br' : 'betfair.com'
    await acceptCookiesOnPage(webContents, brand)
    return webContents.getURL()
  }

  private getSession(): Session {
    const ses = electronSession.fromPartition(BETFAIR_PARTITION)
    this.ensureSessionPersistence(ses)
    return ses
  }

  private ensureSessionPersistence(ses: Session): void {
    if (this.sessionPersistenceReady) return
    this.sessionPersistenceReady = true

    setupBetfairSessionPermissions(ses)

    ses.cookies.on('changed', (_event, cookie, _cause, removed) => {
      if (removed || !cookie.domain?.includes('betfair')) return
      if (this.cookieFlushTimer) clearTimeout(this.cookieFlushTimer)
      this.cookieFlushTimer = setTimeout(() => {
        void this.persistSessionData()
      }, 400)
    })

    logger.info(
      `Partition Betfair ativa (persist:betfair) — userData do Chromium nesta sessão`,
      'BrowserManager'
    )
  }

  private notify(): void {
    const current = this.getStatus()
    for (const listener of this.listeners) {
      listener(current)
    }
  }

  private setStatus(
    status: BrowserSessionStatus,
    extra?: Partial<BrowserStatus>
  ): void {
    if (this.geolocationBlocked && (status === 'connected' || status === 'expired' || status === 'connecting')) {
      // RC-B01: guardia centrale contro le race (es. un tick di polling già in volo che termina
      // dopo il blocco). Mentre BLOCKED nessuna promozione: restano solo `error` o `disconnected`.
      logger.debug(`Estado '${status}' ignorado: capability BLOCKED (geolocation-required)`, 'BrowserManager')
      return
    }
    if (status === 'connected') {
      this.sessionWasConnected = true
      if (this.accessDenied) {
        this.accessDenied = false
        extra = { error: undefined, ...extra }
      }
    }
    this.status = {
      ...this.status,
      status,
      lastCheckedAt: new Date().toISOString(),
      ...extra
    }
    this.notify()
  }

  ensureViewForLogin(): BrowserView {
    const view = this.ensureView()
    if (this.mainWindow) {
      this.attach()
      this.status.visible = true
    }
    return view
  }

  async fetchInPartition(
    url: string,
    options: { method: string; headers?: Record<string, string>; body?: string }
  ): Promise<{ ok: boolean; status?: number; data?: unknown }> {
    const response = await this.getSession().fetch(url, {
      method: options.method,
      headers: options.headers,
      body: options.body
    })
    const text = await response.text()
    let data: unknown = text
    try {
      data = JSON.parse(text)
    } catch {
      // não-JSON
    }
    return { ok: response.ok, status: response.status, data }
  }

  private ensureView(): BrowserView {
    if (this.view) return this.view

    this.view = new BrowserView({
      webPreferences: {
        partition: BETFAIR_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        devTools: areDevToolsAllowed()
      }
    })

    const webContents = this.view.webContents

    webContents.setUserAgent(BETFAIR_MOBILE_USER_AGENT)
    setupBetfairSessionPermissions(this.getSession())

    webContents.setWindowOpenHandler(({ url }) => {
      openOfficialLinkFromPage(url)
      return { action: 'deny' }
    })

    webContents.on('did-navigate', () => {
      void this.updateSessionFromView()
    })

    webContents.on('did-navigate-in-page', () => {
      void this.updateSessionFromView()
    })

    webContents.on('did-finish-load', () => {
      void this.persistSessionData()
      void installBrowserPasswordSave(webContents)
      void this.updateSessionFromView()
    })

    webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
      if (errorCode === -3) return // aborted navigation
      logger.warning(
        `Betfair: falha ao carregar ${validatedURL} — ${errorDescription}`,
        'BrowserManager'
      )
      // RC-B01: mentre BLOCKED si conserva il messaggio di localizzazione per l'utente.
      if (this.geolocationBlocked) return
      this.setStatus('error', { error: errorDescription, url: validatedURL })
    })

    logger.info('BrowserView Betfair criado', 'BrowserManager')
    networkMonitor.attach(webContents, this.networkDebug)
    betfairNetworkRecorder.attach(webContents)
    return this.view
  }

  private attach(): void {
    if (!this.mainWindow || !this.view) return
    this.mainWindow.setBrowserView(this.view)
  }

  private detach(): void {
    if (!this.mainWindow) return
    this.mainWindow.setBrowserView(null)
  }

  async openEvent(url: string): Promise<BrowserStatus> {
    if (!externalChromeSession.isAvailable()) {
      throw new Error('Google Chrome não encontrado')
    }
    await this.markingRefusal(() => externalChromeSession.openUrl(url))
    if (!this.geolocationBlocked) this.startSessionPolling()
    return this.getStatus()
  }

  async open(): Promise<BrowserStatus> {
    // Invalida le verifiche in volo; il blocco resta attivo finché il nuovo gate non dà esito.
    const epoch = ++this.statusEpoch
    this.accessDenied = false
    this.setStatus('connecting')
    try {
      if (externalChromeSession.isAvailable()) {
        const opened = await externalChromeSession.openExchange(this.betfairUrl)
        if (opened.geolocationBlocked) {
          this.markGeolocationBlocked(opened.url)
          return this.getStatus()
        }
        if (epoch !== this.statusEpoch) return this.getStatus()
        this.geolocationBlocked = false
        this.setStatus('connecting')
        await externalChromeSession.syncCookiesToElectronPartition()
        await this.persistSessionData()
      } else {
        this.geolocationBlocked = false
      }
      await this.checkSession()
      if (this.geolocationBlocked || epoch !== this.statusEpoch) return this.getStatus()
      this.startSessionPolling()
      logger.info('Sessão Betfair verificada via Chrome', 'BrowserManager')
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (err instanceof ProviderAccessDeniedError) this.markAccessDenied(message)
      else this.setStatus('error', { error: message })
    }
    return this.getStatus()
  }

  show(bounds: BrowserBounds): void {
    if (!this.view || !this.mainWindow) return

    if (bounds.width < 80 || bounds.height < 120) {
      this.hide()
      return
    }

    this.attach()
    this.view.setBounds({
      x: Math.round(bounds.x),
      y: Math.round(bounds.y),
      width: Math.round(bounds.width),
      height: Math.round(bounds.height)
    })

    this.status.visible = true
    this.notify()
  }

  hide(): void {
    this.detach()
    this.status.visible = false
    // Sem isso, o teclado às vezes fica "preso" no BrowserView e inputs da UI não digita.
    try {
      this.mainWindow?.webContents.focus()
    } catch {
      // janela pode estar fechando
    }
    this.notify()
  }

  setAutoReloginEnabled(enabled: boolean): void {
    this.autoReloginEnabled = enabled
  }

  private async confirmWalletSession(): Promise<boolean> {
    try {
      if (externalChromeSession.hasOpenPage()) {
        if (await externalChromeSession.hasExpiredSessionDialog()) {
          return false
        }
        if (await externalChromeSession.isConfirmedSession()) {
          return true
        }
      }
      const { betfairApiExecutor } = await import('../betfair/BetfairApiExecutor')
      return await betfairApiExecutor.canAccessWallet(null)
    } catch {
      return false
    }
  }

  async updateSessionAfterLogin(): Promise<void> {
    // RC-B01: un login riuscito non è evidenza che la localizzazione sia risolta.
    if (externalChromeSession.isShowingGeolocationRequired()) {
      this.markGeolocationBlocked()
      return
    }
    // RC-B01 (sesta revisione, M-1): un login automatico, o un login dell'utente avviato prima
    // del blocco, non toglie mai un blocco sopraggiunto. Solo un'azione dell'utente successiva
    // al blocco (login esplicito, open, Verificar, ripristino con gate superato) lo fa.
    if (
      this.geolocationBlocked &&
      (this.autoReloginInFlight || this.geolocationBlockedAtEpoch > this.userLoginStartedAtEpoch)
    ) {
      logger.warning('Login concluído com capability BLOCKED (bloqueio posterior ao início do login) — bloqueio mantido', 'BrowserManager')
      return
    }
    const epoch = ++this.statusEpoch
    this.geolocationBlocked = false
    this.setStatus('connected', { url: this.betfairUrl })
    this.startSessionPolling()
    const detected = await this.resolveSessionState()
    if (epoch !== this.statusEpoch) return
    this.setStatus(this.mapDetectedState(detected), { url: this.betfairUrl })
  }

  private async resolveSessionState(currentUrl?: string): Promise<DetectedSessionState> {
    const ses = this.getSession()
    const hasCookies = await hasBetfairSessionCookies(ses, currentUrl)

    if (await this.confirmWalletSession()) {
      return 'connected'
    }

    if (hasCookies) return 'expired'
    return 'disconnected'
  }

  async checkSession(): Promise<BrowserSessionStatus> {
    if (this.geolocationBlocked) {
      // BLOCKED: nessuna promozione a `connected` né login automatico.
      return this.status.status
    }
    // #78: nothing is asked to the house while its refusal is on screen; a page reloaded by the user ends it.
    if (this.accessDenied && (externalChromeSession.isShowingRefusal() || !externalChromeSession.hasOpenPage())) {
      return this.status.status
    }
    const epoch = this.statusEpoch
    const detected = await this.resolveSessionState()
    if (epoch !== this.statusEpoch || this.geolocationBlocked) {
      // Verifica superata da un blocco o da un'azione esplicita: non scrive lo stato.
      return this.status.status
    }
    const mapped = this.mapDetectedState(detected)
    this.setStatus(mapped, { url: this.betfairUrl })
    if (mapped !== 'connected') {
      await this.maybeAutoRelogin(mapped)
    }
    return this.status.status
  }

  private mapDetectedState(detected: DetectedSessionState): BrowserSessionStatus {
    switch (detected) {
      case 'connected':
        return 'connected'
      case 'expired':
        return 'expired'
      default:
        return 'disconnected'
    }
  }

  private async updateSessionFromView(): Promise<void> {
    if (!this.view || this.geolocationBlocked) return

    const epoch = this.statusEpoch
    const url = this.view.webContents.getURL()
    let detected = await this.resolveSessionState(url)

    if (url && isBetfairExchangeUrl(url) && detected !== 'connected') {
      await delay(1500)
      detected = await this.resolveSessionState(url)
    }
    if (epoch !== this.statusEpoch || this.geolocationBlocked) return

    const status = this.mapDetectedState(detected)

    this.setStatus(status, { url })

    if (status === 'connected') {
      await this.persistSessionData()
      await delay(200)
      await this.persistSessionData()
      logger.info('Sessão Betfair detectada', 'BrowserManager')
    } else if (status === 'expired') {
      logger.warning('Sessão Betfair expirada — login necessário', 'BrowserManager')
      await this.maybeAutoRelogin(status)
    }
  }

  private async maybeAutoRelogin(status: BrowserSessionStatus): Promise<void> {
    if (!this.autoReloginEnabled || this.geolocationBlocked || this.accessDenied) return
    if (status === 'connected' || status === 'connecting') return
    if (status !== 'expired' && !this.sessionWasConnected) return
    if (!externalChromeSession.isAvailable()) return
    if (this.autoReloginInFlight) return
    if (Date.now() - this.lastAutoReloginAt < BrowserManager.AUTO_RELOGIN_COOLDOWN_MS) return

    // RC-B01 (sesta revisione, M-1): il blocco può arrivare durante ogni await; si ricontrollano
    // blocco ed epoca prima di ogni passo con effetti (dialogo, login).
    const epoch = this.statusEpoch
    const superseded = (): boolean => this.geolocationBlocked || epoch !== this.statusEpoch

    if (externalChromeSession.hasOpenPage()) {
      const showingLoginOrExpired = await externalChromeSession.isShowingLoginOrExpired()
      if (superseded()) return
      if (!showingLoginOrExpired && status !== 'expired') return
    } else if (status !== 'expired') {
      return
    }

    if (superseded() || this.autoReloginInFlight) return
    this.autoReloginInFlight = true
    this.lastAutoReloginAt = Date.now()
    logger.info('Sessão Betfair expirada — iniciando login automático', 'BrowserManager')

    const mine = this.runAutoRelogin(superseded)
    this.autoRelogin = mine
    try {
      await mine
    } finally {
      // After a disconnection another automatic login may already be running.
      if (this.autoRelogin === mine) {
        this.autoRelogin = null
        this.autoReloginInFlight = false
      }
    }
  }

  private async runAutoRelogin(superseded: () => boolean): Promise<BetfairLoginResult | null> {
    try {
      await externalChromeSession.dismissExpiredSessionDialog()
      if (superseded()) {
        logger.info('Login automático cancelado: verificação superada ou capability BLOCKED', 'BrowserManager')
        return null
      }
      const { betfairLoginService } = await import('./BetfairLoginService')
      if (superseded()) {
        logger.info('Login automático cancelado: verificação superada ou capability BLOCKED', 'BrowserManager')
        return null
      }
      const result = await betfairLoginService.loginWithBrowser(this.betfairUrl)
      this.applyLoginResult(result)
      if (result.success && !this.geolocationBlocked) {
        logger.info('Login automático após sessão expirada concluído', 'BrowserManager')
      } else {
        logger.warning(
          `Login automático após sessão expirada falhou: ${
            result.error ?? (this.geolocationBlocked ? GEOLOCATION_BLOCKED_USER_ERROR : 'erro desconhecido')
          }`,
          'BrowserManager'
        )
      }
      return result
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      logger.warning(`Login automático após sessão expirada falhou: ${message}`, 'BrowserManager')
      return { success: false, error: message }
    }
  }

  private startSessionPolling(): void {
    this.stopSessionPolling()
    this.sessionCheckTimer = setInterval(() => {
      void this.checkSession()
      if (externalChromeSession.hasOpenPage()) {
        void externalChromeSession.syncCookiesToElectronPartition().then(() => this.persistSessionData())
      }
    }, BrowserManager.SESSION_POLL_MS)
  }

  private stopSessionPolling(): void {
    if (this.sessionCheckTimer) {
      clearInterval(this.sessionCheckTimer)
      this.sessionCheckTimer = undefined
    }
  }

  async disconnectSession(): Promise<void> {
    this.sessionWasConnected = false
    this.accessDenied = false
    this.statusEpoch++
    this.geolocationBlocked = false
    this.autoReloginEnabled = false
    this.autoReloginInFlight = false
    await externalChromeSession.close()
    const ses = this.getSession()

    try {
      const cookies = await ses.cookies.get({})
      for (const cookie of cookies) {
        const domain = cookie.domain ?? ''
        if (!domain.includes('betfair')) continue
        const scheme = cookie.secure ? 'https' : 'http'
        const host = domain.startsWith('.') ? domain.slice(1) : domain
        const cookieUrl = `${scheme}://${host}${cookie.path ?? '/'}`
        await ses.cookies.remove(cookieUrl, cookie.name)
      }

      await ses.clearAuthCache()
      await ses.clearCache()

      this.setStatus('disconnected', { url: resolveBetfairLoginUrl(this.betfairUrl), error: undefined })
      logger.info('Sessão Betfair desconectada', 'BrowserManager')
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      logger.error(`Falha ao desconectar Betfair: ${message}`, 'BrowserManager')
      this.setStatus('error', { error: message })
    }
  }

  enableNetworkDebug(enabled: boolean): void {
    this.networkDebug = enabled
    if (this.view) {
      networkMonitor.attach(this.view.webContents, enabled)
    }
  }

  getWebContents() {
    return this.view?.webContents ?? null
  }

  getNetworkMonitor() {
    return networkMonitor
  }

  getNetworkRecorder() {
    return betfairNetworkRecorder
  }

  subscribeDiagnosticEntries(listener: (entry: DiagnosticNetworkEntry) => void): () => void {
    return betfairNetworkRecorder.subscribe(listener)
  }

  async startDiagnosticRecording(label?: string): Promise<DiagnosticRecorderStatus> {
    if (!externalChromeSession.isAvailable()) {
      throw new Error('Google Chrome não encontrado — o modo aprendizado grava a rede do Chrome')
    }
    if (!externalChromeSession.hasOpenPage()) {
      const opened = await this.markingRefusal(() => externalChromeSession.openExchange(this.betfairUrl))
      if (opened.geolocationBlocked) {
        this.markGeolocationBlocked(opened.url)
        throw new Error(GEOLOCATION_BLOCKED_USER_ERROR)
      }
      await externalChromeSession.syncCookiesToElectronPartition()
      await this.persistSessionData()
      if (!this.geolocationBlocked) this.startSessionPolling()
    }
    await betfairNetworkRecorder.startRecording(label)
    return betfairNetworkRecorder.getStatus()
  }

  async stopDiagnosticRecording(): Promise<DiagnosticRecorderStatus> {
    await betfairNetworkRecorder.stopRecording()
    return betfairNetworkRecorder.getStatus()
  }

  getDiagnosticRecorderStatus(): DiagnosticRecorderStatus {
    return betfairNetworkRecorder.getStatus()
  }

  getDiagnosticEntries(): DiagnosticNetworkEntry[] {
    return betfairNetworkRecorder.getEntries()
  }

  addDiagnosticMarker(label: string): DiagnosticNetworkEntry {
    return betfairNetworkRecorder.addMarker(label)
  }

  clearDiagnosticEntries(): void {
    betfairNetworkRecorder.clear()
  }

  exportDiagnosticReport(): DiagnosticSessionReport {
    return betfairNetworkRecorder.buildReport()
  }

  exportDiagnosticToFile(): { path: string; report: DiagnosticSessionReport } {
    return betfairNetworkRecorder.exportToFile()
  }

  async shutdownBrowser(): Promise<void> {
    this.stopSessionPolling()
    this.hide()
    try {
      if (externalChromeSession.hasOpenPage()) {
        await externalChromeSession.syncCookiesToElectronPartition()
      }
    } catch {
      // fecha mesmo assim
    }
    await this.persistSessionData()
    await delay(400)
    await this.persistSessionData()
    await externalChromeSession.close()
    this.setStatus(this.status.status, { visible: false })
    logger.info('Navegador Betfair suspenso (sessão preservada)', 'BrowserManager')
  }

  async close(): Promise<void> {
    this.stopSessionPolling()
    this.hide()
    await this.persistSessionData()

    if (this.view) {
      await betfairNetworkRecorder.detach()
      this.view.webContents.close()
      this.view = null
    }

    this.setStatus('disconnected', { visible: false })
    logger.info('Navegador Betfair encerrado', 'BrowserManager')
  }

  isConnected(): boolean {
    return this.status.status === 'connected'
  }
}

export const browserManager = new BrowserManager()
