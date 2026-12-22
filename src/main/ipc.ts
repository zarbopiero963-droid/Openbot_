import { ipcMain, BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent, type WebContents } from 'electron'
import { appOrchestrator } from '@api/index'
import { authManager } from '@auth/index'
import { futoddsClient } from '@futodds/index'
import { logger } from '@logging/index'
import { isFourcastersBrand, type FourcastersBrandId } from '@fourcasters/brands'
import type { Bookmaker, OperationMode, OrderResolutionRequest, Strategy } from '@bolt-types/index'
import { redactError, withRedactedTexts } from '@secrets/redact'
import { isTrustedIpcSender } from './security'
import { getMainWindow } from './window'

const logSubscriptions = new Map<number, () => void>()

function fourcastersBrandArg(value: unknown): FourcastersBrandId {
  return isFourcastersBrand(value) ? value : 'fourcasters'
}

function unsubscribeLogs(webContents: WebContents): void {
  const unsubscribe = logSubscriptions.get(webContents.id)
  if (!unsubscribe) return
  unsubscribe()
  logSubscriptions.delete(webContents.id)
}

/** RC-B06: an error of a provider can repeat what it received. The text shown to the user never carries a secret. */
async function withoutSecrets(run: () => unknown): Promise<unknown> {
  try {
    return withRedactedTexts(await run())
  } catch (error) {
    throw new Error(redactError(error))
  }
}

let interfaceSeen = false

/** RC-B05: every channel answers only to the OpenBot interface (T-B05-01). */
function isAccepted(event: IpcMainEvent | IpcMainInvokeEvent, channel: string): boolean {
  if (!isTrustedIpcSender(event, getMainWindow())) {
    logger.error(`Pedido IPC recusado (${channel}): remetente não autorizado`, 'IPC')
    return false
  }
  if (!interfaceSeen) {
    interfaceSeen = true
    logger.info('Interface conectada (remetente IPC verificado)', 'IPC')
  }
  return true
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function handle(channel: string, listener: (event: IpcMainInvokeEvent, ...args: any[]) => unknown): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (!isAccepted(event, channel)) throw new Error('Pedido recusado: remetente não autorizado.')
    return withoutSecrets(() => listener(event, ...args))
  })
}

function listen(channel: string, listener: (event: IpcMainEvent) => void): void {
  ipcMain.on(channel, (event) => {
    if (isAccepted(event, channel)) listener(event)
  })
}

