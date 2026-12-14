import type {
  AppSettings,
  BetSide,
  Game,
  Signal,
  Strategy,
  StrategyCondition,
  Tip
} from '@bolt-types/index'
import { findEnabledTipForGame, findEnabledTipsForGame, parseTipProviders } from '@tips/findEnabledTip'
import { resolveTipOrderForBookmaker, tipMarketMapFor } from '@tips/mapTipMarket'
import { getActiveBookmaker } from '@api/activeProvider'
import { logger } from '@logging/index'
import {
  evaluateCondition,
  evaluateOddCondition,
  isOddInRange
} from './conditionEvaluator'
import { calculateStake, normalizeFixedStake } from './stakeCalculator'
import { normalizeStrategyMarketSelection } from '@betfair/betfairMarketCatalog'
import { applyDisadvantageTicks, describeDisadvantageOdds } from '@betfair/betfairOddsLadder'
import {
  applyBetionalDisadvantageTicks,
  describeBetionalDisadvantageOdds
} from '../betional/betionalOdds'
import { buildBetScopeKey, buildEventScopeKey } from '@execution/betScope'
import { pickEntryOdds, shouldUseTipPrice } from './resolveEntryOdds'
import { buildStrategyEvaluationLines } from './strategyEvaluationReport'

export type MarketResolver = (
  eventId: string,
  marketKey: string,
  selectionTemplate: string,
  side: BetSide,
  teams?: { homeTeam: string; awayTeam: string; homeScore?: number; awayScore?: number }
) => Promise<{
  marketId: string
  marketName: string
  selectionId: string
  selectionName: string
  odds: number
} | null>

export class StrategyEngine {
  private strategies: Strategy[] = []
  private lastSignalAt: Map<string, number> = new Map()
  private entryCounts: Map<string, number> = new Map()

  syncEntriesFromStats(
    stats: Array<{
      strategyId: string
      eventId: string
      marketId: string
      count: number
      lastPlacedAt?: string
    }>
  ): void {
    this.entryCounts.clear()
    this.lastSignalAt.clear()
    for (const row of stats) {
      const eventKey = buildEventScopeKey(row.strategyId, row.eventId)
      const marketKey = buildBetScopeKey(row.strategyId, row.eventId, row.marketId)
      this.entryCounts.set(eventKey, (this.entryCounts.get(eventKey) ?? 0) + row.count)
      this.entryCounts.set(marketKey, (this.entryCounts.get(marketKey) ?? 0) + row.count)
      this.entryCounts.set(row.strategyId, (this.entryCounts.get(row.strategyId) ?? 0) + row.count)
      if (row.lastPlacedAt) {
        const time = Date.parse(row.lastPlacedAt)
        const previous = this.lastSignalAt.get(eventKey) ?? 0
        if (Number.isFinite(time) && time > previous) this.lastSignalAt.set(eventKey, time)
      }
    }
  }

  loadStrategies(strategies: Strategy[]): void {
    this.strategies = strategies
      .filter((s) => s.enabled)
      .map((s) => {
        const normalized = normalizeStrategyMarketSelection(s)
        return {
          ...normalized,
          stake: { type: 'FIXED' as const, value: normalizeFixedStake(normalized.stake.value) }
        }
      })
    logger.info(`${this.strategies.length} estratégias ativas carregadas`, 'StrategyEngine')
  }

  getActiveStrategies(): Strategy[] {
    return [...this.strategies]
  }

  evaluateCondition(game: Game, condition: StrategyCondition): boolean {
    return evaluateCondition(game, condition)
  }

  evaluateStrategy(strategy: Strategy, game: Game, odd?: number): boolean {
    const gameConditions = strategy.conditions.filter((c) => c.field !== 'odd')
    const oddConditions = strategy.conditions.filter((c) => c.field === 'odd')

    for (const condition of gameConditions) {
      if (!evaluateCondition(game, condition)) return false
    }

    for (const condition of oddConditions) {
      if (!evaluateOddCondition(odd, condition)) return false
    }

    if (!isOddInRange(odd, strategy.minOdds, strategy.maxOdds)) return false

    return true
  }

  private isTotalLimitReached(strategy: Strategy): boolean {
    const totalCount = this.entryCounts.get(strategy.id) ?? 0
    return Boolean(strategy.maxEntriesTotal && totalCount >= strategy.maxEntriesTotal)
  }

  private describeTotalLimit(strategy: Strategy): string {
    const totalCount = this.entryCounts.get(strategy.id) ?? 0
    return `limite total da estratégia atingido (${totalCount}/${strategy.maxEntriesTotal})`
  }

