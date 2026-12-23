import { AccountMemory } from '../execution/accountMemory'
import type { OrderEvidence, OrderEvidenceSource } from '@execution/orderEvidence'
import { orderAudit } from '../execution/orderAudit'
import { isInvalidStake, notSentRejection, refuseAboveMaxLiability } from '@execution/notSent'
import { createHash, randomUUID } from 'crypto'
import { publishedOrderDelay } from '../execution/bookLevels'
import type {
  BetRecord,
  BetSide,
  BetStatus,
  BettingProvider,
  Market,
  MarketLiquidityLevel,
  PlaceBetRequest,
  PlaceBetResult
} from '@bolt-types/index'
import type { MarketResolveContext } from '@betfair/betfairTeamNames'
import { logger } from '@logging/index'
import { futoddsClient } from '@futodds/index'
import { deriveLinksEndpoint, loadConfig } from '@config/index'
import { authManager } from '@auth/index'
import { formatOddRangeExpected, isOddInRange } from '@strategies/conditionEvaluator'
import { clampOrderDurationSeconds, normalizeExchangeMode } from '@strategies/orderExecutionOptions'
import { betdexApi } from './BetdexApi'
import { betdexCredentialStore } from './BetdexCredentialStore'
import {
  bestTakeablePrice,
  findBetdexSelection,
  isBetdexMarketTradable,
  resolveBetdexTarget,
  snapBetdexPrice,
  takeableLevels,
  takeablePriceForStake
} from './betdexMarkets'
import {
  betdexAveragePrice,
  betdexRecoveryStatus,
  betdexMatchedStake,
  betdexQuantities,
  betdexSettledProfit,
  classifyBetdexOrder,
  describeBetdexCancellation,
  isBetdexOrderOpen,
  tradesOfOrder
} from './betdexOrderStatus'
import { BETDEX_CURRENCY, type BdxMarket, type BdxMarketPrices, type BdxOrder, type BdxOutcome, type BdxTrade } from './types'
import type { OrderReferenceLookup, ProviderOrderMatch } from '../execution/OrderReconciliationService'
import { ProviderError, declareCapabilities, unsupported } from '../execution/providerContract'
import type { ProviderCapabilities } from '@bolt-types/index'

const MARKETS_CACHE_MS = 30000
/** Lowest odds of the official price ladder (FAQ). */
const BETDEX_MIN_PRICE = 1.01
/** The simulator waits 3 s for a snapshot: more attempts would go on after its refusal. */
const SNAPSHOT_RETRIES = 1
/** Ao vivo a BetDEX aplica 5 s de atraso antes de processar a ordem no futebol. */
const PENDING_WAIT_MS = 9000

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** `betdex|<eventId>|<marketId>|<outcomeId>` */
export function buildBetdexMarketId(eventId: string, marketId: string, outcomeId: string): string {
  return `betdex|${eventId}|${marketId}|${outcomeId}`
}

export function parseBetdexMarketId(
  value: string
): { eventId: string; marketId: string; outcomeId: string } | undefined {
  const [prefix, eventId, marketId, outcomeId] = value.split('|')
  if (prefix !== 'betdex' || !eventId || !marketId || !outcomeId) return undefined
  return { eventId, marketId, outcomeId }
}

export interface BetdexOrderSnapshot {
  order: BdxOrder
  trades: BdxTrade[]
  status: BetStatus
  open: boolean
  matchedStake?: number
  remainingStake?: number
  matchedOdds?: number
  profit?: number
  reason: string
}

const CAPABILITIES = declareCapabilities({
  openOrders: { status: 'UNSUPPORTED', note: 'lista de ordens abertas não implementada' },
  orderHistory: { status: 'UNSUPPORTED', note: 'histórico não implementado' }
})

export class BetdexProvider implements BettingProvider, OrderReferenceLookup, OrderEvidenceSource {
  readonly bookmaker = 'betdex' as const
  readonly gatesEveryCreate = true as const
  readonly evidenceBy = 'REFERENCE' as const
  readonly referenceLookupMode = 'REAL' as const

  get accountKey(): string {
    return betdexApi.walletId
  }

