import { AccountMemory } from '../execution/accountMemory'
import type { OrderEvidence, OrderEvidenceSource } from '@execution/orderEvidence'
import { orderAudit } from '../execution/orderAudit'
import { isInvalidStake, notSentRejection, refuseAboveMaxLiability } from '@execution/notSent'
import { createHash, randomUUID } from 'crypto'
import { publishedOrderDelay } from '../execution/bookLevels'
import type {
  BetRecord,
  BetSide,
  BettingProvider,
  Game,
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
import { pollReconcileLookup } from '@execution/uncertainOrderReconcile'
import { fourcastersApis, type FourcastersApi } from './FourcastersApi'
import { fourcastersCredentialStores, type FourcastersCredentialStore } from './FourcastersCredentialStore'
import { FOURCASTERS_BRANDS, FOURCASTERS_BRAND_IDS, type FourcastersBrandId } from './brands'
import { americanToDecimal, decimalToAmerican, oppositeDecimal, round2 } from './fourcastersOdds'
import { FOURCASTERS_MIN_BOOK_COUNTERPART } from './fourcastersLimits'
import {
  bestLevelOdds,
  buildFourcastersLeg,
  buildFourcastersMarketId,
  buildFourcastersSelectionId,
  flatLevels,
  gameRoleFor,
  isFlatGameOpen,
  isFourcastersGameTradable,
  isHomeAwaySwapped,
  levelOddsForRisk,
  levelsForOrder,
  parseFourcastersMarketId,
  parseFourcastersScope,
  parseFourcastersSelectionId,
  pickGameForRole,
  resolveFourcastersTarget,
  type FourcastersLevel,
  type FourcastersOrderFields
} from './fourcastersMarkets'
import {
  availableBalance,
  classifyFourcastersBets,
  describeFourcastersPlaceError,
  openBotOdds,
  openBotStake,
  summarizePlaceFills,
  type FourcastersOrderSnapshot
} from './fourcastersOrderStatus'
import { FOURCASTERS_CURRENCY, type FcBetRow, type FcBetsByReference, type FcGame, type FcPlaceResult, type FcResult, type FcSingleOrderbook } from './types'
import type { OrderReferenceLookup, ProviderOrderMatch } from '../execution/OrderReconciliationService'
import { ProviderError, declareCapabilities, unsupported } from '../execution/providerContract'
import type { ProviderCapabilities } from '@bolt-types/index'

const BOOK_CACHE_MS = 5000
/** The simulator waits 3 s for a snapshot: one more attempt, not two. */
const SNAPSHOT_RETRIES = 1

/** Removes binary floating-point noise, not precision: the price is not rounded. */
function withoutNoise(value: number): number {
  return Number(value.toPrecision(12))
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * RC-H04 (D-AMB-4): read-only lookups by userReference after an uncertain POST /session/v3/place.
 * First lookup after 2 s, then 4 lookups 3 s apart (last at ~11 s): covers the documented live
 * matching delay (0.5–10 s, docs.4casters.io place-order "Live delay").
 */
export const FOURCASTERS_LOOKUP_INITIAL_DELAY_MS = 2000
export const FOURCASTERS_LOOKUP_ATTEMPTS = 4
export const FOURCASTERS_LOOKUP_DELAY_MS = 3000

type FourcastersLookup =
  | { kind: 'found'; bets: FcBetsByReference }
  | { kind: 'empty' }
  | { kind: 'failed'; reason: string }

function rowGameId(game: FcBetRow['game']): string | undefined {
  if (!game) return undefined
  if (typeof game === 'string') return game
  return game.id ?? game._id
}

/** Identity of a getBetByUserReference row against the order we sent. */
export function isOwnFourcastersRow(
  row: FcBetRow,
  userReference: string,
  order: { gameID: string; type?: string },
  referenceRequired: boolean
): boolean {
  if (row.userReference === undefined || row.userReference === null) {
    if (referenceRequired) return false
  } else if (row.userReference !== userReference) return false
  if (order.type !== undefined && row.type !== undefined && row.type !== null && row.type !== order.type) return false
  const game = rowGameId(row.game)
  if (game !== undefined && game !== order.gameID) return false
  return true
}

/** O id externo guarda o jogo e o userReference: `<gameID>/<userReference>`. */
export function buildFourcastersBetId(gameID: string, userReference: string): string {
  return `${gameID}/${userReference}`
}

export function parseFourcastersBetId(value: string | undefined): { gameID: string; userReference: string } | undefined {
  const [gameID, userReference] = String(value ?? '').split('/')
  if (!gameID || !userReference || !/^[0-9a-f]{24}$/i.test(gameID)) return undefined
  return { gameID, userReference }
}

/** Risco a enviar: BACK arrisca a stake; LAY arrisca a responsabilidade no lado oposto. */
function riskFor(side: BetSide, stake: number, legDecimal: number): number {
  const risk = side === 'LAY' ? stake / (legDecimal - 1) : stake
  return Math.floor(risk * 100) / 100
}

const CAPABILITIES = declareCapabilities({
  openOrders: { status: 'UNSUPPORTED', note: 'lista de ordens abertas não implementada' },
  orderHistory: { status: 'UNSUPPORTED', note: 'histórico não implementado' }
}, {
  referenceLookup: 'ainda não usada na recuperação automática'
})

export class FourcastersProvider implements BettingProvider, OrderReferenceLookup, OrderEvidenceSource {
  readonly gatesEveryCreate = true as const
  readonly evidenceBy = 'REFERENCE' as const
  readonly brand: FourcastersBrandId
  private readonly label: string
  private readonly api: FourcastersApi
  private readonly store: FourcastersCredentialStore
  private connected = false
  private accountIdentity = ''
  private readonly balanceCacheMs = 30000
  private readonly memories = new AccountMemory(() => ({
    balance: 0,
    balanceFetchedAt: 0,
    bookCache: new Map<string, { at: number; book: FcSingleOrderbook }>()
  }))

  private get memory() {
    return this.memories.of(this.accountIdentity)
  }

  private expiryTimers = new Map<string, ReturnType<typeof setTimeout>>()
  private swapWarned = new Set<string>()
  private readonly sleep: (ms: number) => Promise<void>

  constructor(brand: FourcastersBrandId = 'fourcasters', options: { sleep?: (ms: number) => Promise<void> } = {}) {
    this.sleep = options.sleep ?? delay
    this.brand = brand
    this.label = FOURCASTERS_BRANDS[brand].label
    this.api = fourcastersApis[brand]
    this.store = fourcastersCredentialStores[brand]
  }

  readonly referenceLookupMode = 'REAL' as const

  get bookmaker(): FourcastersBrandId {
    return this.brand
  }

  get accountKey(): string {
    return this.accountIdentity
  }

  get commissionAccount(): string {
    return this.accountIdentity
  }

  createClientReference(request: PlaceBetRequest): string {
    const order = parseFourcastersSelectionId(request.selectionId)
    if (!order) throw new Error(`Não foi possível gerar reference 4casters: seleção inválida`)
    return buildFourcastersBetId(order.gameID, randomUUID().replace(/-/g, ''))
  }

  async findOrdersByClientReference(reference: string): Promise<ProviderOrderMatch[] | null | undefined> {
    const parsed = parseFourcastersBetId(reference)
    if (!parsed || !this.accountKey) return undefined
    const bets = await this.api.betsByReference(parsed.userReference, parsed.gameID)
    if (bets === undefined) return undefined
    const count = bets.unmatched.length + bets.matched.length + bets.graded.length
    // Empty = nothing found yet, not proof of rejection: the reconciliation service keeps the row UNKNOWN.
    if (count === 0) return null
    // RC-H04: rows that contradict our userReference or game make the lookup unreliable (fail closed).
    const own = (row: FcBetRow, required: boolean) => isOwnFourcastersRow(row, parsed.userReference, { gameID: parsed.gameID }, required)
    if (!bets.unmatched.every((row) => own(row, true)) || !bets.matched.every((row) => own(row, true)) ||
      !bets.graded.every((row) => own(row, false))) return undefined
    const status = bets.unmatched.length > 0 ? 'UNMATCHED' : 'ACCEPTED'
    return [{
      clientReference: reference,
      externalBetId: buildFourcastersBetId(parsed.gameID, parsed.userReference),
      bookmaker: this.bookmaker,
      accountKey: this.accountKey,
      status
    }]
  }

  /** The number of an order is built from our own userReference: there is no other way to ask for it. */
  async readOrderEvidence(bet: Readonly<BetRecord>, externalBetId?: string): Promise<OrderEvidence | null | undefined> {
    const reference = bet.clientReference ?? ''
    const parsed = parseFourcastersBetId(reference)
    const order = parseFourcastersSelectionId(bet.selectionId)
    if (!this.connected || !parsed || !order || order.gameID !== parsed.gameID || !this.accountKey) return undefined
    if (externalBetId && externalBetId !== reference) return undefined
    const lookup = await this.lookupOwnBets(parsed.userReference, order)
    if (lookup.kind === 'failed') return undefined
    if (lookup.kind === 'empty') return null
    const snapshot = classifyFourcastersBets(lookup.bets, bet.side)
    return {
      clientReference: reference,
      externalBetId: reference,
      bookmaker: this.bookmaker,
      accountKey: this.accountKey,
      status: lookup.bets.unmatched.length > 0 && snapshot.matchedStake === 0 ? 'UNMATCHED' : 'ACCEPTED',
      matchedStake: snapshot.matchedStake,
      remainingStake: snapshot.remainingStake,
      matchedOdds: snapshot.matchedOdds
    }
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
    this.accountIdentity = ''
    if (!this.store.hasStoredCredentials()) {
      this.connected = false
      throw new ProviderError('NOT_CONFIGURED', `Informe a API Key da ${this.label} em Configurações.`)
    }
    const me = await this.api.me()
    if (!me.ok) {
      this.connected = false
      throw new ProviderError('LOGIN_FAILED', `Login ${this.label} recusado: ${me.error}`)
    }
    if (me.data.closed || me.data.isLocked) {
      this.connected = false
      throw new ProviderError('LOGIN_FAILED', `Conta ${this.label} fechada ou bloqueada.`)
    }
    this.connected = true
    // The account is stored with every order and never expires: a user name is kept only as a fingerprint.
    this.accountIdentity = me.data.id
      ? String(me.data.id)
      : me.data.username ? `user-sha256:${createHash('sha256').update(String(me.data.username)).digest('hex').slice(0, 16)}` : ''
    const memory = this.memory
    memory.balance = availableBalance(me.data)
    memory.balanceFetchedAt = Date.now()
    logger.info(
      `${this.label} conectada (${me.data.username ?? 'conta'}) — saldo ${FOURCASTERS_CURRENCY} ${memory.balance.toFixed(2)}`,
      'FourcastersProvider'
    )
  }

  async disconnect(): Promise<void> {
    const memory = this.memory
    this.connected = false
    this.accountIdentity = ''
    memory.bookCache.clear()
    for (const timer of this.expiryTimers.values()) clearTimeout(timer)
    this.expiryTimers.clear()
  }

  /** Saldo disponível para apostar (USD). */
  async getBalance(): Promise<number> {
    const memory = this.memory
    const now = Date.now()
    if (memory.balanceFetchedAt > 0 && now - memory.balanceFetchedAt < this.balanceCacheMs) return memory.balance
    const me = await this.api.me()
    if (me.ok) {
      memory.balance = availableBalance(me.data)
      memory.balanceFetchedAt = now
    } else {
      logger.warning(`${this.label}: falha ao ler saldo — ${me.error}`, 'FourcastersProvider')
    }
    return memory.balance
  }

  invalidateBalanceCache(): void {
    this.memory.balanceFetchedAt = 0
  }

  clearMarketCache(): void {
    this.memory.bookCache.clear()
  }

  async getMarkets(eventId: string): Promise<Market[]> {
    const rootId = await this.resolveRootGameId(eventId)
    if (!rootId) return []
    const book = await this.loadBook(rootId)
    const games = [book?.game, ...(book?.childGames ?? []), ...(book?.propGames ?? [])].filter(
      (game): game is FcGame => Boolean(game)
    )
    return games.map((game) => ({
      id: game.id,
      eventId,
      name: `${game.league ?? ''} ${game.periodName ?? ''}`.trim() || game.id,
      type: '4CASTERS',
      status: isFourcastersGameTradable(game) ? 'OPEN' : 'SUSPENDED',
      selections: []
    }))
  }

  /**
   * RC-D03: the offers that an order would take now, read at every call (never from the cache). The market id does not
   * say which game has the market now (before the start, or live): the book of the root game does. Both sides are in
   * the convention of OpenBot: a LAY is the same order seen from the other side (price D/(D−1), size = its winnings).
   */
  async getMarketData(marketId: string): Promise<Market> {
    if (!this.connected) throw new ProviderError('NOT_CONNECTED', `${this.label} desconectada`)
    const ref = parseFourcastersScope(marketId)
    if (!ref) throw new ProviderError('NOT_FOUND', `Mercado ${this.label} ${marketId} inválido`)
    const known = this.localGame(ref.rootGameID)
    if (!known) throw new ProviderError('NOT_FOUND', `${this.label}: jogo ${ref.rootGameID} não identificado`)

    const root = await this.api.singleOrderbook(ref.rootGameID, SNAPSHOT_RETRIES)
    if (root?.game?.id !== ref.rootGameID) {
      throw new ProviderError('DATA_UNAVAILABLE', `${this.label}: leitura do jogo ${ref.rootGameID} falhou`)
    }
    const { game: picked, live } = pickGameForRole(root, gameRoleFor(ref.scope, isHomeAwaySwapped(root.game, known)))
    if (!picked?.id) throw new ProviderError('NOT_FOUND', `${this.label}: mercado ${marketId} não listado`)
    const readAt = new Date().toISOString()
    const game = await this.api.orderbook(picked.id, SNAPSHOT_RETRIES)
    if (!game) throw new ProviderError('DATA_UNAVAILABLE', `${this.label}: leitura do livro ${picked.id} falhou`)
    // Live, it is not known whether the line counts the goals already scored: both answers must say "not live".
    if (ref.scope.kind === 'handicap' && (live || picked.live !== false || game.live !== false)) {
      throw new ProviderError('NOT_FOUND', `${this.label}: handicap ao vivo ainda não é operado`)
    }

    const offers = (levels: FourcastersLevel[], side: BetSide): MarketLiquidityLevel[] =>
      levels.map(({ odds, risk }) => {
        const decimal = americanToDecimal(odds)
        return { odds: withoutNoise(openBotOdds(decimal, side)), available: withoutNoise(openBotStake(risk, decimal, side)) }
      })
    const inPlay = live || picked.live === true || game.live === true
    return {
      id: marketId,
      eventId: String(known.id),
      capturedAt: readAt,
      inPlay,
      ...(inPlay ? publishedOrderDelay(game.liveDelayMs) : {}),
      minRestingCounterpart: FOURCASTERS_MIN_BOOK_COUNTERPART,
      name: marketId,
      type: '4CASTERS',
      status: isFourcastersGameTradable(picked) && isFlatGameOpen(game, Date.now()) ? 'OPEN' : 'SUSPENDED',
      selections: [...flatLevels(game, ref.scope)].map(([id, levels]) => ({
        id,
        name: id,
        backOffers: offers(levels, 'BACK'),
        layOffers: offers(levels, 'LAY')
      }))
    }
  }

  /** The game linked to a 4casters game; undefined when there is none, or more than one. */
  private localGame(rootGameID: string): Game | undefined {
    const games = futoddsClient.getKnownGames().filter(
      (game) => (game.fourcastersGameId ?? futoddsClient.getFourcastersLink(game.fixtureId)?.eventId) === rootGameID
    )
    return games.length === 1 ? games[0] : undefined
  }

  async resolveMarketSelection(
    eventId: string,
    marketKey: string,
    selectionTemplate: string,
    side: BetSide,
    context?: MarketResolveContext
  ): Promise<{ market: Market; selectionId: string; selectionName: string; odds: number } | null> {
    const target = resolveFourcastersTarget(marketKey, selectionTemplate, context)
    if (!target) {
      logger.warning(`Mercado ${marketKey} / ${selectionTemplate} não tem tradução na ${this.label}`, 'FourcastersProvider')
      return null
    }

    const rootId = await this.resolveRootGameId(eventId)
    if (!rootId) return null
    const book = await this.loadBook(rootId)
    if (!book?.game) return null

    const swapped = isHomeAwaySwapped(book.game, context)
    if (swapped && !this.swapWarned.has(rootId)) {
      this.swapWarned.add(rootId)
      logger.warning(
        `${this.label} ${rootId}: casa/visitante invertidos em relação ao Futodds — o bot ajusta os lados`,
        'FourcastersProvider'
      )
    }

    const { game: picked, live } = pickGameForRole(book, gameRoleFor(target, swapped))
    if (!picked) {
      logger.warning(`${this.label} ${rootId}: mercado ${target.marketKey} não listado`, 'FourcastersProvider')
      return null
    }
    if (live && target.kind === 'handicap') {
      logger.warning(
        `${this.label} ${rootId}: handicap ao vivo ainda não é operado (contagem do placar não confirmada)`,
        'FourcastersProvider'
      )
      return null
    }
    const game = picked.id === rootId ? picked : (await this.loadBook(picked.id, true))?.game
    if (!isFourcastersGameTradable(game)) {
      logger.warning(`${this.label} ${picked.id}: ${target.marketKey} fechado agora`, 'FourcastersProvider')
      return null
    }

    const leg = buildFourcastersLeg(target, side, game, swapped)
    if (!leg) {
      logger.warning(
        `${this.label} ${game.id}: ${target.marketKey} / ${target.selectionName} não listado`,
        'FourcastersProvider'
      )
      return null
    }
    const best = bestLevelOdds(leg.levels)
    if (best === undefined) {
      logger.warning(
        `Sem liquidez ${this.label} para ${target.marketKey} · ${target.selectionName} (${side === 'LAY' ? 'contra' : 'a favor'})`,
        'FourcastersProvider'
      )
      return null
    }

    const odds = round2(openBotOdds(americanToDecimal(best), side))
    const marketId = buildFourcastersMarketId(rootId, target)
    const selectionId = buildFourcastersSelectionId(leg)
    logger.info(
      `${this.label} ${game.id}${live ? ' (ao vivo)' : ''}: ${target.marketKey} · ${target.selectionName} ${side === 'LAY' ? 'contra' : 'a favor'} @ ${odds} (${best > 0 ? '+' : ''}${best})`,
      'FourcastersProvider'
    )
    return {
      market: {
        id: marketId,
        eventId,
        name: target.marketKey,
        type: target.marketKey,
        status: 'OPEN',
        selections: [
          {
            id: selectionId,
            name: target.selectionName,
            backOdds: side === 'BACK' ? odds : undefined,
            layOdds: side === 'LAY' ? odds : undefined
          }
        ]
      },
      selectionId,
      selectionName: target.selectionName,
      odds
    }
  }

  /** Odd americana para a ordem: no "só tomar" a pior oferta que cobre o risco; senão a odd do sinal. */
  private pickOrderOdds(
    request: PlaceBetRequest,
    stake: number,
    takeOnly: boolean,
    levels: FourcastersLevel[]
  ): number | undefined {
    const requestedLeg = request.side === 'LAY' ? oppositeDecimal(request.odds) : request.odds
    if (!takeOnly) return decimalToAmerican(requestedLeg)
    let quoted = levelOddsForRisk(levels, riskFor(request.side, stake, requestedLeg)) ?? bestLevelOdds(levels)
    if (quoted !== undefined && request.side === 'LAY') {
      // O risco do LAY depende da odd: refaz com a odd encontrada.
      quoted = levelOddsForRisk(levels, riskFor(request.side, stake, americanToDecimal(quoted))) ?? quoted
    }
    return quoted
  }

  async placeBet(request: PlaceBetRequest): Promise<PlaceBetResult> {
    if (!this.connected) {
      return notSentRejection('SESSION_UNAVAILABLE', `${this.label} desconectada`)
    }
    if (isInvalidStake(request.stake)) {
      return notSentRejection('INVALID_STAKE', `Stake inválida para a ${this.label}`)
    }
    const order = parseFourcastersSelectionId(request.selectionId)
    if (!order) {
      return notSentRejection('SELECTION_INCOMPLETE', `Seleção ${this.label} incompleta`)
    }
    const suppliedReference = parseFourcastersBetId(request.clientReference)
    if (request.clientReference && (!suppliedReference || suppliedReference.gameID !== order.gameID)) {
      return notSentRejection('CLIENT_REFERENCE_INVALID', `Client reference ${this.label} non coerente con il gameID`)
    }

    const takeOnly = normalizeExchangeMode(request.exchangeMode) === 'take_only'
    const stake = Math.floor(request.stake * 100) / 100
    let levels: FourcastersLevel[] = []
    if (takeOnly) {
      const game = (await this.loadBook(order.gameID, true))?.game
      levels = game ? levelsForOrder(game, order) ?? [] : []
      if (levels.length === 0) {
        return notSentRejection('NO_PRICE_AVAILABLE', `Sem liquidez na ${this.label} agora`)
      }
    }

    const american = this.pickOrderOdds(request, stake, takeOnly, levels)
    if (american === undefined || !Number.isFinite(american)) {
      return notSentRejection('INVALID_ODDS', `Odd inválida para a ${this.label}`)
    }
    const legDecimal = americanToDecimal(american)
    const orderOdds = round2(openBotOdds(legDecimal, request.side))
    if (!isOddInRange(orderOdds, request.minOdds, request.maxOdds)) {
      return notSentRejection(
        'ODDS_OUT_OF_RANGE',
        `Odd ${orderOdds.toFixed(2)} fora da faixa ${formatOddRangeExpected(request.minOdds, request.maxOdds)}`
      )
    }
    const tooRisky = await refuseAboveMaxLiability(request, openBotOdds(legDecimal, request.side), stake)
    if (tooRisky) return tooRisky
    const risk = riskFor(request.side, stake, legDecimal)
    if (!(risk > 0)) {
      return notSentRejection('STAKE_ROUNDS_TO_ZERO', `Stake zerada após conversão para a ${this.label}`)
    }

    const duration = clampOrderDurationSeconds(request.orderDurationSeconds)
    const send = (fillOnly: boolean) => {
      const userReference = suppliedReference?.userReference ?? randomUUID().replace(/-/g, '')
      logger.info(
        `${this.label} ${fillOnly ? 'só tomar' : `tomar e deixar por ${duration}s`} — ${order.type} ${order.side}${
          order.number !== undefined ? ` ${order.number}` : ''
        } @ ${american > 0 ? '+' : ''}${american} (odd ${orderOdds.toFixed(2)}), risco ${FOURCASTERS_CURRENCY} ${risk.toFixed(2)}`,
        'FourcastersProvider'
      )
      return this.api
        .placeOrder({
          gameID: order.gameID,
          type: order.type,
          side: order.side,
          market: order.market,
          number: order.number,
          odds: american,
          bet: risk,
          orderType: fillOnly ? 'fillAndKill' : 'limit',
          // Rede de segurança se o app fechar antes do timer do bot cancelar o restante.
          expirationMinutes: fillOnly ? undefined : Math.max(1, Math.ceil(duration / 60)),
          userReference
        })
        // A rejected promise is not proof that nothing was sent: treated as an uncertain outcome.
        .catch((err: unknown): FcResult<FcPlaceResult> => ({ ok: false, status: 0, error: err instanceof Error ? err.message : String(err) }))
        .then((placed) => ({ placed, userReference }))
    }

    let fillOnly = takeOnly
    const counterpart = risk * (legDecimal - 1)
    if (!fillOnly && counterpart < FOURCASTERS_MIN_BOOK_COUNTERPART) {
      logger.warning(
        `${this.label}: o outro lado arriscaria ${FOURCASTERS_CURRENCY} ${counterpart.toFixed(2)} (mínimo ${FOURCASTERS_MIN_BOOK_COUNTERPART} para ficar no livro) — enviando como só tomar`,
        'FourcastersProvider'
      )
      fillOnly = true
    }
    // RC-H04 (M-1, DT-007): `rejected_order_too_small` não está no enum documentado de errorType e a recusa
    // não garante que nada entrou. Nunca se reenvia automaticamente (nem como "só tomar"): o erro por ordem
    // segue o ramo comum abaixo (REJECTED sem evidência certa → UNKNOWN no engine, sem retry).
    const { placed, userReference } = await send(fillOnly)
    function betId(): string {
      return buildFourcastersBetId(order!.gameID, userReference)
    }

    if (!placed.ok) {
      if (placed.notSent) {
        // Falhou antes de chegar à rede (credenciais/login): prova de que nada foi enviado.
        return notSentRejection(placed.blockedReason ?? 'SESSION_UNAVAILABLE', `${this.label}: ${placed.error}`)
      }
      // RC-H04 (D-AMB-4): sem resposta conclusiva da 4casters (rede, timeout, 4xx/5xx, resposta sem
      // createdSessions) a ordem pode ter entrado. Nunca REJECTED, nunca reenviada: só consultas por userReference.
      await this.sleep(FOURCASTERS_LOOKUP_INITIAL_DELAY_MS)
      const poll = await pollReconcileLookup(
        async () => {
          const found = await this.lookupOwnBets(userReference, order)
          if (found.kind === 'found') return found
          if (found.kind === 'empty') return null
          return undefined
        },
        { attempts: FOURCASTERS_LOOKUP_ATTEMPTS, delayMs: FOURCASTERS_LOOKUP_DELAY_MS, sleep: this.sleep }
      )
      const lookup: FourcastersLookup = poll.outcome === 'found'
        ? poll.value
        : poll.outcome === 'not-found' ? { kind: 'empty' } : { kind: 'failed', reason: 'consulta por userReference indisponível' }
      return this.resolveUncertainPlacement(betId(), lookup, request, fillOnly, duration, orderOdds,
        `${placed.status ? `HTTP ${placed.status}` : 'sem resposta'}: ${placed.error}`)
    }

    const result = placed.data
    if (result.error !== undefined) {
      return {
        success: false,
        status: 'REJECTED',
        error: describeFourcastersPlaceError(
          result.error,
          'errorType' in result ? result.errorType : undefined,
          this.label
        )
      }
    }
    this.invalidateBalanceCache()

    const fills = summarizePlaceFills(result.matched, request.side)
    const open = Boolean(result.unmatched?.orderID)
    if (!open && fills.matchedStake === 0 && !(Array.isArray(result.matched) && result.matched.length === 0)) {
      // FU-R02-D: nothing left in the book, and the answer does not say that nothing was matched.
      return this.closedWithoutAmount(betId())
    }
    const snapshot: FourcastersOrderSnapshot = {
      status: fills.matchedStake !== 0 ? 'ACCEPTED' : open ? 'UNMATCHED' : 'LAPSED',
      open,
      matchedStake: fills.matchedStake,
      // Nothing can rest in the book: a take-only order, or 4casters says that there is no open part.
      remainingStake: !open && (fillOnly || result.unmatched === null) ? 0 : undefined,
      matchedOdds: fills.matchedOdds,
      reason: fills.matchedStake !== 0 || open ? '' : 'sem liquidez na odd pedida'
    }
    if (open && !fillOnly) this.scheduleExpiry(betId(), duration)
    return this.toPlaceBetResult(betId(), snapshot, orderOdds)
  }

  /**
   * Read-only lookup of the rows for our userReference in the order's game, with identity check:
   * every row must carry our userReference (graded rows, which the docs list without it, must not
   * contradict it), our market type and our game. Any contradicting row = ambiguous (fail closed).
   */
  private async lookupOwnBets(userReference: string, order: FourcastersOrderFields): Promise<FourcastersLookup> {
    let bets: FcBetsByReference | undefined
    try {
      bets = await this.api.betsByReference(userReference, order.gameID)
    } catch {
      bets = undefined
    }
    if (bets === undefined) return { kind: 'failed', reason: 'consulta por userReference indisponível' }
    const rows = [
      ...bets.unmatched.map((row) => ({ row, referenceRequired: true })),
      ...bets.matched.map((row) => ({ row, referenceRequired: true })),
      ...bets.graded.map((row) => ({ row, referenceRequired: false }))
    ]
    if (rows.length === 0) return { kind: 'empty' }
    const foreign = rows.some(({ row, referenceRequired }) => !isOwnFourcastersRow(row, userReference, order, referenceRequired))
    if (foreign) return { kind: 'failed', reason: 'linhas sem identidade completa (userReference, tipo ou jogo)' }
    return { kind: 'found', bets }
  }

  /** Outcome of an uncertain placement: the order found by the lookup, otherwise UNKNOWN (never REJECTED). */
  private resolveUncertainPlacement(
    betId: string,
    lookup: FourcastersLookup,
    request: PlaceBetRequest,
    fillOnly: boolean,
    duration: number,
    orderOdds: number,
    reason: string
  ): PlaceBetResult {
    if (lookup.kind === 'found') {
      logger.info(`${this.label}: ordem ${betId} encontrada por userReference após resultado incerto (${reason})`, 'FourcastersProvider')
      this.invalidateBalanceCache()
      const snapshot = classifyFourcastersBets(lookup.bets, request.side)
      if (!snapshot.open && (snapshot.status === 'UNKNOWN' || (snapshot.status === 'LAPSED' && lookup.bets.matched.length + lookup.bets.graded.length > 0))) {
        return this.closedWithoutAmount(betId)
      }
      if (snapshot.open && !fillOnly) this.scheduleExpiry(betId, duration)
      // A part is still in the book; how much was matched is read later.
      if (snapshot.status === 'UNKNOWN') return { success: true, status: 'UNMATCHED', betId, matched: false }
      return this.toPlaceBetResult(betId, snapshot, orderOdds)
    }
    const why = lookup.kind === 'empty'
      ? 'nenhuma linha por userReference (lista vazia não prova recusa)'
      : lookup.reason
    logger.warning(
      `${this.label}: resultado incerto (${reason}); ${why}; sem novo envio, reference ${betId} para reconciliação`,
      'FourcastersProvider'
    )
    // betId = our own reference (gameID/userReference), kept as before for the read-only reconciliation.
    return {
      success: false,
      status: 'UNKNOWN',
      betId,
      error: `Resultado incerto da ${this.label} (${reason}). Confira em Minhas apostas; o bot não repete esta entrada (reference ${betId}).`
    }
  }

  /** Closed at the bookmaker, matched amount not readable: uncertain, resolved only by reads. */
  private closedWithoutAmount(betId: string): PlaceBetResult {
    logger.warning(`${this.label}: ordem ${betId} encerrada sem quantidade casada legível; reconciliação por userReference`, 'FourcastersProvider')
    return { success: false, status: 'UNKNOWN', betId, error: `A ${this.label} encerrou a ordem sem informar quanto foi casado. Confira em Minhas apostas; o bot não repete esta entrada (reference ${betId}).` }
  }

  private toPlaceBetResult(betId: string, snapshot: FourcastersOrderSnapshot, orderOdds: number): PlaceBetResult {
    switch (snapshot.status) {
      case 'ACCEPTED':
      case 'SETTLED':
        return {
          success: true,
          status: snapshot.status,
          betId,
          matchedOdds: snapshot.matchedOdds ?? orderOdds,
          matchedStake: snapshot.matchedStake,
          remainingStake: snapshot.remainingStake,
          matched: true
        }
      case 'UNMATCHED':
        return { success: true, status: 'UNMATCHED', betId, matched: false }
      case 'LAPSED':
        return { success: true, status: 'LAPSED', betId, message: snapshot.reason, matched: false, matchedStake: 0 }
      case 'VOIDED':
        return { success: true, status: 'VOIDED', betId, message: snapshot.reason, matched: false }
      default:
        return { success: false, status: 'REJECTED', betId, error: snapshot.reason || 'Ordem falhou' }
    }
  }

  /** Duração da ordem: o bot cancela o restante quando o tempo acaba. */
  private scheduleExpiry(betId: string, seconds: number): void {
    const previous = this.expiryTimers.get(betId)
    if (previous) clearTimeout(previous)
    const account = this.accountIdentity
    const timer = setTimeout(() => {
      this.expiryTimers.delete(betId)
      if (this.accountIdentity !== account) {
        logger.warning(`${this.label} ordem ${betId}: a conta mudou, restante não cancelado — confira no site`, 'FourcastersProvider')
        return
      }
      void this.cancelIfOpen(betId, 'tempo da ordem esgotado')
    }, seconds * 1000)
    this.expiryTimers.set(betId, timer)
  }

  async cancelIfOpen(betId: string, why: string): Promise<boolean> {
    const ref = parseFourcastersBetId(betId)
    if (!ref) return false
    const bets = await this.api.betsByReference(ref.userReference, ref.gameID)
    if (!bets || !classifyFourcastersBets(bets, 'BACK').open) return false
    const result = await orderAudit.cancel(`${this.label} cancelByReference`, () => this.api.cancelByReference(ref.gameID, ref.userReference))
    if (result.ok) {
      logger.info(`${this.label} ordem ${ref.userReference}: restante não casado cancelado (${why})`, 'FourcastersProvider')
      this.invalidateBalanceCache()
    } else {
      logger.warning(`${this.label} ordem ${ref.userReference}: falha ao cancelar — ${result.error}`, 'FourcastersProvider')
    }
    return result.ok
  }

  async cancelBet(betId: string): Promise<boolean> {
    const ref = parseFourcastersBetId(betId)
    if (!ref) return false
    return (await this.api.cancelByReference(ref.gameID, ref.userReference)).ok
  }

  async getOpenBets(): Promise<BetRecord[]> {
    return unsupported(this.bookmaker, 'openOrders', this.capabilities())
  }

  async getBetHistory(): Promise<BetRecord[]> {
    return unsupported(this.bookmaker, 'orderHistory', this.capabilities())
  }

  async readOrder(betId: string, side: BetSide): Promise<FourcastersOrderSnapshot | null> {
    const ref = parseFourcastersBetId(betId)
    if (!ref) return null
    const bets = await this.api.betsByReference(ref.userReference, ref.gameID)
    return bets ? classifyFourcastersBets(bets, side) : null
  }

  private async resolveRootGameId(eventId: string): Promise<string | undefined> {
    const known = futoddsClient.getKnownGames().find((game) => String(game.id) === String(eventId))
    const fromCache = known?.fourcastersGameId ?? futoddsClient.getFourcastersLink(known?.fixtureId)?.eventId
    if (fromCache) return fromCache

    const token = await authManager.getStoredToken()
    if (token) {
      await futoddsClient.enrichHouseLinks(deriveLinksEndpoint(loadConfig().futoddsApiEndpoint), token)
    }
    const refreshed = futoddsClient.getKnownGames().find((game) => String(game.id) === String(eventId))
    return futoddsClient.getFourcastersLink(refreshed?.fixtureId)?.eventId
  }

  private async loadBook(gameID: string, fresh = false): Promise<FcSingleOrderbook | undefined> {
    const memory = this.memory
    const cached = memory.bookCache.get(gameID)
    if (!fresh && cached && Date.now() - cached.at < BOOK_CACHE_MS) return cached.book
    const book = await this.api.singleOrderbook(gameID)
    if (book) memory.bookCache.set(gameID, { at: Date.now(), book })
    return book
  }
}

export const fourcastersProviders = Object.fromEntries(
  FOURCASTERS_BRAND_IDS.map((brand) => [brand, new FourcastersProvider(brand)])
) as Record<FourcastersBrandId, FourcastersProvider>

export const fourcastersProvider = fourcastersProviders.fourcasters
