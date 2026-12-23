import { AccountMemory } from '../execution/accountMemory'
import { closedWithoutMatchedAmount, type OrderEvidence, type OrderEvidenceSource } from '@execution/orderEvidence'
import { orderAudit } from '../execution/orderAudit'
import { notSentRejection, refuseAboveMaxLiability } from '@execution/notSent'
import { killSwitch } from '@execution/killSwitch'
import { realGate } from '@execution/realGate'
import type {
  BetRecord,
  BettingProvider,
  Market,
  PlaceBetRequest,
  PlaceBetResult
} from '@bolt-types/index'
import { logger } from '@logging/index'
import { futoddsClient } from '@futodds/index'
import { authManager } from '@auth/index'
import { loadConfig } from '@config/index'
import { deriveLinksEndpoint } from '@config/index'
import type { MarketResolveContext } from '@betfair/betfairTeamNames'
import { betionalSession } from './BetionalSession'
import {
  buildExecutableBetionalMarket,
  mapBetionalEventMarkets,
  resolveBetionalMarketSelection,
  type BetionalEvent
} from './betionalMarkets'
import {
  describeBetionalOffer,
  BETIONAL_ORDER_LIST_PATH,
  betionalOrderSnapshot,
  betionalStakeError,
  betStatusFromBetional,
  buildBetionalOrderBody,
  betionalQuantities,
  classifyBetionalOrder,
  findNewBetionalOrder,
  keepInPlayFromPersistence,
  parseBetionalMarketRef,
  readBetionalOffers,
  readBetionalOrderList,
  type BetionalOffer,
  type BetionalOrderLookup,
  type BetionalOrderState,
  type BetionalOrderSnapshot
} from './betionalOrders'
import { pollReconcileLookup } from '@execution/uncertainOrderReconcile'
import { snapToBetionalLadder } from './betionalOdds'
import { BETIONAL_MIN_STAKE_USD } from './betionalMarketCatalog'
import { schemaGuard } from '../schema/SchemaGuard'
import { ProviderError, declareCapabilities, unsupported } from '../execution/providerContract'
import type { ProviderCapabilities } from '@bolt-types/index'

const EXCHANGE_API = 'https://exchange-api.betional.com/api'
const MARKETS_CACHE_MS = 8000
/** RC-H02: read-only lookups after an uncertain placement (I-03 adapted: 3 × 1.2 s). */
export const BETIONAL_LOOKUP_ATTEMPTS = 3
export const BETIONAL_LOOKUP_DELAY_MS = 1200

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

const CAPABILITIES = declareCapabilities({
  openOrders: { status: 'UNSUPPORTED', note: 'lista de ordens abertas não implementada' },
  orderHistory: { status: 'UNSUPPORTED', note: 'histórico não implementado' },
  referenceLookup: { status: 'UNSUPPORTED', note: 'a ordem é enviada sem referência própria' }
})

export class BetionalProvider implements BettingProvider, OrderEvidenceSource {
  readonly gatesEveryCreate = true as const
  readonly evidenceBy = 'ORDER_ID' as const
  private connected = false
  private readonly balanceCacheMs = 15000
  private readonly memories = new AccountMemory(() => ({
    balance: 0,
    balanceFetchedAt: 0,
    marketCache: new Map<string, Market[]>(),
    eventCache: new Map<string, { at: number; event: BetionalEvent }>()
  }))

  private get memory() {
    return this.memories.of(betionalSession.account)
  }

  private readonly sleep: (ms: number) => Promise<void>

  constructor(options: { sleep?: (ms: number) => Promise<void> } = {}) {
    this.sleep = options.sleep ?? delay
  }

  capabilities(): ProviderCapabilities {
    return schemaGuard.capabilities('betional', CAPABILITIES)
  }

  isConnected(): boolean {
    return this.connected && betionalSession.isConnected()
  }

  getCachedBalance(): number {
    return this.memory.balance
  }

  invalidateBalanceCache(): void {
    this.memory.balanceFetchedAt = 0
  }

  async connect(): Promise<void> {
    await betionalSession.ensureSession()
    this.connected = betionalSession.isConnected()
    if (this.connected) {
      logger.info(`Betional conectada — saldo: ${await this.getBalance()}`, 'BetionalProvider')
    }
  }

