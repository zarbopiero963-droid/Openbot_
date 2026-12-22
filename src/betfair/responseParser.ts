import { publishedOrderDelay } from '../execution/bookLevels'
import type { Market, Selection } from '@bolt-types/index'
import { BETFAIR_MATCH_ODDS_DRAW_SELECTION_ID } from './betfairConstants'

interface RawRunner {
  selectionId?: number | string
  runnerName?: string
  exchange?: {
    availableToBack?: Array<{ price?: number | string; size?: number | string }>
    availableToLay?: Array<{ price?: number | string; size?: number | string }>
  }
  ex?: {
    availableToBack?: Array<{ price?: number | string; size?: number | string }>
    availableToLay?: Array<{ price?: number | string; size?: number | string }>
  }
}

function coerceOddsPrice(value: number | string | undefined): number | undefined {
  if (value === undefined || value === null || value === '') return undefined
  const parsed = typeof value === 'number' ? value : Number(String(value).replace(',', '.'))
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined
}

interface RawMarket {
  marketId?: string
  marketName?: string
  marketType?: string
  marketStatus?: string
  eventId?: string
  inPlay?: boolean
  /** Seconds an order is held before it is matched. */
  betDelay?: unknown
  runners?: RawRunner[]
}

export function parseMarketsFromResponse(data: unknown, eventId: string): Market[] {
  const markets: Market[] = []

  const extractMarkets = (obj: unknown): RawMarket[] => {
    if (!obj || typeof obj !== 'object') return []

    if (Array.isArray(obj)) {
      return obj as RawMarket[]
    }

    const record = obj as Record<string, unknown>

    if (record.attachments && typeof record.attachments === 'object') {
      const attachments = record.attachments as Record<string, unknown>
      if (attachments.markets && typeof attachments.markets === 'object') {
        return Object.values(attachments.markets as Record<string, RawMarket>)
      }
    }

    if (Array.isArray(record.eventTypes)) {
      const fromBook: RawMarket[] = []
      for (const eventType of record.eventTypes as Array<Record<string, unknown>>) {
        for (const eventNode of (eventType.eventNodes as Array<Record<string, unknown>>) ?? []) {
          const resolvedEventId = String(eventNode.eventId ?? eventId)
          for (const marketNode of (eventNode.marketNodes as Array<Record<string, unknown>>) ?? []) {
            const runnerList = (marketNode.runners as RawRunner[] | undefined) ?? []
            const runners = runnerList.map((runner) => ({
              selectionId: runner.selectionId,
              runnerName: runner.runnerName,
              ex: {
                availableToBack: runner.exchange?.availableToBack ?? runner.ex?.availableToBack,
                availableToLay: runner.exchange?.availableToLay ?? runner.ex?.availableToLay
              }
            }))

            const description = marketNode.description as
              | { marketName?: string; marketType?: string }
              | undefined
            const hasDrawRunner = runnerList.some(
              (runner) => String(runner.selectionId) === BETFAIR_MATCH_ODDS_DRAW_SELECTION_ID
            )
            const inferredMatchOdds = hasDrawRunner || runnerList.length === 3

            const state = marketNode.state as { inplay?: unknown; betDelay?: unknown } | undefined
            fromBook.push({
              ...(typeof state?.inplay === 'boolean' ? { inPlay: state.inplay } : {}),
              ...(state?.betDelay === undefined ? {} : { betDelay: state.betDelay }),
              marketId: String(marketNode.marketId ?? ''),
              marketName:
                description?.marketName ??
                (inferredMatchOdds ? 'Resultado da partida' : undefined),
              marketType:
                description?.marketType ?? (inferredMatchOdds ? 'MATCH_ODDS' : undefined),
              marketStatus: (marketNode.state as { status?: string } | undefined)?.status,
              eventId: resolvedEventId,
              runners
            })
          }
        }
      }
      if (fromBook.length > 0) return fromBook
    }

    if (Array.isArray(record.markets)) return record.markets as RawMarket[]
    if (Array.isArray(record.marketCatalogue)) return record.marketCatalogue as RawMarket[]
    if (Array.isArray(record.result)) return record.result as RawMarket[]
    if (record.market && typeof record.market === 'object') return [record.market as RawMarket]

    return []
  }

  const rawMarkets = extractMarkets(data)

  if (rawMarkets.length === 0 && data && typeof data === 'object') {
    const record = data as Record<string, unknown>
    if (Array.isArray(record.results)) {
      for (const item of record.results) {
        if (!item || typeof item !== 'object') continue
        const entry = item as Record<string, unknown>
        if (!entry.marketId) continue
        rawMarkets.push({
          marketId: String(entry.marketId),
          eventId: String(entry.eventId ?? eventId),
          marketName:
            typeof entry.marketName === 'string' ? entry.marketName : 'Resultado da partida',
          marketType: typeof entry.marketType === 'string' ? entry.marketType : 'MATCH_ODDS',
          runners: []
        })
      }
    }
  }

  for (const raw of rawMarkets) {
    const selections: Selection[] = []

    for (const runner of raw.runners ?? []) {
      const exchange = runner.ex ?? runner.exchange
      const backLevels = (exchange?.availableToBack ?? [])
        .map((level) => ({ odds: coerceOddsPrice(level.price), available: coerceOddsPrice(level.size) }))
        .filter((level) => level.odds !== undefined && level.odds > 1)
        .sort((a, b) => b.odds! - a.odds!)
      const layLevels = (exchange?.availableToLay ?? [])
        .map((level) => ({ odds: coerceOddsPrice(level.price), available: coerceOddsPrice(level.size) }))
        .filter((level) => level.odds !== undefined && level.odds > 1)
        .sort((a, b) => a.odds! - b.odds!)
      const backOffers = (exchange?.availableToBack ?? [])
        .map((level) => ({ odds: coerceOddsPrice(level.price), available: coerceOddsPrice(level.size) }))
        .filter((level): level is { odds: number; available: number } =>
          level.odds !== undefined && level.odds > 1 && level.available !== undefined && level.available > 0
        )
        .sort((a, b) => b.odds - a.odds)
      const layOffers = (exchange?.availableToLay ?? [])
        .map((level) => ({ odds: coerceOddsPrice(level.price), available: coerceOddsPrice(level.size) }))
        .filter((level): level is { odds: number; available: number } =>
          level.odds !== undefined && level.odds > 1 && level.available !== undefined && level.available > 0
        )
        .sort((a, b) => a.odds - b.odds)

      selections.push({
        id: String(runner.selectionId ?? ''),
        name: runner.runnerName ?? 'Selection',
        backOdds: backLevels[0]?.odds,
        layOdds: layLevels[0]?.odds,
        backAvailable: backLevels[0]?.available,
        layAvailable: layLevels[0]?.available,
        backOffers,
        layOffers
      })
    }

    markets.push({
      id: String(raw.marketId ?? ''),
      eventId: String(raw.eventId ?? eventId),
      name: raw.marketName ?? 'Market',
      type: raw.marketType ?? 'CUSTOM',
      status: raw.marketStatus ?? 'OPEN',
      ...(typeof raw.inPlay === 'boolean' ? { inPlay: raw.inPlay } : {}),
      ...publishedOrderDelay(raw.betDelay, 1000),
      selections
    })
  }

  return markets
}

