import { AccountMemory } from '../execution/accountMemory'
import type { OrderEvidence, OrderEvidenceSource } from '@execution/orderEvidence'
import { orderAudit } from '../execution/orderAudit'
import { isInvalidStake, notSentRejection, refuseAboveMaxLiability } from '@execution/notSent'
import type {
  BetRecord,
  BettingProvider,
  Market,
  PlaceBetRequest,
  PlaceBetResult
} from '@bolt-types/index'
import type { MarketResolveContext } from '@betfair/betfairTeamNames'
import { logger } from '@logging/index'
import { futoddsClient } from '@futodds/index'
import { deriveLinksEndpoint, loadConfig } from '@config/index'
import { authManager } from '@auth/index'
import { bestOfferPrice, bestOfferPriceForStake, magicApi } from './MagicApi'
import { magicApiKeyStore } from './MagicApiKeyStore'
import { resolveMagicBetType } from './MagicBetType'
import { classifyMagicOrder, magicOrderHasFill, matchedPriceFromOrder } from './magicOrderStatus'
import {
  extractFinalScore,
  extractTrustedSettledProfit,
  isMagicEventFinished,
  parseMagicMarketId
} from './magicSettlement'
import { appOdds, magicOfferLevels } from './magicOffers'
import type { MagicOffer, MagicOrder } from './types'
import {
  MAGIC_DOCUMENTED_ORDER_REFUSALS,
  magicRequestUuid,
  type MagicCreateOrderOutcome
} from './magicOrderReference'
import { pollReconcileLookup } from '@execution/uncertainOrderReconcile'
import type { OrderReferenceLookup, ProviderOrderMatch } from '@execution/OrderReconciliationService'
import { MAGIC_RECONCILIATION_ACCOUNT_KEY, magicExcludesFill, magicIdentityFromRecord, magicOrderQuantities, magicRecoveryMatch, magicSideFromBetType } from './magicOrderRecovery'
import { formatOddRangeExpected, isOddInRange } from '@strategies/conditionEvaluator'
import {
  clampOrderDurationSeconds,
  normalizeExchangeMode
} from '@strategies/orderExecutionOptions'
import { ProviderError, declareCapabilities, unsupported } from '../execution/providerContract'
import type { ProviderCapabilities } from '@bolt-types/index'

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** RC-H03: read-only GET /v2/orders/tracked/{uuid}/ after an uncertain POST (3 × 1.5 s). */
export const MAGIC_LOOKUP_ATTEMPTS = 3
export const MAGIC_LOOKUP_DELAY_MS = 1500

const CAPABILITIES = declareCapabilities({
  openOrders: { status: 'UNSUPPORTED', note: 'lista de ordens abertas não implementada' },
  orderHistory: { status: 'UNSUPPORTED', note: 'histórico não implementado' }
}, {
  executableSnapshot: 'preços com até cerca de 4 s de atraso (documentação oficial)',
  placeOrder: 'só apostas a favor em REAL: a aposta contra ainda não é enviada'
})

/** «A reply can be about 4 seconds behind the live prices» (official documentation, GET /v2/offers/). */
const MAGIC_OFFERS_LAG_MS = 4000

export class MagicMarketsProvider implements BettingProvider, OrderReferenceLookup, OrderEvidenceSource {
  readonly bookmaker = 'magicmarkets' as const
  readonly gatesEveryCreate = true as const
  readonly evidenceBy = 'REFERENCE' as const
  /** RC-R01: restart recovery is read-only and only for REAL rows (SIM rows stay local). */
  readonly referenceLookupMode = 'REAL' as const
  private connected = false
  private readonly balanceCacheMs = 30000
  private readonly memories = new AccountMemory(() => ({
    balance: 0,
    balanceFetchedAt: 0,
    offerCache: new Map<string, { at: number; offers: MagicOffer[] }>()
  }))

  private get memory() {
    return this.memories.of(this.accountKey)
  }

  private readonly sleep: (ms: number) => Promise<void>

  constructor(options: { sleep?: (ms: number) => Promise<void> } = {}) {
    this.sleep = options.sleep ?? delay
  }

  /** The persisted client reference is the request_uuid sent to Magic Markets (RC-H03). */
  createClientReference(): string {
    return crypto.randomUUID()
  }

