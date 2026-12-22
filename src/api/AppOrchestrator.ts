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
import { OrderResolutionService } from '@execution/OrderResolutionService'
import { setSimulationClosing } from '@execution/SimulationOrderAdapter'
import { killSwitch, type KillSwitchState } from '@execution/killSwitch'
import { realGate } from '@execution/realGate'
import { shouldRunSimulationReconciliation } from '../execution/simulationReconciliation'
import { SimulationReconciliationScheduler } from '../execution/SimulationReconciliationScheduler'
import { selectRealReconciliationLookup, type RealReconciliationCandidate } from './realOrderReconciliationTarget'
import { storageManager } from '@storage/index'
import { logger } from '@logging/index'
import { botEngine } from './BotEngine'
import { getActiveProvider } from './activeProvider'
import { PROVIDERS, setActiveBookmaker, getActiveBookmaker } from './activeProvider'
import { tipsService } from '../tips/TipsService'
import { tipUrlVault } from '../tips/TipUrlVault'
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
import { redactError, registerStoredSecrets, storageBackend, withRedactedTexts, type SaveResult } from '@secrets/index'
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
  DiagnosticExportResult,
  CredentialInventory,
  CredentialSaveResult,
  CredentialStatus,
  AppSettings,
  BackupInfo,
  BackupStatus,
  BetRecord,
  BetfairLoginResult,
  Bookmaker,
  DashboardStats,
  DiagnosticReport,
  Game,
  LogEntry,
  BetfairSite,
  OperationMode,
  OrderEvent,
  OrderResolutionProposal,
  OrderResolutionRequest,
  OrderResolutionResult,
  OrderToReview,
  SessionInfo,
  Strategy,
  RealGateState
} from '@bolt-types/index'
import { app, BrowserWindow } from 'electron'
import { join } from 'path'
import { openOfficialLink } from '../browser/officialLinks'
import { isRecordableHouse } from '../browser/networkHouses'
import { networkRecorder } from '../browser/NetworkRecorder'
import { deleteAllRecordings, removeOldRecordings, saveRecording } from '../browser/recordingFiles'

/** How often an activation made by another process is noticed while idle (every mutation checks it anyway). */
const KILL_SWITCH_POLL_MS = 2000
const LIVE_CONFIRMATION_PHRASE = 'ATIVAR LIVE'
const RESTORE_CONFIRMATION_PHRASE = 'RESTAURAR'
const BACKUP_CHECK_MS = 60 * 60 * 1000

export class AppOrchestrator {
  private config = loadConfig()
  private settings: AppSettings | null = null
  private bookmaker: Bookmaker | null = null
  private initialized = false
  private unmatchedRefreshTimer: ReturnType<typeof setTimeout> | null = null
  private unmatchedRefreshStarted = false
  private killSwitchTimer: ReturnType<typeof setInterval> | null = null
  private backupTimer: ReturnType<typeof setInterval> | null = null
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
  // REAL recovery is deliberately enabled only for reviewed native lookups (BetDEX: wallet,
  // provider market/outcome and requested stake; Magic Markets, RC-R01: tracked request_uuid).
  // It runs GET-only and is kept separate from the SIM expiry/reconciliation loop.
  private readonly realOrderReconciliation = new SimulationReconciliationScheduler(
    () => this.realReconciliationLookup() !== null,
    async () => {
      const provider = this.realReconciliationLookup()
      if (!provider) return
      const report = await executionEngine.reconcileRealOrders(storageManager, provider)
      if (report.scanned > 0) {
        logger.info(`Riconciliazione REAL read-only ${bookmakerLabel(provider.bookmaker)}: ${report.reconciled}/${report.scanned} recuperati, ${report.unresolved} ancora incerti`, 'AppOrchestrator')
        this.broadcastBetsUpdated()
      }
    },
    (error) => logger.warning(`Riconciliazione REAL read-only non completata: ${error instanceof Error ? error.message : String(error)}`, 'AppOrchestrator'),
    15000
  )

