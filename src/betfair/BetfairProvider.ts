import { AccountMemory } from '../execution/accountMemory'
import { closedWithoutMatchedAmount, type OrderEvidence, type OrderEvidenceSource } from '@execution/orderEvidence'
import { isInvalidStake, notSentRejection, refuseAboveMaxLiability } from '@execution/notSent'
import { snapToOddsLadder } from './betfairOddsLadder'
import type {
  BetRecord,
  BettingProvider,
  Market,
  PlaceBetRequest,
  PlaceBetResult
} from '@bolt-types/index'
import { formatEventLogPrefix, logger } from '@logging/index'
import { betfairBrowser } from '@browser/index'
import { betfairApiExecutor, type BetfairFetchResult } from './BetfairApiExecutor'
import {
  findMarketForType,
  findSelectionForMarket,
  describeMarketMatchReason,
  describeSelectionMatchReason
} from './marketMapper'
import { findRunnerByTemplate, resolveMarketDisplayName } from './betfairMarketCatalog'
import type { MarketResolveContext } from './betfairTeamNames'
import {
  isDynamicScoreMarket,
  resolveDynamicScoreMarket
} from './dynamicScoreMarket'
import { findBetfairPositionOrder, parseMarketsFromResponse, mergeMarketCatalogueWithBook } from './responseParser'
import { schemaGuard } from '../schema/SchemaGuard'
import { ProviderError, declareCapabilities, unsupported } from '../execution/providerContract'
import type { ProviderCapabilities } from '@bolt-types/index'

function marketsHaveOdds(markets: Market[]): boolean {
  return markets.some((market) =>
    market.selections.some(
      (selection) => selection.backOdds !== undefined || selection.layOdds !== undefined
    )
  )
}

const CAPABILITIES = declareCapabilities({
  cancelOrder: { status: 'UNSUPPORTED', note: 'cancelamento não implementado' },
  openOrders: { status: 'UNSUPPORTED', note: 'lista de ordens abertas não implementada' },
  orderHistory: { status: 'UNSUPPORTED', note: 'histórico não implementado' },
  referenceLookup: { status: 'BLOCKED', note: 'documentação oficial da consulta por customerRef inacessível' }
})

export class BetfairProvider implements BettingProvider, OrderEvidenceSource {
  readonly gatesEveryCreate = true as const
  readonly evidenceBy = 'ORDER_ID' as const
  private connected = false
  private readonly balanceCacheMs = 30000
  private readonly memories = new AccountMemory(() => ({
    balance: 0,
    balanceFetchedAt: 0,
    marketCache: new Map<string, Market[]>(),
    resolutionCache: new Map<
      string,
      { market: Market; selectionId: string; selectionName: string; odds: number } | null
    >()
  }))

  private get memory() {
    return this.memories.of(betfairBrowser.account)
  }


  capabilities(): ProviderCapabilities {
    return schemaGuard.capabilities('betfair', CAPABILITIES)
  }

  isConnected(): boolean {
    return this.connected && betfairBrowser.isConnected()
  }

  async connect(): Promise<void> {
    const session = await betfairBrowser.checkSession()
    this.connected = session === 'connected'

    if (this.connected) {
      logger.info(`Betfair conectada — saldo: ${await this.getBalance()}`, 'BetfairProvider')
    }
  }

  async disconnect(): Promise<void> {
    this.connected = false
    this.memory.marketCache.clear()
  }

  getWebContents() {
    return betfairBrowser.getWebContents()
  }

  getCachedBalance(): number {
    return this.memory.balance
  }

  async getBalance(): Promise<number> {
    const memory = this.memory
    const now = Date.now()
    if (now - memory.balanceFetchedAt < this.balanceCacheMs) {
      return memory.balance
    }

    const webContents = betfairBrowser.getWebContents()
    const browserStatus = betfairBrowser.getStatus()
    const canQuery =
      browserStatus.status === 'connected' || betfairBrowser.isConnected()

    if (!canQuery) return memory.balance

    try {
      memory.balance = await betfairApiExecutor.getBalance(webContents)
      memory.balanceFetchedAt = now
    } catch (err) {
      logger.warning(`Erro ao obter saldo: ${String(err)}`, 'BetfairProvider')
    }

    return memory.balance
  }

