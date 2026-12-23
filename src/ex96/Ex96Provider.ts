import { AccountMemory } from '../execution/accountMemory'
import { closedWithoutMatchedAmount, type OrderEvidence, type OrderEvidenceSource } from '@execution/orderEvidence'
import { orderAudit } from '../execution/orderAudit'
import { notSentRejection, refuseAboveMaxLiability } from '@execution/notSent'
import { killSwitch } from '@execution/killSwitch'
import { MAX_SNAPSHOT_AGE_MS } from '../execution/bookLevels'
import { realGate } from '@execution/realGate'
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
  shouldRestRemainder
} from './ex96OrderConfirm'
import {
  EX96_LOOKUP_ATTEMPTS,
  EX96_LOOKUP_DELAY_MS,
  EX96_LOOKUP_INITIAL_DELAY_MS,
  EX96_ORDER_LIST_PATH,
  ex96OfferSnapshot,
  findNewEx96Offer,
  readEx96OfferList,
  type Ex96OfferLookup,
  type Ex96OfferSnapshot,
  type Ex96SentOffer
} from './ex96Uncertain'
import { pollReconcileLookup } from '@execution/uncertainOrderReconcile'
import { streamScript } from './ex96Stream'
import {
  buildCancelBetsBody,
  buildExecutableMarket,
  buildMarkets,
  buildPlaceBetsBody,
  ex96Quantities,
  mapOfferState,
  parseCancelBetsResponse,
  hasAmount,
  parseCurrentBets,
  parseEventDetails,
  parsePlaceBetsResponse,
  parsePriceMessage,
  mergeSettledFragments,
  parseSettledMyBets,
  type Ex96CurrentBet,
  type Ex96MarketCatalogue,
  type Ex96MarketPrices,
  type Ex96SettledBet
} from './ex96Parser'
import { schemaGuard } from '../schema/SchemaGuard'
import { ProviderError, declareCapabilities, unsupported } from '../execution/providerContract'
import type { ProviderCapabilities } from '@bolt-types/index'

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

const CATALOGUE_TTL_MS = 60_000
const PRICE_MAX_AGE_MS = 8_000

const CAPABILITIES = declareCapabilities({
  openOrders: { status: 'UNSUPPORTED', note: 'lista de ordens abertas não implementada' },
  orderHistory: { status: 'UNSUPPORTED', note: 'histórico não implementado' },
  referenceLookup: { status: 'UNSUPPORTED', note: 'consulta por referência não implementada' }
})

export class Ex96Provider implements BettingProvider, OrderEvidenceSource {
  readonly gatesEveryCreate = true as const
  readonly evidenceBy = 'ORDER_ID' as const
  private readonly sleep: (ms: number) => Promise<void>

  constructor(options: { sleep?: (ms: number) => Promise<void> } = {}) {
    this.sleep = options.sleep ?? delay
  }

  private connected = false
  private readonly balanceCacheMs = 15000
  private readonly memories = new AccountMemory(() => ({
    balance: 0,
    balanceFetchedAt: 0,
    minBetSize: EX96_DEFAULT_MIN_BET,
    currencyCode: EX96_DEFAULT_CURRENCY,
    currencyRead: false,
    catalogueCache: new Map<string, { at: number; catalogues: Ex96MarketCatalogue[] }>(),
    marketCache: new Map<string, Market[]>(),
    resolutionCache: new Map<
      string,
      { market: Market; selectionId: string; selectionName: string; odds: number } | null
    >(),
    priceCache: new Map<string, Ex96MarketPrices>()
  }))

  private get memory() {
    return this.memories.of(ex96Session.account)
  }


  capabilities(): ProviderCapabilities {
    return schemaGuard.capabilities('ex96', CAPABILITIES)
  }

  isConnected(): boolean {
    return this.connected && ex96Session.isConnected()
  }

  getCachedBalance(): number {
    return this.memory.balance
  }

  getMinBetSize(): number {
    return this.memory.minBetSize
  }

  getCurrencyCode(): string {
    return this.memory.currencyCode
  }

  invalidateBalanceCache(): void {
    this.memory.balanceFetchedAt = 0
  }

  clearMarketCache(): void {
    const memory = this.memory
    memory.catalogueCache.clear()
    memory.marketCache.clear()
    memory.resolutionCache.clear()
    memory.priceCache.clear()
  }

