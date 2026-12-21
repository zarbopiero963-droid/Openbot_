import { notSentRejection } from '@execution/notSent'
import type {
  BetRecord,
  BettingProvider,
  Market,
  PlaceBetRequest,
  PlaceBetResult
} from '@bolt-types/index'
import { logger } from '@logging/index'
import type { MarketResolveContext } from '@betfair/betfairTeamNames'
import {
  describeMarketMatchReason,
  describeSelectionMatchReason,
  findMarketForType,
  findSelectionForMarket
} from '@betfair/marketMapper'
import {
  findRunnerByTemplate,
  resolveMarketDisplayName
} from '@betfair/betfairMarketCatalog'
import {
  isDynamicScoreMarket,
  resolveDynamicScoreMarket
} from '@betfair/dynamicScoreMarket'
import { snapToOddsLadder } from '@betfair/betfairOddsLadder'
import { ex96Session } from './Ex96Session'
import { EX96_DEFAULT_CURRENCY, EX96_DEFAULT_MIN_BET, EX96_HOST } from './ex96Constants'
import {
  EX96_CANCEL_MAX_ATTEMPTS,
  EX96_CANCEL_RETRY_MS,
  EX96_UNMATCHED_POLL_MS,
  ex96BetDelaySleepMs,
  ex96UnmatchedWaitMs,
  isPlaceEvaluateTimeout,
  matchPlaceTimeoutOffer,
  placeTimeoutLocalFromRequest,
  shouldRestRemainder
} from './ex96OrderConfirm'
import { streamScript } from './ex96Stream'
import {
  buildCancelBetsBody,
  buildMarkets,
  buildPlaceBetsBody,
  mapOfferState,
  parseCancelBetsResponse,
  parseCurrentBets,
  parseEventDetails,
  parsePlaceBetsResponse,
  parsePriceMessage,
  parseSettledMyBets,
  type Ex96CurrentBet,
  type Ex96MarketCatalogue,
  type Ex96MarketPrices,
  type Ex96SettledBet
} from './ex96Parser'

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

const CATALOGUE_TTL_MS = 60_000
const PRICE_MAX_AGE_MS = 8_000

export class Ex96Provider implements BettingProvider {
  private connected = false
  private balance = 0
  private balanceFetchedAt = 0
  private readonly balanceCacheMs = 15000
  private minBetSize = EX96_DEFAULT_MIN_BET
  private currencyCode = EX96_DEFAULT_CURRENCY
  private catalogueCache = new Map<string, { at: number; catalogues: Ex96MarketCatalogue[] }>()
  private marketCache = new Map<string, Market[]>()
  private resolutionCache = new Map<
    string,
    { market: Market; selectionId: string; selectionName: string; odds: number } | null
  >()
  private priceCache = new Map<string, Ex96MarketPrices>()

  isConnected(): boolean {
    return this.connected && ex96Session.isConnected()
  }

  getCachedBalance(): number {
    return this.balance
  }

  getMinBetSize(): number {
    return this.minBetSize
  }

  getCurrencyCode(): string {
    return this.currencyCode
  }

  invalidateBalanceCache(): void {
    this.balanceFetchedAt = 0
  }

  clearMarketCache(): void {
    this.catalogueCache.clear()
    this.marketCache.clear()
    this.resolutionCache.clear()
    this.priceCache.clear()
  }

  async connect(): Promise<void> {
    await ex96Session.ensureSession()
    this.connected = ex96Session.isConnected()
    if (this.connected) {
      await this.loadCurrency()
      this.balance = await this.getBalance()
      logger.info(
        `96EX conectada — saldo: ${this.balance} ${this.currencyCode} (mín. ${this.minBetSize})`,
        'Ex96Provider'
      )
    }
  }

  async disconnect(): Promise<void> {
    this.connected = false
    this.clearMarketCache()
  }