  async getMarkets(eventId: string): Promise<Market[]> {
    const memory = this.memory
    const cached = memory.marketCache.get(eventId)
    if (cached && cached.length > 0 && marketsHaveOdds(cached)) {
      return cached
    }

    const webContents = betfairBrowser.getWebContents()
    if (!betfairBrowser.isConnected()) {
      logger.warning(
        `Betfair desconectada — não foi possível buscar mercados do evento ${eventId}`,
        'BetfairProvider'
      )
      return cached ?? []
    }

    try {
      const catalogueResult = await betfairApiExecutor.getMarketsForEvent(webContents, eventId)
      if (!catalogueResult.ok) {
        const detail =
          typeof catalogueResult.data === 'string'
            ? catalogueResult.data.slice(0, 200)
            : catalogueResult.data
              ? JSON.stringify(catalogueResult.data).slice(0, 200)
              : ''
        logger.warning(
          `Facet search falhou para evento ${eventId}: HTTP ${catalogueResult.status ?? '?'} ${catalogueResult.error ?? ''} ${detail}`,
          'BetfairProvider'
        )
      }

      // RC-G04: from a catalogue in an unknown format a signal could be resolved to the wrong market.
      if (catalogueResult.formatChanged) {
        logger.warning(`Betfair: catálogo do evento ${eventId} em formato desconhecido, não usado`, 'BetfairProvider')
        return cached ?? []
      }

      const catalogueData = catalogueResult.data ?? catalogueResult
      let markets = parseMarketsFromResponse(catalogueData, eventId)

      if (markets.length === 0 && catalogueResult.ok) {
        const topKeys =
          catalogueData && typeof catalogueData === 'object'
            ? Object.keys(catalogueData as Record<string, unknown>).join(', ')
            : typeof catalogueData
        logger.warning(
          `Facet OK mas 0 mercados para evento ${eventId} (resposta: ${topKeys})`,
          'BetfairProvider'
        )
      }

      if (markets.length > 0) {
        const marketIds = markets.map((m) => m.id).filter(Boolean)
        if (marketIds.length > 0) {
          const bookResult = await betfairApiExecutor.getMarketBook(webContents, marketIds)
          const bookData = bookResult.data ?? bookResult
          const bookMarkets = parseMarketsFromResponse(bookData, eventId)

          if (bookMarkets.length > 0) {
            markets = mergeMarketCatalogueWithBook(markets, bookMarkets)
          } else if (!bookResult.ok) {
            logger.warning(
              `Market book falhou para evento ${eventId}: HTTP ${bookResult.status ?? '?'} ${bookResult.error ?? ''}`,
              'BetfairProvider'
            )
          }
        }
      }

      if (markets.length === 0) {
        logger.warning(`Betfair: 0 mercados para evento ${eventId}`, 'BetfairProvider')
        return cached ?? []
      }

      if (!marketsHaveOdds(markets)) {
        logger.warning(
          `Mercados do evento ${eventId} sem odds no book — seleção pode falhar até haver liquidez`,
          'BetfairProvider'
        )
      }

      memory.marketCache.set(eventId, markets)
      return markets
    } catch (err) {
      logger.warning(`Erro ao listar mercados: ${String(err)}`, 'BetfairProvider')
      return cached ?? []
    }
  }