  async disconnect(): Promise<void> {
    const memory = this.memory
    this.connected = false
    memory.marketCache.clear()
    memory.eventCache.clear()
  }

  async getBalance(): Promise<number> {
    const memory = this.memory
    const now = Date.now()
    if (now - memory.balanceFetchedAt < this.balanceCacheMs) return memory.balance
    if (!betionalSession.isConnected() && betionalSession.getStatus().status !== 'connecting') {
      if (!betionalSession.getStatus().opened) return memory.balance
    }
    try {
      const wallet = await betionalSession.fetchJson('/api/wallet/balance')
      const amount = wallet.data && typeof wallet.data === 'object' ? (wallet.data as { amount?: number }).amount : undefined
      if (typeof amount === 'number' && Number.isFinite(amount)) {
        schemaGuard.observe('betional', 'wallet', wallet.data)
        // The second address is asked only when the first gives no amount: either is enough.
        schemaGuard.obtained('betional', 'clientBalance')
        memory.balance = amount
        memory.balanceFetchedAt = now
        return memory.balance
      }
      const client = await betionalSession.fetchJson('/client/api/clients/balance')
      const given = client.data && typeof client.data === 'object' ? (client.data as { balance?: unknown }).balance : undefined
      // `null` or an empty text is a balance that was not given, not zero.
      const balance = typeof given === 'number' || (typeof given === 'string' && given.trim()) ? Number(given) : NaN
      if (Number.isFinite(balance)) {
        memory.balance = balance
        memory.balanceFetchedAt = now
        schemaGuard.obtained('betional', 'wallet')
        schemaGuard.obtained('betional', 'clientBalance')
      } else {
        // Only without either the balance is unknown.
        if (wallet.ok) schemaGuard.observe('betional', 'wallet', wallet.data)
        if (client.ok) schemaGuard.observe('betional', 'clientBalance', client.data)
      }
    } catch (err) {
      logger.warning(`Erro ao obter saldo Betional: ${String(err)}`, 'BetionalProvider')
    }
    return memory.balance
  }

  async resolveBetionalEventId(eventId: string): Promise<string | undefined> {
    const known = futoddsClient.getKnownGames().find((game) => String(game.id) === String(eventId))
    const fromCache = known?.betionalEventId ?? futoddsClient.getBetionalLink(known?.fixtureId)?.eventId
    if (fromCache) return fromCache
    if (/^[a-z0-9]+$/i.test(eventId) && eventId.length <= 12 && !/^\d+$/.test(eventId)) return eventId

    const token = await authManager.getStoredToken()
    if (token) {
      await futoddsClient.enrichHouseLinks(deriveLinksEndpoint(loadConfig().futoddsApiEndpoint), token)
    }
    const refreshed = futoddsClient.getKnownGames().find((game) => String(game.id) === String(eventId))
    return futoddsClient.getBetionalLink(refreshed?.fixtureId)?.eventId ?? refreshed?.betionalEventId
  }

  private async fetchEvent(betionalEventId: string, marketId?: string, fresh = false): Promise<BetionalEvent | null> {
    const memory = this.memory
    const cacheKey = marketId ? `${betionalEventId}:${marketId}` : betionalEventId
    const cached = memory.eventCache.get(cacheKey)
    if (!fresh && cached && Date.now() - cached.at < MARKETS_CACHE_MS) return cached.event
    const query = marketId
      ? `?marketIds=${encodeURIComponent(marketId)}&priceDepth=10`
      : ''
    let event: BetionalEvent
    try {
      const response = await fetch(`${EXCHANGE_API}/events/${encodeURIComponent(betionalEventId)}${query}`)
      if (!response.ok) {
        logger.warning(`Betional: evento ${betionalEventId} HTTP ${response.status}`, 'BetionalProvider')
        return null
      }
      event = (await response.json()) as BetionalEvent
      // The simulator must not read a format it does not know as "no offers". The signal goes on as before.
      if (!schemaGuard.observe('betional', marketId ? 'eventPrices' : 'event', event) && fresh) throw new Error('formato da resposta mudou')
    } catch (error) {
      throw new ProviderError('DATA_UNAVAILABLE', `Betional: leitura do evento ${betionalEventId} falhou: ${error instanceof Error ? error.message : String(error)}`)
    }
    memory.eventCache.set(cacheKey, { at: Date.now(), event })
    return event
  }

