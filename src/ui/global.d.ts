import type {
  CredentialInventory,
  CredentialSaveResult,
  CredentialStatus,
  AppSettings,
  BackupInfo,
  BackupStatus,
  AuthValidationResult,
  BetfairBrowserStatus,
  BetfairLoginResult,
  BetRecord,
  BrowserBounds,
  DiagnosticExportResult,
  DiagnosticNetworkEntry,
  DiagnosticRecorderStatus,
  DiagnosticSessionReport,
  DashboardStats,
  DiagnosticReport,
  Game,
  LogEntry,
  KillSwitchState,
  RealGateState,
  OperationMode,
  OrderEvent,
  OrderResolutionProposal,
  OrderResolutionRequest,
  OrderResolutionResult,
  OrderToReview,
  SessionInfo,
  Strategy,
  Tip,
  TipSource
} from '@bolt-types/index'

export interface NetworkLogEntry {
  id: string
  timestamp: string
  method: string
  url: string
  statusCode?: number
  resourceType?: string
  maskedHeaders?: string
  error?: string
}

export interface BoltAPI {
  getBookmaker: () => Promise<import('@bolt-types/index').Bookmaker | null>
  selectBookmaker: (bookmaker: import('@bolt-types/index').Bookmaker) => Promise<OperationMode>
  getConfig: () => Promise<{
    appName: string
    appSubtitle: string
    futoddsApiEndpoint: string
    futoddsUpcomingEndpoint: string
    betfairUrl: string
  }>
  getDashboard: () => Promise<DashboardStats>
  getMonitoredGames: () => Promise<{ live: Game[]; upcoming: Game[] }>
  openMonitoredGame: (gameId: string) => Promise<void>
  getSettings: () => Promise<AppSettings>
  saveSettings: (partial: Partial<AppSettings>) => Promise<AppSettings>
  getCommissionAccount: () => Promise<string | null>
  getSession: () => Promise<SessionInfo>
  getLogs: () => Promise<LogEntry[]>
  getBackups: () => Promise<BackupStatus>
  createBackup: () => Promise<BackupInfo>
  restoreBackup: (name: string, phrase: string) => Promise<void>
  getMode: () => Promise<OperationMode>
  setMode: (mode: OperationMode, confirmed?: boolean) => Promise<OperationMode>
  onModeChange: (callback: (mode: OperationMode) => void) => () => void
  getRealGate: () => Promise<RealGateState>
  setLive: (enabled: boolean, phrase?: string) => Promise<RealGateState>
  getKillSwitch: () => Promise<KillSwitchState>
  getUncertainRealOrderCount: () => Promise<number | null>
  activateKillSwitch: () => Promise<KillSwitchState>
  deactivateKillSwitch: (activationId: string, confirmed: boolean) => Promise<KillSwitchState>
  onKillSwitchChange: (callback: (state: KillSwitchState) => void) => () => void
  getDiagnostic: () => Promise<DiagnosticReport>
  validateToken: (token: string) => Promise<AuthValidationResult>
  storeToken: (token: string) => Promise<{ success: boolean; error?: string; notice?: string }>
  clearAuth: () => Promise<{ success: boolean }>
  refreshAuth: () => Promise<AuthValidationResult>
  onAuthUnauthorized: (callback: () => void) => () => void
  getCredentials: () => Promise<CredentialInventory>
  getMagicApiStatus: () => Promise<{ stored: boolean; connected: boolean; credential: CredentialStatus }>
  storeMagicApiKey: (apiKey: string) => Promise<CredentialSaveResult>
  clearMagicApiKey: () => Promise<void>
  getBetdexApiStatus: () => Promise<{ stored: boolean; connected: boolean; walletId: string | null; credential: CredentialStatus }>
  storeBetdexCredentials: (walletId: string, apiKey: string) => Promise<CredentialSaveResult>
  clearBetdexCredentials: () => Promise<void>
  getFourcastersApiStatus: (
    brand: 'fourcasters' | 'golazo'
  ) => Promise<{ stored: boolean; connected: boolean; keyId: string | null; username: string | null; credential: CredentialStatus }>
  storeFourcastersCredentials: (
    brand: 'fourcasters' | 'golazo',
    apiKey: string
  ) => Promise<CredentialSaveResult>
  clearFourcastersCredentials: (brand: 'fourcasters' | 'golazo') => Promise<void>
  getTelegramStatus: () => Promise<{ stored: boolean; enabled: boolean; chatIdConfigured: boolean; credential: CredentialStatus }>
  storeTelegramBotToken: (token: string) => Promise<CredentialSaveResult>
  clearTelegramBotToken: () => Promise<{ success: boolean }>
  sendTelegramTestMessage: () => Promise<{ ok: boolean; error?: string }>
  getBetionalStatus: () => Promise<BetfairBrowserStatus>
  openBetionalBrowser: () => Promise<BetfairBrowserStatus>
  checkBetionalSession: () => Promise<BetfairBrowserStatus['status']>
  disconnectBetional: () => Promise<{ success: boolean }>
  loginBetional: () => Promise<BetfairLoginResult>
  onBetionalStatus: (callback: (status: BetfairBrowserStatus) => void) => () => void
  getEx96Status: () => Promise<BetfairBrowserStatus>
  openEx96Browser: () => Promise<BetfairBrowserStatus>
  checkEx96Session: () => Promise<BetfairBrowserStatus['status']>
  disconnectEx96: () => Promise<{ success: boolean }>
  loginEx96: () => Promise<BetfairLoginResult>
  onEx96Status: (callback: (status: BetfairBrowserStatus) => void) => () => void
  getBetfairStatus: () => Promise<BetfairBrowserStatus>
  openBetfairBrowser: () => Promise<BetfairBrowserStatus>
  openBetfairEvent: (eventId: string) => Promise<BetfairBrowserStatus>
  checkBetfairSession: () => Promise<BetfairBrowserStatus['status']>
  disconnectBetfair: () => Promise<{ success: boolean }>
  loginBetfair: () => Promise<BetfairLoginResult>
  setBetfairBounds: (bounds: BrowserBounds) => Promise<void>
  hideBetfairBrowser: () => Promise<void>
  onBetfairStatus: (callback: (status: BetfairBrowserStatus) => void) => () => void
  onBetfairSyncBounds: (callback: () => void) => () => void
  getNetworkLogs: () => Promise<NetworkLogEntry[]>
  getNetworkReport: () => Promise<unknown>
  startBetfairDiagnostic: (label?: string) => Promise<DiagnosticRecorderStatus>
  stopBetfairDiagnostic: () => Promise<DiagnosticRecorderStatus>
  getBetfairDiagnosticStatus: () => Promise<DiagnosticRecorderStatus>
  getBetfairDiagnosticEntries: () => Promise<DiagnosticNetworkEntry[]>
  addBetfairDiagnosticMarker: (label: string) => Promise<DiagnosticNetworkEntry>
  clearBetfairDiagnostic: () => Promise<{ success: boolean }>
  exportBetfairDiagnosticReport: () => Promise<DiagnosticSessionReport>
  exportBetfairDiagnosticToFile: () => Promise<DiagnosticExportResult>
  onBetfairDiagnosticEntry: (callback: (entry: DiagnosticNetworkEntry) => void) => () => void
  getBotStatus: () => Promise<boolean>
  startBot: () => Promise<void>
  stopBot: () => Promise<void>
  listTipSources: () => Promise<TipSource[]>
  listTips: () => Promise<Tip[]>
  saveTipSource: (input: Partial<TipSource> & Pick<TipSource, 'url' | 'label' | 'enabled' | 'pollIntervalSeconds'>) => Promise<TipSource>
  deleteTipSource: (id: string) => Promise<void>
  refreshTipSource: (id: string) => Promise<void>
  refreshAllTips: () => Promise<void>
  setTipEnabled: (id: string, enabled: boolean) => Promise<void>
  deleteTips: (ids: string[]) => Promise<number>
  onTipsUpdated: (callback: () => void) => () => void
  listStrategies: () => Promise<Strategy[]>
  saveStrategy: (strategy: Strategy) => Promise<void>
  deleteStrategy: (id: string) => Promise<void>
  listBets: (filter?: {
    strategyId?: string
    eventId?: string
    mode?: OperationMode
    status?: string
    fromDate?: string
    toDate?: string
  }) => Promise<BetRecord[]>
  listOrderEvents: (betId: string) => Promise<OrderEvent[]>
  listOrdersToReview: () => Promise<OrderToReview[]>
  prepareOrderResolution: (request: OrderResolutionRequest) => Promise<OrderResolutionProposal>
  confirmOrderResolution: (token: string) => Promise<OrderResolutionResult>
  clearBets: (ids: string[]) => Promise<number>
  onBetsUpdated: (callback: () => void) => () => void
  subscribeLogs: (callback: (entry: LogEntry) => void) => () => void
}

declare global {
  interface Window {
    boltAPI: BoltAPI
  }
}

export {}