export function parseMarketsFromEventDetails(data: unknown, eventId: string): Market[] {
  if (!Array.isArray(data)) return []

  const markets: Market[] = []

  for (const item of data) {
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const marketId = record.marketId
    if (!marketId) continue

    const selections: Selection[] = []
    const runners = record.runners as Record<string, unknown> | undefined
    if (runners) {
      const pairs = [
        { id: runners.runner1SelectionId, name: runners.runner1Name },
        { id: runners.runner2SelectionId, name: runners.runner2Name },
        { id: runners.drawSelectionId, name: runners.drawName }
      ]
      for (const runner of pairs) {
        if (runner.id === undefined || runner.id === null) continue
        selections.push({
          id: String(runner.id),
          name: typeof runner.name === 'string' ? runner.name : 'Selection'
        })
      }
    }

    markets.push({
      id: String(marketId),
      eventId: String(record.eventId ?? eventId),
      name: typeof record.marketName === 'string' ? record.marketName : 'Market',
      type: typeof record.marketType === 'string' ? record.marketType : 'MATCH_ODDS',
      status: 'OPEN',
      selections
    })
  }

  return markets
}

export function mergeMarketCatalogueWithBook(
  catalogueMarkets: Market[],
  bookMarkets: Market[]
): Market[] {
  if (bookMarkets.length === 0) return catalogueMarkets
  if (catalogueMarkets.length === 0) return bookMarkets

  const catalogueById = new Map(catalogueMarkets.map((market) => [market.id, market]))
  const merged: Market[] = []

  for (const bookMarket of bookMarkets) {
    const catalogue = catalogueById.get(bookMarket.id)
    if (!catalogue) {
      merged.push(bookMarket)
      continue
    }

    const catalogueSelections = new Map(
      catalogue.selections.map((selection) => [selection.id, selection])
    )

    const selections: Selection[] = bookMarket.selections.map((bookSelection) => {
      const catalogueSelection = catalogueSelections.get(bookSelection.id)
      const catalogueName = catalogueSelection?.name
      const useCatalogueName =
        catalogueName && catalogueName.trim() !== '' && catalogueName !== 'Selection'

      return {
        ...bookSelection,
        name: useCatalogueName ? catalogueName : bookSelection.name,
        backOdds: bookSelection.backOdds ?? catalogueSelection?.backOdds,
        layOdds: bookSelection.layOdds ?? catalogueSelection?.layOdds,
        backAvailable: bookSelection.backAvailable ?? catalogueSelection?.backAvailable,
        layAvailable: bookSelection.layAvailable ?? catalogueSelection?.layAvailable
      }
    })

    for (const catalogueSelection of catalogue.selections) {
      if (!selections.some((selection) => selection.id === catalogueSelection.id)) {
        selections.push(catalogueSelection)
      }
    }

    merged.push({
      ...catalogue,
      name: catalogue.name !== 'Market' ? catalogue.name : bookMarket.name,
      type: catalogue.type !== 'CUSTOM' ? catalogue.type : bookMarket.type,
      status: bookMarket.status ?? catalogue.status,
      selections
    })
  }

  for (const catalogue of catalogueMarkets) {
    if (!merged.some((market) => market.id === catalogue.id)) {
      merged.push(catalogue)
    }
  }

  return merged
}

