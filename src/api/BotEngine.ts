import { authManager } from '@auth/index'
import { getActiveProvider, getActiveBookmaker } from './activeProvider'
import { resolveMarketDisplayName } from '@betfair/betfairMarketCatalog'
import { findMagicMarketDefinition } from '@magicmarkets/magicMarketCatalog'
import {
  isDynamicScoreMarket,
  resolveDynamicScoreMarket
} from '@betfair/dynamicScoreMarket'
import { futoddsClient } from '@futodds/index'
import { strategyEngine } from '@strategies/index'
import { executionEngine, riskManager, settlementService } from '@execution/index'
import { buildBetScopeKey } from '@execution/betScope'
import { killSwitch } from '@execution/killSwitch'
import { storageManager } from '@storage/index'
import { tipsService } from '@tips/index'
import { logger } from '@logging/index'
import type { AppSettings, Bookmaker, Game, Signal } from '@bolt-types/index'
import {
  bookmakerLabel,
  currencyLabel,
  houseGameLink,
  isApiExchange,
  isFourcastersFamily,
  usesHouseLinks
} from '@bolt-types/houses'
import { betLiability } from '@execution/RiskManager'
import { findBetdexMarketDefinition } from '@betdex/betdexMarketCatalog'
import { findFourcastersMarketDefinition } from '@fourcasters/fourcastersMarketCatalog'
import { findBetionalMarketDefinition } from '../betional/betionalMarketCatalog'

function withHouseEventId(game: Game, house: Bookmaker | null): Game {
  if (house === 'betional') {
    const betionalEventId = game.betionalEventId ?? futoddsClient.getBetionalLink(game.fixtureId)?.eventId
    const betionalEventUrl = game.betionalEventUrl ?? futoddsClient.getBetionalLink(game.fixtureId)?.url
    return betionalEventId ? { ...game, betionalEventId, betionalEventUrl } : game
  }
  if (house === 'betdex') {
    const betdexEventId = game.betdexEventId ?? futoddsClient.getBetdexLink(game.fixtureId)?.eventId
    return betdexEventId ? { ...game, betdexEventId } : game
  }
  if (isFourcastersFamily(house)) {
    const fourcastersGameId = game.fourcastersGameId ?? futoddsClient.getFourcastersLink(game.fixtureId)?.eventId
    return fourcastersGameId ? { ...game, fourcastersGameId } : game
  }
  const magicEventId = game.magicEventId ?? futoddsClient.getMagicLink(game.fixtureId)?.eventId
  return magicEventId ? { ...game, magicEventId } : game
}

function onlyHouseLinkedGames(games: Game[], house: Bookmaker | null): Game[] {
  return games
    .map((game) => withHouseEventId(game, house))
    .filter((game) => Boolean(houseGameLink(game, house).id))
}

/**
 * RC-D05: in play a paper order waits the delay of the house. Past this time the signals not executed yet are left to
 * the next cycle, which evaluates score and minute again.
 */
const MAX_SIMULATED_ORDERS_MS = 30_000

export class BotEngine {
  private running = false
  /** Changes at every stop: an order asked before it must not leave after a new start. */
  private stops = 0
  /** Signals the last cycle had no time for: they go first in the next one. */
  private leftOver: string[] = []
  private cycleInFlight = false
  private futoddsEndpoint = ''
  private settings: AppSettings | null = null

  isRunning(): boolean {
    return this.running
  }

  async start(futoddsEndpoint: string, settings: AppSettings): Promise<void> {
    if (this.running) return

    this.futoddsEndpoint = futoddsEndpoint
    this.settings = settings
    this.running = true

    const strategies = await storageManager.getStrategies()
    strategyEngine.loadStrategies(strategies)

    await getActiveProvider().connect()

    const token = await authManager.getStoredToken()
    if (!token) {
      this.running = false
      logger.warning('Bot não iniciado — token Futodds ausente', 'BotEngine')
      return
    }

    futoddsClient.startPolling(
      futoddsEndpoint,
      token,
      settings.futoddsPollInterval,
      (games) => void this.runCycle(games)
    )

    logger.info('Bot iniciado', 'BotEngine')
  }

  stop(): void {
    this.running = false
    this.stops++
    futoddsClient.stopPolling()
    logger.info('Bot parado', 'BotEngine')
  }

  /** RC-B02: no new cycle or order while the kill switch is on; the bot must be started again. */
  private stopOnKillSwitch(): boolean {
    if (!killSwitch.isActive()) return false
    if (this.running) {
      logger.warning('Kill switch ativo — bot parado', 'BotEngine')
      this.stop()
    }
    return true
  }

