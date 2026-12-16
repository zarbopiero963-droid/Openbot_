import {
  deriveLinksEndpoint,
  FUTODDS_UPCOMING_POLL_MS,
  getDefaultSettings,
  loadConfig
} from '@config/index'
import { authManager } from '@auth/index'
import { betfairBrowser } from '@browser/index'
import { betfairProvider } from '@betfair/index'
import { betionalProvider, betionalSession } from '../betional/index'
import { ex96Provider, ex96Session } from '../ex96/index'
import { betfairApiExecutor } from '@betfair/BetfairApiExecutor'
import { buildBetfairFootballEventUrl, exchangeUrlForBetfairSite } from '@betfair/betfairSite'
import { futoddsClient } from '@futodds/index'
import { strategyEngine } from '@strategies/index'
import { executionEngine, settlementService, MAGIC_UNMATCHED_REFRESH_MS } from '@execution/index'
import { shouldRunSimulationReconciliation } from '../execution/simulationReconciliation'
import { SimulationReconciliationScheduler } from '../execution/SimulationReconciliationScheduler'
import type { OrderReferenceLookup } from '../execution/OrderReconciliationService'
import { storageManager } from '@storage/index'
import { logger } from '@logging/index'
import { botEngine } from './BotEngine'
import { PROVIDERS, setActiveBookmaker, getActiveBookmaker } from './activeProvider'
import { tipsService } from '../tips/TipsService'
import { magicApiKeyStore, magicMarketsProvider } from '@magicmarkets/index'
import { sanitizeBetfairToMagicMarketMap } from '@tips/betfairMagicMarketMap'
import { sanitizeBetfairToBetdexMarketMap } from '@tips/betfairBetdexMarketMap'
import { sanitizeBetfairToFourcastersMarketMap } from '@tips/betfairFourcastersMarketMap'
import {
  betdexAppIdFromWalletId,
  betdexCredentialStore,
  betdexProvider,
  validateBetdexWalletId
} from '@betdex/index'
import {
  FOURCASTERS_BRANDS,
  FOURCASTERS_BRAND_IDS,
  fourcastersApis,
  fourcastersCredentialStores,
  fourcastersProviders,
  isFourcastersBrand,
  type FourcastersBrandId
} from '@fourcasters/index'
import { telegramCredentialStore, telegramNotifier } from '@telegram/index'
import {
  BOOKMAKERS,
  HOUSE_SITE_HOST,
  bookmakerLabel,
  houseGameLink,
  isApiExchange,
  isBookmaker,
  usesHouseLinks,
  type ApiExchange
} from '@bolt-types/houses'
import type {
  AppSettings,
  BetRecord,
  BetfairLoginResult,
  Bookmaker,
  DashboardStats,
  DiagnosticReport,
  Game,
  LogEntry,
  BetfairSite,
  OperationMode,
  SessionInfo,
  Strategy
} from '@bolt-types/index'
import { app, BrowserWindow, shell } from 'electron'

export class AppOrchestrator {
  private config = loadConfig()
  private settings: AppSettings | null = null
  private bookmaker: Bookmaker | null = null
  private initialized = false
  private unmatchedRefreshTimer: ReturnType<typeof setTimeout> | null = null
  private unmatchedRefreshStarted = false
  private readonly simulationReconciliation = new SimulationReconciliationScheduler(
    () => shouldRunSimulationReconciliation(this.bookmaker),
    async () => {
      const report = await executionEngine.reconcileSimulationOrders(storageManager)
      if (report.expired && report.expired > 0) this.broadcastBetsUpdated()
      if (report.scanned > 0) {
        logger.info(`Riconciliazione SIM: ${report.reconciled}/${report.scanned} recuperati, ${report.unresolved} ancora incerti`, 'AppOrchestrator')
      }
    },
    (error) => logger.warning(`Riconciliazione SIM non completata: ${error instanceof Error ? error.message : String(error)}`, 'AppOrchestrator'),
    15000
  )
  // REAL recovery is deliberately enabled only for BetDEX, whose native lookup
  // validates wallet, provider market/outcome and the original requested stake.
  // It runs GET-only and is kept separate from the SIM expiry/reconciliation loop.
  private readonly realOrderReconciliation = new SimulationReconciliationScheduler(
    () => this.bookmaker === 'betdex' && executionEngine.getMode() === 'REAL' && betdexProvider.isConnected(),
    async () => {
      const report = await executionEngine.reconcileRealOrders(storageManager, betdexProvider as unknown as OrderReferenceLookup)
      if (report.scanned > 0) {
        logger.info(`Riconciliazione REAL read-only BetDEX: ${report.reconciled}/${report.scanned} recuperati, ${report.unresolved} ancora incerti`, 'AppOrchestrator')
        this.broadcastBetsUpdated()
      }
    },
    (error) => logger.warning(`Riconciliazione REAL read-only non completata: ${error instanceof Error ? error.message : String(error)}`, 'AppOrchestrator'),
    15000
  )