  async getMarketData(marketId: string): Promise<Market> {
    // SIM matching must use a fresh market book, never the older catalogue cache.
    if (!betfairBrowser.isConnected()) throw new ProviderError('NOT_CONNECTED', 'Sessão Betfair não disponível')

    const capturedAt = new Date().toISOString()
    let book: BetfairFetchResult
    try {
      book = await betfairApiExecutor.getMarketBook(betfairBrowser.getWebContents(), [marketId])
    } catch (error) {
      book = { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
    // A failed read, or a page in place of the data (text), says nothing about the market.
    if (!book.ok || !book.data || typeof book.data !== 'object') {
      throw new ProviderError('DATA_UNAVAILABLE', `Betfair: leitura do mercado ${marketId} falhou: ${book.error ?? `resposta HTTP ${book.status ?? '?'} sem dados`}`)
    }
    // Not to be read as "no offers".
    if (book.formatChanged) throw new ProviderError('DATA_UNAVAILABLE', `Betfair: leitura do mercado ${marketId} falhou: formato da resposta mudou`)
    const found = parseMarketsFromResponse(book.data, '').find((market) => market.id === marketId)
    if (!found) throw new ProviderError('NOT_FOUND', `Mercado ${marketId} não encontrado`)
    return { ...found, capturedAt }
  }

  async resolveMarketSelection(
    eventId: string,
    marketKey: string,
    selectionTemplate: string,
    side: 'BACK' | 'LAY',
    context?: MarketResolveContext
  ): Promise<{ market: Market; selectionId: string; selectionName: string; odds: number } | null> {
    const memory = this.memory
    let effectiveMarketKey = marketKey
    let effectiveSelection = selectionTemplate

    if (isDynamicScoreMarket(marketKey)) {
      const resolvedDynamic = resolveDynamicScoreMarket(
        marketKey,
        context?.homeScore ?? 0,
        context?.awayScore ?? 0
      )
      if (!resolvedDynamic) {
        logger.warning(
          `Mercado dinâmico ${marketKey} indisponível para placar ${context?.homeScore ?? 0}x${context?.awayScore ?? 0} (evento ${eventId})`,
          'BetfairProvider'
        )
        return null
      }
      effectiveMarketKey = resolvedDynamic.marketKey
      effectiveSelection = resolvedDynamic.selection
    }

    const cacheKey = [
      eventId,
      marketKey,
      effectiveMarketKey,
      effectiveSelection,
      side,
      context?.homeTeam ?? '',
      context?.awayTeam ?? '',
      context?.homeScore ?? '',
      context?.awayScore ?? ''
    ].join('|')

    if (memory.resolutionCache.has(cacheKey)) {
      return memory.resolutionCache.get(cacheKey) ?? null
    }

    const markets = await this.getMarkets(eventId)
    const match = findMarketForType(markets, effectiveMarketKey, context)

    if (!match) {
      logger.warning(
        `Mercado ${marketKey}${effectiveMarketKey !== marketKey ? ` → ${effectiveMarketKey}` : ''} não encontrado no evento ${eventId}`,
        'BetfairProvider'
      )
      memory.resolutionCache.set(cacheKey, null)
      return null
    }

    const market = {
      ...match.market,
      name: resolveMarketDisplayName(effectiveMarketKey, context, match.market.name)
    }
    const selection = findSelectionForMarket(
      market,
      effectiveMarketKey,
      effectiveSelection,
      side,
      context
    )
    if (!selection) {
      const runner = findRunnerByTemplate(market.selections, effectiveSelection, context)
      const runnerNames = market.selections
        .map((s) => {
          const oddsBits = [
            s.backOdds !== undefined ? `BACK ${s.backOdds}` : null,
            s.layOdds !== undefined ? `LAY ${s.layOdds}` : null
          ]
            .filter(Boolean)
            .join(', ')
          return `${s.name} (${s.id}${oddsBits ? `; ${oddsBits}` : '; sem odds'})`
        })
        .join(', ')

      if (runner) {
        logger.warning(
          `Seleção "${runner.name}" encontrada para "${effectiveSelection}" em "${market.name}" (${effectiveMarketKey}, ${side}), mas sem odds ${side} — runners: ${runnerNames}`,
          'BetfairProvider'
        )
        // Não cacheia null: odds podem aparecer no próximo ciclo
        return null
      }

      const teamsLabel = context
        ? `times Futodds: ${context.homeTeam} x ${context.awayTeam}`
        : 'sem times Futodds'
      logger.warning(
        `Seleção "${effectiveSelection}" não encontrada em "${market.name}" (${effectiveMarketKey}, ${side}, ${teamsLabel}) — runners: ${runnerNames}`,
        'BetfairProvider'
      )
      memory.resolutionCache.set(cacheKey, null)
      return null
    }

    const sourceLabel =
      effectiveMarketKey !== marketKey ? `${marketKey} → ${effectiveMarketKey}` : marketKey

    logger.info(
      `Mercado ${sourceLabel} evento ${eventId}: "${market.name}" (${market.id}) — match: ${describeMarketMatchReason(match.reason)} | seleção: ${selection.selectionName} (${selection.selectionId}) @ ${selection.odds} — ${describeSelectionMatchReason(selection.reason)}`,
      'BetfairProvider'
    )

    const resolved = {
      market,
      selectionId: selection.selectionId,
      selectionName: selection.selectionName,
      odds: selection.odds
    }
    memory.resolutionCache.set(cacheKey, resolved)
    return resolved
  }

  /** Only by bet number, in the positions of the market of our row (a lookup by customerRef is not documented, FU-H01-D). */
  async readOrderEvidence(bet: Readonly<BetRecord>, externalBetId?: string): Promise<OrderEvidence | null | undefined> {
    if (!externalBetId || !betfairBrowser.isConnected()) return undefined
    const position = await betfairApiExecutor.getMarketPositionViews(betfairBrowser.getWebContents(), [bet.marketId], { includeSettledProfit: true })
    const order = position.ok ? findBetfairPositionOrder(position.data, bet.marketId, externalBetId) : null
    if (!order) return undefined
    const status = { UNMATCHED: 'UNMATCHED', MATCHED: 'ACCEPTED', SETTLED: 'ACCEPTED', CANCELLED: 'CANCELLED', LAPSED: 'LAPSED', VOIDED: 'VOIDED', UNKNOWN: undefined }[order.snapshot.lifecycle] as OrderEvidence['status'] | undefined
    if (!status || closedWithoutMatchedAmount(status, order.matchedStake)) return undefined
    const partlyMatched = (order.matchedStake ?? 0) > 0 && (status === 'CANCELLED' || status === 'LAPSED')
    return {
      // The number as Betfair gives it: the operator may have typed its other form (with or without "1:").
      externalBetId: bet.externalBetId ?? order.snapshot.betId ?? externalBetId,
      bookmaker: 'betfair',
      status: partlyMatched ? 'ACCEPTED' : status,
      marketId: bet.marketId,
      selectionId: order.selectionId,
      side: order.side,
      requestedStake: order.size,
      requestedOdds: order.price,
      matchedStake: order.matchedStake,
      remainingStake: order.snapshot.remainingStake,
      matchedOdds: order.snapshot.matchedOdds
    }
  }

  async placeBet(request: PlaceBetRequest): Promise<PlaceBetResult> {
    if (!betfairBrowser.isConnected()) {
      return notSentRejection('SESSION_UNAVAILABLE', 'Sessão Betfair não disponível')
    }
    if (isInvalidStake(request.stake)) {
      return notSentRejection('INVALID_STAKE', 'Stake inválida para a Betfair')
    }

    const webContents = betfairBrowser.getWebContents()

    const eventPrefix = formatEventLogPrefix(request.eventName, request.eventId)

    const tooRisky = await refuseAboveMaxLiability(request, snapToOddsLadder(request.odds))
    if (tooRisky) return tooRisky
    logger.info(
      `${eventPrefix}Betfair: enviando ordem ${request.side} @ ${request.odds} stake ${request.stake}`,
      'BetfairProvider'
    )

    const result = await betfairApiExecutor.placeBet(webContents, request)

    if (result.success) {
      logger.info(`${eventPrefix}Betfair: ordem aceita`, 'BetfairProvider')
    } else if (result.status === 'PENDING' || result.status === 'UNKNOWN') {
      logger.warning(`${eventPrefix}Betfair: resultado incerto (${result.status}) — ${result.error}`, 'BetfairProvider')
    } else {
      logger.warning(`${eventPrefix}Betfair: ordem rejeitada — ${result.error}`, 'BetfairProvider')
    }

    return result
  }

  async cancelBet(betId: string): Promise<boolean> {
    void betId
    return unsupported('betfair', 'cancelOrder', this.capabilities())
  }

  async getOpenBets(): Promise<BetRecord[]> {
    return unsupported('betfair', 'openOrders', this.capabilities())
  }

  async getBetHistory(): Promise<BetRecord[]> {
    return unsupported('betfair', 'orderHistory', this.capabilities())
  }

  clearMarketCache(): void {
    this.memory.marketCache.clear()
    this.memory.resolutionCache.clear()
  }

  invalidateBalanceCache(): void {
    this.memory.balanceFetchedAt = 0
  }
}

export const betfairProvider = new BetfairProvider()