  async connect(): Promise<void> {
    await ex96Session.ensureSession()
    this.connected = ex96Session.isConnected()
    if (this.connected) {
      await this.loadCurrency()
      const balance = await this.getBalance()
      logger.info(
        `96EX conectada — saldo: ${balance} ${this.getCurrencyCode()} (mín. ${this.getMinBetSize()})`,
        'Ex96Provider'
      )
    }
  }

  async disconnect(): Promise<void> {
    this.connected = false
    this.clearMarketCache()
  }

  private async loadCurrency(): Promise<void> {
    const memory = this.memory
    const result = await ex96Session.requestJson('/customer/api/currency')
    if (!result.ok || !result.data || typeof result.data !== 'object') return
    schemaGuard.observe('ex96', 'currency', result.data)
    const currency = result.data as { minBetSize?: unknown; currencyCode?: unknown }
    memory.currencyRead = true
    const min = Number(currency.minBetSize)
    if (Number.isFinite(min) && min > 0) memory.minBetSize = min
    if (typeof currency.currencyCode === 'string' && currency.currencyCode.trim()) {
      memory.currencyCode = currency.currencyCode.trim()
    }
  }

  async getBalance(): Promise<number> {
    const memory = this.memory
    const now = Date.now()
    if (now - memory.balanceFetchedAt < this.balanceCacheMs) return memory.balance
    if (!ex96Session.isConnected() && ex96Session.getStatus().status !== 'connecting') {
      if (!ex96Session.getStatus().opened) return memory.balance
    }
    try {
      // The limits of the account in use, also after a sign-in made on the page. While blocked, asked again:
      // otherwise the block would never be lifted.
      if (!memory.currencyRead || schemaGuard.drifts('ex96').some(({ endpoint }) => endpoint === 'currency')) await this.loadCurrency()
      const result = await ex96Session.requestJson('/customer/api/account/balance')
      if (result.ok && result.data && typeof result.data === 'object') {
        schemaGuard.observe('ex96', 'balance', result.data)
        const row = result.data as { balance?: unknown; avBalance?: unknown }
        const value = Number(row.avBalance ?? row.balance)
        if (Number.isFinite(value)) {
          memory.balance = value
          memory.balanceFetchedAt = now
          return memory.balance
        }
      }
    } catch (err) {
      logger.warning(`Erro ao obter saldo 96EX: ${String(err)}`, 'Ex96Provider')
    }
    return memory.balance
  }

  /** null: the house gave no usable answer. Not cached, and not the same as an event without markets. */
  private async getCatalogues(eventId: string): Promise<Ex96MarketCatalogue[] | null> {
    const memory = this.memory
    const cached = memory.catalogueCache.get(eventId)
    if (cached && Date.now() - cached.at < CATALOGUE_TTL_MS) return cached.catalogues

    const details = await ex96Session.requestJson(
      `/customer/api/event/details/${encodeURIComponent(eventId)}`
    )
    if (details.ok) schemaGuard.observe('ex96', 'event', details.data)
    let catalogues = details.ok ? parseEventDetails(details.data) : []

    if (catalogues.length === 0) {
      const tabs = await ex96Session.requestJson(
        `/customer/api/multi-market/tabs/${encodeURIComponent(eventId)}`
      )
      const readable = tabs.ok && schemaGuard.observe('ex96', 'eventTabs', tabs.data)
      if (!tabs.ok || !Array.isArray(tabs.data)) return null
      const all: unknown[] = []
      for (const tab of tabs.data) {
        const marketCatalogues = (tab as { marketCatalogues?: unknown })?.marketCatalogues
        if (Array.isArray(marketCatalogues)) all.push(...marketCatalogues)
      }
      catalogues = parseEventDetails({ marketCatalogues: all })
      if (readable && catalogues.length > 0) schemaGuard.obtained('ex96', 'event')
    } else {
      // The tabs are asked only when the event has no markets.
      schemaGuard.obtained('ex96', 'eventTabs')
    }

    memory.catalogueCache.set(eventId, { at: Date.now(), catalogues })
    return catalogues
  }