  async initialize(): Promise<void> {
    if (this.initialized) return

    const userDataPath = app.getPath('userData')
    authManager.initialize(userDataPath)
    magicApiKeyStore.initialize(userDataPath)
    betdexCredentialStore.initialize(userDataPath)
    for (const brand of FOURCASTERS_BRAND_IDS) fourcastersCredentialStores[brand].initialize(userDataPath)
    telegramCredentialStore.initialize(userDataPath)
    betfairApiExecutor.setSiteUrl(this.config.betfairUrl)

    const dbStatus = await storageManager.initialize(userDataPath)
    if (!dbStatus.initialized) {
      logger.error(
        `SQLite indispon√≠vel: ${dbStatus.error ?? 'erro desconhecido'}. Usando modo degradado (sem persist√™ncia).`,
        'AppOrchestrator'
      )
      this.settings = getDefaultSettings()
    } else {
      this.settings = await storageManager.getSettings()
    }

    executionEngine.setMode(this.settings.defaultMode)
    logger.setMinLevel(this.settings.logLevel)
    strategyEngine.loadStrategies([])

    authManager.subscribe((session) => {
      if (!session.authorized) {
        this.broadcastAuthWarning()
        botEngine.stop()
        betfairBrowser.setAutoReloginEnabled(false)
        betionalSession.setAutoReloginEnabled(false)
        ex96Session.setAutoReloginEnabled(false)
      }
    })

    if (dbStatus.initialized) {
      this.startUnmatchedRefresh()
    }

    logger.info('OpenBot inicializado', 'AppOrchestrator')
    this.initialized = true
  }