  /** A fingerprint: the wallet id is shown masked and must not be copied into the settings. */
  get commissionAccount(): string {
    const wallet = this.accountKey
    return wallet ? `wallet-sha256:${createHash('sha256').update(wallet).digest('hex').slice(0, 16)}` : ''
  }

  createClientReference(request: PlaceBetRequest): string {
    const identity = parseBetdexMarketId(request.marketId)
    if (!identity || identity.outcomeId !== request.selectionId || !request.eventId?.trim()) {
      throw new Error('BetDEX client reference requires complete local and provider event/market/outcome identity')
    }
    // Persist both the local event identity and provider event/market/outcome identity.
    return ['openbot-bdx-v1', request.eventId, identity.eventId, identity.marketId, identity.outcomeId, randomUUID()]
      .map((part, index) => index === 0 ? part : encodeURIComponent(part))
      .join('|')
  }

  async findOrdersByClientReference(reference: string): Promise<ProviderOrderMatch[] | null | undefined> {
    if (!this.connected || !reference.trim() || !this.accountKey) return undefined
    const [prefix, rawLocalEventId, rawProviderEventId, rawMarketId, rawOutcomeId, nonce, extra] = reference.split('|')
    if (prefix !== 'openbot-bdx-v1' || !rawLocalEventId || !rawProviderEventId || !rawMarketId || !rawOutcomeId || !nonce || extra !== undefined) return undefined
    let localEventId: string
    let providerEventId: string
    let marketId: string
    let outcomeId: string
    try {
      localEventId = decodeURIComponent(rawLocalEventId)
      providerEventId = decodeURIComponent(rawProviderEventId)
      marketId = decodeURIComponent(rawMarketId)
      outcomeId = decodeURIComponent(rawOutcomeId)
    } catch {
      return undefined
    }
    if (!localEventId || !providerEventId || !marketId || !outcomeId) return undefined

    const doc = await betdexApi.findOrderByReference(reference)
    if (doc === undefined) return undefined
    if (doc === null || doc.orders.length === 0) return null
    const matches: ProviderOrderMatch[] = []
    for (const order of doc.orders) {
      // Validate every identity component against the persisted, opaque reference and
      // the provider order and its expanded market-to-event relation.
      const providerMarketId = order.market?._ids?.length === 1 ? order.market._ids[0] : undefined
      const market = providerMarketId ? doc.markets.find((item) => item.id === providerMarketId) : undefined
      const expandedEventIds = market?.event?._ids ?? []
      if (!providerMarketId || providerMarketId !== marketId || order.outcomeId !== outcomeId ||
          expandedEventIds.length !== 1 || expandedEventIds[0] !== providerEventId ||
          !order.walletId || !Number.isFinite(order.stake) || !Number.isFinite(order.price) ||
          !['For', 'Against'].includes(String(order.side))) return undefined
      if (order.reference !== reference || order.walletId !== this.accountKey) return undefined

      // Single source of truth shared with settlement: a Cancelled order with matched
      // stake must stay ACCEPTED so its real exposure is never dropped.
      const trades = tradesOfOrder(order.id, doc.trades)
      const status: ProviderOrderMatch['status'] | undefined = betdexRecoveryStatus(order, trades)
      if (!status) return undefined
      matches.push({
        clientReference: order.reference,
        externalBetId: order.id,
        bookmaker: this.bookmaker,
        accountKey: order.walletId,
        status,
        eventId: localEventId,
        marketId: buildBetdexMarketId(providerEventId, marketId, outcomeId),
        selectionId: outcomeId,
        side: order.side === 'Against' ? 'LAY' : 'BACK',
        requestedStake: order.stake,
        ...betdexQuantities(order, trades),
        matchedOdds: betdexAveragePrice(order, trades)
      })
    }
    return matches
  }
  private connected = false
  private readonly balanceCacheMs = 30000
  private readonly memories = new AccountMemory(() => ({
    balance: 0,
    balanceFetchedAt: 0,
    marketsCache: new Map<
      string,
      { at: number; markets: BdxMarket[]; outcomes: Map<string, BdxOutcome> }
    >()
  }))

  private get memory() {
    return this.memories.of(this.accountKey)
  }

  private expiryTimers = new Map<string, ReturnType<typeof setTimeout>>()

  capabilities(): ProviderCapabilities {
    return CAPABILITIES
  }

  isConnected(): boolean {
    return this.connected
  }