  private async loadCurrency(): Promise<void> {
    const result = await ex96Session.requestJson('/customer/api/currency')
    if (!result.ok || !result.data || typeof result.data !== 'object') return
    const currency = result.data as { minBetSize?: unknown; currencyCode?: unknown }
    const min = Number(currency.minBetSize)
    if (Number.isFinite(min) && min > 0) this.minBetSize = min
    if (typeof currency.currencyCode === 'string' && currency.currencyCode.trim()) {
      this.currencyCode = currency.currencyCode.trim()
    }
  }

  async getBalance(): Promise<number> {
    const now = Date.now()
    if (now - this.balanceFetchedAt < this.balanceCacheMs) return this.balance
    if (!ex96Session.isConnected() && ex96Session.getStatus().status !== 'connecting') {
      if (!ex96Session.getStatus().opened) return this.balance
    }
    try {
      const result = await ex96Session.requestJson('/customer/api/account/balance')
      if (result.ok && result.data && typeof result.data === 'object') {
        const row = result.data as { balance?: unknown; avBalance?: unknown }
        const value = Number(row.avBalance ?? row.balance)
        if (Number.isFinite(value)) {
          this.balance = value
          this.balanceFetchedAt = now
          return this.balance
        }
      }
    } catch (err) {
      logger.warning(`Erro ao obter saldo 96EX: ${String(err)}`, 'Ex96Provider')
    }
    return this.balance
  }

  private async getCatalogues(eventId: string): Promise<Ex96MarketCatalogue[]> {
    const cached = this.catalogueCache.get(eventId)
    if (cached && Date.now() - cached.at < CATALOGUE_TTL_MS) return cached.catalogues

    const details = await ex96Session.requestJson(
      `/customer/api/event/details/${encodeURIComponent(eventId)}`
    )
    let catalogues = details.ok ? parseEventDetails(details.data) : []

    if (catalogues.length === 0) {
      const tabs = await ex96Session.requestJson(
        `/customer/api/multi-market/tabs/${encodeURIComponent(eventId)}`
      )
      if (tabs.ok && Array.isArray(tabs.data)) {
        const all: unknown[] = []
        for (const tab of tabs.data) {
          const marketCatalogues = (tab as { marketCatalogues?: unknown })?.marketCatalogues
          if (Array.isArray(marketCatalogues)) all.push(...marketCatalogues)
        }
        catalogues = parseEventDetails({ marketCatalogues: all })
      }
    }

    this.catalogueCache.set(eventId, { at: Date.now(), catalogues })
    return catalogues
  }

  private async readPrices(
    eventId: string,
    marketIds: string[],
    allowStaleFallback = true
  ): Promise<Map<string, Ex96MarketPrices>> {
    const prices = new Map<string, Ex96MarketPrices>()
    if (marketIds.length === 0) return prices
    const targets = marketIds.map((marketId) => ({ marketId, eventId }))
    try {
      const raw = await ex96Session.evaluateInExchange<{
        fresh: Array<{ raw: string; at: number }>
        missing: string[]
        stale: string[]
        alive: boolean
        open: boolean
      }>(streamScript(targets, PRICE_MAX_AGE_MS, EX96_HOST, false, true), true)

      for (const item of raw.fresh ?? []) {
        try {
          const parsed = parsePriceMessage(JSON.parse(item.raw))
          if (parsed) {
            parsed.quotedAt = item.at
            prices.set(parsed.marketId, parsed)
            this.priceCache.set(parsed.marketId, parsed)
          }
        } catch {
          // ignore malformed frame
        }
      }

      const pending = marketIds.filter((id) => !prices.has(id))
      if (pending.length > 0 && raw.alive) {
        await delay(400)
        const again = await ex96Session.evaluateInExchange<{
          fresh: Array<{ raw: string; at: number }>
        }>(
          streamScript(
            pending.map((marketId) => ({ marketId, eventId })),
            PRICE_MAX_AGE_MS,
            EX96_HOST,
            false,
            true
          ),
          false
        )
        for (const item of again.fresh ?? []) {
          try {
            const parsed = parsePriceMessage(JSON.parse(item.raw))
            if (parsed) {
              parsed.quotedAt = item.at
              prices.set(parsed.marketId, parsed)
              this.priceCache.set(parsed.marketId, parsed)
            }
          } catch {
            // ignore
          }
        }
      }
    } catch (err) {
      logger.warning(
        `96EX: falha ao ler preços — ${err instanceof Error ? err.message : String(err)}`,
        'Ex96Provider'
      )
    }

    if (allowStaleFallback) {
      for (const marketId of marketIds) {
        if (prices.has(marketId)) continue
        const cached = this.priceCache.get(marketId)
        if (cached) prices.set(marketId, cached)
      }
    }
    return prices
  }