  /** Account of the configured API key (the API has no account id); empty while disconnected. */
  get accountKey(): string {
    return this.connected ? MAGIC_RECONCILIATION_ACCOUNT_KEY : ''
  }

  /**
   * RC-R01 (FU-H03-A): read-only restart recovery of an UNKNOWN row through
   * GET /v2/orders/tracked/{request_uuid}/. One GET per call; nothing is placed, closed or resent.
   * - reference neither a UUID nor a 32-hex legacy id, missing row identity, disconnected → undefined, no request;
   * - 404 `not_found` → null: not proof that no order exists (purged after several days), the row
   *   stays UNKNOWN;
   * - any other failure (400, 401/403, 429, 5xx, network) or an order that cannot be attributed
   *   → undefined: the row stays UNKNOWN;
   * - 200 → one match built from the provider order (magicRecoveryMatch), checked by the service.
   */
  async findOrdersByClientReference(reference: string, bet?: Readonly<BetRecord>): Promise<ProviderOrderMatch[] | null | undefined> {
    if (!this.connected || !bet || bet.clientReference !== reference) return undefined
    const requestUuid = magicRequestUuid(reference)
    if (!requestUuid || !magicIdentityFromRecord(bet)) return undefined
    const tracked = await magicApi.getTrackedOrder(requestUuid)
    if (tracked.kind === 'not-found') return null
    if (tracked.kind !== 'found') return undefined
    const match = magicRecoveryMatch(tracked.order, bet, this.accountKey)
    if (!match) {
      logger.warning(`Magic Markets: ordem ${String(tracked.order.order_id)} (request_uuid ${requestUuid}) não atribuível com segurança; aposta continua incerta`, 'MagicMarketsProvider')
      return undefined
    }
    logger.info(`Magic Markets: ordem ${match.externalBetId} lida por request_uuid ${requestUuid} na reconciliação (${match.status}); identidade a validar antes de atualizar a aposta`, 'MagicMarketsProvider')
    return [match]
  }