  async setupBetfairBrowser(mainWindow: BrowserWindow): Promise<void> {
    betfairBrowser.setMainWindow(mainWindow)
    betfairBrowser.setBetfairUrl(this.config.betfairUrl)
    betfairBrowser.enableNetworkDebug(this.settings?.browserNetworkDebug ?? false)

    betfairBrowser.subscribe((status) => {
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) {
          win.webContents.send('betfair:status', status)
        }
      }
    })

    betionalSession.subscribe((status) => {
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) {
          win.webContents.send('betional:status', status)
        }
      }
    })

    ex96Session.subscribe((status) => {
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) {
          win.webContents.send('ex96:status', status)
        }
      }
    })

    betfairBrowser.subscribeDiagnosticEntries((entry) => {
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) {
          win.webContents.send('betfair:diagnostic-entry', entry)
        }
      }
    })

    logger.info('BetfairBrowser configurado', 'AppOrchestrator')
  }

  private broadcastBetsUpdated(): void {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) win.webContents.send('bets:updated')
    }
  }

  private startUnmatchedRefresh(): void {
    if (this.unmatchedRefreshStarted) return
    this.unmatchedRefreshStarted = true

    const run = async () => {
      try {
        const updated = await settlementService.refreshUnmatchedBets(storageManager)
        if (updated > 0) this.broadcastBetsUpdated()
      } catch (err) {
        logger.warning(
          `Falha ao atualizar apostas unmatched: ${err instanceof Error ? err.message : String(err)}`,
          'AppOrchestrator'
        )
      } finally {
        this.unmatchedRefreshTimer = setTimeout(() => {
          void run()
        }, MAGIC_UNMATCHED_REFRESH_MS)
      }
    }

    void run()
    logger.info('Atualiza√ß√£o autom√°tica de apostas unmatched ligada', 'AppOrchestrator')
  }

  private startSimulationReconciliation(): void {
    if (this.simulationReconciliation.isRunning()) return
    this.simulationReconciliation.start()
    logger.info('Riconciliazione automatica SIM attiva (intervallo 15s)', 'AppOrchestrator')
  }

  private stopSimulationReconciliation(): void {
    this.simulationReconciliation.stop()
  }

  private refreshRealOrderReconciliation(): void {
    if (this.bookmaker === 'betdex' && executionEngine.getMode() === 'REAL' && betdexProvider.isConnected()) {
      if (!this.realOrderReconciliation.isRunning()) {
        this.realOrderReconciliation.start()
        logger.info('Riconciliazione REAL read-only BetDEX attiva (intervallo 15s)', 'AppOrchestrator')
      }
    } else {
      this.realOrderReconciliation.stop()
    }
  }

  private broadcastAuthWarning(): void {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        win.webContents.send('auth:unauthorized')
      }
    }
  }

  getBookmaker(): Bookmaker | null {
    return this.bookmaker
  }

  async selectBookmaker(bookmaker: Bookmaker): Promise<OperationMode> {
    if (!isBookmaker(bookmaker)) {
      throw new Error('Casa de apostas inv√°lida')
    }
    if (botEngine.isRunning()) this.stopBot()

    // Serialize provider-scope changes with placement, cancellation and reconciliation.
    // A bookmaker switch must never occur between a SIM market read and its ledger/status writes.
    const updateBookmakerScope = async () => {
      this.bookmaker = bookmaker
      setActiveBookmaker(bookmaker)
      storageManager.setBookmaker(bookmaker)
      authManager.setBookmaker(bookmaker)
      futoddsClient.stopPolling()
      futoddsClient.stopUpcomingPolling()
      futoddsClient.setCachedGames([])
      futoddsClient.setCachedUpcomingGames([])

      const settings = await storageManager.getSettings()
      this.settings = settings
      executionEngine.setMode(settings.defaultMode)
      this.realOrderReconciliation.stop()
      if (shouldRunSimulationReconciliation(this.bookmaker)) this.startSimulationReconciliation()
      else this.stopSimulationReconciliation()
      logger.setMinLevel(settings.logLevel)
      strategyEngine.loadStrategies(await storageManager.getStrategies())
      return settings
    }
    const selectedSettings = storageManager.isInitialized()
      ? await storageManager.withOrderExecutionLock(updateBookmakerScope)
      : await updateBookmakerScope()
    tipsService.stop()
    tipsService.start()

    const restored = await authManager.restoreSession(this.config.futoddsApiEndpoint)
    if (restored.valid) {
      const token = await authManager.getStoredToken()
      if (token) {
        await futoddsClient.fetchLiveGames(this.config.futoddsApiEndpoint, token)
        this.startUpcomingCatalog(token)
      }
    }
    authManager.startPeriodicRefresh(
      this.config.futoddsApiEndpoint,
      selectedSettings.authRefreshInterval
    )

    for (const other of BOOKMAKERS) {
      if (other !== bookmaker && isApiExchange(other)) await PROVIDERS[other].disconnect()
    }

    if (bookmaker === 'betional') {
      await betionalSession.ensureSession()
      if (betionalSession.getStatus().status === 'connected') {
        betionalProvider.invalidateBalanceCache()
      }
      await betionalProvider.connect()
      if (selectedSettings.autoStartBot && authManager.isAuthorized() && !botEngine.isRunning()) {
        try {
          await this.startBot()
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err)
          logger.warning(`Auto-start do bot falhou: ${message}`, 'AppOrchestrator')
        }
      }
    } else if (bookmaker === 'ex96') {
      await ex96Session.ensureSession()
      if (ex96Session.getStatus().status === 'connected') {
        ex96Provider.invalidateBalanceCache()
      }
      await ex96Provider.connect()
      if (selectedSettings.autoStartBot && authManager.isAuthorized() && !botEngine.isRunning()) {
        try {
          await this.startBot()
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err)
          logger.warning(`Auto-start do bot falhou: ${message}`, 'AppOrchestrator')
        }
      }
    } else if (bookmaker === 'betfair') {
      this.applyBetfairSite(selectedSettings.betfairSite)
      betfairBrowser.enableNetworkDebug(selectedSettings.browserNetworkDebug)
      await betfairBrowser.ensureSession()
      if (betfairBrowser.getStatus().status === 'connected') {
        betfairProvider.invalidateBalanceCache()
      }
      await betfairProvider.connect()
      if (selectedSettings.autoStartBot && authManager.isAuthorized() && !botEngine.isRunning()) {
        try {
          await this.startBot()
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err)
          logger.warning(`Auto-start do bot falhou: ${message}`, 'AppOrchestrator')
        }
      }
    } else {
      const hasCredentials = this.hasApiCredentials(bookmaker)
      if (hasCredentials) {
        try {
          await PROVIDERS[bookmaker].connect()
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err)
          logger.warning(`${bookmakerLabel(bookmaker)}: ${message}`, 'AppOrchestrator')
        }
      }
      if (
        selectedSettings.autoStartBot &&
        authManager.isAuthorized() &&
        hasCredentials &&
        !botEngine.isRunning()
      ) {
        try {
          await this.startBot()
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err)
          logger.warning(`Auto-start do bot falhou: ${message}`, 'AppOrchestrator')
        }
      }
    }

    this.refreshRealOrderReconciliation()
    logger.info(`Casa ativa: ${bookmakerLabel(bookmaker)}`, 'AppOrchestrator')
    return executionEngine.getMode()
  }

  private hasApiCredentials(bookmaker: Bookmaker): boolean {
    if (bookmaker === 'magicmarkets') return magicApiKeyStore.hasStoredKey()
    if (bookmaker === 'betdex') return betdexCredentialStore.hasStoredCredentials()
    if (isFourcastersBrand(bookmaker)) return fourcastersCredentialStores[bookmaker].hasStoredCredentials()
    return false
  }

  private missingCredentialsMessage(bookmaker: ApiExchange): string {
    switch (bookmaker) {
      case 'magicmarkets':
        return 'Informe a chave da API Magic Markets em Configura√ß√µes.'
      case 'betdex':
        return 'Informe o Wallet ID e a API Key da BetDEX em Configura√ß√µes.'
      case 'fourcasters':
      case 'golazo':
        return `Informe o usu√°rio e a senha da ${FOURCASTERS_BRANDS[bookmaker].label} em Configura√ß√µes.`
    }
  }

  getBetionalStatus() {
    return betionalSession.getStatus()
  }

  async openBetionalBrowser() {
    return betionalSession.open()
  }

  async checkBetionalSession() {
    return betionalSession.checkSession()
  }

  async disconnectBetional() {
    await betionalSession.disconnectSession()
    betionalProvider.clearMarketCache()
    betionalProvider.invalidateBalanceCache()
  }

  async loginBetionalBrowser() {
    return betionalSession.loginWithBrowser()
  }

  getEx96Status() {
    return ex96Session.getStatus()
  }

  async openEx96Browser() {
    return ex96Session.open()
  }

  async checkEx96Session() {
    return ex96Session.checkSession()
  }

  async disconnectEx96() {
    await ex96Session.disconnectSession()
    ex96Provider.clearMarketCache()
    ex96Provider.invalidateBalanceCache()
  }

  async loginEx96Browser() {
    return ex96Session.loginWithBrowser()
  }

  getBetfairStatus() {
    return betfairBrowser.getStatus()
  }

  async openBetfairBrowser() {
    return betfairBrowser.open()
  }

  async openBetfairEvent(eventId: string) {
    if (this.bookmaker !== 'betfair') {
      throw new Error('A sess√£o Betfair n√£o est√° ativa nesta casa.')
    }
    const url = buildBetfairFootballEventUrl(eventId, this.config.betfairUrl)
    return betfairBrowser.openEvent(url)
  }

  async openMonitoredGame(gameId: string): Promise<void> {
    if (this.bookmaker === 'betional') {
      const { live, upcoming } = this.listMonitoredGames()
      const game = [...live, ...upcoming].find((item) => item.id === gameId)
      const url = game?.betionalEventUrl ?? (game?.betionalEventId
        ? `https://betional.com/sport/football/event/${encodeURIComponent(game.betionalEventId)}`
        : undefined)
      if (!url) throw new Error('Este jogo n√£o tem p√°gina na Betional.')
      await betionalSession.openEvent(url)
      return
    }
    if (this.bookmaker === 'ex96') {
      await ex96Session.openEvent(gameId)
      return
    }
    if (isApiExchange(this.bookmaker)) {
      const label = bookmakerLabel(this.bookmaker)
      const { live, upcoming } = this.listMonitoredGames()
      const game = [...live, ...upcoming].find((item) => item.id === gameId)
      const url = game ? houseGameLink(game, this.bookmaker).url : undefined
      const allowedHost = HOUSE_SITE_HOST[this.bookmaker]
      if (!url) {
        throw new Error(`Este jogo n√£o tem p√°gina na ${label}.`)
      }
      let host = ''
      try {
        host = new URL(url).hostname.toLowerCase()
      } catch {
        throw new Error(`Link da ${label} inv√°lido.`)
      }
      if (host !== allowedHost && !host.endsWith(`.${allowedHost}`)) {
        throw new Error(`Link da ${label} inv√°lido.`)
      }
      await shell.openExternal(url)
      return
    }
    await this.openBetfairEvent(gameId)
  }

  showBetfairBrowser(bounds: { x: number; y: number; width: number; height: number }) {
    betfairBrowser.show(bounds)
  }

  hideBetfairBrowser() {
    betfairBrowser.hide()
  }

  async checkBetfairSession() {
    return betfairBrowser.checkSession()
  }

  async disconnectBetfair() {
    await betfairBrowser.disconnectSession()
    betfairProvider.clearMarketCache()
    betfairProvider.invalidateBalanceCache()
  }

  async persistBetfairSession(): Promise<void> {
    await betfairBrowser.shutdownBrowser()
  }

  async loginBetfairBrowser(): Promise<BetfairLoginResult> {
    const result = await betfairBrowser.loginWithBrowser()

    if (result.success) {
      betfairProvider.invalidateBalanceCache()
      await betfairProvider.connect()
      logger.info('Login Betfair via navegador conclu√≠do', 'AppOrchestrator')
    } else {
      logger.warning(`Login Betfair falhou: ${result.error ?? 'erro'}`, 'AppOrchestrator')
    }

    return result
  }

  startUpcomingCatalog(token: string): void {
    futoddsClient.startUpcomingPolling(
      this.config.futoddsUpcomingEndpoint,
      token,
      FUTODDS_UPCOMING_POLL_MS,
      () => {
        for (const window of BrowserWindow.getAllWindows()) {
          if (!window.isDestroyed()) window.webContents.send('tips:updated')
        }
      }
    )
  }

  getConfig() {
    return {
      appName: this.config.appName,
      appSubtitle: this.config.appSubtitle,
      futoddsApiEndpoint: this.config.futoddsApiEndpoint,
      futoddsUpcomingEndpoint: this.config.futoddsUpcomingEndpoint,
      betfairUrl: this.config.betfairUrl
    }
  }

  async getSettings(): Promise<AppSettings> {
    if (!this.settings) {
      this.settings = await storageManager.getSettings()
    }
    return { ...this.settings }
  }

  private applyBetfairSite(site: BetfairSite): void {
    const url = exchangeUrlForBetfairSite(site === 'com' ? 'com' : 'br')
    this.config = { ...this.config, betfairUrl: url }
    betfairApiExecutor.setSiteUrl(url)
    betfairBrowser.setBetfairUrl(url)
  }

  async saveSettings(partial: Partial<AppSettings>): Promise<AppSettings> {
    const previousSite = this.settings?.betfairSite
    const toSave: Partial<AppSettings> = { ...partial }
    if (partial.betfairToMagicMarketMap !== undefined) {
      toSave.betfairToMagicMarketMap = sanitizeBetfairToMagicMarketMap(partial.betfairToMagicMarketMap)
    }
    if (partial.betfairToBetdexMarketMap !== undefined) {
      toSave.betfairToBetdexMarketMap = sanitizeBetfairToBetdexMarketMap(partial.betfairToBetdexMarketMap)
    }
    if (partial.betfairToFourcastersMarketMap !== undefined) {
      toSave.betfairToFourcastersMarketMap = sanitizeBetfairToFourcastersMarketMap(
        partial.betfairToFourcastersMarketMap
      )
    }
    if (partial.betfairToGolazoMarketMap !== undefined) {
      toSave.betfairToGolazoMarketMap = sanitizeBetfairToFourcastersMarketMap(partial.betfairToGolazoMarketMap)
    }
    await storageManager.saveSettings(toSave)
    this.settings = await storageManager.getSettings()
    if (partial.logLevel) logger.setMinLevel(partial.logLevel)
    if (partial.betfairSite && partial.betfairSite !== previousSite) {
      this.applyBetfairSite(this.settings.betfairSite)
      try {
        await betfairBrowser.reopenExchangeIfVisible()
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        logger.warning(`Falha ao abrir o site Betfair escolhido: ${message}`, 'AppOrchestrator')
      }
      logger.info(
        `Site Betfair: ${this.settings.betfairSite === 'com' ? 'betfair.com' : 'betfair.bet.br'}`,
        'AppOrchestrator'
      )
    }
    return { ...this.settings }
  }

  getSession(): SessionInfo {
    return authManager.getSession()
  }

  async getDashboardStats(): Promise<DashboardStats> {
    const browserStatus = betfairBrowser.getStatus()
    const betionalStatus = betionalSession.getStatus()
    const ex96Status = ex96Session.getStatus()
    const futoddsAuthorized = authManager.isAuthorized()
    const liveCache = futoddsClient.getCachedGames()

    const apiHouse = isApiExchange(this.bookmaker)
    const betionalHouse = this.bookmaker === 'betional'
    const ex96House = this.bookmaker === 'ex96'
    if (
      liveCache.length > 0 ||
      browserStatus.status === 'connected' ||
      betionalStatus.status === 'connected' ||
      ex96Status.status === 'connected' ||
      apiHouse
    ) {
      void settlementService.settleOpenBets(storageManager, liveCache)
    }
    const provider = PROVIDERS[this.bookmaker ?? 'betfair']
    void provider.getBalance()

    await this.ensureHouseLinks()
    const games = this.listMonitoredGames()

    const houseConnected = betionalHouse
      ? betionalStatus.status === 'connected'
      : ex96House
        ? ex96Status.status === 'connected'
        : apiHouse
          ? provider.isConnected()
          : browserStatus.status === 'connected'

    return {
      futoddsStatus: futoddsAuthorized ? 'connected' : 'disconnected',
      betfairStatus: houseConnected ? 'connected' : 'disconnected',
      mode: executionEngine.getMode(),
      balance: provider.getCachedBalance(),
      activeStrategies: strategyEngine.getActiveStrategies().length,
      monitoredGames: games.live.length,
      operationsToday: await storageManager.getOperationsTodayCount(),
      profitLossToday: await storageManager.getProfitLossToday(),
      liveGames: games.live,
      upcomingGames: games.upcoming
    }
  }

  async getMonitoredGames(): Promise<{ live: Game[]; upcoming: Game[] }> {
    if (futoddsClient.getCachedUpcomingGames().length === 0) {
      const token = await authManager.getStoredToken()
      if (token) {
        await futoddsClient.fetchUpcomingGames(this.config.futoddsUpcomingEndpoint, token)
      }
    }
    await this.ensureHouseLinks()
    return this.listMonitoredGames()
  }

  /** Exchanges por API s√≥ operam jogos com link da casa no endpoint de links da Futodds. */
  private async ensureHouseLinks(): Promise<void> {
    if (!usesHouseLinks(this.bookmaker)) return
    const token = await authManager.getStoredToken()
    if (!token) return
    await futoddsClient.enrichHouseLinks(
      deriveLinksEndpoint(this.config.futoddsApiEndpoint),
      token
    )
  }

  private listMonitoredGames(): { live: Game[]; upcoming: Game[] } {
    const live = futoddsClient.getCachedGames().map(toDashboardGame)
    const liveIds = new Set(live.map((game) => String(game.id)))
    const upcoming = futoddsClient
      .getCachedUpcomingGames()
      .filter((game) => !liveIds.has(String(game.id)))
      .map(toDashboardGame)

    const house = this.bookmaker
    const filterHouse = usesHouseLinks(house)
      ? (games: Game[]) => games.filter((game) => Boolean(houseGameLink(game, house).id))
      : (games: Game[]) => games

    const liveFiltered = filterHouse(live)
    const upcomingFiltered = filterHouse(upcoming)

    liveFiltered.sort(
      (a, b) => (b.minute ?? 0) - (a.minute ?? 0) || a.homeTeam.localeCompare(b.homeTeam)
    )
    upcomingFiltered.sort((a, b) => {
      const kickoffA = a.kickoffAt ? Date.parse(a.kickoffAt) : Number.POSITIVE_INFINITY
      const kickoffB = b.kickoffAt ? Date.parse(b.kickoffAt) : Number.POSITIVE_INFINITY
      return kickoffA - kickoffB || a.homeTeam.localeCompare(b.homeTeam)
    })

    return { live: liveFiltered, upcoming: upcomingFiltered }
  }

  getLogs(): LogEntry[] {
    return logger.getHistory()
  }

  setOperationMode(mode: OperationMode): void {
    if (!authManager.isAuthorized()) {
      logger.warning('Modo n√£o alterado ‚Äî autoriza√ß√£o Futodds inv√°lida', 'AppOrchestrator')
      return
    }
    executionEngine.setMode(mode)
    if (shouldRunSimulationReconciliation(this.bookmaker)) this.startSimulationReconciliation()
    else this.stopSimulationReconciliation()
    this.refreshRealOrderReconciliation()
    logger.info(`Modo alterato per ${mode}`, 'AppOrchestrator')
  }

  getOperationMode(): OperationMode {
    return executionEngine.getMode()
  }

  isBotRunning(): boolean {
    return botEngine.isRunning()
  }

  async startBot(): Promise<void> {
    if (!this.bookmaker) {
      throw new Error('Escolha a casa de apostas antes de iniciar o bot.')
    }
    if (!authManager.isAuthorized()) {
      throw new Error('Informe o token Futodds em Configura√ß√µes.')
    }
    if (this.bookmaker === 'betional') {
      await this.ensureBetionalLoginForBot()
      await this.ensureHouseLinks()
    } else if (this.bookmaker === 'ex96') {
      await this.ensureEx96LoginForBot()
    } else if (isApiExchange(this.bookmaker)) {
      if (!this.hasApiCredentials(this.bookmaker)) {
        throw new Error(this.missingCredentialsMessage(this.bookmaker))
      }
      await PROVIDERS[this.bookmaker].connect()
      await this.ensureHouseLinks()
    } else {
      await this.ensureBetfairLoginForBot()
    }
    this.refreshRealOrderReconciliation()
    const settings = await this.getSettings()
    await botEngine.start(this.config.futoddsApiEndpoint, settings)
  }

  stopBot(): void {
    botEngine.stop()
    betfairBrowser.setAutoReloginEnabled(false)
    betionalSession.setAutoReloginEnabled(false)
    ex96Session.setAutoReloginEnabled(false)
  }

  private async ensureEx96LoginForBot(): Promise<void> {
    ex96Session.setAutoReloginEnabled(true)
    if (ex96Session.getStatus().status !== 'connected') {
      await ex96Session.checkSession()
    }
    if (ex96Session.getStatus().status === 'connected') {
      await ex96Provider.connect()
      return
    }

    logger.info('Bot iniciando ‚Äî sess√£o 96EX ausente ou expirada, fazendo login', 'AppOrchestrator')
    const result = await ex96Session.loginWithBrowser()
    if (!result.success) {
      ex96Session.setAutoReloginEnabled(false)
      throw new Error(result.error ?? 'N√£o foi poss√≠vel fazer login na 96EX')
    }
    if (ex96Session.getStatus().status !== 'connected') {
      ex96Session.setAutoReloginEnabled(false)
      throw new Error('Sess√£o 96EX n√£o confirmada. Fa√ßa login na janela do Chrome.')
    }
    await ex96Provider.connect()
  }

  private async ensureBetionalLoginForBot(): Promise<void> {
    betionalSession.setAutoReloginEnabled(true)
    if (betionalSession.getStatus().status !== 'connected') {
      await betionalSession.checkSession()
    }
    if (betionalSession.getStatus().status === 'connected') return

    logger.info('Bot iniciando ‚Äî sess√£o Betional ausente ou expirada, fazendo login', 'AppOrchestrator')
    const result = await betionalSession.loginWithBrowser()
    if (!result.success) {
      betionalSession.setAutoReloginEnabled(false)
      throw new Error(result.error ?? 'N√£o foi poss√≠vel fazer login na Betional')
    }
    if (betionalSession.getStatus().status !== 'connected') {
      betionalSession.setAutoReloginEnabled(false)
      throw new Error('Sess√£o Betional n√£o confirmada. Fa√ßa login na janela do Chrome.')
    }
  }

  private async ensureBetfairLoginForBot(): Promise<void> {
    betfairBrowser.setAutoReloginEnabled(true)
    if (betfairBrowser.getStatus().status !== 'connected') {
      await betfairBrowser.checkSession()
    }
    if (betfairBrowser.getStatus().status === 'connected') {
      return
    }

    logger.info('Bot iniciando ‚Äî sess√£o Betfair ausente ou expirada, fazendo login', 'AppOrchestrator')
    const result = await betfairBrowser.loginWithBrowser()
    if (!result.success) {
      betfairBrowser.setAutoReloginEnabled(false)
      throw new Error(result.error ?? 'N√£o foi poss√≠vel fazer login na Betfair')
    }

    betfairProvider.invalidateBalanceCache()
    await betfairProvider.connect()
  }

  listTipSources() {
    return tipsService.listSources()
  }

  listTips() {
    return tipsService.listTips()
  }

  setTipEnabled(id: string, enabled: boolean) {
    return tipsService.setTipEnabled(id, enabled)
  }

  deleteTips(ids: string[]) {
    return tipsService.deleteTips(ids)
  }

  saveTipSource(input: Parameters<typeof tipsService.saveSource>[0]) {
    return tipsService.saveSource(input)
  }

  deleteTipSource(id: string) {
    return tipsService.deleteSource(id)
  }

  refreshTipSource(id: string) {
    return tipsService.refreshSource(id)
  }

  refreshAllTips() {
    return tipsService.refreshEnabledSources()
  }

  async getStrategies¢Îi∫€k∫wµÁ_∫Yh∫⁄n∂∆Øy€h˛iÌ˝¯•zœ‹¢jh≤*?¢Îi∫ﬂ€j»_j*Ïµ⁄.∂‹mFÈ‹jﬂÊûﬂﬂäW¨˝ &¶ã"£˙.∂õ≠˝∂¨Öˆ¢ÆÀ]¢Îm∆€hæ'∞∂ü∫Yh∫⁄n∂äÓ±Ë^iŸı”OÊûﬂﬂäW¨˝ &¶ã"£˙.∂õ≠˝∂¨Öˆ¢ÆÀ]¢Îm∆ﬂÌj)g◊M?ö{~)^≥˜(öö,äèË∫⁄n∑ˆ⁄≤⁄äª-vã≠∑m¢¯û¬ñ´∂ ä