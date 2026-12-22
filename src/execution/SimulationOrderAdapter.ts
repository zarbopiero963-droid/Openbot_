import { randomUUID } from 'crypto'
import type { BetRecord, BettingProvider, Bookmaker, Market, MarketLiquidityLevel, PlaceBetRequest, PlaceBetResult, ProviderCapabilities, Selection } from '@bolt-types/index'
import type { StorageManager } from '@storage/index'
import type { OrderReferenceLookup, ProviderOrderMatch } from './OrderReconciliationService'
import { MAX_SNAPSHOT_AGE_MS } from './bookLevels'
import { matchSimulationLimitOrder } from './SimulationMatchingEngine'
import { killSwitch } from './killSwitch'
import { notSentRejection } from './notSent'
import { declareCapabilities } from './providerContract'
import { clampOrderDurationSeconds } from '@strategies/orderExecutionOptions'

const MARKET_SNAPSHOT_TIMEOUT_MS = 3000
/** A longer delay is not a delay of an order: it is not simulated and the order is refused. */
const MAX_ORDER_DELAY_MS = 30_000
/** A price that stands for longer is used, and the order says so. */
const UNCHANGED_PRICE_NOTE_MS = 2 * 60 * 60_000

let closing = false
const waiting = new Set<() => void>()

/** Calls `stop` when the application closes, at once if it is closing already. Returns how to forget it. */
function onClosing(stop: () => void): () => void {
  waiting.add(stop)
  if (closing) stop()
  return () => { waiting.delete(stop) }
}

/** False when the wait was cut short: the order was never matched. */
function waitForDelay(ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => { forget(); resolve(true) }, ms)
    const forget = onClosing(() => { clearTimeout(timer); resolve(false) })
  })
}

/**
 * The application is closing: a paper order still reading its prices or in its delay, now or later, ends as REJECTED
 * before the storage closes, instead of staying PENDING. Back to false only when the application starts.
 */
export function setSimulationClosing(value: boolean): void {
  closing = value
  if (!closing) return
  for (const stop of [...waiting]) stop()
  waiting.clear()
}

/** The house whose prices are read: `commissionAccount` is its account, where it gives one. */
export type SimulationMarketSource = Pick<BettingProvider, 'getMarketData' | 'commissionAccount'>

interface ReadBook {
  market: Market
  selection: Selection
  backOffers: MarketLiquidityLevel[]
  layOffers: MarketLiquidityLevel[]
}

/** RC-D05: why these prices are not a basis for an order. No time, an unreadable one or a future one is not "now". */
function snapshotAgeError(capturedAt: string | undefined): string | undefined {
  const age = Date.now() - Date.parse(capturedAt ?? '')
  if (!(age >= 0)) return 'SIM market snapshot without a reliable time'
  return age > MAX_SNAPSHOT_AGE_MS ? `SIM market snapshot too old: ${age} ms (limit ${MAX_SNAPSHOT_AGE_MS} ms)` : undefined
}

const OF_THE_HOUSE = { status: 'UNSUPPORTED', note: 'lido do adapter da casa' } as const
const ELSEWHERE = { status: 'UNSUPPORTED', note: 'lido do banco local, fora do adapter SIM' } as const
const CAPABILITIES = declareCapabilities({
  balance: ELSEWHERE,
  markets: OF_THE_HOUSE,
  executableSnapshot: OF_THE_HOUSE,
  cancelOrder: { status: 'UNSUPPORTED', note: 'feito pelo ExecutionEngine no banco local (cancelSimulationOrder), ainda sem botão no app' },
  openOrders: ELSEWHERE,
  orderHistory: ELSEWHERE,
  orderStatus: ELSEWHERE,
  settledResult: { status: 'UNSUPPORTED', note: 'calculado pelo SettlementService com o placar e a comissão' }
})

