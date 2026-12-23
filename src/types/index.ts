export type LogLevel = 'DEBUG' | 'INFO' | 'WARNING' | 'ERROR'

export type OperationMode = 'SIMULATION' | 'REAL'

export type BetSide = 'BACK' | 'LAY'

export type OrderType = 'LIMIT' | 'MARKET'

/** Comportamento da ordem não correspondida quando o mercado suspende / vira in-play */
export type PersistenceType = 'LAPSE' | 'PERSIST'

/** Como a ordem interage com o livro da Magic Markets */
export type ExchangeMode = 'make_and_take' | 'take_only' | 'dark'

export type ConnectionStatus = 'connected' | 'disconnected' | 'connecting' | 'error'

export type BetfairBrowserStatus = {
  status: 'disconnected' | 'connecting' | 'connected' | 'expired' | 'error'
  url?: string
  lastCheckedAt?: string
  error?: string
  visible: boolean
  /** Navegador já foi aberto e tem página carregada (não é about:blank) */
  opened?: boolean
}

export type BetfairLoginResult = {
  success: boolean
  error?: string
  requiresTwoFactor?: boolean
  url?: string
}

export type BrowserBounds = {
  x: number
  y: number
  width: number
  height: number
}

export type MarketType =
  | 'OVER_0_5'
  | 'OVER_1_5'
  | 'OVER_2_5'
  | 'OVER_3_5'
  | 'MATCH_ODDS'
  | 'BOTH_TEAMS_SCORE'
  | 'CUSTOM'

export type ConditionOperator = '>=' | '<=' | '>' | '<' | '=' | '!='

export type StakeType = 'FIXED' | 'PERCENT_BANKROLL'

export type BetStatus =
  | 'PENDING'
  | 'UNMATCHED'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'LAPSED'
  | 'VOIDED'
  | 'SETTLED'
  | 'UNKNOWN'

export interface AuthValidationResult {
  valid: boolean
  user?: string
  plan?: string
  expiresAt?: string
  authorizedForOpenBot?: boolean
  lastValidatedAt?: string
  error?: string
  /** The server answered and refused the token (not a network or server failure). */
  tokenRejected?: boolean
  /** No answer about the token (network, timeout, 408/425/429, 5xx, unreadable reply): neither valid nor refused. */
  transient?: boolean
  /** Wait asked by the server (Retry-After), in ms. */
  retryAfterMs?: number
}

/** stored = encrypted by the system; memory = until OpenBot closes; runtime = supplied at start-up; blocked = on disk without protection. */
export type CredentialState = 'none' | 'stored' | 'memory' | 'runtime' | 'blocked'

export interface CredentialStatus {
  label: string
  state: CredentialState
  backend: string
  /** Permissions of the file, when it exists. */
  fileMode?: string
  /** Safe procedure, when the credential is blocked. */
  help?: string
}

export interface CredentialInventory {
  backend: string
  /** False: nothing new is written to disk. */
  protected: boolean
  /** Futodds token of the active house. */
  futodds: CredentialStatus
  /** Every credential present, for all the providers. */
  items: CredentialStatus[]
}

export interface CredentialSaveResult {
  valid: boolean
  error?: string
  /** The credential works but was not written to disk. */
  notice?: string
}

export interface SessionInfo {
  tokenStored: boolean
  user?: string
  plan?: string
  expiresAt?: string
  authorized: boolean
  lastValidatedAt?: string
  /** Authorization lost because the server refused the token. */
  tokenRejected?: boolean
  /** RC-A01: an authorized session that cannot be verified now. `authorized` is false (no new order), the bot is not stopped. */
  suspended?: boolean
}

export interface MarketLiquidityLevel {
  odds: number
  available: number
  /** Smallest stake accepted at this price; absent without a minimum. */
  minStake?: number
  /** ISO time since when the house says this price has not changed; absent when it does not say. */
  unchangedSince?: string
}

export interface Selection {
  id: string
  name: string
  backOdds?: number
  layOdds?: number
  backAvailable?: number
  layAvailable?: number
  /** Prices available to a BACK order, as the exchanges publish them (Betfair: availableToBack). */
  backOffers?: MarketLiquidityLevel[]
  /** Prices available to a LAY order (Betfair: availableToLay). */
  layOffers?: MarketLiquidityLevel[]
}