const BALANCE_FIELDS = [
  'availableToBetBalance',
  'availableToBet',
  'balance',
  'walletBalance',
  'realBalance',
  'amount',
  'availableBalance',
  'available',
  'totalBalance',
  'funds'
]

function parseLocaleNumber(raw: string): number | null {
  const cleaned = raw.trim()
  if (!cleaned) return null

  if (cleaned.includes(',') && cleaned.includes('.')) {
    const lastComma = cleaned.lastIndexOf(',')
    const lastDot = cleaned.lastIndexOf('.')
    if (lastComma > lastDot) {
      const parsed = Number.parseFloat(cleaned.replace(/\./g, '').replace(',', '.'))
      return Number.isNaN(parsed) ? null : parsed
    }
    const parsed = Number.parseFloat(cleaned.replace(/,/g, ''))
    return Number.isNaN(parsed) ? null : parsed
  }

  if (cleaned.includes(',')) {
    const parsed = Number.parseFloat(cleaned.replace(',', '.'))
    return Number.isNaN(parsed) ? null : parsed
  }

  const parsed = Number.parseFloat(cleaned)
  return Number.isNaN(parsed) ? null : parsed
}

export function parseLocaleMoney(raw: string): number | null {
  const match = raw.match(/[\d.,]+/)
  return match ? parseLocaleNumber(match[0]) : null
}

function extractBalanceFromRecord(data: unknown): number | null {
  if (typeof data === 'string') {
    const match = data.match(/[\d.,]+/)
    return match ? parseLocaleNumber(match[0]) : null
  }

  if (!data || typeof data !== 'object') return null

  const record = data as Record<string, unknown>

  if (record.details && typeof record.details === 'object') {
    const nested = extractBalanceFromRecord(record.details)
    if (nested !== null) return nested
  }

  for (const field of BALANCE_FIELDS) {
    const value = record[field]
    if (typeof value === 'number' && !Number.isNaN(value)) return value
    if (typeof value === 'string') {
      const parsed = parseLocaleNumber(value.replace(/[^\d.,]/g, ''))
      if (parsed !== null) return parsed
    }
  }

  return null
}

function deepFindBalance(obj: Record<string, unknown>, depth = 0): number | null {
  if (depth > 8) return null

  const direct = extractBalanceFromRecord(obj)
  if (direct !== null) return direct

  for (const value of Object.values(obj)) {
    if (!value || typeof value !== 'object') continue

    if (Array.isArray(value)) {
      for (const item of value) {
        if (item && typeof item === 'object') {
          const balance = deepFindBalance(item as Record<string, unknown>, depth + 1)
          if (balance !== null) return balance
        }
      }
      continue
    }

    const balance = deepFindBalance(value as Record<string, unknown>, depth + 1)
    if (balance !== null) return balance
  }

  return null
}

export function parseBalanceFromResponse(data: unknown): number | null {
  if (Array.isArray(data)) {
    const mainWallet = data.find(
      (item) =>
        item &&
        typeof item === 'object' &&
        (item as Record<string, unknown>).walletName === 'MAIN'
    )
    if (mainWallet) {
      const mainBalance = parseBalanceFromResponse(mainWallet)
      if (mainBalance !== null) return mainBalance
    }

    for (const item of data) {
      const balance = parseBalanceFromResponse(item)
      if (balance !== null) return balance
    }
    return null
  }

  const direct = extractBalanceFromRecord(data)
  if (direct !== null) return direct

  if (!data || typeof data !== 'object') return null

  const record = data as Record<string, unknown>
  const nestedKeys = ['result', 'data', 'account', 'accounts', 'wallets', 'walletBalances', 'wallet']

  for (const key of nestedKeys) {
    const value = record[key]
    if (Array.isArray(value)) {
      for (const item of value) {
        const balance = parseBalanceFromResponse(item)
        if (balance !== null) return balance
      }
    } else if (value && typeof value === 'object') {
      const balance = parseBalanceFromResponse(value)
      if (balance !== null) return balance
    }
  }

  return deepFindBalance(record)
}