  async getMarkets(eventId: string): Promise<Market[]> {
    const memory = this.memory
    const cached = memory.marketCache.get(eventId)
    if (cached && cached.length > 0) return cached
    const betionalEventId = await this.resolveBetionalEventId(eventId)
    if (!betionalEventId) return []
    const event = await this.fetchEvent(betionalEventId)
    if (!event) return []
    const markets = mapBetionalEventMarkets(event)
    memory.marketCache.set(eventId, markets)
    return markets
  }

  async getMarketData(marketId: string): Promise<Market> {
    const ref = parseBetionalMarketRef(marketId)
    if (!ref) throw new ProviderError('NOT_FOUND', `Mercado Betional ${marketId} inválido`)
    const eventId = this.localEventId(ref.eventId)
    if (!eventId) throw new ProviderError('NOT_FOUND', `Betional: jogo do evento ${ref.eventId} não identificado`)
    const readAt = new Date().toISOString()
    const event = await this.fetchEvent(ref.eventId, ref.marketId, true)
    if (!event) throw new ProviderError('DATA_UNAVAILABLE', `Betional: evento do mercado ${marketId} não disponível`)
    const market = buildExecutableBetionalMarket(event, ref, eventId)
    if (!market || market.id !== marketId) throw new ProviderError('NOT_FOUND', `Mercado ${marketId} não encontrado`)
    // The house publishes the delay but not whether the market is in play. It is not only when Futodds gives a kick-off
    // still to come, with its time zone, and does not list the game among the live ones.
    const kickoff = futoddsClient.getKnownGames().find((game) => String(game.id) === eventId)?.kickoffAt ?? ''
    const live = futoddsClient.getCachedGames().some((game) => String(game.id) === eventId)
    const { orderDelayMs, ...rest } = market
    const inPlay = live || !(/(Z|[+-]\d{2}:?\d{2})$/i.test(kickoff) && Date.parse(kickoff) > Date.now())
    return { ...rest, capturedAt: readAt, inPlay, ...(inPlay && orderDelayMs !== undefined ? { orderDelayMs } : {}), minStake: BETIONAL_MIN_STAKE_USD }
  }

  /** The one Futodds game linked to this Betional event: orders carry its id, not the one of the house. */
  private localEventId(betionalEventId: string): string | undefined {
    const ids = futoddsClient.getKnownGames()
      .filter((game) => (game.betionalEventId ?? futoddsClient.getBetionalLink(game.fixtureId)?.eventId) === betionalEventId)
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
    const betionalEventId = await this.resolveBetionalEventId(eventId)
    if (!betionalEventId) {
      logger.warning(`Betional: jogo ${eventId} sem link da casa`, 'BetionalProvider')
      return null
    }
    const event = await this.fetchEvent(betionalEventId)
    if (!event) return null
    const preview = resolveBetionalMarketSelection(event, marketKey, selectionTemplate, side, context)
    if (!preview) {
      // Sem odds no catálogo: ainda pode existir o mercado. Busca preços do mercado alvo.
      const draft = resolveBetionalMarketSelection(
        withPlaceholderPrices(event),
        marketKey,
        selectionTemplate,
        side,
        context
      )
      if (!draft) {
        logger.warning(
          `Betional: mercado ${marketKey} / ${selectionTemplate} não encontrado no evento ${betionalEventId}`,
          'BetionalProvider'
        )
        return null
      }
      const priced = await this.fetchEvent(betionalEventId, draft.marketId)
      if (!priced) return null
      const resolved = resolveBetionalMarketSelection(priced, marketKey, selectionTemplate, side, context)
      if (!resolved) return null
      logger.info(
        `Betional ${marketKey} evento ${betionalEventId}: "${resolved.market.name}" — ${resolved.selectionName} @ ${resolved.odds}`,
        'BetionalProvider'
      )
      return resolved
    }

    const priced = await this.fetchEvent(betionalEventId, preview.marketId)
    const resolved = priced
      ? resolveBetionalMarketSelection(priced, marketKey, selectionTemplate, side, context)
      : preview
    if (!resolved) return null
    logger.info(
      `Betional ${marketKey} evento ${betionalEventId}: "${resolved.market.name}" — ${resolved.selectionName} @ ${resolved.odds}`,
      'BetionalProvider'
    )
    return resolved
  }