export interface Market {
  id: string
  eventId: string
  name: string
  type: MarketType | string
  status: string
  selections: Selection[]
  /** RC-D05: ISO time these prices were true at the latest known moment. Set by getMarketData; without it no paper order. */
  capturedAt?: string
  inPlay?: boolean
  /** How long the house holds an order before matching it. In play and absent = not published. */
  orderDelayMs?: number
  /** Smallest stake of the house. */
  minStake?: number
  /** Least the other side has to risk for an order to rest in the book; under it the order only takes. */
  minRestingCounterpart?: number
}

export interface GameStats {
  possession?: { home: number; away: number }
  shots?: { home: number; away: number }
  shotsOnTarget?: { home: number; away: number }
  corners?: { home: number; away: number }
  attacks?: { home: number; away: number }
  dangerousAttacks?: { home: number; away: number }
  pressure?: { home: number; away: number }
}

export interface Game {
  id: string
  /** Id do fixture Futodds, usado para cruzar casas em matches-links. */
  fixtureId?: string
  /** event_id da Magic Markets (YYYY-MM-DD,homeId,awayId). */
  magicEventId?: string
  /** Página do evento na Magic Markets, quando o Futodds devolve o link. */
  magicEventUrl?: string
  /** id do evento na BetDEX (último segmento do link do Futodds). */
  betdexEventId?: string
  betdexEventUrl?: string
  /** id do jogo (pré-jogo) na 4casters, do link exchange-single do Futodds. A Golazo usa o mesmo id. */
  fourcastersGameId?: string
  fourcastersGameUrl?: string
  /** id do evento na Betional, do link /sport/football/event/{id} do Futodds. */
  betionalEventId?: string
  betionalEventUrl?: string
  homeTeam: string
  awayTeam: string
  competition?: string
  countryCode?: string
  kickoffAt?: string
  minute?: number
  homeScore?: number
  awayScore?: number
  stats?: GameStats
  probabilities?: Record<string, number>
  status: string
}

export interface StrategyCondition {
  field: string
  operator: ConditionOperator
  value: number | string | boolean
}

export interface StrategyStake {
  type: StakeType
  value: number
}

export interface Strategy {
  id: string
  name: string
  /** Texto livre para o usuário lembrar o propósito da estratégia */
  description?: string
  enabled: boolean
  /** Chave do mercado Betfair (ex.: MATCH_ODDS, OVER_UNDER_1.5_GOALS) */
  market: MarketType | string
  /** Template da seleção (ex.: Empate, Mais de 1,5 gols, {TEAM_A}) */
  selection: string
  side: BetSide
  conditions: StrategyCondition[]
  stake: StrategyStake
  minOdds?: number
  maxOdds?: number
  /** Ticks em desvantagem na odd de envio (BACK desce, LAY sobe) */
  disadvantageTicks?: number
  cooldownMinutes?: number
  /** Máximo de entradas da estratégia no mesmo jogo (todos os mercados) */
  maxEntriesPerEvent?: number
  /** Máximo de entradas da estratégia no mesmo jogo + mesmo mercado */
  maxEntriesPerMarket?: number
  maxEntriesTotal?: number
  /** Se true, só avalia jogos com dica ativa do tipProvider */
  useImportedTips?: boolean
  /** Um ou mais providers, separados por vírgula */
  tipProvider?: string
  /** Se true, mercado, seleção e tipo de aposta vêm da dica do CSV */
  useTipMarket?: boolean
  /** Se true, a ordem usa o Price do CSV em vez da odd disponível na Betfair */
  useTipPrice?: boolean
  /** Se true, a ordem não correspondida permanece no livro quando o mercado suspende (PERSIST) */
  persistInPlay?: boolean
  /** Exchanges por API: como a ordem cruza com o livro. Betfair ignora. */
  exchangeMode?: ExchangeMode
  /** Exchanges por API: segundos que a ordem fica aberta. Betfair ignora. */
  orderDurationSeconds?: number
  createdAt: string
  updatedAt: string
}

export interface PlaceBetRequest {
  marketId: string
  selectionId: string
  eventId?: string
  side: BetSide
  odds: number
  stake: number
  orderType: OrderType
  strategyId?: string
  persistenceType?: PersistenceType
  exchangeMode?: ExchangeMode
  orderDurationSeconds?: number
  minOdds?: number
  maxOdds?: number
  eventName?: string
  selectionName?: string
  currentScore?: [number, number]
  /** Stable client-generated idempotency/reference token passed to providers. */
  clientReference?: string
  /** RC-B04: largest risk the operating limits still allow, set by ExecutionEngine; adapters refuse above it. */
  maxLiability?: number
}