  getCachedBalance(): number {
    return this.memory.balance
  }

  async connect(): Promise<void> {
    if (!betdexCredentialStore.hasStoredCredentials()) {
      this.connected = false
      throw new ProviderError('NOT_CONFIGURED', 'Informe o Wallet ID e a API Key da BetDEX em Configurações.')
    }
    betdexApi.resetSession()
    const check = await betdexApi.checkSession()
    if (!check.ok) {
      this.connected = false
      throw new ProviderError('LOGIN_FAILED', `Credenciais BetDEX recusadas: ${check.error}`)
    }
    this.connected = true
    this.memories.forget()
    const balance = await this.getBalance()
    logger.info(`BetDEX conectada — saldo ${BETDEX_CURRENCY} ${balance.toFixed(2)}`, 'BetdexProvider')
  }

  async disconnect(): Promise<void> {
    const memory = this.memory
    this.connected = false
    memory.marketsCache.clear()
    for (const timer of this.expiryTimers.values()) clearTimeout(timer)
    this.expiryTimers.clear()
  }

  /** Saldo disponível para apostar (USDC). */
  async getBalance(): Promise<number> {
    const memory = this.memory
    const now = Date.now()
    if (memory.balanceFetchedAt > 0 && now - memory.balanceFetchedAt < this.balanceCacheMs) return memory.balance
    try {
      const balances = await betdexApi.balances()
      const usdc = balances.filter((item) => /USDC/i.test(item.currencyId))
      const list = usdc.length > 0 ? usdc : balances
      memory.balance =
        Math.round(list.reduce((sum, item) => sum + Number(item.balanceAvailable ?? item.balance ?? 0), 0) * 100) /
        100
      memory.balanceFetchedAt = now
    } catch (err) {
      logger.warning(
        `BetDEX: falha ao ler saldo — ${err instanceof Error ? err.message : String(err)}`,
        'BetdexProvider'
      )
    }
    return memory.balance
  }

  invalidateBalanceCache(): void {
    this.memory.balanceFetchedAt = 0
  }

  clearMarketCache(): void {
    this.memory.marketsCache.clear()
  }

  async getMarkets(eventId: string): Promise<Market[]> {
    const betdexEventId = await this.resolveBetdexEventId(eventId)
    if (!betdexEventId) return []
    const { markets } = await this.loadMarkets(betdexEventId)
    return markets.map((market) => ({
      id: market.id,
      eventId,
      name: market.name ?? market.id,
      type: market.marketType?._ids?.[0] ?? 'BETDEX',
      status: isBetdexMarketTradable(market) ? 'OPEN' : 'SUSPENDED',
      selections: []
    }))
  }

