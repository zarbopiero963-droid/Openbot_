import { ipcMain, BrowserWindow, type WebContents } from 'electron'
import { appOrchestrator } from '@api/index'
import { authManager } from '@auth/index'
import { futoddsClient } from '@futodds/index'
import { logger } from '@logging/index'
import { isFourcastersBrand, type FourcastersBrandId } from '@fourcasters/brands'
import type { Bookmaker, OperationMode, Strategy } from '@bolt-types/index'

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

export function registerIpcHandlers(): void {
  ipcMain.handle('app:get-bookmaker', () => appOrchestrator.getBookmaker())
  ipcMain.handle('app:select-bookmaker', (_e, bookmaker: Bookmaker) =>
    appOrchestrator.selectBookmaker(bookmaker)
  )
  ipcMain.handle('app:get-config', () => appOrchestrator.getConfig())
  ipcMain.handle('app:get-dashboard', () => appOrchestrator.getDashboardStats())
  ipcMain.handle('app:get-monitored-games', () => appOrchestrator.getMonitoredGames())
  ipcMain.handle('app:open-monitored-game', (_e, gameId: string) =>
    appOrchestrator.openMonitoredGame(gameId)
  )
  ipcMain.handle('app:get-settings', () => appOrchestrator.getSettings())
  ipcMain.handle('app:save-settings', async (_e, partial, confirmedReal?: unknown) => {
    // RC-B03: saving REAL as the default mode is a way to reach REAL, so it needs a confirmation too.
    if (partial?.defaultMode === 'REAL' && confirmedReal !== true && (await appOrchestrator.getSettings()).defaultMode !== 'REAL') {
      throw new Error('O modo REAL como padrão exige confirmação explícita.')
    }
    return appOrchestrator.saveSettings(partial)
  })
  ipcMain.handle('app:get-session', () => appOrchestrator.getSession())
  ipcMain.handle('app:get-logs', () => appOrchestrator.getLogs())
  ipcMain.handle('app:get-mode', () => appOrchestrator.getOperationMode())
  ipcMain.handle('app:set-mode', (_e, mode: OperationMode, confirmed: unknown) => {
    appOrchestrator.setOperationMode(mode, confirmed === true)
    const current = appOrchestrator.getOperationMode()
    for (const window of BrowserWindow.getAllWindows()) {
      window.webContents.send('app:mode-changed', current)
    }
    return current
  })
  ipcMain.handle('app:get-real-gate', () => appOrchestrator.getRealGate())
  ipcMain.handle('app:set-live', (_e, enabled: unknown, phrase: unknown) =>
    appOrchestrator.setLive(enabled === true, String(phrase ?? ''))
  )
  ipcMain.handle('app:get-kill-switch', () => appOrchestrator.getKillSwitch())
  ipcMain.handle('app:get-uncertain-real-orders', () => appOrchestrator.getUncertainRealOrderCount())
  ipcMain.handle('app:activate-kill-switch', () => appOrchestrator.activateKillSwitch())
  ipcMain.handle('app:deactivate-kill-switch', (_e, activationId: unknown, confirmed: unknown) =>
    appOrchestrator.deactivateKillSwitch(String(activationId ?? ''), confirmed === true)
  )
  ipcMain.handle('app:get-diagnostic', () => appOrchestrator.generateDiagnosticReport())
  ipcMain.handle('app:bot-status', () => appOrchestrator.isBotRunning())
  ipcMain.handle('app:start-bot', () => appOrchestrator.startBot())
  ipcMain.handle('app:stop-bot', () => appOrchestrator.stopBot())

  ipcMain.handle('auth:validate', async (_e, token: string) => {
    const config = appOrchestrator.getConfig()
    return authManager.validateToken(token, config.futoddsApiEndpoint)
  })

  ipcMain.handle('auth:store-token', async (_e, token: string) => {
    await authManager.storeTokenSecurely(token)
    const config = appOrchestrator.getConfig()
    const pollResult = await futoddsClient.fetchLiveGames(config.futoddsApiEndpoint, token)
    if (!pollResult.success) {
      logger.warning(`Token salvo, falha jogos: ${pollResult.error}`, 'IPC')
    }
    appOrchestrator.startUpcomingCatalog(token)
    return { success: true, gamesCount: pollResult.games.length }
  })

  ipcMain.handle('auth:clear', async () => {
    await authManager.clearToken()
    futoddsClient.setCachedGames([])
    futoddsClient.setCachedUpcomingGames([])
    futoddsClient.stopUpcomingPolling()
    appOrchestrator.stopBot()
    return { success: true }
  })

  ipcMain.handle('auth:refresh', async () => {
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

  ipcMain.handle('magic:status', () => appOrchestrator.getMagicApiStatus())
  ipcMain.handle('magic:store-key', (_e, apiKey: string) => appOrchestrator.storeMagicApiKey(apiKey))
  ipcMain.handle('magic:clear-key', () => appOrchestrator.clearMagicApiKey())
  ipcMain.handle('betdex:status', () => appOrchestrator.getBetdexApiStatus())
  ipcMain.handle('betdex:store-credentials', (_e, walletId: string, apiKey: string) =>
    appOrchestrator.storeBetdexCredentials(String(walletId ?? ''), String(apiKey ?? ''))
  )
  ipcMain.handle('betdex:clear-credentials', () => appOrchestrator.clearBetdexCredentials())
  ipcMain.handle('fourcasters:status', (_e, brand: unknown) =>
    appOrchestrator.getFourcastersApiStatus(fourcastersBrandArg(brand))
  )
  ipcMain.handle('fourcasters:store-credentials', (_e, brand: unknown, apiKey: string) =>
    appOrchestrator.storeFourcastersCredentials(fourcastersBrandArg(brand), String(apiKey ?? ''))
  )
  ipcMain.handle('fourcasters:clear-credentials', (_e, brand: unknown) =>
    appOrchestrator.clearFourcastersCredentials(fourcastersBrandArg(brand))
  )
  ipcMain.handle('telegram:status', () => appOrchestrator.getTelegramStatus())
  ipcMain.handle('telegram:store-token', (_e, token: string) =>
    appOrchestrator.storeTelegramBotToken(String(token ?? ''))
  )
  ipcMain.handle('telegram:clear-token', () => {
    appOrchestrator.clearTelegramBotToken()
    return { success: true }
  })
  ipcMain.handle('telegram:test', () => appOrchestrator.sendTelegramTestMessage())

  ipcMain.handle('betional:get-status', () => appOrchestrator.getBetionalStatus())
  ipcMain.handle('betional:open', () => appOrchestrator.openBetionalBrowser())
  ipcMain.handle('betional:check-session', () => appOrchestrator.checkBetionalSession())
  ipcMain.handle('betional:disconnect', async () => {
    await appOrchestrator.disconnectBetional()
    return { success: true }
  })
  ipcMain.handle('betional:login', () => appOrchestrator.loginBetionalBrowser())

  ipcMain.handle('ex96:get-status', () => appOrchestrator.getEx96Status())
  ipcMain.handle('ex96:open', () => appOrchestrator.openEx96Browser())
  ipcMain.handle('ex96:check-session', () => appOrchestrator.checkEx96Session())
  ipcMain.handle('ex96:disconnect', async () => {
    await appOrchestrator.disconnectEx96()
    return { success: true }
  })
  ipcMain.handle('ex96:login', () => appOrchestrator.loginEx96Browser())

  ipcMain.handle('betfair:get-status', () => appOrchestrator.getBetfairStatus())
  ipcMain.handle('betfair:open', () => appOrchestrator.openBetfairBrowser())
  ipcMain.handle('betfair:open-event', (_e, eventId: string) =>
    appOrchestrator.openBetfairEvent(eventId)
  )
  ipcMain.handle('betfair:check-session', () => appOrchestrator.checkBetfairSession())
  ipcMain.handle('betfair:disconnect', async () => {
    await appOrchestrator.disconnectBetfair()
    return { success: true }
  })
  ipcMain.handle('betfair:login', () => appOrchestrator.loginBetfairBrowser())
  ipcMain.handle('betfair:set-bounds', (_e, bounds) => appOrchestrator.showBetfairBrowser(bounds))
  ipcMain.handle('betfair:hide', () => appOrchestrator.hideBetfairBrowser())
  ipcMain.handle('betfair:network-logs', () => appOrchestrator.getNetworkLogs())
  ipcMain.handle('betfair:network-report', () => appOrchestrator.exportNetworkReport())
  ipcMain.handle('betfair:diagnostic-start', (_e, label?: string) =>
    appOrchestrator.startBetfairDiagnostic(label)
  )
  ipcMain.handle('betfair:diagnostic-stop', () => appOrchestrator.stopBetfairDiagnostic())
  ipcMain.handle('betfair:diagnostic-status', () => appOrchestrator.getBetfairDiagnosticStatus())
  ipcMain.handle('betfair:diagnostic-entries', () => appOrchestrator.getBetfairDiagnosticEntries())
  ipcMain.handle('betfair:diagnostic-marker', (_e, label: string) =>
    appOrchestrator.addBetfairDiagnosticMarker(label)
  )
  ipcMain.handle('betfair:diagnostic-clear', () => {
    appOrchestrator.clearBetfairDiagnostic()
    return { success: true }
  })
  ipcMain.handle('betfair:diagnostic-export', () => appOrchestrator.exportBetfairDiagnosticReport())
  ipcMain.handle('betfair:diagnostic-export-file', () =>
    appOrchestrator.exportBetfairDiagnosticToFile()
  )

  ipcMain.handle('tips:list-sources', () => appOrchestrator.listTipSources())
  ipcMain.handle('tips:list', () => appOrchestrator.listTips())
  ipcMain.handle('tips:save-source', (_e, input) => appOrchestrator.saveTipSource(input))
  ipcMain.handle('tips:delete-source', (_e, id: string) => appOrchestrator.deleteTipSource(id))
  ipcMain.handle('tips:refresh-source', (_e, id: string) => appOrchestrator.refreshTipSource(id))
  ipcMain.handle('tips:refresh-all', () => appOrchestrator.refreshAllTips())
  ipcMain.handle('tips:set-enabled', (_e, id: string, enabled: boolean) =>
    appOrchestrator.setTipEnabled(id, enabled)
  )
  ipcMain.handle('tips:delete', (_e, ids: string[]) => appOrchestrator.deleteTips(ids))

  ipcMain.handle('strategies:list', () => appOrchestrator.getStrategies())
  ipcMain.handle('strategies:save', (_e, strategy: Strategy) => appOrchestrator.saveStrategy(strategy))
  ipcMain.handle('strategies:delete', (_e, id: string) => appOrchestrator.deleteStrategy(id))

  ipcMain.handle('bets:list', (_e, filter) => appOrchestrator.getBets(filter))
  ipcMain.handle('bets:clear', (_e, ids: string[]) => appOrchestrator.clearBets(ids))

  ipcMain.on('logs:subscribe', (event) => {
    unsubscribeLogs(event.sender)

    const unsubscribe = logger.subscribe((entry) => {
      if (!event.sender.isDestroyed()) event.sender.send('logs:entry', entry)
    })

    logSubscriptions.set(event.sender.id, unsubscribe)
    event.sender.once('destroyed', () => unsubscribeLogs(event.sender))
  })

  ipcMain.on('logs:unsubscribe', (event) => {
    unsubscribeLogs(event.sender)
  })
}