function parsePositiveOdds(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value > 1) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.replace(',', '.'))
    if (Number.isFinite(parsed) && parsed > 1) return parsed
  }
  return undefined
}

function parseNonNegativeAmount(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.replace(',', '.'))
    if (Number.isFinite(parsed) && parsed >= 0) return parsed
  }
  return undefined
}

export type BetfairOrderLifecycle =
  | 'UNMATCHED'
  | 'MATCHED'
  | 'SETTLED'
  | 'CANCELLED'
  | 'LAPSED'
  | 'VOIDED'
  | 'UNKNOWN'

export interface ParsedBetOrderSnapshot {
  betId?: string
  lifecycle: BetfairOrderLifecycle
  betfairStatus?: string
  matchedOdds?: number
  matchedStake?: number
  /** Still open; absent when Betfair did not say it. */
  remainingStake?: number
  profit?: number
  settled: boolean
}

function firstOrderRecord(reports: unknown): Record<string, unknown> | undefined {
  if (!Array.isArray(reports)) return undefined
  for (const report of reports) {
    if (!report || typeof report !== 'object') continue
    const entry = report as Record<string, unknown>
    if (entry.order && typeof entry.order === 'object') {
      return { ...entry, ...(entry.order as Record<string, unknown>) }
    }
    if (entry.instruction && typeof entry.instruction === 'object') {
      return { ...entry, ...(entry.instruction as Record<string, unknown>) }
    }
    return entry
  }
  return undefined
}

export function classifyBetfairOrder(order: Record<string, unknown>): ParsedBetOrderSnapshot {
  const snapshot = classifyLifecycle(order)
  // Read from the order itself: `betfairStatus` is completed with a default when Betfair gives none.
  const complete = snapshot.settled || /EXECUTION_COMPLETE/i.test(`${order.orderStatus ?? ''} ${order.betStatus ?? ''} ${order.status ?? ''}`)
  const remainingStake = complete ? 0 : parseNonNegativeAmount(order.sizeRemaining)
  return remainingStake === undefined ? snapshot : { ...snapshot, remainingStake }
}

function classifyLifecycle(order: Record<string, unknown>): ParsedBetOrderSnapshot {
  const betId = normalizeBetfairBetId(order.betId ?? order.orderId ?? order.betID)
  const orderStatus = String(order.orderStatus ?? order.betStatus ?? '').trim()
  const fallbackStatus = String(order.status ?? '').trim()
  const rawStatus =
    orderStatus ||
    (fallbackStatus && fallbackStatus.toUpperCase() !== 'SUCCESS' ? fallbackStatus : '')
  const upper = rawStatus.toUpperCase()
  const sizeMatched =
    parseNonNegativeAmount(order.sizeMatched) ?? parseNonNegativeAmount(order.matchedSize)
  const matchedOdds = extractMatchedOddsFromRecord(order)
  const profit = coerceProfit(order.settledProfit ?? order.profit ?? order.profitAndLoss)
  // RC-C02: result of the matched part of an order closed for the rest. A zero there may only mean "not settled yet".
  const booked = Boolean(order.settledDate || order.settledAt || coerceProfit(order.settledProfit))
  const closedPart = (sizeMatched ?? 0) > 0 && booked && profit ? { profit } : {}

  // Closed with nothing left matched because Betfair voided it.
  const voided = /LAPSE|CANCEL/.test(upper) && sizeMatched === 0 && (parseNonNegativeAmount(order.sizeVoided) ?? 0) > 0
  if (upper.includes('VOID') || voided) {
    return {
      betId,
      lifecycle: 'VOIDED',
      betfairStatus: rawStatus || 'VOIDED',
      matchedOdds,
      matchedStake: sizeMatched,
      profit: 0,
      settled: true
    }
  }

  if (upper.includes('LAPSE')) {
    return {
      betId,
      lifecycle: 'LAPSED',
      betfairStatus: rawStatus || 'LAPSED',
      matchedOdds,
      matchedStake: sizeMatched,
      ...closedPart,
      settled: true
    }
  }

  if (upper.includes('CANCEL')) {
    return {
      betId,
      lifecycle: 'CANCELLED',
      betfairStatus: rawStatus || 'CANCELLED',
      matchedOdds,
      matchedStake: sizeMatched,
      ...closedPart,
      settled: true
    }
  }

  if (orderLooksSettled(order) || upper === 'WON' || upper === 'LOST') {
    return {
      betId,
      lifecycle: 'SETTLED',
      betfairStatus: rawStatus || 'SETTLED',
      matchedOdds,
      matchedStake: sizeMatched,
      profit,
      settled: true
    }
  }

  if (
    upper.includes('EXECUTION_COMPLETE') ||
    (sizeMatched !== undefined && sizeMatched > 0) ||
    matchedOdds !== undefined
  ) {
    return {
      betId,
      lifecycle: 'MATCHED',
      betfairStatus: rawStatus || 'EXECUTION_COMPLETE',
      matchedOdds,
      matchedStake: sizeMatched,
      settled: false
    }
  }

  if (upper.includes('EXECUTABLE') || !upper) {
    return {
      betId,
      lifecycle: 'UNMATCHED',
      betfairStatus: rawStatus || 'EXECUTABLE',
      matchedOdds,
      matchedStake: sizeMatched ?? 0,
      settled: false
    }
  }

  return {
    betId,
    lifecycle: 'UNKNOWN',
    betfairStatus: rawStatus || undefined,
    matchedOdds,
    matchedStake: sizeMatched,
    settled: false
  }
}