  /**
   * RC-D02: prices and sizes that can be taken now, of the outcome in the id. Market and prices are read at
   * every call. Whatever is not certain is an error or a market that is not open, never an invented price.
   */
  async getMarketData(marketId: string): Promise<Market> {
    if (!this.connected) throw new ProviderError('NOT_CONNECTED', 'BetDEX desconectada')
    const ref = parseBetdexMarketId(marketId)
    if (!ref || buildBetdexMarketId(ref.eventId, ref.marketId, ref.outcomeId) !== marketId) {
      throw new ProviderError('NOT_FOUND', `Mercado BetDEX ${marketId} inválido`)
    }
    const eventId = this.localEventId(ref.eventId)
    if (!eventId) throw new ProviderError('NOT_FOUND', `BetDEX: jogo do evento ${ref.eventId} não identificado`)

    const readAt = new Date().toISOString()
    let market: BdxMarket | undefined
    let prices: BdxMarketPrices[]
    try {
      ;[market, prices] = await Promise.all([betdexApi.market(ref.marketId, SNAPSHOT_RETRIES), betdexApi.prices([ref.marketId], SNAPSHOT_RETRIES)])
    } catch (err) {
      throw new ProviderError('DATA_UNAVAILABLE', `BetDEX: leitura do mercado ${marketId} falhou — ${err instanceof Error ? err.message : String(err)}`)
    }
    const events = market?.event?._ids ?? []
    if (!market || events.length !== 1 || events[0] !== ref.eventId || !market.marketOutcomes?._ids?.includes(ref.outcomeId)) {
      throw new ProviderError('NOT_FOUND', `BetDEX: mercado ${marketId} não listado no evento`)
    }
    // Sizes are in the currency of the market; the stakes of this house are in USDC.
    if (!/USDC/i.test(market.currencyId ?? '')) {
      throw new ProviderError('DATA_UNAVAILABLE', `BetDEX: mercado ${marketId} em moeda não reconhecida (${market.currencyId ?? 'sem moeda'})`)
    }

    // One block for the market, and only numbers: two blocks would count the same sizes twice.
    const blocks = prices.filter((item) => item?.marketId === ref.marketId)
    if (blocks.length > 1 || blocks.some((item) => !Array.isArray(item.prices))) {
      throw new ProviderError('DATA_UNAVAILABLE', `BetDEX: preços do mercado ${marketId} ilegíveis`)
    }
    const own = blocks.map((item) => ({
      ...item,
      prices: item.prices.filter((level) => typeof level?.price === 'number' && typeof level.amount === 'number')
    }))
    const offers = (side: BetSide): MarketLiquidityLevel[] =>
      takeableLevels(own, ref.outcomeId, side)
        .filter((level) => level.price >= BETDEX_MIN_PRICE)
        .map((level) => ({ odds: level.price, available: level.amount }))
    // Stricter than isBetdexMarketTradable: a state that is missing from the answer is not "open".
    const open = market.status === 'Open' && market.suspended === false && market.published === true
    const inPlay = market.inPlayStatus === 'InPlay'
    return {
      id: marketId,
      eventId,
      capturedAt: readAt,
      inPlay,
      ...(inPlay ? publishedOrderDelay(market.inPlayDelay, 1000) : {}),
      name: market.name ?? market.id,
      type: market.marketType?._ids?.[0] ?? 'BETDEX',
      status: open ? 'OPEN' : 'SUSPENDED',
      selections: [{ id: ref.outcomeId, name: ref.outcomeId, backOffers: offers('BACK'), layOffers: offers('LAY') }]
    }
  }

  /** Id of the game linked to a BetDEX event; undefined when there is none, or more than one. */
  private localEventId(betdexEventId: string): string | undefined {
    const ids = futoddsClient.getKnownGames()
      .filter((game) => (game.betdexEventId ?? futoddsClient.getBetdexLink(game.fixtureId)?.eventId) === betdexEventId)
      .map((game) => String(game.id))
    return ids.length === 1 ? ids[0] : undefined
  }

  async resolveMarketSelection(
    eventId: string,
    marketKey: string,
    selectionTemplate: string,
    side: BetSide,
    context?: MarketResolveContext
  ): Promise<{ market: Market; selectionId: string; selectionName: string; odds: number } | null> {
    const target = resolveBetdexTarget(marketKey, selectionTemplate, context)
    if (!target) {
      logger.warning(`Mercado ${marketKey} / ${selectionTemplate} não tem tradução na BetDEX`, 'BetdexProvider')
      return null
    }

    const betdexEventId = await this.resolveBetdexEventId(eventId)
    if (!betdexEventId) return null

    const { markets, outcomes } = await this.loadMarkets(betdexEventId)
    const found = findBetdexSelection(target, markets, outcomes)
    if (!found) {
      logger.warning(
        `BetDEX ${betdexEventId}: mercado ${target.marketKey} / ${target.selectionName} não listado`,
        'BetdexProvider'
      )
      return null
    }
    if (!isBetdexMarketTradable(found.market)) {
      logger.warning(
        `BetDEX ${betdexEventId}: ${found.market.name ?? found.market.id} suspenso/fechado`,
        'BetdexProvider'
      )
      return null
    }

    const levels = takeableLevels(await betdexApi.prices([found.market.id]), found.outcome.id, side)
    const odds = bestTakeablePrice(levels)
    if (!odds) {
      logger.warning(
        `Sem liquidez BetDEX para ${found.market.name ?? found.market.id} · ${found.outcome.title} (${side === 'LAY' ? 'contra' : 'a favor'})`,
        'BetdexProvider'
      )
      return null
    }

    const marketId = buildBetdexMarketId(betdexEventId, found.market.id, found.outcome.id)
    logger.info(
      `BetDEX ${betdexEventId}: ${found.market.name ?? found.market.id} · ${found.outcome.title} @ ${odds}`,
      'BetdexProvider'
    )
    return {
      market: {
        id: marketId,
        eventId,
        name: found.market.name ?? target.marketKey,
        type: target.marketKey,
        status: 'OPEN',
        selections: [
          {
            id: found.outcome.id,
            name: target.selectionName,
            backOdds: side === 'BACK' ? odds : undefined,
            layOdds: side === 'LAY' ? odds : undefined
          }
        ]
      },
      selectionId: found.outcome.id,
      selectionName: target.selectionName,
      odds
    }
  }