  async placeBet(request: PlaceBetRequest): Promise<PlaceBetResult> {
    if (!betionalSession.isConnected()) {
      return notSentRejection('SESSION_UNAVAILABLE', 'Sessão Betional não disponível')
    }
    const stakeError = betionalStakeError(request.stake)
    if (stakeError) return notSentRejection('INVALID_STAKE', stakeError)

    const ref = parseBetionalMarketRef(request.marketId)
    if (!ref) return notSentRejection('MARKET_UNRESOLVED', 'Mercado Betional inválido')

    const keepInPlay = keepInPlayFromPersistence(request.persistenceType)
    const body = buildBetionalOrderBody({
      runnerId: request.selectionId,
      eventId: ref.eventId,
      marketId: ref.marketId,
      side: request.side,
      odds: request.odds,
      stake: request.stake,
      keepInPlay
    })

    const tooRisky = await refuseAboveMaxLiability(request, body.offers[0].odds, body.offers[0].stake)
    if (tooRisky) return tooRisky

    // RC-H02: read-only snapshot of existing orders, taken before the single POST, so that an
    // uncertain outcome can be resolved only by an order provably created by this placement.
    const snapshot = await this.snapshotOrders()

    logger.info(
      `Betional: enviando ordem ${request.side} @ ${body.offers[0].odds} stake ${body.offers[0].stake}`,
      'BetionalProvider'
    )

    const changed = schemaGuard.refuseOrder('betional')
    if (changed) return changed
    const blocked = realGate.blockMutation('Betional POST /api/orders')
    if (blocked) return notSentRejection(blocked.reason, blocked.message)
    const placed = await betionalSession.fetchJson('/api/orders', { method: 'POST', body })
    killSwitch.tripOnAuthFailure('Betional', placed.status)
    if (!placed.ok) {
      // Stopped inside the session, before the request was handed to the page.
      if (placed.notSent) {
        return notSentRejection(placed.blockedReason ?? 'SESSION_UNAVAILABLE', `Betional: ${placed.error ?? 'sessão indisponível'}`)
      }
      // No documented Betional error proves that the order was not created (RC-G01 M-2):
      // any failure after the POST is uncertain, never REJECTED, never resent.
      const detail = typeof placed.data === 'string' ? placed.data.slice(0, 180) : placed.error
      return this.resolveUncertainPlacement(
        request,
        body.offers[0],
        snapshot,
        keepInPlay,
        `HTTP ${placed.status ?? '?'}${detail ? `: ${detail}` : ''}`
      )
    }

    schemaGuard.observe('betional', 'place', placed.data)
    const offer = readBetionalOffers(placed.data)[0]
    if (!offer) {
      return this.resolveUncertainPlacement(request, body.offers[0], snapshot, keepInPlay, 'resposta sem a ordem enviada')
    }
    return this.finalizeOffer(offer, request, keepInPlay)
  }

  /** Read-only GET of the order listing; never throws. An unusable listing is an incomplete snapshot. */
  private async snapshotOrders(): Promise<BetionalOrderSnapshot> {
    try {
      const listed = await betionalSession.fetchJson(BETIONAL_ORDER_LIST_PATH)
      if (listed.ok) {
        schemaGuard.observe('betional', 'orders', listed.data)
        return betionalOrderSnapshot(listed.data)
      }
    } catch {
      // fall through: no snapshot
    }
    return { ids: new Set(), complete: false }
  }