function extractMatchedOddsFromRecord(record: Record<string, unknown>): number | undefined {
  return (
    parsePositiveOdds(record.averagePriceMatched) ??
    parsePositiveOdds(record.averagePrice) ??
    parsePositiveOdds(record.avgPrice) ??
    parsePositiveOdds(record.matchedPrice)
  )
}

function extractMatchedOddsFromInstructionReports(reports: unknown): number | undefined {
  if (!Array.isArray(reports)) return undefined
  for (const report of reports) {
    if (!report || typeof report !== 'object') continue
    const entry = report as Record<string, unknown>
    const fromEntry = extractMatchedOddsFromRecord(entry)
    if (fromEntry) return fromEntry
    if (entry.order && typeof entry.order === 'object') {
      const fromOrder = extractMatchedOddsFromRecord(entry.order as Record<string, unknown>)
      if (fromOrder) return fromOrder
    }
    if (entry.instruction && typeof entry.instruction === 'object') {
      const fromInstruction = extractMatchedOddsFromRecord(entry.instruction as Record<string, unknown>)
      if (fromInstruction) return fromInstruction
    }
  }
  return undefined
}

export function parsePlaceBetResponse(data: unknown): {
  success: boolean
  betId?: string
  matchedOdds?: number
  matchedStake?: number
  remainingStake?: number
  matched?: boolean
  orderStatus?: string
  error?: string
} {
  if (Array.isArray(data)) {
    let lastError: string | undefined
    for (const item of data) {
      const parsed = parsePlaceBetResponse(item)
      if (parsed.success) return parsed
      lastError = parsed.error ?? lastError
    }
    return { success: false, error: lastError ?? 'ordem não aceita' }
  }

  if (!data || typeof data !== 'object') {
    return { success: false, error: 'resposta vazia' }
  }

  const record = data as Record<string, unknown>

  if (record.result && typeof record.result === 'object') {
    const nested = parsePlaceBetResponse(record.result)
    if (nested.success) return nested
    if (nested.error && nested.error !== 'ordem não aceita') {
      return nested
    }
  }

  const reportOrder = firstOrderRecord(record.instructionReports)
  const snapshot = reportOrder ? classifyBetfairOrder(reportOrder) : undefined
  const matchedOdds =
    snapshot?.matchedOdds ??
    extractMatchedOddsFromInstructionReports(record.instructionReports) ??
    extractMatchedOddsFromRecord(record)
  const matchedStake = snapshot?.matchedStake
  const remainingStake = snapshot?.remainingStake
  const matched = snapshot
    ? snapshot.lifecycle === 'MATCHED' || snapshot.lifecycle === 'SETTLED'
    : matchedOdds !== undefined
  const orderStatus = snapshot?.betfairStatus

  const betIdFromReports = extractBetIdFromInstructionReports(record.instructionReports)
  if (betIdFromReports) {
    return {
      success: true,
      betId: betIdFromReports,
      matchedOdds,
      matchedStake,
      remainingStake,
      matched,
      orderStatus
    }
  }

  const status = record.status as string | undefined
  if (status === 'SUCCESS') {
    return {
      success: true,
      betId: extractBetIdFromRecord(record),
      matchedOdds,
      matchedStake,
      remainingStake,
      matched,
      orderStatus
    }
  }

  const error = extractPlaceBetFailure(record)
  if (error) {
    return { success: false, error }
  }

  return { success: false, error: 'ordem não aceita' }
}