  async getMarkets(eventId: string): Promise<Market[]> {
    const cached = this.marketCache.get(eventId)
    if (cached && cached.length > 0) return cached
    const catalogues = await this.getCatalogues(eventId)
    if (catalogues.length === 0) return []
    const prices = await this.readPrices(
      eventId,
      catalogues.slice(0, 40).map((item) => item.marketId)
    )
    const markets = buildMarkets(eventId, catalogues, prices)
    this.marketCache.set(eventId, markets)
    return markets
  }

  async getMarketData(marketId: string): Promise<Market> {
    const cachedMarket = [...this.marketCache.values()].flat().find((market) => market.id === marketId)
    if (!cachedMarket) throw new Error(`Mercado ${marketId} não encontrado no catálogo 96EX`)
    const catalogues = await this.getCatalogues(cachedMarket.eventId)
    if (!catalogues.some((item) => item.marketId === marketId)) {
      throw new Error(`Mercado ${marketId} não encontrado no catálogo atualizado 96EX`)
    }
    const prices = await this.readPrices(cachedMarket.eventId, [marketId], false)
    const freshMarket = buildMarkets(cachedMarket.eventId, catalogues, prices)
      .find((market) => market.id === marketId)
    if (!freshMarket || freshMarket.selections.every((selection) =>
      selection.backAvailable === undefined && selection.layAvailable === undefined
    )) {
      throw new Error(`Prezzi eseguibili aggiornati non disponibili per il mercato 96EX ${marketId}`)
    }
    return freshMarket
  }

  async resolveMarketSelection(
    eventId: string,
    marketKey: string,
    selectionTemplate: string,
    side: 'BACK' | 'LAY',
    context?: MarketResolveContext
  ): Promise<{ market: Market; selectionId: string; selectionName: string; odds: number } | null> {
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
          `96EX: mercado dinâmico ${marketKey} indisponível para placar ${context?.homeScore ?? 0}x${context?.awayScore ?? 0} (evento ${eventId})`,
          'Ex96Provider'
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

    if (this.resolutionCache.has(cacheKey)) {
      return this.resolutionCache.get(cacheKey) ?? null
    }

    this.marketCache.delete(eventId)
    const markets = await this.getMarkets(eventId)
    const match = findMarketForType(markets, effectiveMarketKey, context)
    if (!match) {
      logger.warning(
        `96EX: mercado ${marketKey}${effectiveMarketKey !== marketKey ? ` → ${effectiveMarketKey}` : ''} não encontrado no evento ${eventId}`,
        'Ex96Provider'
      )
      this.resolutionCache.set(cacheKey, null)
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
      if (runner) return null
      this.resolutionCache.set(cacheKey, null)
      return null
    }

    logger.info(
      `96EX ${marketKey} evento ${eventId}: "${market.name}" (${market.id}) — ${describeMarketMatchReason(match.reason)} | ${selection.selectionName} @ ${selection.odds} — ${describeSelectionMatchReason(selection.reason)}`,
      'Ex96Provider'
    )

    const resolved = {
      market,
      selectionId: selection.selectionId,
      selectionName: selection.selectionName,
      odds: selection.odds
    }
    this.resolutionCache.set(cacheKey, resolved)
    return resolved
  }