  /**
   * Uncertain placement: bounded read-only lookup (GET only, never a new POST). The order is
   * adopted only when exactly one strictly matching order is absent from the complete pre-send
   * snapshot; otherwise the result stays UNKNOWN for the operator and is never resent.
   */
  private async resolveUncertainPlacement(
    request: PlaceBetRequest,
    sent: BetionalOffer,
    snapshot: BetionalOrderSnapshot,
    keepInPlay: boolean,
    reason: string
  ): Promise<PlaceBetResult> {
    const unknown = (why: string): PlaceBetResult => {
      logger.warning(`Betional: resultado incerto (${reason}); ${why}; sem novo envio`, 'BetionalProvider')
      return {
        success: false,
        status: 'UNKNOWN',
        error: `Resultado incerto da Betional (${reason}). Confira em Minhas apostas; o bot não repete esta entrada.`
      }
    }
    if (!snapshot.complete) return unknown('sem lista de ordens anterior completa, identificação impossível')

    const poll = await pollReconcileLookup<BetionalOrderLookup>(
      async () => {
        const listed = await betionalSession.fetchJson(BETIONAL_ORDER_LIST_PATH)
        if (!listed.ok) return undefined
        schemaGuard.observe('betional', 'orders', listed.data)
        const rows = readBetionalOrderList(listed.data)
        if (!rows) return undefined
        const found = findNewBetionalOrder(rows, sent, snapshot)
        return found.kind === 'none' ? null : found
      },
      { attempts: BETIONAL_LOOKUP_ATTEMPTS, delayMs: BETIONAL_LOOKUP_DELAY_MS, sleep: this.sleep }
    )
    if (poll.outcome === 'found' && poll.value.kind === 'found') {
      logger.info(`Betional: ordem localizada após resultado incerto (${reason})`, 'BetionalProvider')
      return this.finalizeOffer(poll.value.offer, request, keepInPlay, { adoptedByLookup: true })
    }
    if (poll.outcome === 'found') return unknown('mais de uma ordem compatível na lista, identificação ambígua')
    if (poll.outcome === 'lookup-failed') return unknown('consulta de ordens indisponível')
    return unknown('ordem não localizada (lista vazia não prova ausência)')
  }

  private async finalizeOffer(
    initial: Record<string, unknown>,
    request: PlaceBetRequest,
    keepInPlay: boolean,
    options: { adoptedByLookup?: boolean } = {}
  ): Promise<PlaceBetResult> {
    let offer = initial
    let state = classifyBetionalOrder(offer)
    if (state.delaySeconds && state.delaySeconds > 0) {
      await this.sleep(Math.min(15000, Math.round(state.delaySeconds * 1000) + 400))
      if (state.id) {
        const refreshed = await this.readOrder(state.id)
        if (refreshed) {
          offer = refreshed
          state = classifyBetionalOrder(offer)
        }
      }
    } else if (state.status === 'sending' && state.id) {
      await this.sleep(600)
      const refreshed = await this.readOrder(state.id)
      if (refreshed) state = classifyBetionalOrder(refreshed)
    }

    if (state.status === 'failed') {
      return {
        success: false,
        status: 'REJECTED',
        betId: state.id,
        error: 'Betional recusou a ordem'
      }
    }

    const unmatchedLeft = state.status === 'open' || state.status === 'sending' || state.status === 'partial'
    if (unmatchedLeft && !keepInPlay && state.id && options.adoptedByLookup) {
      // RC-H02 (review #86 M-1): an order adopted by the attribute lookup is not provably ours
      // (no client reference exists on Betional). Never cancel it automatically: a DELETE could hit
      // an identical order placed manually or by another instance. It stays tracked for the operator.
      logger.warning(
        `Betional: ordem ${state.id} localizada pela consulta e ainda não casada; cancelamento automático não executado (identidade sem referência do cliente)`,
        'BetionalProvider'
      )
      const status = betStatusFromBetional(state)
      return {
        success: true,
        status,
        betId: state.id,
        matched: state.matchedRatio > 0,
        ...betionalQuantities(state),
        matchedOdds: state.matchedRatio > 0 ? state.odds : undefined,
        message: 'Ordem localizada após resultado incerto; o restante não casado não foi cancelado automaticamente. Confira em Minhas apostas.'
      }
    }
    if (unmatchedLeft && !keepInPlay && state.id) {
      if (!(await this.cancelBet(state.id))) {
        // RC-B02: a cancellation that was blocked or not confirmed never becomes CANCELLED: the
        // order may still be open, so it stays tracked with the state read from Betional.
        logger.warning(`Betional: cancelamento da ordem ${state.id} não confirmado; a ordem continua acompanhada`, 'BetionalProvider')
        return {
          success: true,
          status: betStatusFromBetional(state),
          betId: state.id,
          matched: state.matchedRatio > 0,
          ...betionalQuantities(state),
          matchedOdds: state.matchedRatio > 0 ? state.odds : undefined,
          message: 'Cancelamento do restante não casado não confirmado. Confira em Minhas apostas.'
        }
      }
      // FU-R02-D: a part may have been matched between the last read and the cancellation.
      let final: BetionalOrderState | undefined
      for (let attempt = 0; attempt < BETIONAL_LOOKUP_ATTEMPTS; attempt++) {
        if (attempt > 0) await this.sleep(BETIONAL_LOOKUP_DELAY_MS)
        const after = await this.readOrder(state.id)
        if (after) final = classifyBetionalOrder(after)
        // A cancellation takes nothing away from what was matched: two answers that contradict each other.
        if (final && final.stakeMatched < state.stakeMatched) final = undefined
        if (final?.status === 'cancelled' || final?.status === 'matched') return this.closedResult(final, request)
      }
      if (final && final.status !== 'failed') {
        // Still listed as open: followed like any other open order until Betional closes it.
        return {
          success: true,
          status: betStatusFromBetional(final),
          betId: state.id,
          matched: final.matchedRatio > 0,
          ...betionalQuantities(final),
          matchedOdds: final.matchedRatio > 0 ? final.odds : undefined,
          message: 'Cancelamento enviado, ainda não confirmado pela Betional. A ordem continua acompanhada.'
        }
      }
      const matchedBefore = state.matchedRatio > 0
      logger.warning(`Betional: ordem ${state.id} cancelada, mas a quantidade final não foi confirmada`, 'BetionalProvider')
      return {
        success: matchedBefore,
        // The part already read is a position; how much was matched in the end is not known: the rest stays at risk.
        status: matchedBefore ? 'ACCEPTED' : 'UNKNOWN',
        betId: state.id,
        matched: matchedBefore,
        matchedStake: matchedBefore ? state.matchedStake : undefined,
        matchedOdds: matchedBefore ? state.odds : undefined,
        [matchedBefore ? 'message' : 'error']: 'Cancelamento enviado, mas a Betional não confirmou quanto foi casado. Confira em Minhas apostas.'
      }
    }
    if (state.status === 'cancelled') return this.closedResult(state, request)

    const status = betStatusFromBetional(state)
    return {
      success: status !== 'REJECTED',
      status: status === 'REJECTED' ? 'REJECTED' : status,
      betId: state.id,
      matched: state.matchedRatio > 0,
      ...betionalQuantities(state),
      matchedOdds: state.matchedRatio > 0 ? state.odds : undefined,
      error: status === 'REJECTED' ? 'Betional recusou a ordem' : undefined
    }
  }