const PLACE_BET_ERROR_LABELS: Record<string, string> = {
  INVALID_ODDS: 'Odd fora da escada Betfair',
  INVALID_PRICE: 'Odd inválida',
  INVALID_PERSISTENCE_TYPE: 'Manter ao vivo não permitido neste mercado',
  MARKET_SUSPENDED: 'Mercado suspenso',
  MARKET_CLOSED: 'Mercado encerrado',
  INSUFFICIENT_FUNDS: 'Saldo insuficiente',
  INVALID_SIZE: 'Stake inválido',
  INVALID_BET_SIZE: 'Stake inválido',
  MIN_STAKE: 'Stake abaixo do mínimo',
  TOO_SMALL: 'Stake abaixo do mínimo',
  BET_ACTION_ERROR: 'Betfair recusou a ordem',
  PROCESSED_WITH_ERRORS: 'Betfair recusou a ordem',
  DUPLICATE_TRANSACTION: 'Ordem duplicada',
  ERROR_IN_ORDER: 'Erro na ordem'
}

function describePlaceBetErrorCode(code: string, detail?: string): string {
  const key = code.trim().toUpperCase()
  const label = PLACE_BET_ERROR_LABELS[key]
  const suffix = detail && detail.trim() && detail.trim().toUpperCase() !== key ? ` — ${detail.trim()}` : ''
  if (label) return `${label} (${key})${suffix}`
  return suffix ? `${key}${suffix}` : key
}

function extractInstructionReportError(reports: unknown): string | undefined {
  if (!Array.isArray(reports)) return undefined
  for (const report of reports) {
    if (!report || typeof report !== 'object') continue
    const entry = report as Record<string, unknown>
    const code = entry.errorCode ?? entry.error
    const message = entry.errorMessage ?? entry.errorDescription ?? entry.message
    if (typeof code === 'string' && code.trim() && code.trim().toUpperCase() !== 'SUCCESS') {
      return describePlaceBetErrorCode(code, typeof message === 'string' ? message : undefined)
    }
    if (typeof message === 'string' && message.trim()) return message.trim()
  }
  return undefined
}

function extractPlaceBetFailure(record: Record<string, unknown>): string | undefined {
  const fromReports = extractInstructionReportError(record.instructionReports)
  if (fromReports) return fromReports

  const code = record.errorCode
  if (typeof code === 'string' && code.trim() && code.trim().toUpperCase() !== 'SUCCESS') {
    return describePlaceBetErrorCode(code, typeof record.errorMessage === 'string' ? record.errorMessage : undefined)
  }

  const error = record.error ?? record.errorMessage
  if (error) return formatBetfairError(error)
  return undefined
}

function formatBetfairError(error: unknown): string {
  if (typeof error === 'string' && error.trim()) return error
  if (error && typeof error === 'object') {
    const record = error as Record<string, unknown>
    const nested =
      record.message ?? record.errorCode ?? record.error ?? record.faultstring ?? record.code
    if (typeof nested === 'string' && nested.trim()) return nested
    try {
      const json = JSON.stringify(error)
      if (json && json !== '{}') return json
    } catch {
      /* ignore */
    }
  }
  return String(error)
}

function extractBetIdFromInstructionReports(
  reports: unknown
): string | undefined {
  if (!Array.isArray(reports) || reports.length === 0) return undefined

  for (const report of reports) {
    if (!report || typeof report !== 'object') continue
    const entry = report as Record<string, unknown>
    const directBetId = normalizeBetfairBetId(entry.betId)
    if (directBetId) return directBetId

    const instruction = entry.instruction as Record<string, unknown> | undefined
    const instructionBetId = normalizeBetfairBetId(instruction?.betId)
    if (instructionBetId) return instructionBetId

    if (entry.status === 'SUCCESS') {
      return extractBetIdFromRecord(entry)
    }
  }

  return undefined
}

function extractBetIdFromRecord(record: Record<string, unknown>): string | undefined {
  return normalizeBetfairBetId(record.betId ?? record.orderId ?? record.betID)
}

export function normalizeBetfairBetId(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined
  const raw = String(value).trim()
  return raw.length > 0 ? raw : undefined
}

export function parseLatestOrderFromMarketPosition(
  data: unknown,
  marketId: string,
  selectionId?: string
): { betId?: string; matchedOdds?: number; matchedStake?: number; remainingStake?: number; snapshot?: ParsedBetOrderSnapshot } {
  if (!Array.isArray(data)) return {}

  const normalizedSelectionId =
    selectionId !== undefined ? String(selectionId) : undefined

  for (const market of data) {
    if (!market || typeof market !== 'object') continue
    const marketRecord = market as Record<string, unknown>
    if (String(marketRecord.marketId ?? '') !== marketId) continue

    const selections = marketRecord.selections as Array<Record<string, unknown>> | undefined
    if (!Array.isArray(selections)) continue

    const candidates: Array<{
      betId: string
      placedAt?: string
      snapshot: ParsedBetOrderSnapshot
    }> = []

    for (const selection of selections) {
      if (normalizedSelectionId && String(selection.selectionId ?? '') !== normalizedSelectionId) {
        continue
      }

      const orders = selection.orders as Array<Record<string, unknown>> | undefined
      if (!Array.isArray(orders)) continue

      for (const order of orders) {
        const snapshot = classifyBetfairOrder(order)
        const betId = snapshot.betId
        if (!betId) continue
        candidates.push({
          betId,
          placedAt: typeof order.placedDate === 'string' ? order.placedDate : undefined,
          snapshot
        })
      }
    }

    if (candidates.length === 0) continue

    candidates.sort((a, b) => {
      if (!a.placedAt || !b.placedAt) return 0
      return b.placedAt.localeCompare(a.placedAt)
    })

    const latest = candidates[0]
    return {
      betId: latest?.betId,
      matchedOdds: latest?.snapshot.matchedOdds,
      matchedStake: latest?.snapshot.matchedStake,
      remainingStake: latest?.snapshot.remainingStake,
      snapshot: latest?.snapshot
    }
  }

  return {}
}