/**
 * Evidence that a failed placement was certainly not accepted (RC-G01).
 * - NOT_SENT: the request was refused locally and never transmitted to the provider.
 * - PROVIDER_REJECTED: the provider answered with a rejection code that its documentation
 *   (or authorised evidence) defines as "order not placed"; see CERTAIN_REJECTION_CODES.
 * Without this evidence an unsuccessful placement is persisted as UNKNOWN, never REJECTED.
 */
/** RC-B02: state of the execution kill switch. */
export type KillSwitchReason = 'MANUAL' | 'AUTH_INVALID' | 'AMBIGUOUS_UNRESOLVED' | 'DB_INTEGRITY' | 'DB_RESTORED' | 'STATE_UNREADABLE'

export interface KillSwitchRecord {
  id: string
  reason: KillSwitchReason
  detail: string
  activatedAt: string
}

export interface KillSwitchState {
  active: boolean
  record?: KillSwitchRecord
}

/** RC-B03: state of the gate for real mutations. `operative`: LIVE on, REAL mode and confirmed in this session. */
export interface RealGateState {
  live: boolean
  mode: OperationMode
  operative: boolean
}

/**
 * Typed reasons for a placement refused before any order transmission. Set only by code paths
 * that return before the provider's order-submission call; never derived from error text.
 */
export type NotSentReason =
  | 'SESSION_UNAVAILABLE'
  | 'INVALID_STAKE'
  | 'STAKE_ROUNDS_TO_ZERO'
  | 'SELECTION_INCOMPLETE'
  | 'ORDER_NOT_SUPPORTED'
  | 'MARKET_UNRESOLVED'
  | 'NO_PRICE_AVAILABLE'
  | 'INVALID_ODDS'
  | 'ODDS_OUT_OF_RANGE'
  | 'QUOTE_REFUSED'
  | 'CLIENT_REFERENCE_INVALID'
  | 'ENDPOINT_NOT_EXECUTED'
  | 'KILL_SWITCH'
  | 'REAL_DISABLED'
  | 'RISK_LIMIT'
  | 'NOT_AUTHORIZED'
  | 'SCHEMA_CHANGED'
  | 'PRE_SEND_ERROR'

export type PlacementRejectionEvidence =
  | { kind: 'NOT_SENT'; reason: NotSentReason }
  | { kind: 'PROVIDER_REJECTED'; code: string; httpStatus?: number }

export interface PlaceBetResult {
  /** Mode the order was handled in, set by ExecutionEngine (the current mode may have changed since). */
  placementMode?: OperationMode
  success: boolean
  betId?: string
  status: BetStatus
  message?: string
  error?: string
  matchedOdds?: number
  /** Absent when the provider did not say it: never zero by default (RC-C02). */
  matchedStake?: number
  /** Still open at the provider; absent when it did not say it. */
  remainingStake?: number
  matched?: boolean
  /** Required for a REAL placement to be stored as REJECTED (RC-G01). */
  rejectionEvidence?: PlacementRejectionEvidence
}

export interface Signal {
  strategyId: string
  strategyName: string
  gameId: string
  eventId: string
  marketId: string
  marketName: string
  selectionId: string
  selectionName: string
  side: BetSide
  odds: number
  orderOdds: number
  disadvantageTicks?: number
  persistInPlay?: boolean
  exchangeMode?: ExchangeMode
  orderDurationSeconds?: number
  minOdds?: number
  maxOdds?: number
  stake: number
  timestamp: string
  reason: string
  tipId?: string
  currentScore?: [number, number]
}

export interface RiskCheckResult {
  approved: boolean
  reason?: string
}

/** RC-C01: one line of the append-only history of an order. */
export interface OrderEvent {
  id: number
  type: 'BASELINE' | 'STATUS' | 'DATA' | 'DELETED' | 'PROVIDER_REQUEST' | 'PROVIDER_RESULT' | 'RECONCILIATION'
  fromStatus?: string
  toStatus?: string
  outcome?: string
  source: string
  createdAt: string
  /** Sanitized JSON; absent when it expired or never existed. */
  payload?: string
}

