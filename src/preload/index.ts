import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { BetfairBrowserStatus, BetfairLoginResult, Bookmaker, LogEntry, OperationMode, Strategy } from '@bolt-types/index'

const boltAPI = {
  getBookmaker: () => ipcRenderer.invoke('app:get-bookmaker'),
  selectBookmaker: (bookmaker: Bookmaker) => ipcRenderer.invoke('app:select-bookmaker', bookmaker),
  getConfig: () => ipcRenderer.invoke('app:get-config'),
  getDashboard: () => ipcRenderer.invoke('app:get-dashboard'),
  getMonitoredGames: () => ipcRenderer.invoke('app:get-monitored-games'),
  openMonitoredGame: (gameId: string) => ipcRenderer.invoke('app:open-monitored-game', gameId),
  getSettings: () => ipcRenderer.invoke('app:get-settings'),
  saveSettings: (partial: Partial<import('@bolt-types/index').AppSettings>) =>
    ipcRenderer.invoke('app:save-settings', partial),
  getCommissionAccount: () => ipcRenderer.invoke('app:get-commission-account'),
  getSession: () => ipcRenderer.invoke('app:get-session'),
  getLogs: () => ipcRenderer.invoke('app:get-logs'),
  getBackups: () => ipcRenderer.invoke('app:get-backups'),
  createBackup: () => ipcRenderer.invoke('app:create-backup'),
  restoreBackup: (name: string, phrase: string) => ipcRenderer.invoke('app:restore-backup', name, phrase),
  getMode: () => ipcRenderer.invoke('app:get-mode'),
  setMode: (mode: OperationMode, confirmed = false) => ipcRenderer.invoke('app:set-mode', mode, confirmed),
  onModeChange: (callback: (mode: OperationMode) => void) => {
    const handler = (_e: IpcRendererEvent, mode: OperationMode) => callback(mode)
    ipcRenderer.on('app:mode-changed', handler)
    return () => ipcRenderer.removeListener('app:mode-changed', handler)
  },
  getRealGate: () => ipcRenderer.invoke('app:get-real-gate'),
  setLive: (enabled: boolean, phrase = '') => ipcRenderer.invoke('app:set-live', enabled, phrase),
  getKillSwitch: () => ipcRenderer.invoke('app:get-kill-switch'),
  getUncertainRealOrderCount: () => ipcRenderer.invoke('app:get-uncertain-real-orders'),
  activateKillSwitch: () => ipcRenderer.invoke('app:activate-kill-switch'),
  deactivateKillSwitch: (activationId: string, confirmed: boolean) =>
    ipcRenderer.invoke('app:deactivate-kill-switch', activationId, confirmed),
  onKillSwitchChange: (callback: (state: import('@bolt-types/index').KillSwitchState) => void) => {
    const handler = (_e: IpcRendererEvent, state: import('@bolt-types/index').KillSwitchState) => callback(state)
    ipcRenderer.on('app:kill-switch-changed', handler)
    return () => ipcRenderer.removeListener('app:kill-switch-changed', handler)
  },
  getCredentials: () => ipcRenderer.invoke('app:get-credentials'),
  getDiagnostic: () => ipcRenderer.invoke('app:get-diagnostic'),
  validateToken: (token: string) => ipcRenderer.invoke('auth:validate', token),
  storeToken: (token: string) => ipcRenderer.invoke('auth:store-token', token),
  clearAuth: () => ipcRenderer.invoke('auth:clear'),
  refreshAuth: () => ipcRenderer.invoke('auth:refresh'),
  onAuthUnauthorized: (callback: () => void) => {
    const handler = () => callback()
    ipcRenderer.on('auth:unauthorized', handler)
    return () => ipcRenderer.removeListener('auth:unauthorized', handler)
  },
  getMagicApiStatus: () => ipcRenderer.invoke('magic:status'),
  storeMagicApiKey: (apiKey: string) => ipcRenderer.invoke('magic:store-key', apiKey),
  clearMagicApiKey: () => ipcRenderer.invoke('magic:clear-key'),
  getBetdexApiStatus: () => ipcRenderer.invoke('betdex:status'),
  storeBetdexCredentials: (walletId: string, apiKey: string) =>
    ipcRenderer.invoke('betdex:store-credentials', walletId, apiKey),
  clearBetdexCredentials: () => ipcRenderer.invoke('betdex:clear-credentials'),
  getFourcastersApiStatus: (brand: 'fourcasters' | 'golazo') => ipcRenderer.invoke('fourcasters:status', brand),
  storeFourcastersCredentials: (brand: 'fourcasters' | 'golazo', apiKey: string) =>
    ipcRenderer.invoke('fourcasters:store-credentials', brand, apiKey),
  clearFourcastersCredentials: (brand: 'fourcasters' | 'golazo') =>
    ipcRenderer.invoke('fourcasters:clear-credentials', brand),
  getTelegramStatus: () => ipcRenderer.invoke('telegram:status'),
  storeTelegramBotToken: (token: string) => ipcRenderer.invoke('telegram:store-token', token),
  clearTelegramBotToken: () => ipcRenderer.invoke('telegram:clear-token'),
  sendTelegramTestMessage: () => ipcRenderer.invoke('telegram:test'),
  getBetionalStatus: () => ipcRenderer.invoke('betional:get-status'),
  openBetionalBrowser: () => ipcRenderer.invoke('betional:open'),
  checkBetionalSession: () => ipcRenderer.invoke('betional:check-session'),
  disconnectBetional: () => ipcRenderer.invoke('betional:disconnect'),
  loginBetional: () => ipcRenderer.invoke('betional:login'),
  onBetionalStatus: (callback: (status: BetfairBrowserStatus) => void) => {
    const handler = (_e: IpcRendererEvent, status: BetfairBrowserStatus) => callback(status)
    ipcRenderer.on('betional:status', handler)
    return () => ipcRenderer.removeListener('betional:status', handler)
  },
  getEx96Status: () => ipcRenderer.invoke('ex96:get-status'),
  openEx96Browser: () => ipcRenderer.invoke('ex96:open'),
  checkEx96Session: () => ipcRenderer.invoke('ex96:check-session'),
  disconnectEx96: () => ipcRenderer.invoke('ex96:disconnect'),
  loginEx96: () => ipcRenderer.invoke('ex96:login'),
  onEx96Status: (callback: (status: BetfairBrowserStatus) => void) => {
    const handler = (_e: IpcRendererEvent, status: BetfairBrowserStatus) => callback(status)
    ipcRenderer.on('ex96:status', handler)
    return () => ipcRenderer.removeListener('ex96:status', handler)
  },
  getBetfairStatus: () => ipcRenderer.invoke('betfair:get-status'),
  openBetfairBrowser: () => ipcRenderer.invoke('betfair:open'),
  openBetfairEvent: (eventId: string) => ipcRenderer.invoke('betfair:open-event', eventId),
  checkBetfairSession: () => ipcRenderer.invoke('betfair:check-session'),
  disconnectBetfair: () => ipcRenderer.invoke('betfair:disconnect'),
  loginBetfair: () => ipcRenderer.invoke('betfair:login'),
  setBetfairBounds: (bounds: { x: number; y: number; width: number; height: number }) =>
    ipcRenderer.invoke('betfair:set-bounds', bounds),
  hideBetfairBrowser: () => ipcRenderer.invoke('betfair:hide'),
  onBetfairStatus: (callback: (status: BetfairBrowserStatus) => void) => {
    const handler = (_e: IpcRendererEvent, status: BetfairBrowserStatus) => callback(status)
    ipcRenderer.on('betfair:status', handler)
    return () => ipcRenderer.removeListener('betfair:status', handler)
  },
  onBetfairSyncBounds: (callback: () => void) => {
    const handler = () => callback()
    ipcRenderer.on('betfair:sync-bounds', handler)
    return () => ipcRenderer.removeListener('betfair:sync-bounds', handler)
  },
  getNetworkLogs: () => ipcRenderer.invoke('betfair:network-logs'),
  getNetworkReport: () => ipcRenderer.invoke('betfair:network-report'),
  startBetfairDiagnostic: (label?: string) => ipcRenderer.invoke('betfair:diagnostic-start', label),
  stopBetfairDiagnostic: () => ipcRenderer.invoke('betfair:diagnostic-stop'),
  getBetfairDiagnosticStatus: () => ipcRenderer.invoke('betfair:diagnostic-status'),
  getBetfairDiagnosticEntries: () => ipcRenderer.invoke('betfair:diagnostic-entries'),
  addBetfairDiagnosticMarker: (label: string) => ipcRenderer.invoke('betfair:diagnostic-marker', label),
  clearBetfairDiagnostic: () => ipcRenderer.invoke('betfair:diagnostic-clear'),
  exportBetfairDiagnosticReport: () => ipcRenderer.invoke('betfair:diagnostic-export'),
  exportBetfairDiagnosticToFile: () => ipcRenderer.invoke('betfair:diagnostic-export-file'),
  onBetfairDiagnosticEntry: (
    callback: (entry: import('@bolt-types/index').DiagnosticNetworkEntry) => void
  ) => {
    const handler = (
      _e: IpcRendererEvent,
      entry: import('@bolt-types/index').DiagnosticNetworkEntry
    ) => callback(entry)
    ipcRenderer.on('betfair:diagnostic-entry', handler)
    return () => ipcRenderer.removeListener('betfair:diagnostic-entry', handler)
  },
  getBotStatus: () => ipcRenderer.invoke('app:bot-status'),
  startBot: () => ipcRenderer.invoke('app:start-bot'),
  stopBot: () => ipcRenderer.invoke('app:stop-bot'),
  listTipSources: () => ipcRenderer.invoke('tips:list-sources'),
  listTips: () => ipcRenderer.invoke('tips:list'),
  saveTipSource: (input: import('@bolt-types/index').TipSource) =>
    ipcRenderer.invoke('tips:save-source', input),
  deleteTipSource: (id: string) => ipcRenderer.invoke('tips:delete-source', id),
  refreshTipSource: (id: string) => ipcRenderer.invoke('tips:refresh-source', id),
  refreshAllTips: () => ipcRenderer.invoke('tips:refresh-all'),
  setTipEnabled: (id: string, enabled: boolean) => ipcRenderer.invoke('tips:set-enabled', id, enabled),
  deleteTips: (ids: string[]) => ipcRenderer.invoke('tips:delete', ids),
  onTipsUpdated: (callback: () => void) => {
    const handler = () => callback()
    ipcRenderer.on('tips:updated', handler)
    return () => ipcRenderer.removeListener('tips:updated', handler)
  },
  listStrategies: () => ipcRenderer.invoke('strategies:list'),
  saveStrategy: (strategy: Strategy) => ipcRenderer.invoke('strategies:save', strategy),
  deleteStrategy: (id: string) => ipcRenderer.invoke('strategies:delete', id),
  listBets: (filter?: Record<string, string>) => ipcRenderer.invoke('bets:list', filter),
  listOrderEvents: (betId: string) => ipcRenderer.invoke('bets:events', betId),
  listOrdersToReview: () => ipcRenderer.invoke('bets:to-review'),
  prepareOrderResolution: (request: unknown) => ipcRenderer.invoke('bets:resolve-prepare', request),
  confirmOrderResolution: (token: string) => ipcRenderer.invoke('bets:resolve-confirm', token),
  clearBets: (ids: string[]) => ipcRenderer.invoke('bets:clear', ids),
  onBetsUpdated: (callback: () => void) => {
    const handler = () => callback()
    ipcRenderer.on('bets:updated', handler)
    return () => ipcRenderer.removeListener('bets:updated', handler)
  },
  subscribeLogs: (callback: (entry: LogEntry) => void) => {
    ipcRenderer.send('logs:subscribe')
    const handler = (_e: IpcRendererEvent, entry: LogEntry) => callback(entry)
    ipcRenderer.on('logs:entry', handler)
    return () => {
      ipcRenderer.removeListener('logs:entry', handler)
      ipcRenderer.send('logs:unsubscribe')
    }
  }
}

contextBridge.exposeInMainWorld('boltAPI', boltAPI)