export function parseBetIdFromMarketPosition(
  data: unknown,
  marketId: string,
  selectionId?: string
): string | undefined {
  return parseLatestOrderFromMarketPosition(data, marketId, selectionId).betId
}

export interface ParsedBetSettlement {
  settled: boolean
  profit?: number
  betId?: string
}

function coerceProfit(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.replace(',', '.'))
    return Number.isFinite(parsed) ? parsed : undefined
  }
  return undefined
}

function isSettledOrderStatus(status: unknown): boolean {
  const value = String(status ?? '')
    .trim()
    .toUpperCase()
  if (!value) return false

  // EXECUTION_COMPLETE = aposta casada, mercado ainda aberto — NÃO é liquidação
  if (value.includes('EXECUTION_COMPLETE') || value.includes('EXECUTABLE')) {
    return false
  }

  return (
    value === 'SETTLED' ||
    value === 'WON' ||
    value === 'LOST' ||
    value === 'VOID' ||
    value === 'LAPSED' ||
    value.includes('SETTLED')
  )
}

function orderLooksSettled(order: Record<string, unknown>): boolean {
  if (order.settledDate || order.settledAt) return true
  return isSettledOrderStatus(order.status ?? order.orderStatus ?? order.betOutcome)
}

/** Extrai lucro liquidado de getMarketPositionViews (includeSettledProfit=true). */
export function parseSettledProfitFromMarketPosition(
  data: unknown,
  marketId: string,
  selectionId?: string,
  betId?: string
): ParsedBetSettlement | null {
  if (!Array.isArray(data)) return null

  for (const market of data) {
    if (!market || typeof market !== 'object') continue
    const marketRecord = market as Record<string, unknown>
    if (String(marketRecord.marketId ?? '') !== marketId) continue

    const selections = marketRecord.selections as Array<Record<string, unknown>> | undefined
    if (!Array.isArray(selections)) continue

    for (const selection of selections) {
      if (selectionId && String(selection.selectionId ?? '') !== String(selectionId)) continue

      const orders = selection.orders as Array<Record<string, unknown>> | undefined
      if (Array.isArray(orders)) {
        for (const order of orders) {
          const orderBetId = normalizeBetfairBetId(order.betId)
          if (
            betId &&
            orderBetId &&
            orderBetId !== betId &&
            orderBetId.replace(/^1:/, '') !== betId.replace(/^1:/, '')
          ) {
            continue
          }

          if (!orderLooksSettled(order)) continue

          const orderProfit = coerceProfit(
            order.settledProfit ?? order.profit ?? order.profitAndLoss
          )
          if (orderProfit === undefined) continue

          return { settled: true, profit: orderProfit, betId: orderBetId }
        }
      }

      // settledProfit explícito na seleção (não confundir com P&L aberto / profit: 0)
      const selectionSettledProfit = coerceProfit(selection.settledProfit)
      if (selectionSettledProfit !== undefined && selection.settled === true) {
        return { settled: true, profit: selectionSettledProfit }
      }
    }

    const marketSettledProfit = coerceProfit(marketRecord.settledProfit)
    if (
      marketSettledProfit !== undefined &&
      (marketRecord.settled === true || marketRecord.marketStatus === 'CLOSED')
    ) {
      return { settled: true, profit: marketSettledProfit }
    }
  }

  return null
}

/** Extrai liquidação de searchOrders / cleared orders. */
export function parseSettlementFromSearchOrders(
  data: unknown,
  betId?: string
): ParsedBetSettlement | null {
  const orders: Array<Record<string, unknown>> = []

  const collect = (value: unknown): void => {
    if (!value) return
    if (Array.isArray(value)) {
      for (const item of value) collect(item)
      return
    }
    if (typeof value !== 'object') return
    const record = value as Record<string, unknown>
    if (record.betId || record.orderId || record.profit !== undefined || record.settledProfit !== undefined) {
      orders.push(record)
    }
    for (const nested of [
      record.currentOrders,
      record.clearedOrders,
      record.orders,
      record.results,
      record.result
    ]) {
      collect(nested)
    }
  }

  collect(data)

  for (const order of orders) {
    const orderBetId = normalizeBetfairBetId(order.betId ?? order.orderId)
    if (
      betId &&
      orderBetId &&
      orderBetId !== betId &&
      orderBetId.replace(/^1:/, '') !== betId.replace(/^1:/, '')
    ) {
      continue
    }

    if (!orderLooksSettled(order)) continue

    const profit = coerceProfit(order.settledProfit ?? order.profit ?? order.profitAndLoss)
    if (profit === undefined) continue

    return { settled: true, profit, betId: orderBetId }
  }

  return null
}