/** RC-R02: what the operator declares about an uncertain order; EVIDENCE takes the status read from the bookmaker. */
export type OrderDecision = 'EVIDENCE' | 'NOT_PLACED' | 'CLOSED_UNMATCHED' | 'UNMATCHED' | 'ACCEPTED' | 'SETTLED' | 'REOPEN'

export interface OrderResolutionRequest {
  betId: string
  decision: OrderDecision
  /** Mandatory: why the operator decides this. */
  reason: string
  /** Number of the order at the bookmaker, when known. */
  externalBetId?: string
  /** Final profit or loss, only for SETTLED. */
  result?: number
}

/** First step: nothing has changed yet. `token` confirms exactly this proposal, once, for a few minutes. */
export type OrderResolutionProposal =
  | { ok: true; token: string; betId: string; decision: OrderDecision; fromStatus: BetStatus; toStatus: BetStatus; externalBetId?: string; result?: number; evidence: string }
  | { ok: false; error: string }

export type OrderResolutionResult = { ok: true; status: BetStatus } | { ok: false; error: string }

/** An order the operator may have to check: uncertain, legacy rejection without evidence, or resolved by hand. */
export interface OrderToReview {
  bet: BetRecord
  /** UNCERTAIN: PENDING/UNKNOWN. OVERDUE: REAL, still open after the normal time. LEGACY_REJECTED: rejected before the evidence rule. RESOLVED: by the operator, can be reopened. */
  kind: 'UNCERTAIN' | 'OVERDUE' | 'LEGACY_REJECTED' | 'RESOLVED'
  /** The last decision of the operator can still be reopened. */
  reopenable: boolean
  accountKey?: string
  /** The account in use now is, or may be, another one. */
  otherAccount: boolean
  lastLookup?: { outcome: string; at: string }
  lastProviderResult?: { outcome: string; at: string }
  resolution?: { decision: OrderDecision; author: string; reason: string; at: string }
  /** How the bookmaker can be asked: by our reference, only by its order number, or not at all. */
  evidence: 'REFERENCE' | 'ORDER_ID' | 'NONE'
  /** Why it cannot be resolved now (other mode), when so. */
  blocked?: string
}

export interface BetRecord {
  id: string
  /** LEGACY_REJECTED: rejection without evidence, still to be checked; REVIEWED: checked. Both block a resend. */
  reviewMark?: 'LEGACY_REJECTED' | 'REVIEWED'
  strategyId: string
  strategyName: string
  eventId: string
  eventName: string
  marketId: string
  marketName: string
  selectionId: string
  selectionName: string
  side: BetSide
  odds: number
  /** REAL: requested stake. SIMULATION: matched stake. */
  stake: number
  /** REAL only (RC-C02): price sent, and what the provider says of the order. Absent = not known. */
  limitOdds?: number
  matchedStake?: number
  matchedOdds?: number
  remainingStake?: number
  result?: number
  status: BetStatus
  mode: OperationMode
  placedAt: string
  settledAt?: string
  externalBetId?: string
  /** Stable client reference persisted before provider placement. */
  clientReference?: string
  tipId?: string
  statusMessage?: string
}

export interface DashboardStats {
  futoddsStatus: ConnectionStatus
  betfairStatus: ConnectionStatus
  mode: OperationMode
  balance: number
  activeStrategies: number
  monitoredGames: number
  operationsToday: number
  profitLossToday: number
  liveGames?: Game[]
  upcomingGames?: Game[]
}

export interface LogEntry {
  id: string
  timestamp: string
  level: LogLevel
  message: string
  context?: string
  strategyId?: string
}

/** RC-C04: `rescue` = what was in memory when the file of the database was lost or damaged; `migration` = before a change of version. */
export type BackupKind = 'manual' | 'auto' | 'pre-restore' | 'rescue' | 'migration'

export interface BackupInfo {
  name: string
  kind: BackupKind
  createdAt: string
  size: number
}

export interface BackupStatus {
  directory: string
  logDirectory: string | null
  backups: BackupInfo[]
  /** Restore waiting for the next start. */
  pendingRestore?: string
  /** What happened to the restore asked before this start. */
  lastRestore?: { name: string; error?: string }
}