  async initialize(): Promise<void> {
    if (this.initialized) return
    setSimulationClosing(false)

    const userDataPath = app.getPath('userData')
    authManager.initialize(userDataPath)
    magicApiKeyStore.initialize(userDataPath)
    betdexCredentialStore.initialize(userDataPath)
    for (const brand of FOURCASTERS_BRAND_IDS) fourcastersCredentialStores[brand].initialize(userDataPath)
    telegramCredentialStore.initialize(userDataPath)
    tipUrlVault.initialize(userDataPath)
    storageManager.useSecrets(tipUrlVault, registerStoredSecrets)
    removeOldRecordings(this.recordingsDirectory())
    this.logCredentialInventory()
    betfairApiExecutor.setSiteUrl(this.config.betfairUrl)

    killSwitch.subscribe((state) => {
      if (state.active && botEngine.isRunning()) this.stopBot()
      this.broadcastKillSwitch(state)
    })
    const dbStatus = await storageManager.initialize(userDataPath)
    this.killSwitchTimer = setInterval(() => { killSwitch.getState() }, KILL_SWITCH_POLL_MS)
    const persisted = killSwitch.getState()
    if (persisted.active) {
      logger.warning(`Kill switch ativo ao iniciar (${persisted.record?.reason}): nenhuma ordem será enviada`, 'AppOrchestrator')
    }
    if (!dbStatus.initialized) {
      logger.error(
        `SQLite indisponível: ${dbStatus.error ?? 'erro desconhecido'}. Usando modo degradado (sem persistência).`,
        'AppOrchestrator'
      )
      this.settings = getDefaultSettings()
    } else {
      this.settings = await storageManager.getSettings()
    }

    const initialMode = executionEngine.getMode()
    executionEngine.setMode(this.settings.defaultMode, { restore: true })
    this.recordModeChange(initialMode, 'APPLICATION')
    logger.setMinLevel(this.settings.logLevel)
    strategyEngine.loadStrategies([])

    authManager.subscribe((session) => {
      // RC-A01: suspended = no new order (isAuthorized() is false), but the bot stays ready to resume.
      if (!session.authorized && !session.suspended) {
        if (session.tokenRejected && botEngine.isRunning()) {
          killSwitch.trip('AUTH_INVALID', 'Token Futodds recusado pelo servidor com o bot em execução')
        }
        this.broadcastAuthWarning()
        botEngine.stop()
        betfairBrowser.setAutoReloginEnabled(false)
        betionalSession.setAutoReloginEnabled(false)
        ex96Session.setAutoReloginEnabled(false)
      }
    })

    if (dbStatus.initialized) {
      this.startUnmatchedRefresh()
      void this.backupIfDue()
      this.backupTimer = setInterval(() => { void this.backupIfDue() }, BACKUP_CHECK_MS)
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
          win.webContents.send('betfair:status', withRedactedTexts(status))
        }
      }
    })

    betionalSession.subscribe((status) => {
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) {
          win.webContents.send('betional:status', withRedactedTexts(status))
        }
      }
    })

    ex96Session.subscribe((status) => {
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) {
          win.webContents.send('ex96:status', withRedactedTexts(status))
        }
      }
    })

    networkRecorder.subscribe(() => {
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) {
          win.webContents.send('diagnostic:changed')
        }
      }
    })

    logger.info('BetfairBrowser configurado', 'AppOrchestrator')
  }

  private async backupIfDue(): Promise<void> {
    try {
      await storageManager.backupIfDue()
    } catch (error) {
      logger.error(`Cópia de segurança automática não feita: ${redactError(error)}`, 'AppOrchestrator')
    }
  }

  getBackupStatus(): BackupStatus {
    return storageManager.getBackupStatus()
  }

  createBackup(): Promise<BackupInfo> {
    return storageManager.createBackup('manual')
  }

  /** RC-C04: only recorded here. OpenBot closes, and the next start replaces the database before opening it. */
  async restoreBackup(name: string, phrase: string): Promise<void> {
    if (phrase !== RESTORE_CONFIRMATION_PHRASE) throw new Error(`Para restaurar, digite ${RESTORE_CONFIRMATION_PHRASE}.`)
    if (botEngine.isRunning()) throw new Error('Pare o bot antes de restaurar uma cópia.')
    await storageManager.requestRestore(name)
    // The answer reaches the interface first.
    setTimeout(() => app.quit(), 1000)
  }

  getKillSwitch(): KillSwitchState {
    return killSwitch.getState()
  }

  /** Uncertain REAL orders the operator must check before turning the switch off; null = unknown. */
  getUncertainRealOrderCount(): number | null {
    return storageManager.countUncertainRealOrders()
  }

  /** Operator action: effective before returning, the bot is stopped by the kill switch listener. */
  async activateKillSwitch(): Promise<KillSwitchState> {
    return storageManager.activateKillSwitch('MANUAL', 'Ativado pelo operador')
  }

  /** Operator action, explicitly confirmed, for the exact activation shown. The bot stays stopped. */
  async deactivateKillSwitch(activationId: string, confirmed: boolean): Promise<KillSwitchState> {
    if (confirmed !== true) throw new Error('A desativação do kill switch exige confirmação explícita.')
    const state = await storageManager.deactivateKillSwitch(activationId)
    if (state.active) {
      throw new Error('O kill switch continua ativo: houve uma nova ativação ou o estado não pôde ser alterado.')
    }
    return state
  }

  private broadcastKillSwitch(state: KillSwitchState): void {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) win.webContents.send('app:kill-switch-changed', withRedactedTexts(state))
    }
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
    logger.info('Atualização automática de apostas unmatched ligada', 'AppOrchestrator')
  }

  private startSimulationReconciliation(): void {
    if (this.simulationReconciliation.isRunning()) return
    this.simulationReconciliation.start()
    logger.info('Riconciliazione automatica SIM attiva (intervallo 15s)', 'AppOrchestrator')
  }

  private stopSimulationReconciliation(): void {
    this.simulationReconciliation.stop()
  }

  private realReconciliationLookup(): RealReconciliationCandidate | null {
    return selectRealReconciliationLookup(this.bookmaker, executionEngine.getMode(), {
      betdex: betdexProvider,
      magicmarkets: magicMarketsProvider
    })
  }

  private refreshRealOrderReconciliation(): void {
    const provider = this.realReconciliationLookup()
    if (provider) {
      if (!this.realOrderReconciliation.isRunning()) {
        this.realOrderReconciliation.start()
        logger.info(`Riconciliazione REAL read-only ${bookmakerLabel(provider.bookmaker)} attiva (intervallo 15s)`, 'AppOrchestrator')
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
      throw new Error('Casa de apostas inválida')
    }
    if (botEngine.isRunning()) this.stopBot()
    await networkRecorder.discard()

    // Serialize provider-scope changes with placement, cancellation and reconciliation.
    // A bookmaker switch must never occur between a SIM market read and its ledger/status writes.
    const updateBookmakerScope = async () => {
      this.bookmaker = bookmaker
      // Again: one may have started while this was waiting for the orders.
      void networkRecorder.discard()
      setActiveBookmaker(bookmaker)
      storageManager.setBookmaker(bookmaker)
      authManager.setBookmaker(bookmaker)
      futoddsClient.stopPolling()
      futoddsClient.stopUpcomingPolling()
      futoddsClient.setCachedGames([])
      futoddsClient.setCachedUpcomingGames([])

      const settings = await storageManager.getSettings()
      this.settings = settings
      const previousMode = executionEngine.getMode()
      executionEngine.setMode(settings.defaultMode, { restore: true })
      this.recordModeChange(previousMode, 'APPLICATION')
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
    if (storageManager.isInitialized()) {
      // Takes the order lock itself. Repeated before every REAL order: a failure only delays the warning.
      await executionEngine.checkOrphanedOrders(storageManager).catch((error: unknown) =>
        logger.warning(`Verificação das ordens REAL incertas não concluída: ${error instanceof Error ? error.message : String(error)}`, 'AppOrchestrator')
      )
    }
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

    // RC-B03: never an automatic start in REAL, saved or chosen meanwhile. Read when the bot would start.
    // RC-B05 (#78): nor after a refusal of the house, because the start would ask for the login again.
    const refused = (): boolean =>
      bookmaker === 'betional' ? betionalSession.isAccessDenied() : bookmaker === 'ex96' ? ex96Session.isAccessDenied() : bookmaker === 'betfair' && betfairBrowser.isAccessDenied()
    const mayAutoStart = (): boolean => selectedSettings.autoStartBot && executionEngine.getMode() !== 'REAL' && !refused()
    if (selectedSettings.autoStartBot && executionEngine.getMode() === 'REAL') {
      logger.warning('Início automático do bot ignorado: modo REAL', 'AppOrchestrator')
    }
    if (bookmaker === 'betional') {
      await betionalSession.ensureSession()
      if (betionalSession.getStatus().status === 'connected') {
        betionalProvider.invalidateBalanceCache()
      }
      await betionalProvider.connect()
      if (mayAutoStart() && authManager.isAuthorized() && !botEngine.isRunning()) {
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
      if (mayAutoStart() && authManager.isAuthorized() && !botEngine.isRunning()) {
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
      if (mayAutoStart() && authManager.isAuthorized() && !botEngine.isRunning()) {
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
        mayAutoStart() &&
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
        return 'Informe a chave da API Magic Markets em Configurações.'
      case 'betdex':
        return 'Informe o Wallet ID e a API Key da BetDEX em Configurações.'
      case 'fourcasters':
      case 'golazo':
        return `Informe a API Key da ${FOURCASTERS_BRANDS[bookmaker].label} em Configurações.`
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
      throw new Error('A sessão Betfair não está ativa nesta casa.')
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
      if (!url) throw new Error('Este jogo não tem página na Betional.')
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
        throw new Error(`Este jogo não tem página na ${label}.`)
      }
      if (!(await openOfficialLink(url, [allowedHost]))) throw new Error(`Link da ${label} inválido.`)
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
    return betfairBrowser.verifySessionByUser()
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
      logger.info('Login Betfair via navegador concluído', 'AppOrchestrator')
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
    if (partial.defaultMode === 'REAL' && this.settings?.defaultMode !== 'REAL' && killSwitch.isActive()) {
      throw new Error('Kill switch ativo: o modo REAL não pode ser definido como padrão.')
    }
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

  /** RC-D05: account of the house in use, to give it a commission rate of its own; null where the house gives none. */
  getCommissionAccount(): string | null {
    return (this.bookmaker && getActiveProvider().commissionAccount) || null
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

  /** Exchanges por API só operam jogos com link da casa no endpoint de links da Futodds. */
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

  /** REAL needs `confirmed`: only the answer of the user to an explicit question may set it. */
  setOperationMode(mode: OperationMode, confirmed = false): void {
    // RC-A01: while suspended the bot stays on, so leaving REAL must remain possible.
    if (!authManager.isAuthorized() && !(mode === 'SIMULATION' && authManager.getSession().suspended)) {
      logger.warning('Modo não alterado — autorização Futodds inválida', 'AppOrchestrator')
      return
    }
    if (mode === 'REAL' && confirmed !== true) {
      logger.warning('Modo REAL recusado: falta a confirmação explícita', 'AppOrchestrator')
      return
    }
    const previous = executionEngine.getMode()
    if (executionEngine.setMode(mode) === false) return
    this.recordModeChange(previous, 'OPERATOR')
    if (shouldRunSimulationReconciliation(this.bookmaker)) this.startSimulationReconciliation()
    else this.stopSimulationReconciliation()
    this.refreshRealOrderReconciliation()
    logger.info(`Modo alterato per ${mode}`, 'AppOrchestrator')
  }

  private recordModeChange(previous: OperationMode, source: 'OPERATOR' | 'APPLICATION'): void {
    const mode = executionEngine.getMode()
    if (mode === previous) return
    void storageManager.recordModeChange(previous, mode, source).catch((error: unknown) => {
      logger.error(`Mudança de modo não registrada no histórico: ${error instanceof Error ? error.message : String(error)}`, 'AppOrchestrator')
    })
  }

  getRealGate(): RealGateState {
    return realGate.getState()
  }

  /**
   * LIVE is a precondition of REAL, OFF by default. Turning it on needs the exact phrase typed by the
   * user and does not change the mode; turning it off stops a bot working in REAL.
   */
  async setLive(enabled: boolean, phrase = ''): Promise<RealGateState> {
    if (enabled) {
      if (phrase !== LIVE_CONFIRMATION_PHRASE) throw new Error(`Para ativar o LIVE, digite exatamente: ${LIVE_CONFIRMATION_PHRASE}`)
      if (killSwitch.isActive()) throw new Error('Kill switch ativo: o LIVE não pode ser ativado.')
    } else if (executionEngine.getMode() === 'REAL' && botEngine.isRunning()) {
      this.stopBot()
    }
    await storageManager.setLiveEnabled(enabled)
    logger.warning(`LIVE ${enabled ? 'ATIVADO' : 'desativado'} pelo usuário`, 'AppOrchestrator')
    return this.getRealGate()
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
    if (storageManager.isRestorePending()) {
      throw new Error('Restauração pedida: feche e abra o OpenBot antes de iniciar o bot.')
    }
    if (killSwitch.isActive()) {
      throw new Error('Kill switch ativo: desative-o antes de iniciar o bot.')
    }
    if (executionEngine.getMode() === 'REAL' && !realGate.getState().operative) {
      throw new Error(`Bot não iniciado em REAL: ${realGate.closedBecause()}.`)
    }
    if (!authManager.isAuthorized()) {
      throw new Error(
        authManager.getSession().suspended
          ? 'Verificação Futodds suspensa por falha temporária: aguarde a próxima tentativa.'
          : 'Informe o token Futodds em Configurações.'
      )
    }
    const startedInMode = executionEngine.getMode()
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
    // The login above can take minutes: the authorization may be gone, and a start asked for one mode is not
    // valid for another. Same for LIVE turned off meanwhile. stopBot() also withdraws the automatic re-login enabled above.
    if (!authManager.isAuthorized()) {
      this.stopBot()
      throw new Error('Autorização Futodds perdida ou suspensa durante o início. Inicie o bot novamente.')
    }
    const mode = executionEngine.getMode()
    if (mode !== startedInMode || (mode === 'REAL' && !realGate.getState().operative)) {
      this.stopBot()
      throw new Error('O modo de operação mudou durante o início. Inicie o bot novamente.')
    }
    await botEngine.start(this.config.futoddsApiEndpoint, settings)
  }

  stopBot(): void {
    botEngine.stop()
    betfairBrowser.setAutoReloginEnabled(false)
    betionalSession.setAutoReloginEnabled(false)
    ex96Session.setAutoReloginEnabled(false)
  }

  /** The automatic login is enabled only at the end: a start asks the house for one login, not two. */
  private async ensureEx96LoginForBot(): Promise<void> {
    if (ex96Session.getStatus().status !== 'connected') {
      await ex96Session.checkSession()
    }
    if (ex96Session.getStatus().status === 'connected') {
      ex96Session.setAutoReloginEnabled(true)
      await ex96Provider.connect()
      return
    }

    logger.info('Bot iniciando — sessão 96EX ausente ou expirada, fazendo login', 'AppOrchestrator')
    const result = await ex96Session.loginWithBrowser()
    if (!result.success) {
      ex96Session.setAutoReloginEnabled(false)
      throw new Error(result.error ?? 'Não foi possível fazer login na 96EX')
    }
    if (ex96Session.getStatus().status !== 'connected') {
      ex96Session.setAutoReloginEnabled(false)
      throw new Error('Sessão 96EX não confirmada. Faça login na janela do Chrome.')
    }
    ex96Session.setAutoReloginEnabled(true)
    await ex96Provider.connect()
  }

  private async ensureBetionalLoginForBot(): Promise<void> {
    if (betionalSession.getStatus().status !== 'connected') {
      await betionalSession.checkSession()
    }
    if (betionalSession.getStatus().status === 'connected') {
      betionalSession.setAutoReloginEnabled(true)
      return
    }

    logger.info('Bot iniciando — sessão Betional ausente ou expirada, fazendo login', 'AppOrchestrator')
    const result = await betionalSession.loginWithBrowser()
    if (!result.success) {
      betionalSession.setAutoReloginEnabled(false)
      throw new Error(result.error ?? 'Não foi possível fazer login na Betional')
    }
    if (betionalSession.getStatus().status !== 'connected') {
      betionalSession.setAutoReloginEnabled(false)
      throw new Error('Sessão Betional não confirmada. Faça login na janela do Chrome.')
    }
    betionalSession.setAutoReloginEnabled(true)
  }

  private async ensureBetfairLoginForBot(): Promise<void> {
    if (betfairBrowser.isGeolocationBlocked()) {
      // RC-B01: capability BLOCKED — nessun login automatico verso la pagina di localizzazione.
      throw new Error(betfairBrowser.getStatus().error ?? 'Betfair exige localização — capability bloqueada')
    }
    if (betfairBrowser.getStatus().status !== 'connected') {
      await betfairBrowser.checkSession()
    }
    if (betfairBrowser.getStatus().status === 'connected') {
      betfairBrowser.setAutoReloginEnabled(true)
      return
    }

    logger.info('Bot iniciando — sessão Betfair ausente ou expirada, fazendo login', 'AppOrchestrator')
    const result = await betfairBrowser.loginWithBrowser()
    if (!result.success) {
      betfairBrowser.setAutoReloginEnabled(false)
      throw new Error(result.error ?? 'Não foi possível fazer login na Betfair')
    }

    betfairBrowser.setAutoReloginEnabled(true)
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

  async getStrategies(): Promise<Strategy[]> {
    return storageManager.getStrategies()
  }

  async saveStrategy(strategy: Strategy): Promise<void> {
    await storageManager.saveStrategy(strategy)
    await botEngine.reloadStrategies()
  }

  async deleteStrategy(id: string): Promise<void> {
    await storageManager.deleteStrategy(id)
    await botEngine.reloadStrategies()
  }

  private historyReconcileInflight: Promise<void> | null = null

  async getBets(filter?: {
    strategyId?: string
    eventId?: string
    mode?: OperationMode
    status?: string
    fromDate?: string
    toDate?: string
  }): Promise<BetRecord[]> {
    // Lista imediata do SQLite — liquidação/reconcile não bloqueia a UI
    const bets = await storageManager.getBets(filter)
    void this.reconcileHistoryInBackground()
    return bets
  }

  /** Futodds + status da casa em background; avisa a UI se algo mudar. */
  private reconcileHistoryInBackground(): Promise<void> {
    if (this.historyReconcileInflight) return this.historyReconcileInflight

    this.historyReconcileInflight = (async () => {
      const house = getActiveBookmaker() ?? this.bookmaker ?? storageManager.getBookmaker()
      try {
        const token = await authManager.getStoredToken()
        if (token) {
          await futoddsClient.fetchLiveGames(this.config.futoddsApiEndpoint, token)
        }

        let changed = 0
        if (
          isApiExchange(house) ||
          house === 'betional' ||
          house === 'ex96' ||
          betfairBrowser.isConnected()
        ) {
          changed += await settlementService.refreshUnmatchedBets(storageManager)
        }
        changed += await settlementService.settleOpenBets(
          storageManager,
          futoddsClient.getKnownGames()
        )
        if (changed > 0) {
          logger.info(`Histórico: ${changed} aposta(s) atualizada(s) em background`, 'History')
          this.broadcastBetsUpdated()
        }
      } catch (err) {
        logger.warning(
          `Falha ao reconciliar histórico em background: ${err instanceof Error ? err.message : String(err)}`,
          'History'
        )
      } finally {
        this.historyReconcileInflight = null
      }
    })()

    return this.historyReconcileInflight
  }

  private readonly orderResolutions = new OrderResolutionService({
    storage: storageManager,
    mode: () => executionEngine.getMode(),
    source: () => (this.bookmaker ? PROVIDERS[this.bookmaker] : null)
  })

  /** RC-R02: orders the operator may have to check. Read only. */
  getOrdersToReview(): OrderToReview[] {
    return this.orderResolutions.list()
  }

  /** First step of a manual resolution: checks and reads, changes nothing. */
  async prepareOrderResolution(request: OrderResolutionRequest): Promise<OrderResolutionProposal> {
    return this.orderResolutions.prepare(request)
  }

  /** Second step: applies the proposal shown to the operator, or refuses it. Never talks to a bookmaker. */
  async confirmOrderResolution(token: string): Promise<OrderResolutionResult> {
    const result = await this.orderResolutions.confirm(token)
    logger.info(result.ok ? `Ordem resolvida pelo operador: ${result.status}` : `Resolução recusada: ${result.error}`, 'History')
    this.broadcastBetsUpdated()
    return result
  }

  /** Append-only history of one order: read only. */
  async getOrderEvents(betId: string): Promise<OrderEvent[]> {
    return storageManager.getOrderEvents(betId)
  }

  async clearBets(ids: string[]): Promise<number> {
    const count = await storageManager.deleteBets(ids)
    strategyEngine.syncEntriesFromStats(await storageManager.getStrategyEntryStats())
    logger.info(`Histórico visível limpo: ${count} aposta(s)`, 'History')
    return count
  }

  getNetworkLogs() {
    return betfairBrowser.getNetworkMonitor().getEntries()
  }

  exportNetworkReport() {
    return betfairBrowser.getNetworkMonitor().exportReport()
  }

  /** RC-G03: only asked by the user, and only for the house in use. */
  async startDiagnostic(label?: string) {
    const house = this.bookmaker
    if (!isRecordableHouse(house)) throw new Error('Esta casa não usa o navegador: não há tráfego para gravar')
    const page = house === 'betfair' ? await betfairBrowser.pageToRecord() : (house === 'ex96' ? ex96Session : betionalSession).networkPage()
    // Opening Betfair may take a while.
    if (this.bookmaker !== house) throw new Error('A casa foi trocada antes de a gravação começar')
    await networkRecorder.start(house, page, typeof label === 'string' ? label : undefined)
    return networkRecorder.getStatus()
  }

  async stopDiagnostic() {
    await networkRecorder.stop()
    return networkRecorder.getStatus()
  }

  getDiagnosticStatus() {
    return networkRecorder.getStatus()
  }

  getDiagnosticEntries() {
    return networkRecorder.shownEntries()
  }

  addDiagnosticMarker(label: string) {
    networkRecorder.addMarker(label)
  }

  clearDiagnostic() {
    networkRecorder.clear()
  }

  getDiagnosticReport() {
    return networkRecorder.report()
  }

  saveDiagnosticReport(): DiagnosticExportResult {
    return { path: saveRecording(this.recordingsDirectory(), networkRecorder.report()) }
  }

  deleteDiagnosticFiles(): number {
    const deleted = deleteAllRecordings(this.recordingsDirectory())
    logger.info(`Gravações de rede apagadas do disco: ${deleted}`, 'NetworkRecorder')
    return deleted
  }

  private recordingsDirectory(): string {
    return join(app.getPath('userData'), 'diagnostics')
  }

  generateDiagnosticReport(): DiagnosticReport {
    const futoddsAuthorized = authManager.isAuthorized()
    const browserStatus = betfairBrowser.getStatus()
    const recentErrors = logger
      .getHistory()
      .filter((e) => e.level === 'ERROR')
      .slice(-10)
      .map((e) => e.message)

    return {
      appVersion: app.getVersion(),
      os: `${process.platform} ${process.arch}`,
      futoddsStatus: futoddsAuthorized ? 'connected' : 'disconnected',
      betfairStatus: browserStatus.status === 'connected' ? 'connected' : 'disconnected',
      lastFutoddsSync: futoddsClient.getLastPollAt(),
      gamesCount: futoddsClient.getCachedGames().length,
      strategiesCount: strategyEngine.getActiveStrategies().length,
      recentErrors,
      generatedAt: new Date().toISOString()
    }
  }

  async shutdown(): Promise<void> {
    if (this.killSwitchTimer) clearInterval(this.killSwitchTimer)
    this.killSwitchTimer = null
    if (this.backupTimer) clearInterval(this.backupTimer)
    this.backupTimer = null
    this.stopSimulationReconciliation()
    this.realOrderReconciliation.stop()
    botEngine.stop()
    setSimulationClosing(true)
    tipsService.stop()
    authManager.stopPeriodicRefresh()
    futoddsClient.stopPolling()
    futoddsClient.stopUpcomingPolling()
    await networkRecorder.stop()
    await betfairBrowser.shutdownBrowser()
    await betionalSession.close()
    await betionalProvider.disconnect()
    await ex96Session.close()
    await ex96Provider.disconnect()
    await betfairProvider.disconnect()
    await magicMarketsProvider.disconnect()
    await betdexProvider.disconnect()
    for (const brand of FOURCASTERS_BRAND_IDS) await fourcastersProviders[brand].disconnect()
    await storageManager.close()
    logger.info('OpenBot encerrado', 'AppOrchestrator')
  }

  /** RC-B06: existence, backend and permissions of every credential. No value is read. */
  getCredentialInventory(): CredentialInventory {
    const backend = storageBackend()
    const futodds = authManager.getTokenStatus()
    const items = [
      ...futodds.all,
      magicApiKeyStore.status(),
      betdexCredentialStore.status(),
      ...FOURCASTERS_BRAND_IDS.map((brand) => fourcastersCredentialStores[brand].status()),
      telegramCredentialStore.status()
    ].filter((item) => item.state !== 'none')
    return { backend: backend.name, protected: backend.protected, futodds: futodds.current, items }
  }

  private logCredentialInventory(): void {
    const { backend, protected: isProtected, items } = this.getCredentialInventory()
    logger.info(`Armazenamento de credenciais: ${backend} (${isProtected ? 'protegido' : 'sem proteção, nada será gravado em disco'})`, 'Secrets')
    for (const item of items) {
      const mode = item.fileMode ? `, permissões ${item.fileMode}` : ''
      if (item.state === 'blocked') logger.warning(`${item.label}${mode} — ${item.help}`, 'Secrets')
      else logger.info(`${item.label} — ${item.state}${mode}`, 'Secrets')
    }
  }

  private readonly credentialWork = new Map<string, Promise<unknown>>()

  /** One change at a time for each credential: a refusal must undo its own save, not a later one. */
  private changeCredential<T>(name: string, change: () => Promise<T>): Promise<T> {
    const next = (this.credentialWork.get(name) ?? Promise.resolve()).then(change)
    this.credentialWork.set(name, next.catch(() => undefined))
    return next
  }

  /** The new credential was refused and the previous one is back: the house returns to the state it had. */
  private async reconnect(provider: { connect(): Promise<unknown>; disconnect(): Promise<unknown> }, before: { connected: boolean; house: Bookmaker | null }): Promise<void> {
    await provider.disconnect()
    // The user may have chosen another house during the check.
    if (!before.connected || getActiveBookmaker() !== before.house) return
    try {
      await provider.connect()
    } catch (error) {
      logger.warning(`A credencial anterior foi restaurada, mas a reconexão falhou: ${redactError(error)}`, 'AppOrchestrator')
    }
  }

  private saved(result: SaveResult): CredentialSaveResult {
    return { valid: true, ...(result.notice ? { notice: result.notice } : {}) }
  }

  getMagicApiStatus(): { stored: boolean; connected: boolean; credential: CredentialStatus } {
    return {
      credential: magicApiKeyStore.status(),
      stored: magicApiKeyStore.hasStoredKey(),
      connected: magicMarketsProvider.isConnected()
    }
  }

  async storeMagicApiKey(apiKey: string): Promise<CredentialSaveResult> {
    const trimmed = apiKey.trim()
    if (!trimmed) return { valid: false, error: 'Informe a chave da API Magic Markets.' }
    return this.changeCredential('magicmarkets', async () => {
      const before = { connected: magicMarketsProvider.isConnected(), house: getActiveBookmaker() }
      const previousKey = magicApiKeyStore.retrieve()
      const result = magicApiKeyStore.store(trimmed)
      if (!result.ok) return { valid: false, error: result.error }
      try {
        await magicMarketsProvider.connect()
        // The API names no account: a new key may be another one (FU-R01-B).
        if (previousKey !== trimmed) await storageManager.recordAccountChange('magicmarkets')
        return this.saved(result)
      } catch (err) {
        magicApiKeyStore.undoStore()
        await this.reconnect(magicMarketsProvider, before)
        return { valid: false, error: redactError(err) }
      }
    })
  }

  async clearMagicApiKey(): Promise<void> {
    await this.changeCredential('magicmarkets', async () => {
      magicApiKeyStore.clear()
      await magicMarketsProvider.disconnect()
    })
  }

  getBetdexApiStatus(): { stored: boolean; connected: boolean; walletId: string | null; credential: CredentialStatus } {
    return {
      credential: betdexCredentialStore.status(),
      stored: betdexCredentialStore.hasStoredCredentials(),
      connected: betdexProvider.isConnected(),
      walletId: betdexCredentialStore.maskedWalletId()
    }
  }

  async storeBetdexCredentials(
    walletId: string,
    apiKey: string
  ): Promise<CredentialSaveResult> {
    const wallet = walletId.trim()
    const key = apiKey.trim()
    if (!wallet || !key) return { valid: false, error: 'Informe o Wallet ID e a API Key da BetDEX.' }
    const walletError = validateBetdexWalletId(wallet)
    if (walletError) return { valid: false, error: walletError }
    if (key === wallet || key === betdexAppIdFromWalletId(wallet)) {
      return {
        valid: false,
        error:
          'O campo API Key está com o Wallet ID / App ID. Cole a API Key (a chave secreta mostrada ao clicar em Generate).'
      }
    }
    return this.changeCredential('betdex', async () => {
      const before = { connected: betdexProvider.isConnected(), house: getActiveBookmaker() }
      const result = betdexCredentialStore.store({ walletId: wallet, apiKey: key })
      if (!result.ok) return { valid: false, error: result.error }
      try {
        await betdexProvider.connect()
        return this.saved(result)
      } catch (err) {
        betdexCredentialStore.undoStore()
        await this.reconnect(betdexProvider, before)
        return { valid: false, error: redactError(err) }
      }
    })
  }

  async clearBetdexCredentials(): Promise<void> {
    await this.changeCredential('betdex', async () => {
      betdexCredentialStore.clear()
      await betdexProvider.disconnect()
    })
  }

  getFourcastersApiStatus(brand: FourcastersBrandId): {
    stored: boolean
    connected: boolean
    keyId: string | null
    username: string | null
    credential: CredentialStatus
  } {
    const store = fourcastersCredentialStores[brand]
    return {
      credential: store.status(),
      stored: store.hasStoredCredentials(),
      connected: fourcastersProviders[brand].isConnected(),
      keyId: store.maskedKeyId(),
      username: store.username()
    }
  }

  /** Testa a API Key (GET /user/getMe) antes de guardar: chave errada nunca fica salva. */
  async storeFourcastersCredentials(
    brand: FourcastersBrandId,
    apiKey: string
  ): Promise<CredentialSaveResult> {
    const store = fourcastersCredentialStores[brand]
    const api = fourcastersApis[brand]
    const provider = fourcastersProviders[brand]
    const trimmed = apiKey.trim()
    if (!trimmed) {
      return { valid: false, error: `Informe a API Key da ${FOURCASTERS_BRANDS[brand].label}.` }
    }
    return this.changeCredential(brand, async () => {
      const before = { connected: provider.isConnected(), house: getActiveBookmaker() }
      const result = store.store({ apiKey: trimmed })
      if (!result.ok) return { valid: false, error: result.error }
      api.resetSession()
      const check = await api.checkLogin()
      if (!check.ok) {
        store.undoStore()
        api.resetSession()
        await this.reconnect(provider, before)
        return { valid: false, error: check.error }
      }
      try {
        await provider.connect()
        return this.saved(result)
      } catch (err) {
        return { valid: false, error: redactError(err) }
      }
    })
  }

  async clearFourcastersCredentials(brand: FourcastersBrandId): Promise<void> {
    await this.changeCredential(brand, async () => {
      fourcastersCredentialStores[brand].clear()
      fourcastersApis[brand].resetSession()
      await fourcastersProviders[brand].disconnect()
    })
  }

  getTelegramStatus(): { stored: boolean; enabled: boolean; chatIdConfigured: boolean; credential: CredentialStatus } {
    const settings = this.settings ?? getDefaultSettings()
    return {
      credential: telegramCredentialStore.status(),
      stored: telegramCredentialStore.hasStoredToken(),
      enabled: Boolean(settings.telegramAlertsEnabled),
      chatIdConfigured: Boolean(settings.telegramChatId?.trim())
    }
  }

  storeTelegramBotToken(token: string): CredentialSaveResult {
    const value = token.trim()
    if (!value) return { valid: false, error: 'Informe o token do bot Telegram.' }
    const result = telegramCredentialStore.store(value)
    return result.ok ? this.saved(result) : { valid: false, error: result.error }
  }

  clearTelegramBotToken(): void {
    telegramCredentialStore.clear()
  }

  async sendTelegramTestMessage(): Promise<{ ok: boolean; error?: string }> {
    const settings = await this.getSettings()
    return telegramNotifier.sendTestMessage(settings)
  }
}

function toDashboardGame(game: Game): Game {
  const magic = futoddsClient.getMagicLink(game.fixtureId)
  const betdex = futoddsClient.getBetdexLink(game.fixtureId)
  const fourcasters = futoddsClient.getFourcastersLink(game.fixtureId)
  const betional = futoddsClient.getBetionalLink(game.fixtureId)
  return {
    id: String(game.id),
    fixtureId: game.fixtureId,
    magicEventId: magic?.eventId,
    magicEventUrl: magic?.url,
    betdexEventId: betdex?.eventId,
    betdexEventUrl: betdex?.url,
    fourcastersGameId: fourcasters?.eventId,
    fourcastersGameUrl: fourcasters?.url,
    betionalEventId: betional?.eventId,
    betionalEventUrl: betional?.url,
    homeTeam: game.homeTeam,
    awayTeam: game.awayTeam,
    competition: game.competition,
    countryCode: game.countryCode,
    kickoffAt: game.kickoffAt,
    minute: game.minute,
    homeScore: game.homeScore,
    awayScore: game.awayScore,
    status: game.status
  }
}

export const appOrchestrator = new AppOrchestrator()