  private stakeError(stake: number): string | null {
    if (!Number.isFinite(stake) || stake < this.minBetSize) {
      return `Stake mínima da 96EX é ${this.currencyCode} ${this.minBetSize.toFixed(2)}`
    }
    return null
  }

  private async fetchCurrentBets(types: string[]): Promise<Ex96CurrentBet[]> {
    const query = types.map((type) => `betsType=${encodeURIComponent(type)}`).join('&')
    const result = await ex96Session.requestJson(`/customer/api/myBets?page=0&size=50&${query}`)
    if (!result.ok) return []
    const payload =
      result.data && typeof result.data === 'object' && Array.isArray((result.data as { content?: unknown }).content)
        ? (result.data as { content: unknown }).content
        : result.data
    return parseCurrentBets(payload)
  }

  private async findOffer(offerId: string): Promise<Ex96CurrentBet | null> {
    const open = await this.fetchCurrentBets(['unmatched', 'matched'])
    return open.find((bet) => bet.offerId === offerId) ?? null
  }

  async placeBet(request: PlaceBetRequest): Promise<PlaceBetResult> {
    if (!ex96Session.isConnected()) {
      return notSentRejection('SESSION_UNAVAILABLE', 'Sessão 96EX não disponível')
    }
    const stakeError = this.stakeError(request.stake)
    if (stakeError) return notSentRejection('INVALID_STAKE', stakeError)

    const odds = snapToOddsLadder(request.odds)
    const persistenceType = request.persistenceType === 'PERSIST' ? 'PERSIST' : 'LAPSE'
    const body = buildPlaceBetsBody({
      marketId: request.marketId,
      selectionId: request.selectionId,
      price: odds,
      size: request.stake,
      side: request.side,
      persistenceType
    })

    logger.info(
      `96EX: enviando ordem ${request.side} @ ${odds} stake ${request.stake} (mercado ${request.marketId})`,
      'Ex96Provider'
    )

    const placed = await ex96Session.requestJson('/customer/api/placeBets', { method: 'POST', body })
    if (!placed.ok) {
      const detail =
        typeof placed.data === 'string'
          ? placed.data.slice(0, 180)
          : placed.error ?? JSON.stringify(placed.data ?? {}).slice(0, 180)
      const error = `96EX recusou a ordem (HTTP ${placed.status ?? '?'}${detail ? `: ${detail}` : ''})`
      if (isPlaceEvaluateTimeout(error) || isPlaceEvaluateTimeout(placed.error)) {
        const recovered = await this.recoverOfferAfterPlaceTimeout(request)
        if (recovered) {
          logger.info(
            `96EX: placeBets timeout; ordem ${recovered.offerId} encontrada nas abertas`,
            'Ex96Provider'
          )
          return this.waitMatchOrCancel(recovered.offerId, 0, request)
        }
        logger.warning('96EX: placeBets timeout; ordem por confirmar (sem id)', 'Ex96Provider')
        return { success: true, status: 'PENDING', matched: false, error }
      }
      return { success: false, status: 'REJECTED', error }
    }

    const parsed = parsePlaceBetsResponse(placed.data, request.marketId)
    if (!parsed.ok || !parsed.offerId) {
      const error = parsed.error ?? '96EX não devolveu offerId'
      if (isPlaceEvaluateTimeout(error)) {
        const recovered = await this.recoverOfferAfterPlaceTimeout(request)
        if (recovered) {
          logger.info(
            `96EX: placeBets timeout; ordem ${recovered.offerId} encontrada nas abertas`,
            'Ex96Provider'
          )
          return this.waitMatchOrCancel(recovered.offerId, 0, request)
        }
        return { success: true, status: 'PENDING', matched: false, error }
      }
      return { success: false, status: 'REJECTED', error }
    }

    this.invalidateBalanceCache()
    return this.waitMatchOrCancel(parsed.offerId, parsed.betDelay ?? 0, request)
  }