export interface SimulationExecutionAdapter extends OrderReferenceLookup {
  capabilities(): ProviderCapabilities
  placeSimulatedOrder(
    request: PlaceBetRequest,
    bet: BetRecord,
    marketDataSource: SimulationMarketSource
  ): Promise<PlaceBetResult>
}

/** A local paper-trading adapter. It reads a market snapshot but never calls an exchange write API. */
export class StorageBackedSimulationProvider implements SimulationExecutionAdapter {
  readonly bookmaker: Bookmaker
  readonly accountKey: string
  readonly referenceLookupMode = 'SIMULATION' as const

  constructor(
    private readonly storage: StorageManager,
    private readonly sleep: (ms: number) => Promise<boolean> = waitForDelay
  ) {
    const bookmaker = storage.getBookmaker()
    if (!bookmaker) throw new Error('A bookmaker scope is required for simulation')
    this.bookmaker = bookmaker
    this.accountKey = `simulation:${bookmaker}`
  }

  capabilities(): ProviderCapabilities {
    return CAPABILITIES
  }

  async placeSimulatedOrder(
    request: PlaceBetRequest,
    bet: BetRecord,
    marketDataSource: SimulationMarketSource
  ): Promise<PlaceBetResult> {
    if (bet.mode !== 'SIMULATION' || !bet.clientReference || request.clientReference !== bet.clientReference) {
      throw new Error('Simulation placement requires a persisted stable client reference')
    }

    if (request.marketId !== bet.marketId || request.selectionId !== bet.selectionId ||
        request.side !== bet.side || (request.eventId && request.eventId !== bet.eventId)) {
      throw new Error('Simulation request does not match the persisted bet identity')
    }

    const existing = await this.storage.findSimulatedProviderOrdersByReference(bet.clientReference)
    if (existing.length > 1) throw new Error('Ambiguous simulated provider reference; refusing duplicate placement')
    if (existing.length === 1) {
      const previous = existing[0]
      if (previous.bookmaker !== this.bookmaker || previous.accountKey !== this.accountKey ||
          previous.eventId !== bet.eventId || previous.marketId !== bet.marketId ||
          previous.selectionId !== bet.selectionId || previous.side !== bet.side) {
        throw new Error('Client reference already belongs to a different simulated order identity')
      }
      if (previous.execution?.requestedStake !== request.stake || previous.execution?.limitOdds !== request.odds) {
        throw new Error('Client reference already belongs to a simulated order with different stake or limit odds')
      }
      return {
        success: previous.status !== 'REJECTED',
        status: previous.status,
        betId: previous.externalBetId,
        matched: (previous.execution?.matchedStake ?? 0) > 0,
        matchedStake: previous.execution?.matchedStake,
        matchedOdds: previous.execution?.averageMatchedOdds,
        message: 'Ordine paper già registrato; nessun nuovo matching eseguito'
      }
    }

    if (request.stake !== bet.stake || request.odds !== bet.odds) {
      throw new Error('Simulation request stake or limit odds do not match the persisted bet')
    }

    if (this.storage.getBookmaker() !== this.bookmaker) {
      return { success: false, status: 'REJECTED', error: 'SIM bookmaker scope changed before market snapshot' }
    }

    const latencyMs = (await this.storage.getSettings()).simulationLatencyMs
    let book = await this.readBook(request, marketDataSource)
    if ('status' in book) return book
    const houseDelayMs = book.market.orderDelayMs ?? 0
    if (!(houseDelayMs >= 0 && houseDelayMs <= MAX_ORDER_DELAY_MS)) {
      return { success: false, status: 'REJECTED', error: `SIM order delay of ${this.bookmaker} not usable: ${Number.isNaN(houseDelayMs) ? 'not readable' : `${houseDelayMs} ms`}` }
    }
    const delayMs = houseDelayMs + latencyMs
    if (delayMs > 0) {
      // The house holds the order before matching it: what counts is the book it finds then.
      if (!(await this.sleep(delayMs))) {
        return { success: false, status: 'REJECTED', error: `SIM order cancelled during its delay of ${delayMs} ms: the application is closing` }
      }
      book = await this.readBook(request, marketDataSource)
      if ('status' in book) return { ...book, error: `${book.error} (after a delay of ${delayMs} ms)` }
    }
    const { market, selection, backOffers, layOffers } = book

    const snapshotAt = new Date().toISOString()
    const durationSeconds = clampOrderDurationSeconds(request.orderDurationSeconds)
    const expiresAt = new Date(Date.parse(snapshotAt) + durationSeconds * 1000).toISOString()
    const bookSnapshot = {
      marketId: market.id,
      eventId: market.eventId,
      selectionId: selection.id,
      status: market.status,
      capturedAt: market.capturedAt ?? snapshotAt,
      ...(marketDataSource.commissionAccount ? { account: marketDataSource.commissionAccount } : {}),
      ...(delayMs > 0 ? { delayMs } : {}),
      layOffers,
      backOffers
    }
    const match = matchSimulationLimitOrder({ side: request.side, limitOdds: request.odds, stake: request.stake }, bookSnapshot)
    if (match.status === 'REJECTED') {
      return { success: false, status: 'REJECTED', error: match.reason ?? 'SIM market is not tradable' }
    }

    // What the other side risks against the order: too little to rest in the book, so the house gets a take-only order.
    const counterpart = request.side === 'LAY' ? request.stake : request.stake * (request.odds - 1)
    const takeOnly = request.exchangeMode === 'take_only' || counterpart < (market.minRestingCounterpart ?? 0)
    const finalStatus = takeOnly
      ? (match.matchedStake > 0 ? 'ACCEPTED' : 'LAPSED')
      : match.status
    const taken = request.side === 'BACK' ? backOffers : layOffers
    const notes = [
      ...(delayMs > 0 ? [`matched on the prices after a delay of ${delayMs} ms`] : []),
      ...(market.orderDelayMs === undefined && market.inPlay !== false
        ? [market.inPlay ? 'in-play delay of the house not known, not simulated' : 'not known whether the game is in play: a delay of the house would not be simulated']
        : []),
      ...(match.fills.some((fill) => taken.some((level) => level.odds === fill.odds &&
        Date.now() - Date.parse(level.unchangedSince ?? '') > UNCHANGED_PRICE_NOTE_MS))
        ? ['a price taken has not changed for over 2 hours and may no longer be available'] : [])
    ]
    const candidateExternalBetId = `sim-order-${randomUUID()}`
    const saved = await this.storage.saveSimulatedProviderOrder({
      clientReference: bet.clientReference,
      externalBetId: candidateExternalBetId,
      bookmaker: this.bookmaker,
      accountKey: this.accountKey,
      status: finalStatus,
      eventId: bet.eventId,
      marketId: bet.marketId,
      selectionId: bet.selectionId,
      side: bet.side,
      execution: {
        requestedStake: match.requestedStake,
        limitOdds: request.odds,
        bookSnapshot,
        matchedStake: match.matchedStake,
        remainingStake: match.remainingStake,
        averageMatchedOdds: match.averageMatchedOdds,
        snapshotAt,
        expiresAt,
        fills: match.fills
      }
    })
    return {
      success: true,
      status: finalStatus,
      betId: saved.externalBetId,
      matchedOdds: match.averageMatchedOdds,
      matchedStake: match.matchedStake,
      matched: match.matchedStake > 0,
      message: (takeOnly
        ? (match.matchedStake > 0
          ? `SIM take_only matched ${match.matchedStake.toFixed(2)}; unmatched remainder closed`
          : 'SIM take_only found no executable liquidity; order lapsed')
        : (match.status === 'ACCEPTED'
          ? `SIM fully matched: ${match.matchedStake.toFixed(2)}`
          : `SIM partially matched ${match.matchedStake.toFixed(2)}; unmatched ${match.remainingStake.toFixed(2)}`)) + notes.map((note) => `; ${note}`).join('')
    }
  }