export interface TipSource {
  id: string
  label: string
  url: string
  enabled: boolean
  pollIntervalSeconds: number
  lastFetchedAt?: string
  lastError?: string
  lastTipCount: number
  createdAt: string
  updatedAt: string
  /** RC-C04: `memory` = the address is lost when OpenBot is closed; `missing` = `url` has no key, it must be typed again. */
  urlState?: 'memory' | 'missing'
}

export interface Tip {
  id: string
  sourceId: string
  sourceLabel: string
  provider: string
  marketType: string
  selectionName: string
  eventId: string
  eventName?: string
  eventKickoff?: string
  price: number
  fetchedAt: string
  enabled: boolean
  side?: BetSide
}

export type Bookmaker =
  | 'betfair'
  | 'magicmarkets'
  | 'betdex'
  | 'fourcasters'
  | 'golazo'
  | 'betional'
  | 'ex96'

export type BetfairSite = 'br' | 'com'

export interface AppSettings {
  futoddsPollInterval: number
  authRefreshInterval: number
  autoStartBot: boolean
  defaultMode: OperationMode
  dailyLimit: number
  defaultStakePercent: number
  maxStake: number
  maxExposure: number
  maxBetsPerGame: number
  maxSimultaneousBets: number
  /** Largest loss accepted in one day (UTC), counting the orders still open as if they were all lost. */
  maxDailyLoss: number
  logLevel: LogLevel
  browserNetworkDebug: boolean
  /** Exchange usada no Chrome e nas APIs: betfair.bet.br ou betfair.com. */
  betfairSite: BetfairSite
  /** Optional verified exchange commission rate by bookmaker/account (0..1). Missing means unknown, never zero by assumption. */
  commissionRatesByBookmaker: Partial<Record<Bookmaker, number>>
  /** RC-D05: rates of single accounts (key = commissionAccount of the adapter). The rate of the bookmaker is their default. */
  commissionRatesByAccount: Partial<Record<Bookmaker, Record<string, number>>>
  /** RC-D05: fixed wait before a paper order is matched, on top of the delay of the house. */
  simulationLatencyMs: number
  /**
   * Dicas CSV usam mercados Betfair. Na Magic, cada chave Betfair pode apontar
   * para a chave oficial do catálogo Magic Markets.
   */
  betfairToMagicMarketMap: Record<string, string>
  /** Mesmo papel do mapa Magic, para o catálogo da BetDEX. */
  betfairToBetdexMarketMap: Record<string, string>
  /** Mesmo papel do mapa Magic, para o catálogo da 4casters. */
  betfairToFourcastersMarketMap: Record<string, string>
  /** Mesmo papel, para a Golazo (mesmo catálogo da 4casters). */
  betfairToGolazoMarketMap: Record<string, string>
  /** Envia mensagem no Telegram quando o bot registra uma aposta (simulação ou real). */
  telegramAlertsEnabled: boolean
  /** Chat id do Telegram (usuário ou grupo; grupos começam com -). */
  telegramChatId: string
  /** Modelo da mensagem; placeholders {{modo}}, {{casa}}, {{evento}}, etc. */
  telegramMessageTemplate: string
}

export interface DiagnosticReport {
  appVersion: string
  os: string
  futoddsStatus: ConnectionStatus
  betfairStatus: ConnectionStatus
  lastFutoddsSync?: string
  gamesCount: number
  strategiesCount: number
  recentErrors: string[]
  generatedAt: string
}

export type DiagnosticOperationType =
  | 'login'
  | 'cookies'
  | 'balance'
  | 'markets'
  | 'marketBook'
  | 'placeBet'
  | 'cancelBet'
  | 'openBets'
  | 'navigation'
  | 'stream'
  | 'marker'
  | 'other'

/** RC-G03: houses used through a browser, whose network traffic the user may record. */
export type RecordableHouse = 'betfair' | 'betional' | 'ex96'

/** Why a body or a frame is not (all) in the recording. */
export type DiagnosticBodyNote = 'empty' | 'omitted' | 'shortened' | 'unavailable'