  /** Nothing is open any more: matched, cancelled for the rest, or cancelled whole only if Betional says that nothing was matched. */
  private closedResult(state: BetionalOrderState, request: PlaceBetRequest): PlaceBetResult {
    const quantities = betionalQuantities(state)
    if (state.status === 'matched' || state.stakeMatched > 0) {
      return {
        success: true,
        status: 'ACCEPTED',
        betId: state.id,
        matched: true,
        ...quantities,
        matchedOdds: state.odds ?? snapToBetionalLadder(request.odds),
        ...(state.status === 'cancelled' ? { message: 'Parcialmente correspondida; o restante foi cancelado' } : {})
      }
    }
    if (closedWithoutMatchedAmount('CANCELLED', quantities.matchedStake)) {
      logger.warning(`Betional: ordem ${state.id} cancelada sem quantidade casada informada`, 'BetionalProvider')
      return {
        success: false,
        status: 'UNKNOWN',
        betId: state.id,
        error: 'A Betional cancelou a ordem sem informar quanto foi casado. Confira em Minhas apostas.'
      }
    }
    return { success: true, status: 'CANCELLED', betId: state.id, ...quantities, message: 'Não correspondida e cancelada' }
  }

  private async readOrder(orderId: string): Promise<Record<string, unknown> | null> {
    const result = await betionalSession.fetchJson(`/api/orders?ids=${encodeURIComponent(orderId)}`)
    if (!result.ok) return null
    schemaGuard.observe('betional', 'orders', result.data)
    return readBetionalOffers(result.data)[0] ?? null
  }