export function registerIpcHandlers(): void {
  handle('app:get-bookmaker', () => appOrchestrator.getBookmaker())
  handle('app:select-bookmaker', (_e, bookmaker: Bookmaker) =>
    appOrchestrator.selectBookmaker(bookmaker)
  )
  handle('app:get-config', () => appOrchestrator.getConfig())
  handle('app:get-dashboard', () => appOrchestrator.getDashboardStats())
  handle('app:get-monitored-games', () => appOrchestrator.getMonitoredGames())
  handle('app:open-monitored-game', (_e, gameId: string) =>
    appOrchestrator.openMonitoredGame(gameId)
  )
  handle('app:get-settings', () => appOrchestrator.getSettings())
  handle('app:save-settings', async (_e, partial, confirmedReal?: unknown) => {
    // RC-B03: saving REAL as the default mode is a way to reach REAL, so it needs a confirmation too.
    if (partial?.defaultMode === 'REAL' && confirmedReal !== true && (await appOrchestrator.getSettings()).defaultMode !== 'REAL') {
      throw new Error('O modo REAL como padrão exige confirmação explícita.')
    }
    return appOrchestrator.saveSettings(partial)
  })
  handle('app:get-commission-account', () => appOrchestrator.getCommissionAccount())
  handle('app:get-session', () => appOrchestrator.getSession())
  handle('app:get-credentials', () => appOrchestrator.getCredentialInventory())
  handle('app:get-logs', () => appOrchestrator.getLogs())
  handle('app:get-backups', () => appOrchestrator.getBackupStatus())
  handle('app:create-backup', () => appOrchestrator.createBackup())
  handle('app:restore-backup', (_e, name: unknown, phrase: unknown) =>
    appOrchestrator.restoreBackup(String(name ?? ''), String(phrase ?? ''))
  )
  handle('app:get-mode', () => appOrchestrator.getOperationMode())
  handle('app:set-mode', (_e, mode: OperationMode, confirmed: unknown) => {
    appOrchestrator.setOperationMode(mode, confirmed === true)
    const current = appOrchestrator.getOperationMode()
    for (const window of BrowserWindow.getAllWindows()) {
      window.webContents.send('app:mode-changed', current)
    }
    return current
  })
  handle('app:get-real-gate', () => appOrchestrator.getRealGate())
  handle('app:set-live', (_e, enabled: unknown, phrase: unknown) =>
    appOrchestrator.setLive(enabled === true, String(phrase ?? ''))
  )
  handle('app:get-kill-switch', () => appOrchestrator.getKillSwitch())
  handle('app:get-uncertain-real-orders', () => appOrchestrator.getUncertainRealOrderCount())
  handle('app:activate-kill-switch', () => appOrchestrator.activateKillSwitch())
  handle('app:deactivate-kill-switch', (_e, activationId: unknown, confirmed: unknown) =>
    appOrchestrator.deactivateKillSwitch(String(activationId ?? ''), confirmed === true)
  )
  handle('app:get-diagnostic', () => appOrchestrator.generateDiagnosticReport())
  handle('app:bot-status', () => appOrchestrator.isBotRunning())
  handle('app:start-bot', () => appOrchestrator.startBot())
  handle('app:stop-bot', () => appOrchestrator.stopBot())

  handle('auth:validate', async (_e, token: string) => {
    const config = appOrchestrator.getConfig()
    return authManager.validateToken(token, config.futoddsApiEndpoint)
  })

  handle('auth:store-token', async (_e, token: string) => {
    const saved = await authManager.storeTokenSecurely(token)
    if (!saved.ok) return { success: false, gamesCount: 0, error: saved.error }
    const config = appOrchestrator.getConfig()
    const pollResult = await futoddsClient.fetchLiveGames(config.futoddsApiEndpoint, token)
    if (!pollResult.success) {
      logger.warning(`Token salvo, falha jogos: ${pollResult.error}`, 'IPC')
    }
    appOrchestrator.startUpcomingCatalog(token)
    return { success: true, gamesCount: pollResult.games.length, ...(saved.notice ? { notice: saved.notice } : {}) }
  })

  handle('auth:clear', async () => {
    await authManager.clearToken()
    futoddsClient.setCachedGames([])
    futoddsClient.setCachedUpcomingGames([])
    futoddsClient.stopUpcomingPolling()
    appOrchestrator.stopBot()
    return { success: true }
  })

  handle('auth:refresh', async () => {
    const config = appOrchestrator.getConfig()
    const result = await authManager.refreshAuthorization(config.futoddsApiEndpoint)
    if (result.valid) {
      const token = await authManager.getStoredToken()
      if (token) {
        await futoddsClient.fetchLiveGames(config.futoddsApiEndpoint, token)
        appOrchestrator.startUpcomingCatalog(token)
      }
    }
    return result
  })

  handle('magic:status', () => appOrchestrator.getMagicApiStatus())
  handle('magic:store-key', (_e, apiKey: string) => appOrchestrator.storeMagicApiKey(apiKey))
  handle('magic:clear-key', () => appOrchestrator.clearMagicApiKey())
  handle('betdex:status', () => appOrchestrator.getBetdexApiStatus())
  handle('betdex:store-credentials', (_e, walletId: string, apiKey: string) =>
    appOrchestrator.storeBetdexCredentials(String(walletId ?? ''), String(apiKey ?? ''))
  )
  handle('betdex:clear-credentials', () => appOrchestrator.clearBetdexCredentials())
  handle('fourcasters:status', (_e, brand: unknown) =>
    appOrchestrator.getFourcastersApiStatus(fourcastersBrandArg(brand))
  )
  handle('fourcasters:store-credentials', (_e, brand: unknown, apiKey: string) =>
    appOrchestrator.storeFourcastersCredentials(fourcastersBrandArg(brand), String(apiKey ?? ''))
  )
  handle('fourcasters:clear-credentials', (_e, brand: unknown) =>
    appOrchestrator.clearFourcastersCredentials(fourcastersBrandArg(brand))
  )
  handle('telegram:status', () => appOrchestrator.getTelegramStatus())
  handle('telegram:store-token', (_e, token: string) =>
    appOrchestrator.storeTelegramBotToken(String(token ?? ''))
  )
  handle('telegram:clear-token', () => {
    appOrchestrator.clearTelegramBotToken()
    return { success: true }
  })
  handle('telegram:test', () => appOrchestrator.sendTelegramTestMessage())

  handle('betional:get-status', () => appOrchestrator.getBetionalStatus())
  handle('betional:open', () => appOrchestrator.openBetionalBrowser())
  handle('betional:check-session', () => appOrchestrator.checkBetionalSession())
  handle('betional:disconnect', async () => {
    await appOrchestrator.disconnectBetional()
    return { success: true }
  })
  handle('betional:login', () => appOrchestrator.loginBetionalBrowser())

  handle('ex96:get-status', () => appOrchestrator.getEx96Status())
  handle('ex96:open', () => appOrchestrator.openEx96Browser())
  handle('ex96:check-session', () => appOrchestrator.checkEx96Session())
  handle('ex96:disconnect', async () => {
    await appOrchestrator.disconnectEx96()
    return { success: true }
  })
  handle('ex96:login', () => appOrchestrator.loginEx96Browser())

  handle('betfair:get-status', () => appOrchestrator.getBetfairStatus())
  handle('betfair:open', () => appOrchestrator.openBetfairBrowser())
  handle('betfair:open-event', (_e, eventId: string) =>
    appOrchestrator.openBetfairEvent(eventId)
  )
  handle('betfair:check-session', () => appOrchestrator.checkBetfairSession())
  handle('betfair:disconnect', async () => {
    await appOrchestrator.disconnectBetfair()
    return { success: true }
  })
  handle('betfair:login', () => appOrchestrator.loginBetfairBrowser())
  handle('betfair:set-bounds', (_e, bounds) => appOrchestrator.showBetfairBrowser(bounds))
  handle('betfair:hide', () => appOrchestrator.hideBetfairBrowser())
  handle('betfair:network-logs', () => appOrchestrator.getNetworkLogs())
  handle('betfair:network-report', () => appOrchestrator.exportNetworkReport())
  handle('betfair:diagnostic-start', (_e, label?: string) =>
    appOrchestrator.startBetfairDiagnostic(label)
  )
  handle('betfair:diagnostic-stop', () => appOrchestrator.stopBetfairDiagnostic())
  handle('betfair:diagnostic-status', () => appOrchestrator.getBetfairDiagnosticStatus())
  handle('betfair:diagnostic-entries', () => appOrchestrator.getBetfairDiagnosticEntries())
  handle('betfair:diagnostic-marker', (_e, label: string) =>
    appOrchestrator.addBetfairDiagnosticMarker(label)
  )
  handle('betfair:diagnostic-clear', () => {
    appOrchestrator.clearBetfairDiagnostic()
    return { success: true }
  })
  handle('betfair:diagnostic-export', () => appOrchestrator.exportBetfairDiagnosticReport())
  handle('betfair:diagnostic-export-file', () =>
    appOrchestrator.exportBetfairDiagnosticToFile()
  )

  handle('tips:list-sources', () => appOrchestrator.listTipSources())
  handle('tips:list', () => appOrchestrator.listTips())
  handle('tips:save-source', (_e, input) => appOrchestrator.saveTipSource(input))
  handle('tips:delete-source', (_e, id: string) => appOrchestrator.deleteTipSource(id))
  handle('tips:refresh-source', (_e, id: string) => appOrchestrator.refreshTipSource(id))
  handle('tips:refresh-all', () => appOrchestrator.refreshAllTips())
  handle('tips:set-enabled', (_e, id: string, enabled: boolean) =>
    appOrchestrator.setTipEnabled(id, enabled)
  )
  handle('tips:delete', (_e, ids: string[]) => appOrchestrator.deleteTips(ids))

  handle('strategies:list', () => appOrchestrator.getStrategies())
  handle('strategies:save', (_e, strategy: Strategy) => appOrchestrator.saveStrategy(strategy))
  handle('strategies:delete', (_e, id: string) => appOrchestrator.deleteStrategy(id))

  handle('bets:list', (_e, filter) => appOrchestrator.getBets(filter))
  handle('bets:events', (_e, id: string) => appOrchestrator.getOrderEvents(id))
  handle('bets:to-review', () => appOrchestrator.getOrdersToReview())
  handle('bets:resolve-prepare', (_e, request: OrderResolutionRequest) => appOrchestrator.prepareOrderResolution(request))
  handle('bets:resolve-confirm', (_e, token: unknown) => appOrchestrator.confirmOrderResolution(String(token ?? '')))
  handle('bets:clear', (_e, ids: string[]) => appOrchestrator.clearBets(ids))

  listen('logs:subscribe', (event) => {
    unsubscribeLogs(event.sender)

    const unsubscribe = logger.subscribe((entry) => {
      if (!event.sender.isDestroyed()) event.sender.send('logs:entry', entry)
    })

    logSubscriptions.set(event.sender.id, unsubscribe)
    event.sender.once('destroyed', () => unsubscribeLogs(event.sender))
  })

  listen('logs:unsubscribe', (event) => {
    unsubscribeLogs(event.sender)
  })
}