  private async readPrices(
    eventId: string,
    marketIds: string[],
    allowStaleFallback = true,
    maxAgeMs = PRICE_MAX_AGE_MS
  ): Promise<Map<string, Ex96MarketPrices>> {
    const memory = this.memory
    const prices = new Map<string, Ex96MarketPrices>()
    if (marketIds.length === 0) return prices
    const targets = marketIds.map((marketId) => ({ marketId, eventId }))
    const messages: unknown[] = []
    try {
      const raw = await ex96Session.evaluateInExchange<{
        fresh: Array<{ raw: string; at: number }>
        missing: string[]
        stale: string[]
        alive: boolean
        open: boolean
      }>(streamScript(targets, maxAgeMs, EX96_HOST, false, true), true)

      for (const item of raw.fresh ?? []) {
        try {
          const message = JSON.parse(item.raw)
          messages.push(message)
          const parsed = parsePriceMessage(message)
          if (parsed) {
            parsed.quotedAt = item.at
            prices.set(parsed.marketId, parsed)
            memory.priceCache.set(parsed.marketId, parsed)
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
            maxAgeMs,
            EX96_HOST,
            false,
            true
          ),
          false
        )
        for (const item of again.fresh ?? []) {
          try {
            const message = JSON.parse(item.raw)
            messages.push(message)
            const parsed = parsePriceMessage(message)
            if (parsed) {
              parsed.quotedAt = item.at
              prices.set(parsed.marketId, parsed)
              memory.priceCache.set(parsed.marketId, parsed)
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

    // One reading, however many markets it holds.
    schemaGuard.observeAll('ex96', 'prices', messages)

    if (allowStaleFallback) {
      for (const marketId of marketIds) {
        if (prices.has(marketId)) continue
        const cached = memory.priceCache.get(marketId)
        if (cached) prices.set(marketId, cached)
      }
    }
    return prices
  }

  async getMarkets(eventId: string): Promise<Market[]> {
    const memory = this.memory
    const cached = memory.marketCache.get(eventId)
    if (cached && cached.length > 0) return cached
    const catalogues = await this.getCatalogues(eventId)
    if (!catalogues?.length) return []
    const prices = await this.readPrices(
      eventId,
      catalogues.slice(0, 40).map((item) => item.marketId)
    )
    const markets = buildMarkets(eventId, catalogues, prices)
    memory.marketCache.set(eventId, markets)
    return markets
  }

  async getMarketData(marketId: string): Promise<Market> {
    const memory = this.memory
    const cachedMarket = [...memory.marketCache.values()].flat().find((market) => market.id === marketId)
    if (!cachedMarket) throw new ProviderError('NOT_FOUND', `Mercado ${marketId} não encontrado no catálogo 96EX`)
    let catalogues: Ex96MarketCatalogue[] | null
    try {
      catalogues = await this.getCatalogues(cachedMarket.eventId)
    } catch (error) {
      throw new ProviderError('DATA_UNAVAILABLE', `96EX: leitura do mercado ${marketId} falhou: ${error instanceof Error ? error.message : String(error)}`)
    }
    if (!catalogues) throw new ProviderError('DATA_UNAVAILABLE', `96EX: catálogo do mercado ${marketId} não disponível`)
    const catalogue = catalogues.find((item) => item.marketId === marketId)
    if (!catalogue) {
      throw new ProviderError('NOT_FOUND', `Mercado ${marketId} não encontrado no catálogo atualizado 96EX`)
    }
    const prices = (await this.readPrices(cachedMarket.eventId, [marketId], false, MAX_SNAPSHOT_AGE_MS)).get(marketId)
    const market = prices && buildExecutableMarket(cachedMarket.eventId, catalogue, prices)
    if (!market?.selections.some((selection) => selection.backOffers?.length || selection.layOffers?.length)) {
      throw new ProviderError('DATA_UNAVAILABLE', `96EX: preços e quantidades atuais do mercado ${marketId} não disponíveis`)
    }
    return { ...market, minStake: memory.minBetSize }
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

    if (memory.resolutionCache.has(cacheKey)) {
      return memory.resolutionCache.get(cacheKey) ?? null
    }

    memory.marketCache.delete(eventId)
    const markets = await this.getMarkets(eventId)
    const match = findMarketForType(markets, effectiveMarketKey, context)
    if (!match) {
      logger.warning(
        `96EX: mercado ${marketKey}${effectiveMarketKey !== marketKey ? ` → ${effectiveMarketKey}` : ''} não encontrado no evento ${eventId}`,
        'Ex96Provider'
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
      if (runner) return null
      memory.resolutionCache.set(cacheKey, null)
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
    memory.resolutionCache.set(cacheKey, resolved)
    return resolved
  }

  private stakeError(stake: number): string | null {
    const memory = this.memory
    if (!Number.isFinite(stake) || stake < memory.minBetSize) {
      return `Stake mínima da 96EX é ${memory.currencyCode} ${memory.minBetSize.toFixed(2)}`
    }
    return null
  }

  private async fetchCurrentBets(types: string[]): Promise<Ex96CurrentBet[]> {
    const query = types.map((type) => `betsType=${encodeURIComponent(type)}`).join('&')
    const result = await ex96Session.requestJson(`/customer/api/myBets?page=0&size=50&${query}`)
    if (!result.ok) return []
    schemaGuard.observe('ex96', 'openOffers', result.data)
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
    const tooRisky = await refuseAboveMaxLiability(request, odds)
    if (tooRisky) return tooRisky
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

    // RC-H05 (D-AMB-5, DT-008): read-only snapshot of the existing offers, taken before the single
    // POST, so that an uncertain outcome is resolved only by an offer provably created by this send.
    const snapshot = await this.snapshotOffers()
    const sent: Ex96SentOffer = {
      marketId: String(request.marketId),
      selectionId: String(request.selectionId),
      side: request.side,
      price: odds,
      size: request.stake
    }

    const changed = schemaGuard.refuseOrder('ex96')
    if (changed) return changed
    const blocked = realGate.blockMutation('96EX placeBets')
    if (blocked) return notSentRejection(blocked.reason, blocked.message)
    let placed: Awaited<ReturnType<typeof ex96Session.requestJson>>
    try {
      placed = await ex96Session.requestJson('/customer/api/placeBets', { method: 'POST', body })
    } catch (err) {
      placed = { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
    killSwitch.tripOnAuthFailure('96EX', placed.status)
    if (!placed.ok) {
      if (placed.notSent) {
        // The exchange frame was never obtained, or the kill switch: the request was not handed to the page.
        if (placed.blockedReason) return notSentRejection(placed.blockedReason, placed.error ?? 'Operação bloqueada')
        return notSentRejection('SESSION_UNAVAILABLE', `96EX: ${placed.error ?? 'sessão indisponível'}`)
      }
      // No documented 96EX error proves that the offer was not created (RC-G01 M-2): any failure
      // after the request was handed to the page is uncertain, never REJECTED, never resent.
      const detail =
        typeof placed.data === 'string'
          ? placed.data.slice(0, 180)
          : placed.error ?? (placed.data !== undefined ? JSON.stringify(placed.data).slice(0, 180) : '')
      return this.resolveUncertainPlacement(
        request,
        sent,
        snapshot,
        `${placed.status ? `HTTP ${placed.status}` : 'sem resposta'}${detail ? `: ${detail}` : ''}`
      )
    }

    schemaGuard.observe('ex96', 'place', placed.data)
    const parsed = parsePlaceBetsResponse(placed.data, request.marketId)
    if (!parsed.ok || !parsed.offerId) {
      // A 200 without a confirmed offerId (refusal text, unknown status, unexpected shape) is not an
      // evidence that nothing was created: same uncertain path.
      return this.resolveUncertainPlacement(request, sent, snapshot, parsed.error ?? '96EX não devolveu offerId')
    }

    this.invalidateBalanceCache()
    return this.waitMatchOrCancel(parsed.offerId, parsed.betDelay ?? 0, request)
  }

  /** Read-only GET of the offer listing; never throws. An unusable listing is an incomplete snapshot. */
  private async snapshotOffers(): Promise<Ex96OfferSnapshot> {
    try {
      const listed = await ex96Session.requestJson(EX96_ORDER_LIST_PATH)
      if (listed.ok) {
        schemaGuard.observe('ex96', 'openOffers', listed.data)
        return ex96OfferSnapshot(listed.data)
      }
    } catch {
      // fall through: no snapshot
    }
    return { ids: new Set(), complete: false }
  }

  /**
   * Uncertain placement: bounded read-only lookup (GET only, never a new POST). The offer is
   * adopted only when exactly one strictly matching offer is absent from the complete pre-send
   * snapshot; otherwise the result is UNKNOWN for reconciliation and the entry is never resent.
   */
  private async resolveUncertainPlacement(
    request: PlaceBetRequest,
    sent: Ex96SentOffer,
    snapshot: Ex96OfferSnapshot,
    reason: string
  ): Promise<PlaceBetResult> {
    // The offer may exist (and hold balance) whatever the outcome below: never trust the cached balance.
    this.invalidateBalanceCache()
    const unknown = (why: string): PlaceBetResult => {
      logger.warning(`96EX: resultado incerto (${reason}); ${why}; sem novo envio`, 'Ex96Provider')
      return {
        success: false,
        status: 'UNKNOWN',
        error: `Resultado incerto da 96EX (${reason}). Confira em Minhas apostas; o bot não repete esta entrada.`
      }
    }
    if (!snapshot.complete) return unknown('sem lista de ofertas anterior completa, identificação impossível')

    await this.sleep(EX96_LOOKUP_INITIAL_DELAY_MS)
    const poll = await pollReconcileLookup<Ex96OfferLookup>(
      async () => {
        let listed: Awaited<ReturnType<typeof ex96Session.requestJson>>
        try {
          listed = await ex96Session.requestJson(EX96_ORDER_LIST_PATH)
        } catch {
          return undefined
        }
        if (!listed.ok) return undefined
        schemaGuard.observe('ex96', 'openOffers', listed.data)
        const list = readEx96OfferList(listed.data)
        if (!list) return undefined
        const found = findNewEx96Offer(list.rows, sent, snapshot)
        return found.kind === 'none' ? null : found
      },
      { attempts: EX96_LOOKUP_ATTEMPTS, delayMs: EX96_LOOKUP_DELAY_MS, sleep: this.sleep }
    )
    if (poll.outcome === 'found' && poll.value.kind === 'found') {
      logger.info(
        `96EX: oferta ${poll.value.offer.offerId} localizada após resultado incerto (${reason})`,
        'Ex96Provider'
      )
      return this.adoptedOfferResult(poll.value.offer, request)
    }
    if (poll.outcome === 'found') return unknown('mais de uma oferta compatível, identificação ambígua')
    if (poll.outcome === 'lookup-failed') return unknown('consulta de ofertas indisponível')
    return unknown('oferta não localizada (lista vazia não prova ausência)')
  }

  /**
   * An offer adopted by the attribute lookup is not provably ours (96EX returns no client
   * reference): it is reported from its listed state and NEVER cancelled automatically, because a
   * cancelBets could hit an identical offer placed manually or by another instance (RC-H02 M-1).
   */
  private adoptedOfferResult(offer: Ex96CurrentBet, request: PlaceBetRequest): PlaceBetResult {
    const status = mapOfferState(offer)
    const matchedOdds = offer.averagePrice > 0 ? offer.averagePrice : undefined
    if (status === 'LAPSED' || status === 'CANCELLED' || status === 'VOIDED') {
      return { success: false, status, betId: offer.offerId, error: `96EX: ordem ${offer.offerId} ${offer.offerState}` }
    }
    if (status === 'SETTLED') {
      // Already settled: only a matched part can have been settled; without one the state is contradictory.
      if (offer.sizeMatched > 0) {
        return { success: true, status: 'ACCEPTED', betId: offer.offerId, matched: true, ...ex96Quantities(offer), matchedOdds }
      }
      return {
        success: false,
        status: 'UNKNOWN',
        betId: offer.offerId,
        error: `Oferta 96EX ${offer.offerId} liquidada sem parte casada na lista. Confira em Minhas apostas.`
      }
    }
    if (status === 'UNKNOWN') {
      return {
        success: false,
        status: 'UNKNOWN',
        betId: offer.offerId,
        error: `Estado ${offer.offerState} da oferta 96EX ${offer.offerId} não reconhecido. Confira em Minhas apostas.`
      }
    }
    if (offer.sizeRemaining > 0) {
      logger.warning(
        `96EX: oferta ${offer.offerId} localizada pela consulta com ${offer.sizeRemaining} por casar; cancelamento automático não executado (identidade sem referência do cliente)`,
        'Ex96Provider'
      )
    }
    if (status === 'PENDING') {
      return { success: true, status: 'PENDING', betId: offer.offerId, matched: false }
    }
    if (offer.sizeMatched > 0) {
      return {
        success: true,
        status: 'ACCEPTED',
        betId: offer.offerId,
        matched: true,
        ...ex96Quantities(offer),
        matchedOdds,
        message: offer.sizeRemaining > 0
          ? 'Oferta localizada após resultado incerto; o restante não casado não foi cancelado automaticamente. Confira em Minhas apostas.'
          : undefined
      }
    }
    return {
      success: true,
      status: 'UNMATCHED',
      betId: offer.offerId,
      matched: false,
      message: `Oferta localizada após resultado incerto @ ${request.odds}; não foi cancelada automaticamente. Confira em Minhas apostas.`
    }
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
            ...ex96Quantities(last),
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
        ...ex96Quantities(current),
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
          ...ex96Quantities(current),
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
      // The matched part is a position: as in the other partial fills, it is recorded and settled.
      if (current.sizeMatched > 0) {
        return {
          success: true,
          betId: offerId,
          status: 'ACCEPTED',
          matched: true,
          ...ex96Quantities(current),
          matchedOdds: current.averagePrice > 0 ? current.averagePrice : undefined,
          message: 'Parcialmente casada; o resto não foi cancelado e pode estar aberto. Cancele no site.'
        }
      }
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
        ...ex96Quantities(after),
        matchedOdds: after.averagePrice > 0 ? after.averagePrice : undefined,
        message: 'Parcialmente correspondida; o restante foi cancelado'
      }
    }

    const error = `Não casou em ${waitMs / 1000} s @ ${request.odds} — ordem ${offerId} cancelada`
    logger.warning(`96EX: ${error}`, 'Ex96Provider')
    return { success: false, status: 'CANCELLED', betId: offerId, error }
  }

  private async cancelOffer(bet: Ex96CurrentBet): Promise<{ ok: boolean; error?: string }> {
    const blocked = realGate.blockMutation('96EX cancelBets', 'cancel')
    if (blocked) return { ok: false, error: blocked.message }
    return orderAudit.cancel('96EX cancelBets', () => this.sendCancel(bet))
  }

  private async sendCancel(bet: Ex96CurrentBet): Promise<{ ok: boolean; error?: string }> {
    const body = buildCancelBetsBody(bet)
    const result = await ex96Session.requestJson('/customer/api/cancelBets', { method: 'POST', body, mutation: 'cancel' })
    killSwitch.tripOnAuthFailure('96EX', result.status)
    if (!result.ok) {
      return {
        ok: false,
        error:
          typeof result.data === 'string'
            ? result.data.slice(0, 160)
            : result.error ?? `HTTP ${result.status ?? '?'}`
      }
    }
    schemaGuard.observe('ex96', 'cancel', result.data)
    return parseCancelBetsResponse(result.data, bet.marketId)
  }

  async cancelBet(betId: string): Promise<boolean> {
    if (!betId) return false
    const offer = await this.findOffer(betId)
    if (!offer) return false
    return (await this.cancelOffer(offer)).ok
  }

  async getOpenBets(): Promise<BetRecord[]> {
    return unsupported('ex96', 'openOrders', this.capabilities())
  }

  async getBetHistory(): Promise<BetRecord[]> {
    return unsupported('ex96', 'orderHistory', this.capabilities())
  }

  /** 96EX carries no reference of ours: open offers first, then the settled ones of the last 7 days. */
  async readOrderEvidence(bet: Readonly<BetRecord>, externalBetId?: string): Promise<OrderEvidence | null | undefined> {
    if (!externalBetId || !ex96Session.isConnected()) return undefined
    const listed = await ex96Session.requestJson(EX96_ORDER_LIST_PATH)
    if (listed.ok) schemaGuard.observe('ex96', 'openOffers', listed.data)
    const list = listed.ok ? readEx96OfferList(listed.data) : null
    if (!list) return undefined
    // The raw row: the parser completes a missing side or price with a default.
    const rows = list.rows.filter((row) => String(row.offerId ?? '') === externalBetId)
    const open = rows.length > 0 ? parseCurrentBets(rows)[0] : undefined
    const offer = open ?? mergeSettledFragments((await this.settledOffers())?.offers.filter((item) => item.offerId === externalBetId) ?? [])
    if (!offer) return undefined
    const side = open ? rows.map((row) => String(row.side ?? '').trim().toUpperCase()).find((value) => value === 'BACK' || value === 'LAY') : offer.side
    const state = mapOfferState({ offerState: offer.offerState, sizeMatched: offer.sizeMatched, sizeRemaining: open?.sizeRemaining ?? 0 })
    if (state === 'UNKNOWN' || state === 'PENDING') return undefined
    const given = open ? rows.every((row) => hasAmount(row.sizeMatched))
      : !('sizeMatchedMissing' in offer && offer.sizeMatchedMissing)
    const matchedStake = given ? offer.sizeMatched : undefined
    if (state !== 'SETTLED' && closedWithoutMatchedAmount(state, matchedStake)) return undefined
    return {
      externalBetId,
      bookmaker: 'ex96',
      // The result of a settled offer is booked by the settlement service.
      status: state === 'SETTLED' ? 'ACCEPTED' : state,
      marketId: offer.marketId,
      selectionId: offer.selectionId,
      side: side as BetRecord['side'] | undefined,
      requestedStake: offer.sizePlaced,
      requestedOdds: offer.price,
      matchedStake,
      remainingStake: open ? ex96Quantities(open).remainingStake : 0,
      matchedOdds: offer.averagePrice || undefined,
      ...(offer.placedDate ? { createdAt: offer.placedDate } : {})
    }
  }

  async readOfferState(offerId: string): Promise<Ex96CurrentBet | null> {
    return this.findOffer(offerId)
  }

  async readSettledProfit(externalBetId: string): Promise<number | null> {
    return (await this.readSettledOffer(externalBetId))?.profit ?? null
  }

  /** The result of a settled offer, or that it was closed with nothing matched. */
  async readSettledOffer(externalBetId: string): Promise<{ profit?: number; closedUnmatched?: 'CANCELLED' | 'LAPSED'; matchedStake?: number; matchedOdds?: number } | null> {
    const listed = await this.settledOffers()
    const match = mergeSettledFragments(listed?.offers.filter((item) => item.offerId === externalBetId) ?? [])
    if (!listed || !match) return null
    const state = match.offerState.toUpperCase()
    if ((state === 'CANCELLED' || state === 'LAPSED') && match.sizeMatched === 0 && !match.sizeMatchedMissing) {
      // Another part of the same offer could be on the next page, or still in the list of the open and matched ones.
      return listed.complete && (await this.isNotOpen(externalBetId)) ? { closedUnmatched: state } : null
    }
    if (!Number.isFinite(match.profit)) return null
    if (state !== 'VOIDED') {
      // A result that is missing is not zero, and one for nothing matched is not the result of a position.
      if (match.profitMissing || (match.sizeMatched <= 0 && !match.sizeMatchedMissing)) return null
      // Closed for the rest: a zero may only mean that the matched part is not settled yet.
      if (match.profit === 0 && /CANCEL|LAPSE/.test(state)) return null
    }
    return {
      profit: Math.round(match.profit * 100) / 100,
      matchedStake: match.sizeMatchedMissing ? undefined : match.sizeMatched,
      matchedOdds: match.averagePrice || undefined
    }
  }

  /** Only a list that was read whole says so: a failed read is not an empty list. */
  private async isNotOpen(offerId: string): Promise<boolean> {
    const result = await ex96Session.requestJson(EX96_ORDER_LIST_PATH)
    if (result.ok) schemaGuard.observe('ex96', 'openOffers', result.data)
    const list = result.ok ? readEx96OfferList(result.data) : null
    return Boolean(list?.complete && !list.rows.some((row) => String(row.offerId ?? '') === offerId))
  }

  private async settledOffers(): Promise<{ offers: Ex96SettledBet[]; complete: boolean } | null> {
    const sinceMs = Date.now() - 7 * 24 * 60 * 60 * 1000
    const endDate = Date.now() + 24 * 60 * 60 * 1000
    const query =
      `startDate=${Math.floor(sinceMs)}&endDate=${endDate}&page=0&size=50` +
      '&betsType=won&betsType=lost&betsType=cancelled&betsType=lapsed&betsType=voided&sort=sort_date%2Cdesc'
    const result = await ex96Session.requestJson(`/customer/api/myBets?${query}`)
    if (!result.ok) return null
    schemaGuard.observe('ex96', 'settledOffers', result.data)
    return { offers: parseSettledMyBets(result.data), complete: readEx96OfferList(result.data)?.complete ?? false }
  }
}

export const ex96Provider = new Ex96Provider()