function sameBetId(left?: string, right?: string): boolean {
  if (!left || !right) return false
  return left === right || left.replace(/^1:/, '') === right.replace(/^1:/, '')
}

function collectOrderRecords(data: unknown): Array<Record<string, unknown>> {
  const orders: Array<Record<string, unknown>> = []

  const collect = (value: unknown): void => {
    if (!value) return
    if (Array.isArray(value)) {
      for (const item of value) collect(item)
      return
    }
    if (typeof value !== 'object') return
    const record = value as Record<string, unknown>
    if (record.betId || record.orderId || record.orderStatus || record.sizeMatched !== undefined) {
      orders.push(record)
    }
    for (const nested of [
      record.currentOrders,
      record.clearedOrders,
      record.orders,
      record.results,
      record.result
    ]) {
      collect(nested)
    }
  }

  collect(data)
  return orders
}

export function parseOrderSnapshotFromSearchOrders(
  data: unknown,
  betId?: string
): ParsedBetOrderSnapshot | null {
  for (const order of collectOrderRecords(data)) {
    const snapshot = classifyBetfairOrder(order)
    if (betId && snapshot.betId && !sameBetId(snapshot.betId, betId)) continue
    if (!snapshot.betId && betId) continue
    if (snapshot.lifecycle === 'UNKNOWN' && !snapshot.betId) continue
    return snapshot
  }
  return null
}

/** One order of a market position with the identity Betfair gives it; what is missing stays undefined. */
export function findBetfairPositionOrder(
  data: unknown,
  marketId: string,
  betId: string
): { snapshot: ParsedBetOrderSnapshot; matchedStake?: number; selectionId?: string; side?: 'BACK' | 'LAY'; size?: number; price?: number } | null {
  for (const market of (Array.isArray(data) ? data : []) as Array<Record<string, unknown> | null>) {
    if (String(market?.marketId ?? '') !== marketId || !Array.isArray(market?.selections)) continue
    for (const selection of market.selections as Array<Record<string, unknown> | null>) {
      for (const order of (Array.isArray(selection?.orders) ? selection.orders : []) as Array<Record<string, unknown>>) {
        const snapshot = classifyBetfairOrder(order)
        if (!sameBetId(snapshot.betId, betId)) continue
        const priceSize = (order.priceSize ?? {}) as Record<string, unknown>
        const side = String(order.side ?? '').trim().toUpperCase()
        return {
          snapshot,
          // Not the one of the snapshot, which completes a missing amount.
          matchedStake: parseNonNegativeAmount(order.sizeMatched) ?? parseNonNegativeAmount(order.matchedSize),
          selectionId: selection?.selectionId === undefined ? undefined : String(selection.selectionId),
          side: side === 'BACK' || side === 'LAY' ? side : undefined,
          size: parseNonNegativeAmount(order.size) ?? parseNonNegativeAmount(order.sizePlaced) ?? parseNonNegativeAmount(priceSize.size),
          price: parsePositiveOdds(order.price) ?? parsePositiveOdds(priceSize.price)
        }
      }
    }
  }
  return null
}

export function parseOrderSnapshotFromMarketPosition(
  data: unknown,
  marketId: string,
  selectionId?: string,
  betId?: string
): ParsedBetOrderSnapshot | null {
  if (!Array.isArray(data)) return null

  for (const market of data) {
    if (!market || typeof market !== 'object') continue
    const marketRecord = market as Record<string, unknown>
    if (String(marketRecord.marketId ?? '') !== marketId) continue

    const selections = marketRecord.selections as Array<Record<string, unknown>> | undefined
    if (!Array.isArray(selections)) continue

    for (const selection of selections) {
      if (selectionId && String(selection.selectionId ?? '') !== String(selectionId)) continue
      const orders = selection.orders as Array<Record<string, unknown>> | undefined
      if (!Array.isArray(orders)) continue

      for (const order of orders) {
        const snapshot = classifyBetfairOrder(order)
        if (betId && snapshot.betId && !sameBetId(snapshot.betId, betId)) continue
        if (snapshot.lifecycle === 'UNKNOWN' && !snapshot.betId) continue
        return snapshot
      }
    }
  }

  return null
}