  private async recoverOfferAfterPlaceTimeout(request: PlaceBetRequest): Promise<Ex96CurrentBet | null> {
    const local = placeTimeoutLocalFromRequest({ ...request, odds: snapToOddsLadder(request.odds) })
    for (let attempt = 0; attempt < 2; attempt++) {
      await delay(attempt === 0 ? 800 : 1500)
      try {
        const remote = await this.fetchCurrentBets(['unmatched', 'matched'])
        const hit = matchPlaceTimeoutOffer(local, remote)
        if (hit) return hit
      } catch (err) {
        logger.warning(
          `96EX: abertas após timeout — ${err instanceof Error ? err.message : String(err)}`,
          'Ex96Provider'
        )
      }
    }
    return null
  }

  private async waitMatchOrCancel(
    offerId: string,
    betDelaySeconds: number,
    request: PlaceBetRequest
  ): Promise<PlaceBetResult> {
    const waitMs = ex96UnmatchedWaitMs(request.orderDurationSeconds)
    const persistenceType = request.persistenceType === 'PERSIST' ? 'PERSIST' : 'LAPSE'
    const deadline = Date.now() + Math.max(0, betDelaySeconds) * 1000 + waitMs
    await delay(ex96BetDelaySleepMs(betDelaySeconds))

    let last: Ex96CurrentBet | undefined
    while (Date.now() < deadline) {
      try {
        last = (await this.findOffer(offerId)) ?? last
      } catch {
        // poll tolerante
      }
      if (last) {
        const status = mapOfferState(last)
        if (status === 'ACCEPTED' || status === 'SETTLED') {
          logger.info(
            `96EX: ordem ${offerId} CASADA @ ${last.averagePrice || request.odds}`,
            'Ex96Provider'
          )
          return {
            success: true,
            betId: offerId,
            status: 'ACCEPTED',
            matched: true,
            matchedStake: Math.max(last.sizeMatched, last.sizeRemaining <= 0 ? request.stake : 0),
            matchedOdds: last.averagePrice > 0 ? last.averagePrice : undefined
          }
        }
        if (status === 'LAPSED' || status === 'CANCELLED' || status === 'VOIDED') {
          return {
            success: false,
            status,
            betId: offerId,
            error: `96EX: ordem ${offerId} ${last.offerState}`
          }
        }
      }
      await delay(EX96_UNMATCHED_POLL_MS)
    }

    if (!last) {
      logger.warning(`96EX: estado da ordem ${offerId} por confirmar`, 'Ex96Provider')
      return { success: true, betId: offerId, status: 'PENDING', matched: false }
    }

    let current: Ex96CurrentBet = last

    if (shouldRestRemainder(current.sizeMatched, current.sizeRemaining)) {
      logger.info(
        `96EX: ordem ${offerId} casou ${current.sizeMatched} de ${current.sizePlaced}; resto ${current.sizeRemaining} (< US$7) fica no livro @ ${request.odds}`,
        'Ex96Provider'
      )
      return {
        success: true,
        betId: offerId,
        status: 'ACCEPTED',
        matched: true,
        matchedStake: current.sizeMatched,
        matchedOdds: current.averagePrice > 0 ? current.averagePrice : undefined
      }
    }

    if (persistenceType === 'PERSIST' && current.sizeRemaining > 0) {
      if (current.sizeMatched > 0) {
        return {
          success: true,
          betId: offerId,
          status: 'ACCEPTED',
          matched: true,
          matchedStake: current.sizeMatched,
          matchedOdds: current.averagePrice > 0 ? current.averagePrice : undefined,
          message: 'Parcialmente casada; resto persiste no livro'
        }
      }
      return {
        success: true,
        betId: offerId,
        status: 'UNMATCHED',
        matched: false,
        message: `Não casou em ${waitMs / 1000} s — ordem ${offerId} permanece no livro (PERSIST)`
      }
    }

    let cancel = await this.cancelOffer(current)
    for (let attempt = 1; attempt < EX96_CANCEL_MAX_ATTEMPTS && !cancel.ok; attempt++) {
      await delay(EX96_CANCEL_RETRY_MS)
      const refreshed = await this.findOffer(offerId)
      current = refreshed ?? current
      if (current.sizeRemaining <= 0) {
        cancel = { ok: true }
        break
      }
      cancel = await this.cancelOffer(current)
    }

    if (!cancel.ok) {
      logger.error(
        `96EX: não consegui cancelar a ordem ${offerId} por casar — ${cancel.error ?? 'erro'}. Cancele no site.`,
        'Ex96Provider'
      )
      return { success: true, betId: offerId, status: 'UNMATCHED' }
    }

    const after = (await this.findOffer(offerId)) ?? current
    if (after.sizeMatched > 0) {
      logger.info(
        `96EX: ordem ${offerId} casou ${after.sizeMatched} de ${after.sizePlaced}; resto cancelado`,
        'Ex96Provider'
      )
      return {
        success: true,
        betId: offerId,
        status: 'ACCEPTED',
        matched: true,
        matchedStake: after.sizeMatched,
        matchedOdds: after.averagePrice > 0 ? after.averagePrice : undefined,
        message: 'Parcialmente correspondida; o restante foi cancelado'
      }
    }

    const error = `Não casou em ${waitMs / 1000} s @ ${request.odds} — ordem ${offerId} cancelada`
    logger.warning(`96EX: ${error}`, 'Ex96Provider')
    return { success: false, status: 'CANCELLED', betId: offerId, error }
  }