  /** Betional carries no reference of ours: the order is attributed by its own event, market, runner, side and stake. */
  async readOrderEvidence(bet: Readonly<BetRecord>, externalBetId?: string): Promise<OrderEvidence | null | undefined> {
    if (!externalBetId || !betionalSession.isConnected()) return undefined
    const offer = await this.readOrder(externalBetId)
    const described = offer && describeBetionalOffer(offer)
    if (!offer || !described || described.id !== externalBetId) return undefined
    const status = betStatusFromBetional(classifyBetionalOrder(offer))
    if (status === 'UNKNOWN' || status === 'PENDING' || status === 'SETTLED') return undefined
    const state = classifyBetionalOrder(offer)
    if (closedWithoutMatchedAmount(status, state.matchedStake)) return undefined
    const ours = parseBetionalMarketRef(bet.marketId)
    return {
      externalBetId,
      bookmaker: 'betional',
      status,
      marketId: ours && ours.eventId === described.eventId && ours.marketId === described.marketId ? bet.marketId : `${described.eventId}|${described.marketId}`,
      selectionId: described.runnerId,
      side: described.side,
      requestedStake: described.stake,
      requestedOdds: state.odds,
      ...betionalQuantities(state),
      matchedOdds: state.matchedRatio > 0 ? state.odds : undefined
    }
  }

  async readOrderState(orderId: string): Promise<ReturnType<typeof classifyBetionalOrder> | null> {
    const offer = await this.readOrder(orderId)
    return offer ? classifyBetionalOrder(offer) : null
  }

  async cancelBet(betId: string): Promise<boolean> {
    if (!betId || realGate.blockMutation('Betional DELETE /api/orders', 'cancel')) return false
    return (await orderAudit.cancel('Betional DELETE /api/orders', async () => {
      const result = await betionalSession.fetchJson(`/api/orders?ids=${encodeURIComponent(betId)}`, {
        method: 'DELETE',
        mutation: 'cancel'
      })
      killSwitch.tripOnAuthFailure('Betional', result.status)
      return { ok: result.ok, error: result.ok ? undefined : result.error ?? `HTTP ${result.status ?? '?'}` }
    })).ok
  }

  async getOpenBets(): Promise<BetRecord[]> {
    return unsupported('betional', 'openOrders', this.capabilities())
  }

  async getBetHistory(): Promise<BetRecord[]> {
    return unsupported('betional', 'orderHistory', this.capabilities())
  }

  async readSettledProfit(externalBetId: string): Promise<number | null> {
    const result = await betionalSession.fetchJson('/api/positions')
    if (!result.ok || !result.data || typeof result.data !== 'object') return null
    schemaGuard.observe('betional', 'positions', result.data)
    const settled = (result.data as { settled?: unknown }).settled
    if (!Array.isArray(settled)) return null
    const match = settled.find((item) => {
      if (!item || typeof item !== 'object') return false
      const row = item as { id?: unknown; offerId?: unknown; orderId?: unknown }
      return [row.id, row.offerId, row.orderId].some((value) => String(value ?? '') === String(externalBetId))
    }) as { profitAndLoss?: unknown; profit?: unknown } | undefined
    if (!match) return null
    const given = match.profitAndLoss ?? match.profit
    // A result that is missing is not zero.
    if (given === null || given === undefined || given === '') return null
    const profit = Number(given)
    return Number.isFinite(profit) ? Math.round(profit * 100) / 100 : null
  }

  clearMarketCache(): void {
    this.memory.marketCache.clear()
    this.memory.eventCache.clear()
  }
}

function withPlaceholderPrices(event: BetionalEvent): BetionalEvent {
  const markets = event.markets
  if (!markets) return event
  const entries = Array.isArray(markets) ? markets.map((market, index) => [String(index), market] as const) : Object.entries(markets)
  const next: Record<string, (typeof entries)[number][1]> = {}
  for (const [key, market] of entries) {
    const runners = market.runners
    const list = !runners ? [] : Array.isArray(runners) ? runners : Object.values(runners)
    const mapped = list.map((runner) => ({
      ...runner,
      backPrices: { '2': { decimalOdds: 2, odds: 2, availableAmount: 1 } },
      layPrices: { '2': { decimalOdds: 2, odds: 2, availableAmount: 1 } }
    }))
    next[key] = { ...market, runners: mapped }
  }
  return { ...event, markets: next }
}

export const betionalProvider = new BetionalProvider()