  async placeBet(request: PlaceBetRequest): Promise<PlaceBetResult> {
    if (!this.connected) {
      return notSentRejection('SESSION_UNAVAILABLE', 'BetDEX desconectada')
    }
    if (isInvalidStake(request.stake)) {
      return notSentRejection('INVALID_STAKE', 'Stake inválida para a BetDEX')
    }
    const parsed = parseBetdexMarketId(request.marketId)
    if (!parsed) {
      return notSentRejection('SELECTION_INCOMPLETE', 'Seleção BetDEX incompleta')
    }

    const exchangeMode = normalizeExchangeMode(request.exchangeMode)
    const takeOnly = exchangeMode === 'take_only'
    const stake = Math.floor(request.stake * 100) / 100
    if (!(stake > 0)) {
      return notSentRejection('STAKE_ROUNDS_TO_ZERO', 'Stake zerada após arredondamento para a BetDEX')
    }

    let orderPrice = request.odds
    if (takeOnly) {
      const levels = takeableLevels(await betdexApi.prices([parsed.marketId]), parsed.outcomeId, request.side)
      const quoted = takeablePriceForStake(levels, stake) ?? bestTakeablePrice(levels)
      if (!quoted) {
        return notSentRejection('NO_PRICE_AVAILABLE', 'Sem liquidez na BetDEX agora')
      }
      orderPrice = quoted
    }
    orderPrice = snapBetdexPrice(orderPrice, request.side)

    if (!isOddInRange(orderPrice, request.minOdds, request.maxOdds)) {
      return notSentRejection(
        'ODDS_OUT_OF_RANGE',
        `Odd ${orderPrice.toFixed(2)} fora da faixa ${formatOddRangeExpected(request.minOdds, request.maxOdds)}`
      )
    }

    const tooRisky = await refuseAboveMaxLiability(request, orderPrice, stake)
    if (tooRisky) return tooRisky

    logger.info(
      takeOnly
        ? `BetDEX só tomar — ${orderPrice.toFixed(2)} (sinal tinha ${request.odds.toFixed(2)})`
        : `BetDEX tomar e deixar — limite ${orderPrice.toFixed(2)} por ${clampOrderDurationSeconds(request.orderDurationSeconds)}s`,
      'BetdexProvider'
    )

    const reference = request.clientReference ?? randomUUID()
    let created = await betdexApi.createOrder({
      walletId: betdexApi.walletId,
      marketId: parsed.marketId,
      side: request.side === 'LAY' ? 'Against' : 'For',
      outcomeId: parsed.outcomeId,
      price: orderPrice,
      stake,
      keepWhenInPlay: request.persistenceType === 'PERSIST',
      matchBehavior: takeOnly ? 'CancelUnmatched' : 'RetainUnmatched',
      reference
    })
    if (!created.ok && created.blockedReason) return notSentRejection(created.blockedReason, created.error)
    if (!created.ok && (created.status === 0 || created.status >= 500)) {
      // Sem resposta a ordem pode ter entrado: procura pelo reference antes de concluir.
      await delay(2000)
      const found = await betdexApi.findOrderByReference(reference)
      if (found && found.orders.length === 1) {
        logger.info(`BetDEX: ordem ${found.orders[0].id} encontrada pelo reference após falha de resposta`, 'BetdexProvider')
        created = { ok: true, data: found }
      } else if (found && found.orders.length > 1) {
        return {
          success: false,
          status: 'UNKNOWN',
          error: 'A BetDEX retornou múltiplas ordens para a mesma referência; recuperação bloqueada para evitar associação incorreta.'
        }
      } else {
        // An empty lookup right after a lost response is not proof that the order does not
        // exist (it may not be visible yet or be outside the returned page): keep it UNKNOWN
        // so the stable client reference is reconciled later and the entry is never repeated.
        return {
          success: false,
          status: 'UNKNOWN',
          error: `Resposta da BetDEX não chegou (${created.error}). Confira em Minhas apostas; o bot não repete esta entrada.`
        }
      }
    }
    if (!created.ok) {
      return { success: false, status: 'REJECTED', error: `BetDEX ${created.status}: ${created.error}` }
    }
    const placed = created.data.orders[0]
    if (!placed) {
      return { success: false, status: 'REJECTED', error: 'BetDEX não devolveu a ordem' }
    }
    this.invalidateBalanceCache()

    let snapshot = this.snapshotFrom(placed, tradesOfOrder(placed.id, created.data.trades), request.side)
    const started = Date.now()
    while (snapshot.status === 'PENDING' && Date.now() - started < PENDING_WAIT_MS) {
      await delay(500)
      snapshot = (await this.readOrder(placed.id, request.side)) ?? snapshot
    }

    if (snapshot.open && !takeOnly) {
      this.scheduleExpiry(placed.id, clampOrderDurationSeconds(request.orderDurationSeconds))
    }

    return this.toPlaceBetResult(placed.id, snapshot, orderPrice)
  }