  private async cancelOffer(bet: Ex96CurrentBet): Promise<{ ok: boolean; error?: string }> {
    const body = buildCancelBetsBody(bet)
    const result = await ex96Session.requestJson('/customer/api/cancelBets', { method: 'POST', body })
    if (!result.ok) {
      return {
        ok: false,
        error:
          typeof result.data === 'string'
            ? result.data.slice(0, 160)
            : result.error ?? `HTTP ${result.status ?? '?'}`
      }
    }
    return parseCancelBetsResponse(result.data, bet.marketId)
  }

  async cancelBet(betId: string): Promise<boolean> {
    if (!betId) return false
    const offer = await this.findOffer(betId)
    if (!offer) return false
    return (await this.cancelOffer(offer)).ok
  }

  async getOpenBets(): Promise<BetRecord[]> {
    return []
  }

  async getBetHistory(): Promise<BetRecord[]> {
    return []
  }

  async readOfferState(offerId: string): Promise<Ex96CurrentBet | null> {
    return this.findOffer(offerId)
  }

  async readSettledProfit(externalBetId: string): Promise<number | null> {
    const sinceMs = Date.now() - 7 * 24 * 60 * 60 * 1000
    const endDate = Date.now() + 24 * 60 * 60 * 1000
    const query =
      `startDate=${Math.floor(sinceMs)}&endDate=${endDate}&page=0&size=50` +
      '&betsType=won&betsType=lost&betsType=cancelled&betsType=lapsed&betsType=voided&sort=sort_date%2Cdesc'
    const result = await ex96Session.requestJson(`/customer/api/myBets?${query}`)
    if (!result.ok) return null
    const settled: Ex96SettledBet[] = parseSettledMyBets(result.data)
    const match = settled.find((item) => item.offerId === externalBetId)
    if (!match) return null
    return Number.isFinite(match.profit) ? Math.round(match.profit * 100) / 100 : null
  }
}

export const ex96Provider = new Ex96Provider()