  private canEnter(strategy: Strategy, eventId: string, marketId = ''): boolean {
    if (this.isTotalLimitReached(strategy)) return false

    const eventKey = buildEventScopeKey(strategy.id, eventId)
    const maxPerEvent = strategy.maxEntriesPerEvent ?? 1
    if ((this.entryCounts.get(eventKey) ?? 0) >= maxPerEvent) return false

    if (marketId) {
      const marketKey = buildBetScopeKey(strategy.id, eventId, marketId)
      const maxPerMarket = strategy.maxEntriesPerMarket ?? 1
      if ((this.entryCounts.get(marketKey) ?? 0) >= maxPerMarket) return false
    }

    const lastAt = this.lastSignalAt.get(eventKey)
    if (lastAt && strategy.cooldownMinutes) {
      const elapsed = (Date.now() - lastAt) / 60000
      if (elapsed < strategy.cooldownMinutes) return false
    }

    return true
  }

  private describeBlockedEntry(strategy: Strategy, eventId: string, marketId = ''): string {
    if (this.isTotalLimitReached(strategy)) {
      return this.describeTotalLimit(strategy)
    }

    const eventKey = buildEventScopeKey(strategy.id, eventId)
    const eventCount = this.entryCounts.get(eventKey) ?? 0
    const maxPerEvent = strategy.maxEntriesPerEvent ?? 1

    if (eventCount >= maxPerEvent) {
      return `limite por jogo atingido (${eventCount}/${maxPerEvent})`
    }

    if (marketId) {
      const marketKey = buildBetScopeKey(strategy.id, eventId, marketId)
      const marketCount = this.entryCounts.get(marketKey) ?? 0
      const maxPerMarket = strategy.maxEntriesPerMarket ?? 1
      if (marketCount >= maxPerMarket) {
        return `limite por mercado atingido (${marketCount}/${maxPerMarket})`
      }
    }

    const lastAt = this.lastSignalAt.get(eventKey)
    if (lastAt && strategy.cooldownMinutes) {
      const elapsed = (Date.now() - lastAt) / 60000
      if (elapsed < strategy.cooldownMinutes) {
        return `cooldown ativo (${Math.ceil(strategy.cooldownMinutes - elapsed)} min restantes)`
      }
    }

    return 'entrada bloqueada'
  }

  private async logStrategyEvaluation(
    strategy: Strategy,
    game: Game,
    resolveMarket?: MarketResolver,
    tips: Tip[] = [],
    marketMap?: Record<string, string>
  ): Promise<void> {
    const lines = await buildStrategyEvaluationLines(strategy, game, resolveMarket, {
      canEnter: (s, eventId, marketId) => this.canEnter(s, eventId, marketId),
      describeBlockedEntry: (s, eventId, marketId) =>
        this.describeBlockedEntry(s, eventId, marketId),
      tip: this.matchingTip(strategy, game, tips),
      tipMarketMap: marketMap
    })

    logger.info(
      `"${strategy.name}" — avaliação ${game.homeTeam} x ${game.awayTeam}:`,
      'StrategyEngine',
      { strategyId: strategy.id }
    )
    for (const line of lines) {
      logger.info(line, 'StrategyEngine', { strategyId: strategy.id })
    }
  }

  recordEntry(strategyId: string, eventId: string, marketId: string): void {
    const eventKey = buildEventScopeKey(strategyId, eventId)
    this.entryCounts.set(eventKey, (this.entryCounts.get(eventKey) ?? 0) + 1)
    if (marketId) {
      const marketKey = buildBetScopeKey(strategyId, eventId, marketId)
      this.entryCounts.set(marketKey, (this.entryCounts.get(marketKey) ?? 0) + 1)
    }
    this.entryCounts.set(strategyId, (this.entryCounts.get(strategyId) ?? 0) + 1)
    this.lastSignalAt.set(eventKey, Date.now())
  }

  private matchingTip(strategy: Strategy, game: Game, tips: Tip[]): Tip | undefined {
    if (!strategy.useImportedTips) return undefined
    return findEnabledTipForGame(tips, game.id, strategy.tipProvider)
  }