  /** By our request_uuid while the order is tracked; by its number (GET /v2/orders/{id}/) after it was purged from there. */
  async readOrderEvidence(bet: Readonly<BetRecord>, externalBetId?: string): Promise<OrderEvidence | null | undefined> {
    if (!this.connected || !bet.clientReference) return undefined
    if (!externalBetId) {
      const matches = await this.findOrdersByClientReference(bet.clientReference, bet)
      return matches ? matches[0] : matches
    }
    if (!/^\d+$/.test(externalBetId)) return undefined
    const order = await magicApi.getOrder(externalBetId)
    if (order === null) return null
    const match = order && String(order.order_id) === externalBetId ? magicRecoveryMatch(order, bet, this.accountKey) : undefined
    // This answer does not carry our reference: the order is attributed by its own data only.
    return match && { ...match, clientReference: undefined, requestedOdds: order?.want_price }
  }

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
    if (!magicApiKeyStore.hasStoredKey()) {
      this.connected = false
      throw new ProviderError('NOT_CONFIGURED', 'Informe a chave da API Magic Markets em Configurações.')
    }
    const check = await magicApi.validateKey()
    if (!check.valid) {
      this.connected = false
      throw new ProviderError('LOGIN_FAILED', check.error ?? 'Chave da API Magic Markets inválida.')
    }
    this.connected = true
    this.memories.forget()
    const balance = await this.getBalance()
    logger.info(`Magic Markets conectada — saldo USDT ${balance.toFixed(2)}`, 'MagicMarketsProvider')
  }

  async disconnect(): Promise<void> {
    this.connected = false
    this.memory.offerCache.clear()
  }

  async getBalance(): Promise<number> {
    const memory = this.memory
    const now = Date.now()
    if (now - memory.balanceFetchedAt < this.balanceCacheMs && memory.balanceFetchedAt > 0) {
      return memory.balance
    }
    const result = await magicApi.getBalance()
    if (result.ok) {
      memory.balance = result.balance
      memory.balanceFetchedAt = now
    }
    return memory.balance
  }

  invalidateBalanceCache(): void {
    this.memory.balanceFetchedAt = 0
  }

  clearMarketCache(): void {
    this.memory.offerCache.clear()
  }

  async getMarkets(eventId: string): Promise<Market[]> {
    const magicEventId = await this.resolveMagicEventId(eventId)
    if (!magicEventId) return []
    const offers = await this.loadOffers('fb', magicEventId)
    if (!offers) return []
    return offers.map((offer) => {
      const side = magicSideFromBetType(offer.bet_type)
      const price = bestOfferPrice(offer)
      const odds = side ? appOdds(side, price) : undefined
      return {
        id: `${offer.sport ?? 'fb'}|${magicEventId}|${offer.bet_type ?? ''}`,
        eventId,
        name: offer.bet_type ?? 'Magic',
        type: offer.market_type ?? 'MAGIC',
        status: 'OPEN',
        selections: [
          {
            id: offer.bet_type ?? '',
            name: offer.bet_type ?? '',
            backOdds: side === 'BACK' ? odds : undefined,
            layOdds: side === 'LAY' ? odds : undefined
          }
        ]
      }
    })
  }

  /**
   * RC-D01: executable prices and sizes of one market, for the simulator. One read of GET /v2/offers/, never the
   * cached one. The provider leaves out a market without stake, so an offer that is there can be taken now.
   */
  async getMarketData(marketId: string): Promise<Market> {
    if (!this.connected) throw new ProviderError('NOT_CONNECTED', 'Magic Markets desconectada')
    const ref = magicIdentityFromRecord({ marketId })
    const side = magicSideFromBetType(ref?.betType)
    if (!ref || !side) throw new ProviderError('NOT_FOUND', `Mercado Magic Markets ${marketId} inválido`)
    const eventId = this.localEventId(ref.magicEventId)
    if (!eventId) throw new ProviderError('NOT_FOUND', `Magic Markets: jogo do evento ${ref.magicEventId} não identificado`)

    // Before the request: how long the answer travels is part of the age.
    const capturedAt = new Date(Date.now() - MAGIC_OFFERS_LAG_MS).toISOString()
    const offers = await magicApi.getOffers(ref.sport, ref.magicEventId, ref.betType)
    if (!offers) throw new ProviderError('DATA_UNAVAILABLE', `Magic Markets: leitura do mercado ${marketId} falhou`)
    const offer = offers.find((item) => item.sport === ref.sport && item.event_id === ref.magicEventId && item.bet_type === ref.betType)
    if (!offer) throw new ProviderError('NOT_FOUND', `Magic Markets: sem oferta agora para o mercado ${marketId}`)

    const levels = magicOfferLevels(offer)?.levels ?? []
    return {
      id: marketId,
      eventId,
      capturedAt,
      ...(typeof offer.in_running === 'boolean' ? { inPlay: offer.in_running } : {}),
      name: ref.betType,
      type: offer.market_type ?? 'MAGIC',
      status: 'OPEN',
      selections: [{ id: ref.betType, name: ref.betType, backOffers: side === 'BACK' ? levels : [], layOffers: side === 'LAY' ? levels : [] }]
    }
  }

  /** Id of the game linked to a Magic event; undefined when there is none, or more than one. */
  private localEventId(magicEventId: string): string | undefined {
    const ids = futoddsClient.getKnownGames()
      .filter((game) => (game.magicEventId ?? futoddsClient.getMagicLink(game.fixtureId)?.eventId) === magicEventId)
      .map((game) => String(game.id))
    return ids.length === 1 ? ids[0] : undefined
  }

  async resolveMarketSelection(
    eventId: string,
    marketKey: string,
    selectionTemplate: string,
    side: 'BACK' | 'LAY',
    context?: MarketResolveContext
  ): Promise<{ market: Market; selectionId: string; selectionName: string; odds: number } | null> {
    const mapped = resolveMagicBetType(marketKey, selectionTemplate, side, context)
    if (!mapped) {
      logger.warning(
        `Mercado ${marketKey} / ${selectionTemplate} não tem tradução na Magic Markets`,
        'MagicMarketsProvider'
      )
      return null
    }

    const magicEventId = await this.resolveMagicEventId(eventId)
    if (!magicEventId) {
      return null
    }

    const offers = await this.loadOffers(mapped.sport, magicEventId, mapped.betType)
    if (!offers) return null
    // Never the offer of the other side: its price is of the opposite bet.
    const odds = appOdds(side, bestOfferPrice(offers.find((item) => item.bet_type === mapped.betType)))
    if (!odds) {
      logger.warning(
        `Sem liquidez Magic Markets para ${mapped.betType} em ${magicEventId}`,
        'MagicMarketsProvider'
      )
      return null
    }

    const market: Market = {
      id: `${mapped.sport}|${magicEventId}|${mapped.betType}`,
      eventId,
      name: mapped.marketName,
      type: mapped.marketName,
      status: 'OPEN',
      selections: [{ id: mapped.betType, name: mapped.selectionName, backOdds: odds, layOdds: odds }]
    }

    logger.info(
      `Magic Markets ${mapped.sport} ${magicEventId}: ${mapped.betType} @ ${odds}`,
      'MagicMarketsProvider'
    )

    return {
      market,
      selectionId: mapped.betType,
      selectionName: mapped.selectionName,
      odds
    }
  }

  /**
   * RC-D01: price and stake of an `against` bet are not the ones of a LAY (magicOffers.ts), and the order, its limits
   * and its result are not converted yet (FU-D01-A).
   */
  unsupportedRealOrder({ side, marketId }: Pick<PlaceBetRequest, 'side' | 'marketId'>): string | undefined {
    if (side === 'BACK' && magicSideFromBetType(magicIdentityFromRecord({ marketId })?.betType) === 'BACK') return undefined
    return 'Magic Markets: a aposta contra ainda não é enviada em REAL; use a simulação'
  }

  async placeBet(request: PlaceBetRequest): Promise<PlaceBetResult> {
    if (!this.connected) {
      return notSentRejection('SESSION_UNAVAILABLE', 'Magic Markets desconectada')
    }
    if (isInvalidStake(request.stake)) {
      return notSentRejection('INVALID_STAKE', 'Stake inválida para a Magic Markets')
    }

    const parts = request.marketId.split('|')
    const sport = parts[0] || 'fb'
    const magicEventId = parts[1]
    const betType = parts.length >= 3 ? parts.slice(2).join('|') : request.selectionId
    if (!magicEventId || !betType) {
      return notSentRejection('SELECTION_INCOMPLETE', 'Seleção Magic Markets incompleta')
    }
    const unsupportedOrder = this.unsupportedRealOrder(request)
    if (unsupportedOrder) return notSentRejection('ORDER_NOT_SUPPORTED', unsupportedOrder)
    const requestUuid = magicRequestUuid(request.clientReference)
    if (!requestUuid) {
      return notSentRejection('CLIENT_REFERENCE_INVALID', 'Referência do cliente Magic Markets ausente ou inválida (request_uuid)')
    }

    const liveScore =
      request.currentScore && request.currentScore.length === 2
        ? { home: request.currentScore[0], away: request.currentScore[1] }
        : undefined

    const betslip = await magicApi.createBetslip({
      sport,
      eventId: magicEventId,
      betType,
      liveScore
    })
    if (!betslip.ok || !betslip.betslip?.betslip_id) {
      // A betslip is a quote request: no order exists until createOrder is called.
      return notSentRejection('QUOTE_REFUSED', betslip.error ?? 'Betslip recusado')
    }

    const quotedSlip = await magicApi.waitForQuote(betslip.betslip.betslip_id)
    const quotedPrice = bestOfferPriceForStake(quotedSlip as MagicOffer, request.stake)
    if (!quotedPrice) {
      return notSentRejection('NO_PRICE_AVAILABLE', 'Sem cotação na Magic Markets agora')
    }

    const exchangeMode = normalizeExchangeMode(request.exchangeMode)
    // take_only: toma a odd disponível agora, se estiver na faixa da estratégia.
    // make_and_take/dark: envia o limite da sinalização (request.odds).
    const orderPrice = exchangeMode === 'take_only' ? quotedPrice : request.odds
    if (!isOddInRange(orderPrice, request.minOdds, request.maxOdds)) {
      return notSentRejection(
        'ODDS_OUT_OF_RANGE',
          exchangeMode === 'take_only'
            ? `Cotação ${quotedPrice.toFixed(2)} fora da faixa ${formatOddRangeExpected(request.minOdds, request.maxOdds)}`
            : `Odd de envio ${orderPrice.toFixed(2)} fora da faixa ${formatOddRangeExpected(request.minOdds, request.maxOdds)}`
      )
    }

    const tooRisky = await refuseAboveMaxLiability(request, orderPrice)
    if (tooRisky) return tooRisky

    logger.info(
      exchangeMode === 'take_only'
        ? `Magic take_only — tomando cotação ${orderPrice.toFixed(2)} (sinal tinha ${request.odds.toFixed(2)})`
        : `Magic ${exchangeMode} — limite ${orderPrice.toFixed(2)} (betslip ${quotedPrice.toFixed(2)})`,
      'MagicMarketsProvider'
    )

    const order = await magicApi.createOrder({
      betslipId: betslip.betslip.betslip_id,
      price: orderPrice,
      stake: request.stake,
      duration: clampOrderDurationSeconds(request.orderDurationSeconds),
      exchangeMode,
      keepOpenIr: request.persistenceType === 'PERSIST',
      requestUuid,
      currentScore: request.currentScore
    })

    if (!order.ok && order.notSent === true) {
      // Proven by MagicApi.request: no fetch was attempted (review #87, o-1).
      return notSentRejection(order.blockedReason ?? 'SESSION_UNAVAILABLE', order.error ?? 'Chave da API Magic Markets ausente; ordem não enviada')
    }

    let placedOrder: MagicOrder | undefined =
      order.ok && order.order?.order_id !== undefined && order.order.order_id !== null ? order.order : undefined
    if (!placedOrder) {
      const resolved = await this.resolveUncertainOrder(requestUuid, order)
      if (resolved.kind === 'result') return resolved.result
      placedOrder = resolved.order
    }

    const orderId = String(placedOrder.order_id)
    let liveOrder = placedOrder

    const refreshOrder = async (): Promise<void> => {
      const refreshed = await magicApi.getOrder(orderId)
      if (refreshed) liveOrder = refreshed
    }

    const isOpen = (): boolean => {
      const value = (liveOrder.status ?? '').toLowerCase()
      return value === 'open' || value === 'pending'
    }

    // take_only: `price` fica nulo enquanto open, mesmo com PARTIAL. Esperar o ciclo
    // da ordem e só então ler o fill nos bets / close_reason.
    if (isOpen() && exchangeMode === 'take_only') {
      const waitMs = clampOrderDurationSeconds(request.orderDurationSeconds) * 1000
      const started = Date.now()
      while (Date.now() - started < waitMs && isOpen()) {
        await delay(400)
        await refreshOrder()
        if (magicOrderHasFill(liveOrder) && !isOpen()) break
      }
      if (isOpen()) {
        await orderAudit.cancel('Magic Markets close', () => magicApi.request('POST', `orders/${orderId}/close/`, { mutation: 'cancel' }))
        await delay(300)
        await refreshOrder()
      }
    } else if (isOpen()) {
      await refreshOrder()
    }

    const classified = classifyMagicOrder(liveOrder)
    const matchedPrice = matchedPriceFromOrder(liveOrder) ?? orderPrice
    const closeReason = (liveOrder.close_reason ?? '').toLowerCase()

    if (classified === 'ACCEPTED' || classified === 'SETTLED') {
      return {
        success: true,
        status: classified,
        betId: orderId,
        matchedOdds: matchedPrice,
        ...magicOrderQuantities(liveOrder),
        matched: true
      }
    }

    const closed = classified === 'LAPSED' || classified === 'CANCELLED' || closeReason === 'timed_out'
    if (classified === 'UNKNOWN' || (closed && !magicExcludesFill(liveOrder))) {
      // FU-R02-D: only a read by the same request_uuid may close it.
      logger.warning(`Magic Markets: ordem ${orderId} encerrada (${liveOrder.status ?? '?'}) sem quantidade casada; reconciliação por request_uuid`, 'MagicMarketsProvider')
      return {
        success: false,
        status: 'UNKNOWN',
        betId: orderId,
        error: `A Magic Markets encerrou a ordem ${orderId} sem informar quanto foi casado. Confira em Minhas apostas; o bot não repete esta entrada.`
      }
    }

    if (classified === 'LAPSED' || closeReason === 'timed_out') {
      return {
        success: true,
        status: 'LAPSED',
        betId: orderId,
        message: 'tempo esgotado sem correspondência',
        matchedStake: 0,
        matched: false
      }
    }

    if (classified === 'REJECTED' || liveOrder.status === 'failed') {
      return {
        success: false,
        status: 'REJECTED',
        error: liveOrder.close_reason ?? 'Ordem falhou',
        betId: orderId
      }
    }

    const unmatched = isOpen()
    return {
      success: true,
      status: unmatched ? 'UNMATCHED' : classified ?? 'ACCEPTED',
      betId: orderId,
      matchedOdds: matchedPrice,
      ...magicOrderQuantities(liveOrder),
      matched: !unmatched
    }
  }

  /**
   * Uncertain POST /v2/orders/ (transport error, 5xx, unknown 4xx, `order_already_created` without
   * a readable order, success without order_id): never REJECTED from the POST alone and never
   * resent. A read-only tracked lookup by the same request_uuid resolves it: found → the order
   * (authoritative, provider idempotency key); otherwise UNKNOWN. REJECTED only for a documented
   * HTTP 400 refusal code confirmed by 404 on every tracked lookup.
   */
  private async resolveUncertainOrder(
    requestUuid: string,
    outcome: MagicCreateOrderOutcome<MagicOrder>
  ): Promise<{ kind: 'order'; order: MagicOrder } | { kind: 'result'; result: PlaceBetResult }> {
    const reason = outcome.ok
      ? 'resposta sem order_id'
      : `HTTP ${outcome.status}${outcome.code ? ` ${outcome.code}` : ''}${outcome.error ? `: ${outcome.error}` : ''}`
    const poll = await pollReconcileLookup<MagicOrder>(
      async () => {
        const tracked = await magicApi.getTrackedOrder(requestUuid)
        if (tracked.kind === 'found') return tracked.order
        if (tracked.kind === 'not-found') return null
        return undefined
      },
      { attempts: MAGIC_LOOKUP_ATTEMPTS, delayMs: MAGIC_LOOKUP_DELAY_MS, sleep: this.sleep }
    )
    if (poll.outcome === 'found') {
      logger.info(`Magic Markets: ordem ${String(poll.value.order_id)} localizada por request_uuid após resultado incerto (${reason})`, 'MagicMarketsProvider')
      return { kind: 'order', order: poll.value }
    }
    const documentedRefusal =
      !outcome.ok && outcome.status === 400 && typeof outcome.code === 'string' && MAGIC_DOCUMENTED_ORDER_REFUSALS.has(outcome.code)
    if (documentedRefusal && poll.outcome === 'not-found') {
      logger.warning(`Magic Markets recusou a ordem (${reason}); nenhuma ordem com request_uuid ${requestUuid}`, 'MagicMarketsProvider')
      return {
        kind: 'result',
        result: {
          success: false,
          status: 'REJECTED',
          error: outcome.error ?? `Magic Markets ${outcome.code}`,
          rejectionEvidence: { kind: 'PROVIDER_REJECTED', code: outcome.code as string, httpStatus: 400 }
        }
      }
    }
    const why = poll.outcome === 'lookup-failed' ? 'consulta por request_uuid indisponível' : 'nenhuma ordem encontrada por request_uuid (404 não prova recusa)'
    logger.warning(`Magic Markets: resultado incerto (${reason}); ${why}; sem novo envio, request_uuid ${requestUuid} para reconciliação`, 'MagicMarketsProvider')
    return {
      kind: 'result',
      result: {
        success: false,
        status: 'UNKNOWN',
        error: `Resultado incerto da Magic Markets (${reason}). Confira em Minhas apostas; o bot não repete esta entrada (request_uuid ${requestUuid}).`
      }
    }
  }

  async cancelBet(betId: string): Promise<boolean> {
    const result = await magicApi.request('POST', `orders/${betId}/close/`, { mutation: 'cancel' })
    return result.ok
  }

  async getOpenBets(): Promise<BetRecord[]> {
    return unsupported('magicmarkets', 'openOrders', this.capabilities())
  }

  async getBetHistory(): Promise<BetRecord[]> {
    return unsupported('magicmarkets', 'orderHistory', this.capabilities())
  }

  async readOrderProfit(
    orderId: string,
    options?: { fallbackMagicEventId?: string; marketId?: string }
  ): Promise<{
    status: string
    classified: ReturnType<typeof classifyMagicOrder>
    hasFill: boolean
    /** P/L final (reconciled ou pós-evento, conforme docs). */
    profit?: number
    matchedOdds?: number
    matchedStake?: number
    remainingStake?: number
    closeReason?: string | null
    closed?: boolean
    eventFinished: boolean
    finalScore?: [number, number]
    homeTeam?: string
    awayTeam?: string
    magicEventId?: string
    sport?: string
    betType?: string
    winlossGrid?: string[][]
  } | null> {
    const order = await magicApi.getOrder(orderId)
    if (!order) return null

    const fromMarket = options?.marketId ? parseMagicMarketId(options.marketId) : undefined
    let final = extractFinalScore(order)
    const magicEventId =
      order.event_info?.event_id ??
      order.bets?.map((bet) => bet.event_id).find((id): id is string => Boolean(id)) ??
      options?.fallbackMagicEventId ??
      fromMarket?.eventId
    const sport = order.sport || fromMarket?.sport || 'fb'
    const betType = order.bet_type || fromMarket?.betType

    // /events/ só lista eventos com preço — jogos FT costumam sumir; ainda assim tenta.
    if (!final && magicEventId) {
      const event = await magicApi.getEvent(sport, magicEventId)
      const ftHome = Number(event?.result?.ft_home)
      const ftAway = Number(event?.result?.ft_away)
      if (Number.isFinite(ftHome) && Number.isFinite(ftAway)) {
        final = { home: ftHome, away: ftAway }
      }
    }

    const eventFinished = isMagicEventFinished(order) || Boolean(final)
    const trusted = extractTrustedSettledProfit(order, { eventFinished })

    let winlossGrid: string[][] | undefined
    if (betType && final) {
      winlossGrid = await magicApi.getBetTypeWinlossGrid(sport, betType)
    }

    return {
      status: order.status ?? '',
      classified: classifyMagicOrder(order),
      hasFill: magicOrderHasFill(order),
      profit: trusted,
      matchedOdds: matchedPriceFromOrder(order),
      ...magicOrderQuantities(order),
      closeReason: order.close_reason,
      closed: Boolean(order.closed),
      eventFinished,
      finalScore: final ? [final.home, final.away] : undefined,
      homeTeam: order.event_info?.home_team,
      awayTeam: order.event_info?.away_team,
      magicEventId: magicEventId || undefined,
      sport,
      betType,
      winlossGrid
    }
  }

  private async resolveMagicEventId(eventId: string): Promise<string | undefined> {
    const known = futoddsClient.getKnownGames().find((game) => String(game.id) === String(eventId))
    const fromCache = known?.magicEventId ?? futoddsClient.getMagicLink(known?.fixtureId)?.eventId
    if (fromCache) return fromCache

    const token = await authManager.getStoredToken()
    if (token) {
      await futoddsClient.enrichHouseLinks(deriveLinksEndpoint(loadConfig().futoddsApiEndpoint), token)
    }
    const refreshed = futoddsClient.getKnownGames().find((game) => String(game.id) === String(eventId))
    return futoddsClient.getMagicLink(refreshed?.fixtureId)?.eventId
  }

  private async loadOffers(sport: string, magicEventId: string, betType?: string): Promise<MagicOffer[] | undefined> {
    const memory = this.memory
    const cacheKey = `${sport}|${magicEventId}|${betType ?? '*'}`
    const cached = memory.offerCache.get(cacheKey)
    if (cached && Date.now() - cached.at < 2000) return cached.offers
    const offers = await magicApi.getOffers(sport, magicEventId, betType)
    if (!offers) {
      logger.warning(`Magic Markets: leitura das ofertas de ${magicEventId} falhou`, 'MagicMarketsProvider')
      return undefined
    }
    memory.offerCache.set(cacheKey, { at: Date.now(), offers })
    return offers
  }
}

export const magicMarketsProvider = new MagicMarketsProvider()