  private toPlaceBetResult(orderId: string, snapshot: BetdexOrderSnapshot, orderPrice: number): PlaceBetResult {
    switch (snapshot.status) {
      case 'ACCEPTED':
      case 'SETTLED':
        return {
          success: true,
          status: snapshot.status,
          betId: orderId,
          matchedOdds: snapshot.matchedOdds ?? orderPrice,
          matchedStake: snapshot.matchedStake,
          remainingStake: snapshot.remainingStake,
          matched: true
        }
      case 'UNMATCHED':
      case 'PENDING':
        return { success: true, status: 'UNMATCHED', betId: orderId, matched: false }
      case 'LAPSED':
        return { success: true, status: 'LAPSED', betId: orderId, message: snapshot.reason, matched: false, matchedStake: 0 }
      case 'VOIDED':
        return { success: true, status: 'VOIDED', betId: orderId, message: 'mercado anulado', matched: false }
      default:
        return { success: false, status: 'REJECTED', betId: orderId, error: snapshot.reason || 'Ordem falhou' }
    }
  }

  /** Emula a duração da ordem: a BetDEX não tem validade, então o bot cancela o restante. */
  private scheduleExpiry(orderId: string, seconds: number): void {
    const previous = this.expiryTimers.get(orderId)
    if (previous) clearTimeout(previous)
    const account = this.accountKey
    const timer = setTimeout(() => {
      this.expiryTimers.delete(orderId)
      if (this.accountKey !== account) {
        logger.warning(`BetDEX ordem ${orderId}: a conta mudou, restante não cancelado — confira no site`, 'BetdexProvider')
        return
      }
      void this.cancelIfOpen(orderId, 'tempo da ordem esgotado')
    }, seconds * 1000)
    this.expiryTimers.set(orderId, timer)
  }

  async cancelIfOpen(orderId: string, why: string): Promise<boolean> {
    const doc = await betdexApi.getOrder(orderId)
    const order = doc?.orders.find((item) => item.id === orderId) ?? doc?.orders[0]
    if (!order || !isBetdexOrderOpen(order)) return false
    const result = await orderAudit.cancel('BetDEX cancelOrder', () => betdexApi.cancelOrder(orderId))
    if (result.ok) {
      logger.info(`BetDEX ordem ${orderId}: restante não casado cancelado (${why})`, 'BetdexProvider')
      this.invalidateBalanceCache()
    } else {
      logger.warning(`BetDEX ordem ${orderId}: falha ao cancelar — ${result.error}`, 'BetdexProvider')
    }
    return result.ok
  }

  async cancelBet(betId: string): Promise<boolean> {
    const result = await betdexApi.cancelOrder(betId)
    return result.ok
  }

  async getOpenBets(): Promise<BetRecord[]> {
    return unsupported('betdex', 'openOrders', this.capabilities())
  }

  async getBetHistory(): Promise<BetRecord[]> {
    return unsupported('betdex', 'orderHistory', this.capabilities())
  }

