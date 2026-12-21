import { notSentRejection } from '@execution/notSent'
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
  mapBetionalEventMarkets,
  resolveBetionalMarketSelection,
  type BetionalEvent
} from './betionalMarkets'
import {
  betionalStakeError,
  betStatusFromBetional,
  buildBetionalOrderBody,
  classifyBetionalOrder,
  keepInPlayFromPersistence,
  parseBetionalMarketRef,
  readBetionalOffers
} from './betionalOrders'
import { snapToBetionalLadder } from './betionalOdds'

const EXCHANGE_API = 'https://exchange-api.betional.com/api'
const MARKETS_CACHE_MS = 8000

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export class BetionalProvider implements BettingProvider {
  private connected = false
  private balance = 0
  private balanceFetchedAt = 0
  private readonly balanceCacheMs = 15000
  private marketCache = new Map<string, Market[]>()
  private eventCache = new Map<string, { at: number; event: BetionalEvent }>()

  isConnected(): boolean {
    return this.connected && betionalSession.isConnected()
  }

  getCachedBalance(): number {
    return this.balance
  }

  invalidateBalanceCache(): void {
    this.balanceFetchedAt = 0
  }

  async connect(): Promise<void> {
    await betionalSession.ensureSession()
    this.connected = betionalSession.isConnected()
    if (this.connected) {
      this.balance = await this.getBalance()
      logger.info(`Betional conectada — saldo: ${this.balance}`, 'BetionalProvider')
    }
  }

  async disconnect(): Promise<void> {
    this.connected = false
    this.marketCache.clear()
    this.eventCache.clear()
  }

  async getBalance(): Promise<number> {
    const now = Date.now()
    if (now - this.balanceFetchedAt < this.balanceCacheMs) return this.balance
    if (!betionalSession.isConnected() && betionalSession.getStatus().status !== 'connecting') {
      if (!betionalSession.getStatus().opened) return this.balance
    }
    try {
      const wallet = await betionalSession.fetchJson('/api/wallet/balance')
      const amount = wallet.data && typeof wallet.data === 'object' ? (wallet.data as { amount?: number }).amount : undefined
      if (typeof amount === 'number' && Number.isFinite(amount)) {
        this.balance = amount
        this.balanceFetchedAt = now
        return this.balance
      }
      const client = await betionalSession.fetchJson('/client/api/clients/balance')
      const balance =
        client.data && typeof client.data === 'object' ? Number((client.data as { balance?: number | string }).balance) : NaN
      if (Number.isFinite(balance)) {
        this.balance = balance
        this.balanceFetchedAt = now
      }
    } catch (err) {
      logger.warning(`Erro ao obter saldo Betional: ${String(err)}`, 'BetionalProvider')
    }
    return this.balance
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

  private async fetchEvent(betionalEventId: string, marketId?: string): Promise<BetionalEvent | null> {
    const cacheKey = marketId ? `${betionalEventId}:${marketId}` : betionalEventId
    const cached = this.eventCache.get(cacheKey)
    if (cached && Date.now() - cached.at < MARKETS_CACHE_MS) return cached.event
    const query = marketId
      ? `?marketIds=${encodeURIComponent(marketId)}&priceDepth=10`
      : ''
    const response = await fetch(`${EXCHANGE_API}/events/${encodeURIComponent(betionalEventId)}${query}`)
    if (!response.ok) {
      logger.warning(`Betional: evento ${betionalEventId} HTTP ${response.status}`, 'BetionalProvider')
      return null
    }
    const event = (await response.json()) as BetionalEvent
    this.eventCache.set(cacheKey, { at: Date.now(), event })
    return event
  }

  async getMarkets(eventId: string): Promise<Market[]> {
    const cached = this.marketCache.get(eventId)
    if (cached && cached.length > 0) return cached
    const betionalEventId = await this.resolveBetionalEventId(eventId)
    if (!betionalEventId) return []
    const event = await this.fetchEvent(betionalEventId)
    if (!event) return []
    const markets = mapBetionalEventMarkets(event)
    this.marketCache.set(eventId, markets)
    return markets
  }

  async getMarketData(marketId: string): Promise<Market> {
    const ref = parseBetionalMarketRef(marketId)
    if (!ref) throw new Error(`Mercado Betional ${marketId} inválido`)
    const event = await this.fetchEvent(ref.eventId, ref.marketId)
    if (!event) throw new Error(`Mercado ${marketId} não encontrado`)
    const markets = mapBetionalEventMarkets(event)
    const found = markets.find((market) => market.id === marketId)
    if (!found) throw new Error(`Mercado ${marketId} não encontrado`)
    return found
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

    logger.info(
      `Betional: enviando ordem ${request.side} @ ${body.offers[0].odds} stake ${body.offers[0].stake}`,
      'BetionalProvider'
    )

    const placed = await betionalSession.fetchJson('/api/orders', { method: 'POST', body })
    if (!placed.ok) {
      const detail = typeof placed.data === 'string' ? placed.data.slice(0, 180) : placed.error
      return {
        success: false,
        status: 'REJECTED',
        error: `Betional recusou a ordem (HTTP ${placed.status ?? '?'}${detail ? `: ${detail}` : ''})`
      }
    }

    let offer = readBetionalOffers(placed.data)[0]
    if (!offer) {
      return { success: false, status: 'UNKNOWN', error: 'Betional não devolveu a ordem enviada' }
    }
    let state = classifyBetionalOrder(offer)
    if (state.delaySeconds && state.delaySeconds > 0) {
      await delay(Math.min(15000, Math.round(state.delaySeconds * 1000) + 400))
      if (state.id) {
        const refreshed = await this.readOrder(state.id)
        if (refreshed) {
          offer = refreshed
          state = classifyBetionalOrder(offer)
        }
      }
    } else if (state.status === 'sending' && state.id) {
      await delay(600)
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
    if (unmatchedLeft && !keepInPlay && state.id) {
      await this.cancelBet(state.id)
      if (state.matchedRatio > 0) {
        return {
          success: true,
          status: 'ACCEPTED',
          betId: state.id,
          matched: true,
          matchedStake: state.stakeMatched,
          matchedOdds: state.odds ?? snapToBetionalLadder(request.odds),
          message: 'Parcialmente correspondida; o restante foi cancelado'
        }
      }
      return {
        success: true,
        status: 'CANCELLED',
        betId: state.id,
        message: 'Não correspondida e cancelada'
      }
    }

    const status = betStatusFromBetional(state)
    return {
      success: status !== 'REJECTED',
      status: status === 'REJECTED' ? 'REJECTED' : status,
      betId: state.id,
      matched: state.matchedRatio > 0,
      matchedStake: state.stakeMatched || undefined,
      matchedOdds: state.matchedRatio > 0 ? state.odds : undefined,
      error: status === 'REJECTED' ? 'Betional recusou a ordem' : undefined
    }
  }

  private async readOrder(orderId: string): Promise<Record<string, unknown> | null> {
    const result = await betionalSession.fetchJson(`/api/orders?ids=${encodeURIComponent(orderId)}`)
    if (!result.ok) return null
    return readBetionalOffers(result.data)[0] ?? null
  }

  async readOrderState(orderId: string): Promise<ReturnType<typeof classifyBetionalOrder> | null> {
    const offer = await this.readOrder(orderId)
    return offer ? classifyBetionalOrder(offer) : null
  }

  async cancelBet(betId: string): Promise<boolean> {
    if (!betId) return false
    const result = await betionalSession.fetchJson(`/api/orders?ids=${encodeURIComponent(betId)}`, {
      method: 'DELETE'
    })
    return result.ok
  }

  async getOpenBets(): Promise<BetRecord[]> {
    return []
  }

  async getBetHistory(): Promise<BetRecord[]> {
    return []
  }

  async readSettledProfit(externalBetId: string): Promise<number | null> {
    const result = await betionalSession.fetchJson('/api/positions')
    if (!result.ok || !result.data || typeof result.data !== 'object') return null
    const settled = (result.data as { settled?: unknown }).settled
    if (!Array.isArray(settled)) return null
    const match = settled.find((item) => {
      if (!item || typeof item !== 'object') return false
      const row = item as { id?: unknown; offerId?: unknown; orderId?: unknown }
      return [row.id, row.offerId, row.orderId].some((value) => String(value ?? '') === String(externalBetId))
    }) as { profitAndLoss?: unknown; profit?: unknown } | undefined
    if (!match) return null
    const profit = Number(match.profitAndLoss ?? match.profit)
    return Number.isFinite(profit) ? Math.round(profit * 100) / 100 : null
  }

  clearMarketCache(): void {
    this.marketCache.clear()
    this.eventCache.clear()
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