export interface DiagnosticNetworkEntry {
  id: string
  requestId: string
  /** Order in which the requests left and the frames passed; the entries are listed as they end. */
  seq: number
  kind: 'http' | 'websocket' | 'marker'
  timestamp: string
  method: string
  url: string
  requestHeaders?: Record<string, string>
  requestBody?: unknown
  requestBodyNote?: DiagnosticBodyNote
  statusCode?: number
  responseHeaders?: Record<string, string>
  mimeType?: string
  operationType: DiagnosticOperationType
  responseBody?: unknown
  responseBodyNote?: DiagnosticBodyNote
  /** WebSocket: what happened. `requestId` is the connection. */
  frame?: 'open' | 'sent' | 'received' | 'error' | 'closed'
  error?: string
  durationMs?: number
  markerLabel?: string
}

export interface DiagnosticRecorderStatus {
  recording: boolean
  house?: RecordableHouse
  startedAt?: string
  label?: string
  entryCount: number
  /** Entries left out: too many, or too many frames of a connection. */
  dropped: number
  /** Why the recording ended without the user. */
  stoppedBecause?: string
  captured: {
    login: boolean
    balance: boolean
    markets: boolean
    marketBook: boolean
    placeBet: boolean
    cancelBet: boolean
    openBets: boolean
  }
}

export type DiagnosticUnrecorded = 'workers' | 'frames of other sites' | 'other tabs'

/** The file of a recording, always redacted. `version` changes with the format. */
export interface DiagnosticSessionReport {
  format: 'openbot-network-recording'
  version: 1
  house: RecordableHouse
  label?: string
  startedAt: string
  endedAt: string
  dropped: number
  /** Traffic of the browser that this file never holds: its absence here is not proof that there was none. */
  notRecorded?: DiagnosticUnrecorded[]
  byOperation: Record<DiagnosticOperationType, number>
  entries: DiagnosticNetworkEntry[]
}

export interface DiagnosticExportResult {
  path: string
}

/** What an adapter can do for the common contract (RC-G02). */
export type ProviderCapability =
  | 'balance'
  | 'markets'
  /** Current prices and sizes of one market, good enough for the SIM matching. */
  | 'executableSnapshot'
  | 'placeOrder'
  | 'cancelOrder'
  | 'openOrders'
  | 'orderHistory'
  /** State of one order from its provider identifier. */
  | 'orderStatus'
  /** Search of an order by our stable reference, after an uncertain outcome. */
  | 'referenceLookup'
  /** Profit or loss of one order as computed by the provider. */
  | 'settledResult'

export interface CapabilityDeclaration {
  /** SUPPORTED: implemented in the adapter, not certified with the real provider. BLOCKED: an external condition is missing. */
  status: 'SUPPORTED' | 'UNSUPPORTED' | 'BLOCKED'
  note?: string
}

export type ProviderCapabilities = Readonly<Record<ProviderCapability, CapabilityDeclaration>>

export interface BettingProvider {
  /** RC-D05: identity of the connected account, only where the house gives one. Empty while unknown. */
  readonly commissionAccount?: string
  capabilities(): ProviderCapabilities
  connect(): Promise<void>
  disconnect(): Promise<void>
  getBalance(): Promise<number>
  getMarkets(eventId: string): Promise<Market[]>
  /** Throws UnsupportedCapability without 'executableSnapshot'. */
  getMarketData(marketId: string): Promise<Market>
  /** Optional pure local reference generator for providers with native reference lookup. */
  createClientReference?(request: PlaceBetRequest): string
  placeBet(request: PlaceBetRequest): Promise<PlaceBetResult>
  /**
   * RC-R02 (FU-G01-C): declared only by adapters reviewed to ask realGate for a `create` immediately before
   * every request that can make an order. Without it an exception from placeBet is always uncertain.
   */
  readonly gatesEveryCreate?: true
  /** RC-D01: why placeBet would refuse a REAL order like this one whatever its price: asked before anything is stored. */
  unsupportedRealOrder?(order: Pick<PlaceBetRequest, 'side' | 'marketId'>): string | undefined
  /** These three throw UnsupportedCapability when not available: never false or [] in its place. */
  cancelBet(betId: string): Promise<boolean>
  getOpenBets(): Promise<BetRecord[]>
  getBetHistory(): Promise<BetRecord[]>
  isConnected(): boolean
  clearMarketCache(): void
  resolveMarketSelection(
    eventId: string,
    marketKey: string,
    selectionTemplate: string,
    side: BetSide,
    context?: { homeTeam: string; awayTeam: string; homeScore?: number; awayScore?: number }
  ): Promise<{ market: Market; selectionId: string; selectionName: string; odds: number } | null>
}