  async readOrderEvidence(bet: Readonly<BetRecord>, externalBetId?: string): Promise<OrderEvidence | null | undefined> {
    if (!this.connected || !this.accountKey) return undefined
    if (!externalBetId) {
      if (!bet.clientReference) return undefined
      const matches = await this.findOrdersByClientReference(bet.clientReference)
      if (!matches) return matches
      return matches.length === 1 ? matches[0] : undefined
    }
    const doc = await betdexApi.getOrder(externalBetId)
    const order = doc?.orders.find((item) => item.id === externalBetId)
    if (!doc || !order) return undefined
    const trades = tradesOfOrder(order.id, doc.trades)
    const status = betdexRecoveryStatus(order, trades)
    if (!status || !order.walletId || !['For', 'Against'].includes(String(order.side))) return undefined
    const ours = parseBetdexMarketId(bet.marketId)
    const marketId = order.market?._ids?.length === 1 ? order.market._ids[0] : undefined
    const created = Date.parse(order.createdAt ?? '')
    return {
      clientReference: order.reference || undefined,
      externalBetId: order.id,
      bookmaker: this.bookmaker,
      accountKey: order.walletId,
      status,
      marketId: ours && marketId === ours.marketId && order.outcomeId === ours.outcomeId ? bet.marketId : marketId ?? '',
      selectionId: order.outcomeId ?? '',
      side: order.side === 'Against' ? 'LAY' : 'BACK',
      requestedStake: order.stake,
      requestedOdds: order.price,
      ...betdexQuantities(order, trades),
      matchedOdds: betdexAveragePrice(order, trades),
      ...(Number.isFinite(created) ? { createdAt: created } : {})
    }
  }

  async readOrder(orderId: string, side: BetSide): Promise<BetdexOrderSnapshot | null> {
    const doc = await betdexApi.getOrder(orderId)
    const order = doc?.orders.find((item) => item.id === orderId) ?? doc?.orders[0]
    if (!order || !doc) return null
    let trades = tradesOfOrder(order.id, doc.trades)
    if (trades.length === 0 && betdexMatchedStake(order, []) > 0) {
      trades = await betdexApi.orderTrades(order.id)
    }
    return this.snapshotFrom(order, trades, side)
  }

  private snapshotFrom(order: BdxOrder, trades: BdxTrade[], side: BetSide): BetdexOrderSnapshot {
    const status = classifyBetdexOrder(order, trades)
    return {
      order,
      trades,
      status,
      open: isBetdexOrderOpen(order),
      ...betdexQuantities(order, trades),
      matchedOdds: betdexAveragePrice(order, trades),
      profit: betdexSettledProfit(order, trades, side),
      reason:
        order.status === 'Failed'
          ? `falha na BetDEX${order.cancellationReason ? ` (${order.cancellationReason})` : ''}`
          : describeBetdexCancellation(order.cancellationReason)
    }
  }

  private async resolveBetdexEventId(eventId: string): Promise<string | undefined> {
    const known = futoddsClient.getKnownGames().find((game) => String(game.id) === String(eventId))
    const fromCache = known?.betdexEventId ?? futoddsClient.getBetdexLink(known?.fixtureId)?.eventId
    if (fromCache) return fromCache

    const token = await authManager.getStoredToken()
    if (token) {
      await futoddsClient.enrichHouseLinks(deriveLinksEndpoint(loadConfig().futoddsApiEndpoint), token)
    }
    const refreshed = futoddsClient.getKnownGames().find((game) => String(game.id) === String(eventId))
    return futoddsClient.getBetdexLink(refreshed?.fixtureId)?.eventId
  }

  private async loadMarkets(
    betdexEventId: string
  ): Promise<{ markets: BdxMarket[]; outcomes: Map<string, BdxOutcome> }> {
    const memory = this.memory
    const cached = memory.marketsCache.get(betdexEventId)
    if (cached && Date.now() - cached.at < MARKETS_CACHE_MS) return cached
    const result = await betdexApi.markets([betdexEventId])
    const entry = {
      at: Date.now(),
      markets: result.markets,
      outcomes: new Map(result.outcomes.map((outcome) => [outcome.id, outcome]))
    }
    memory.marketsCache.set(betdexEventId, entry)
    return entry
  }
}

export const betdexProvider = new BetdexProvider()