  /** RC-A01: also asked for every order, because the authorization can be lost or suspended during a cycle. */
  private notAuthorized(): string | null {
    if (authManager.isAuthorized()) return null
    return authManager.getSession().suspended ? 'verificação Futodds suspensa' : 'autorização Futodds inválida'
  }

  async runCycle(games: import('@bolt-types/index').Game[]): Promise<void> {
    if (!this.running || !this.settings) return
    if (this.stopOnKillSwitch()) return
    if (this.cycleInFlight) {
      logger.debug('Ciclo anterior ainda em execução — ignorando poll sobreposto', 'BotEngine')
      return
    }

    this.cycleInFlight = true
    const stops = this.stops
    const stopped = (): boolean => this.stops !== stops

    try {
      if (!authManager.isAuthorized()) {
        logger.warning(`Ciclo ignorado — ${this.notAuthorized()}`, 'BotEngine')
        return
      }

      const upcomingGames = futoddsClient.getCachedUpcomingGames()
      const house = getActiveBookmaker()
      const linkedOnly = usesHouseLinks(house)
      const evalLive = linkedOnly ? onlyHouseLinkedGames(games, house) : games
      const evalUpcoming = linkedOnly ? onlyHouseLinkedGames(upcomingGames, house) : upcomingGames
      const skippedUnlinked =
        linkedOnly ? games.length + upcomingGames.length - evalLive.length - evalUpcoming.length : 0

      logger.info(
        `Ciclo Futodds: ${games.length} ao vivo, ${upcomingGames.length} futuro(s) em cache${
          linkedOnly
            ? ` — ${bookmakerLabel(house)}: ${evalLive.length} ao vivo / ${evalUpcoming.length} futuro(s) com event_id${
                skippedUnlinked > 0 ? ` (${skippedUnlinked} sem link ignorado(s))` : ''
              }`
            : ''
        }`,
        'BotEngine'
      )
      if (evalLive.length === 0 && evalUpcoming.length === 0) {
        logger.info(
          linkedOnly
            ? `Nenhum jogo com event_id ${bookmakerLabel(house)} — nenhuma estratégia será avaliada`
            : 'Futodds retornou 0 jogos — nenhuma estratégia será avaliada',
          'BotEngine'
        )
      }

      getActiveProvider().clearMarketCache()
      await storageManager.upsertGames(games)

      const settledCount = await settlementService.settleOpenBets(storageManager, games)
      if (settledCount > 0) {
        logger.info(`${settledCount} aposta(s) liquidada(s) neste ciclo`, 'BotEngine')
      }

      const balance = await getActiveProvider().getBalance()
      await tipsService.disableTipsAlreadyUsedInBets()
      const tips = await storageManager.getTips()
      strategyEngine.syncEntriesFromStats(await storageManager.getStrategyEntryStats())
      const signals = await strategyEngine.generateSignals(
        evalLive,
        balance,
        this.settings,
        async (eventId, marketKey, selectionTemplate, side, teams) => {
          const resolved = await getActiveProvider().resolveMarketSelection(
            eventId,
            marketKey,
            selectionTemplate,
            side,
            teams
          )
          if (!resolved) return null

          let displayKey = marketKey
          if (isDynamicScoreMarket(marketKey)) {
            displayKey =
              resolveDynamicScoreMarket(
                marketKey,
                teams?.homeScore ?? 0,
                teams?.awayScore ?? 0
              )?.marketKey ?? marketKey
          }

          const magicDefinition =
            getActiveBookmaker() === 'magicmarkets'
              ? findMagicMarketDefinition(displayKey) ?? findMagicMarketDefinition(marketKey)
              : undefined
          const houseDefinition =
            getActiveBookmaker() === 'betdex'
              ? findBetdexMarketDefinition(displayKey)
              : getActiveBookmaker() === 'betional'
                ? findBetionalMarketDefinition(displayKey)
                : isFourcastersFamily(getActiveBookmaker())
                  ? findFourcastersMarketDefinition(displayKey)
                  : undefined
          const marketName = magicDefinition
            ? magicDefinition.displayName
            : resolveMarketDisplayName(
                displayKey,
                teams,
                houseDefinition?.displayName ?? resolved.market.name
              )

          return {
            marketId: resolved.market.id,
            marketName,
            selectionId: resolved.selectionId,
            selectionName: resolved.selectionName,
            odds: resolved.odds
          }
        },
        tips,
        evalUpcoming
      )

      logger.info(`Ciclo concluído: ${signals.length} oportunidade(s) encontrada(s)`, 'BotEngine')

      // Early filter only: ExecutionEngine applies the limits again, from the database, under the order lock.
      const cycleMode = executionEngine.getMode()
      const evaluatedAt = Date.now()
      let openExposure = await storageManager.getOpenExposure(cycleMode)
      const currency = currencyLabel(getActiveBookmaker())
      const betsToday = await storageManager.getBetsTodayCount(cycleMode)
      const openBetsByStrategy = new Map<string, number>()

      const signalKey = (s: Signal): string => [s.strategyId, s.eventId, s.marketId, s.selectionId, s.side].join('|')
      const waited = cycleMode === 'SIMULATION' ? this.leftOver : []
      this.leftOver = []
      const place = (s: Signal): number => (waited.includes(signalKey(s)) ? waited.indexOf(signalKey(s)) : waited.length)
      const queue = [...signals].sort((a, b) => place(a) - place(b))

      for (const [index, signal] of queue.entries()) {
        if (this.stopOnKillSwitch()) break
        if (stopped()) {
          logger.info('Ciclo interrompido — bot parado', 'BotEngine')
          break
        }
        if (cycleMode === 'SIMULATION' && Date.now() - evaluatedAt > MAX_SIMULATED_ORDERS_MS) {
          this.leftOver = queue.slice(index).map(signalKey)
          logger.info('Ciclo interrompido — os sinais restantes serão avaliados de novo no próximo ciclo', 'BotEngine')
          break
        }
        const unauthorized = this.notAuthorized()
        if (unauthorized) {
          logger.warning(`Ciclo interrompido — ${unauthorized}`, 'BotEngine')
          break
        }
        const game =
          evalLive.find((item) => String(item.id) === String(signal.gameId)) ??
          evalUpcoming.find((item) => String(item.id) === String(signal.gameId))
        const eventName = game ? `${game.homeTeam} x ${game.awayTeam}` : signal.eventId

        const scopeKey = buildBetScopeKey(signal.strategyId, signal.eventId, signal.marketId)
        const betsByScope: Record<string, number> = {
          [scopeKey]: await storageManager.getBetsCountByScope(
            signal.strategyId,
            signal.eventId,
            signal.marketId,
            cycleMode
          )
        }

        if (!openBetsByStrategy.has(signal.strategyId)) {
          openBetsByStrategy.set(
            signal.strategyId,
            await storageManager.getOpenBetsCount(signal.strategyId, cycleMode)
          )
        }

        // A mode changed during the cycle is refused by execute().
        const checkedMode = cycleMode
        const riskResult = riskManager.check(signal, this.settings, {
          balance,
          openExposure,
          betsToday,
          openBetsCount: openBetsByStrategy.get(signal.strategyId) ?? 0,
          betsByScope,
          mode: checkedMode,
          currency
        })

        if (!riskResult.approved) {
          logger.warning(
            `${eventName} — ${riskResult.reason ?? 'Rejeitado pelo Risk Manager'}`,
            'BotEngine',
            { strategyId: signal.strategyId }
          )
          continue
        }

        const result = await executionEngine.execute(
          signal,
          getActiveProvider(),
          storageManager,
          eventName,
          signal.marketName,
          checkedMode,
          // Asked again under the order lock and just before sending: the order may have waited for its turn.
          () => (stopped() ? 'bot parado' : this.notAuthorized())
        )

        // Uncertain outcomes (PENDING/UNKNOWN) may have been accepted by the provider: count them
        // conservatively in this cycle's exposure and open-bet limits, like storage does (RC-G01).
        const mayBeOpen = result.success || result.status === 'PENDING' || result.status === 'UNKNOWN'
        if (mayBeOpen) {
          const exposureStake = result.placementMode === 'SIMULATION' && result.matchedStake !== undefined
            ? result.matchedStake : signal.stake
          openExposure += betLiability(signal.side, exposureStake, result.matchedOdds ?? signal.orderOdds ?? signal.odds)
          openBetsByStrategy.set(
            signal.strategyId,
            (openBetsByStrategy.get(signal.strategyId) ?? 0) + 1
          )
          if (result.success && signal.tipId) {
            await tipsService.disableTipAfterBet(signal.tipId, eventName)
          }
        }
      }
    } finally {
      this.cycleInFlight = false
    }
  }

  async reloadStrategies(): Promise<void> {
    const strategies = await storageManager.getStrategies()
    strategyEngine.loadStrategies(strategies)
  }
}

export const botEngine = new BotEngine()