  async generateSignals(
    games: Game[],
    balance: number,
    settings: AppSettings,
    resolveMarket?: MarketResolver,
    tips: Tip[] = [],
    upcomingGames: Game[] = []
  ): Promise<Signal[]> {
    const signals: Signal[] = []
    const liveIds = new Set(games.map((game) => String(game.id)))
    const catalog = mergeGameCatalog(upcomingGames, games)

    if (this.strategies.length === 0) {
      logger.warning('Nenhuma estratégia ativa para avaliar', 'StrategyEngine')
      return signals
    }

    for (const strategy of this.strategies) {
      if (strategy.useImportedTips && parseTipProviders(strategy.tipProvider).length === 0) {
        logger.warning(
          `"${strategy.name}" — apostar em dicas está ativo, mas nenhum provider foi informado`,
          'StrategyEngine',
          { strategyId: strategy.id }
        )
        continue
      }

      if (this.isTotalLimitReached(strategy)) {
        logger.info(
          `"${strategy.name}" — REPROVADO — ${this.describeTotalLimit(strategy)}`,
          'StrategyEngine',
          { strategyId: strategy.id }
        )
        continue
      }

      let strategySignals = 0
      const candidates = strategy.useImportedTips
        ? catalog
        : catalog.filter((game) => liveIds.has(String(game.id)))

      logger.info(
        `"${strategy.name}" — avaliando ${candidates.length} jogo(s) neste ciclo`,
        'StrategyEngine',
        { strategyId: strategy.id }
      )

      for (const game of candidates) {
        await this.logStrategyEvaluation(
          strategy,
          game,
          resolveMarket,
          tips,
          tipMarketMapFor(settings, getActiveBookmaker())
        )

        if (!this.canEnter(strategy, game.id)) continue

        const gameTips = strategy.useImportedTips
          ? findEnabledTipsForGame(tips, game.id, strategy.tipProvider)
          : []
        if (strategy.useImportedTips && gameTips.length === 0) continue

        const gameConditionsMet = strategy.conditions
          .filter((condition) => condition.field !== 'odd')
          .every((condition) => this.evaluateCondition(game, condition))

        if (!gameConditionsMet) continue

        const orders =
          strategy.useImportedTips && strategy.useTipMarket
            ? gameTips
            : [gameTips[0]]

        for (const tip of orders) {
          const fromTip =
            strategy.useImportedTips && strategy.useTipMarket && tip
              ? resolveTipOrderForBookmaker(
                  tip,
                  getActiveBookmaker(),
                  tipMarketMapFor(settings, getActiveBookmaker())
                )
              : {
                  market: strategy.market,
                  selection: strategy.selection,
                  side: strategy.side
                }
          if (!fromTip) continue
          if (!this.canEnter(strategy, game.id)) continue

          let marketId = ''
          let marketName = ''
          let selectionId = ''
          let selectionName = ''
          let betfairOdds = 0

          if (resolveMarket) {
            const resolved = await resolveMarket(
              game.id,
              fromTip.market,
              fromTip.selection,
              fromTip.side,
              {
                homeTeam: game.homeTeam,
                awayTeam: game.awayTeam,
                homeScore: game.homeScore,
                awayScore: game.awayScore
              }
            )
            if (resolved) {
              marketId = resolved.marketId
              marketName = resolved.marketName
              selectionId = resolved.selectionId
              selectionName = resolved.selectionName
              betfairOdds = resolved.odds
            }
          }

          if (!marketId) continue
          if (!this.canEnter(strategy, game.id, marketId)) continue

          const odds = pickEntryOdds(strategy, tip, betfairOdds)
          const matches = this.evaluateStrategy(strategy, game, odds > 0 ? odds : undefined)
          if (!matches) continue
          if (!marketId || !selectionId || odds <= 0) continue

          const stake = calculateStake(strategy.stake, balance, settings)
          const ticksForHouse =
            getActiveBookmaker() === 'betional' ? applyBetionalDisadvantageTicks : applyDisadvantageTicks
          const describeTicks =
            getActiveBookmaker() === 'betional' ? describeBetionalDisadvantageOdds : describeDisadvantageOdds
          const orderOdds = ticksForHouse(
            odds,
            strategy.disadvantageTicks ?? 0,
            fromTip.side
          )
          if (!isOddInRange(orderOdds, strategy.minOdds, strategy.maxOdds)) continue
          const oddsLabel = `${describeTicks(
            odds,
            strategy.disadvantageTicks ?? 0,
            fromTip.side
          )}${shouldUseTipPrice(strategy) ? ' (Price CSV)' : ''}`

          signals.push({
            strategyId: strategy.id,
            strategyName: strategy.name,
            gameId: game.id,
            eventId: game.id,
            marketId,
            marketName,
            selectionId,
            selectionName,
            side: fromTip.side,
            odds,
            orderOdds,
            disadvantageTicks: strategy.disadvantageTicks ?? 0,
            persistInPlay: Boolean(strategy.persistInPlay),
            exchangeMode: strategy.exchangeMode,
            orderDurationSeconds: strategy.orderDurationSeconds,
            minOdds: strategy.minOdds,
            maxOdds: strategy.maxOdds,
            stake,
            timestamp: new Date().toISOString(),
            reason: `${game.homeTeam} x ${game.awayTeam} — ${selectionName} @ ${oddsLabel}`,
            tipId: tip?.id,
            currentScore:
              game.minute !== undefined
                ? [game.homeScore ?? 0, game.awayScore ?? 0]
                : undefined
          })
          this.recordEntry(strategy.id, game.id, marketId)

          strategySignals++
          logger.info(
            `Oportunidade: ${game.homeTeam} x ${game.awayTeam} — ${selectionName} @ ${oddsLabel}`,
            'StrategyEngine',
            { strategyId: strategy.id }
          )
        }
      }
    }

    return signals
  }
}

function mergeGameCatalog(upcoming: Game[], live: Game[]): Game[] {
  const byId = new Map<string, Game>()
  for (const game of upcoming) {
    const id = String(game.id)
    if (!id) continue
    byId.set(id, { ...game, id })
  }
  for (const game of live) {
    const id = String(game.id)
    if (!id) continue
    byId.set(id, { ...game, id })
  }
  return [...byId.values()]
}

export const strategyEngine = new StrategyEngine()