  /** One read of the book, with every check; a result = the order is refused. */
  private async readBook(request: PlaceBetRequest, marketDataSource: SimulationMarketSource): Promise<ReadBook | PlaceBetResult> {
    if (closing) return { success: false, status: 'REJECTED', error: 'SIM order cancelled: the application is closing' }
    let market
    let timeout: ReturnType<typeof setTimeout> | undefined
    let forget: (() => void) | undefined
    try {
      market = await Promise.race([
        marketDataSource.getMarketData(request.marketId),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => reject(new Error('market snapshot timed out')), MARKET_SNAPSHOT_TIMEOUT_MS)
          forget = onClosing(() => reject(new Error('the application is closing')))
        })
      ])
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, status: 'REJECTED', error: `SIM market snapshot unavailable: ${message}` }
    } finally {
      if (timeout) clearTimeout(timeout)
      forget?.()
    }

    if (this.storage.getBookmaker() !== this.bookmaker) {
      return { success: false, status: 'REJECTED', error: 'SIM bookmaker scope changed during market snapshot' }
    }
    // RC-B02: the snapshot may take seconds; nothing below waits before the order is stored.
    const blocked = killSwitch.blockMutation('ordem SIM')
    if (blocked) return notSentRejection('KILL_SWITCH', blocked)
    if (!/^(OPEN|ACTIVE|TRADING)$/i.test(market.status)) {
      return { success: false, status: 'REJECTED', error: `SIM matching unsupported for ${this.bookmaker}: no certified tradable executable-size snapshot` }
    }
    if (market.id !== request.marketId || (request.eventId && market.eventId !== request.eventId)) {
      return { success: false, status: 'REJECTED', error: 'SIM market snapshot identity mismatch' }
    }
    if (market.minStake !== undefined && !(request.stake >= market.minStake)) {
      return { success: false, status: 'REJECTED', error: `SIM stake ${request.stake} below the minimum of ${this.bookmaker} (${market.minStake})` }
    }
    const tooOld = snapshotAgeError(market.capturedAt)
    if (tooOld) return { success: false, status: 'REJECTED', error: tooOld }
    const selection = market.selections.find((item) => item.id === request.selectionId)
    if (!selection) return { success: false, status: 'REJECTED', error: 'SIM selection missing from market snapshot' }
    const backOffers = selection.backOffers?.length
      ? selection.backOffers
      : selection.backOdds !== undefined && selection.backAvailable !== undefined
        ? [{ odds: selection.backOdds, available: selection.backAvailable }]
        : []
    const layOffers = selection.layOffers?.length
      ? selection.layOffers
      : selection.layOdds !== undefined && selection.layAvailable !== undefined
        ? [{ odds: selection.layOdds, available: selection.layAvailable }]
        : []
    const offers = request.side === 'BACK' ? backOffers : layOffers
    if (!offers.some((level) => Number.isFinite(level.odds) && level.odds > 1 &&
        Number.isFinite(level.available) && level.available > 0)) {
      return {
        success: false,
        status: 'REJECTED',
        error: `SIM executable liquidity unavailable for ${this.bookmaker}; provider depth is not implemented or certified`
      }
    }
    return { market, selection, backOffers, layOffers }
  }

  async findOrdersByClientReference(reference: string): Promise<ProviderOrderMatch[] | null> {
    const rows = await this.storage.findSimulatedProviderOrdersByReference(reference)
    if (rows.length === 0) return null
    const matches: ProviderOrderMatch[] = []
    for (const row of rows) {
      matches.push({
        clientReference: row.clientReference,
        externalBetId: row.externalBetId,
        bookmaker: row.bookmaker,
        accountKey: row.accountKey,
        status: row.status,
        eventId: row.eventId,
        marketId: row.marketId,
        selectionId: row.selectionId,
        side: row.side,
        matchedStake: row.execution?.matchedStake,
        matchedOdds: row.execution?.averageMatchedOdds
      })
    }
    return matches
  }
}
