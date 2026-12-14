import type { Game, Strategy, Tip } from '@bolt-types/index'
import { resolveTipOrderForBookmaker } from '@tips/mapTipMarket'
import type { BetSide } from '@bolt-types/index'
import {
  evaluateConditionResults,
  evaluateOddRangeCheck,
  formatConditionCheckLine
} from './conditionEvaluator'
import { describeDisadvantageOdds, applyDisadvantageTicks } from '@betfair/betfairOddsLadder'
import { isDynamicScoreMarket } from '@betfair/dynamicScoreMarket'
import { getActiveBookmaker } from '@api/activeProvider'
import { bookmakerLabel, isApiExchange } from '@bolt-types/houses'
import { pickEntryOdds, shouldUseTipPrice } from './resolveEntryOdds'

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

export interface StrategyEvaluationContext {
  canEnter: (strategy: Strategy, eventId: string, marketId: string) => boolean
  describeBlockedEntry: (strategy: Strategy, eventId: string, marketId: string) => string
  tip?: Tip
  /** Mapa Betfair → casa ativa (exchanges por API). */
  tipMarketMap?: Record<string, string>
}

function exchangeName(): string {
  return bookmakerLabel(getActiveBookmaker())
}

export async function buildStrategyEvaluationLines(
  strategy: Strategy,
  game: Game,
  resolveMarket?: MarketResolver,
  context?: StrategyEvaluationContext
): Promise<string[]> {
  const lines: string[] = []

  if (context) {
    if (!context.canEnter(strategy, game.id, '')) {
      lines.push(`  REPROVADO — ${context.describeBlockedEntry(strategy, game.id, '')}`)
      return lines
    }
    lines.push('  APROVADO — Limite de entradas e cooldown')
  }

  if (strategy.useImportedTips) {
    const provider = strategy.tipProvider?.trim() || '(nenhum)'
    if (context?.tip) {
      lines.push(`  APROVADO — Dica importada (${context.tip.provider}) entre: ${provider}`)
    } else {
      lines.push(`  REPROVADO — Sem dica ativa dos providers: ${provider}`)
      return lines
    }
  }

  const gameConditions = strategy.conditions.filter((condition) => condition.field !== 'odd')
  const oddConditions = strategy.conditions.filter((condition) => condition.field === 'odd')

  if (gameConditions.length === 0 && oddConditions.length === 0) {
    lines.push('  APROVADO — Sem filtros Futodds configurados')
  }

  const gameCheckResults = evaluateConditionResults(game, gameConditions)
  for (const result of gameCheckResults) {
    lines.push(formatConditionCheckLine(result))
  }
  const gamePassed = gameCheckResults.every((result) => result.passed)
  if (!gamePassed) {
    return lines
  }

  let odds: number | undefined
  let betfairOdds = 0

  const order =
    strategy.useImportedTips && strategy.useTipMarket && context?.tip
      ? resolveTipOrderForBookmaker(
          context.tip,
          getActiveBookmaker(),
          context.tipMarketMap
        )
      : {
          market: strategy.market,
          selection: strategy.selection,
          side: strategy.side
        }

  if (strategy.useImportedTips && strategy.useTipMarket) {
    if (order) {
      const mappedNote = isApiExchange(getActiveBookmaker()) ? ` (mapa ${exchangeName()})` : ''
      lines.push(
        `  APROVADO — Mercado da dica${mappedNote}: ${order.market} / ${order.selection} ${order.side}`
      )
    } else {
      lines.push(
        isApiExchange(getActiveBookmaker())
          ? `  REPROVADO — Mercado da dica sem mapeamento ${exchangeName()} (${context?.tip?.marketType ?? '?'}). Configure em Configurações.`
          : `  REPROVADO — Mercado da dica não reconhecido (${context?.tip?.marketType ?? '?'})`
      )
    }
  }

  const consultMarket =
    Boolean(resolveMarket && order && gamePassed) &&
    !(strategy.useImportedTips && !context?.tip)

  if (consultMarket && resolveMarket && order) {
    const resolved = await resolveMarket(
      game.id,
      order.market,
      order.selection,
      order.side,
      {
        homeTeam: game.homeTeam,
        awayTeam: game.awayTeam,
        homeScore: game.homeScore,
        awayScore: game.awayScore
      }
    )

    if (resolved) {
      betfairOdds = resolved.odds
      if (context && !context.canEnter(strategy, game.id, resolved.marketId)) {
        lines.push(
          `  REPROVADO — ${context.describeBlockedEntry(strategy, game.id, resolved.marketId)}`
        )
        return lines
      }
      const bookLabel =
        (strategy.disadvantageTicks ?? 0) > 0 && !shouldUseTipPrice(strategy)
          ? describeDisadvantageOdds(
              resolved.odds,
              strategy.disadvantageTicks ?? 0,
              order.side
            )
          : resolved.odds.toFixed(2)
      lines.push(
        `  APROVADO — Mercado ${exchangeName()}: ${resolved.marketName} / ${resolved.selectionName} @ ${bookLabel}`
      )
    } else {
      const scoreHint = isDynamicScoreMarket(strategy.market)
        ? ` — placar ${game.homeScore ?? 0}x${game.awayScore ?? 0}`
        : ''
      lines.push(
        `  REPROVADO — Mercado ${exchangeName()} não encontrado (${order.market}, seleção ${order.selection}${scoreHint})`
      )
    }
  } else if (!resolveMarket) {
    lines.push(`  REPROVADO — Resolução ${exchangeName()} indisponível`)
  }

  if (shouldUseTipPrice(strategy)) {
    const tipPrice = pickEntryOdds(strategy, context?.tip, betfairOdds)
    if (tipPrice > 0) {
      odds = tipPrice
      const orderLabel =
        (strategy.disadvantageTicks ?? 0) > 0 && order
          ? describeDisadvantageOdds(tipPrice, strategy.disadvantageTicks ?? 0, order.side)
          : tipPrice.toFixed(2)
      lines.push(`  APROVADO — Odd da ordem: Price do CSV ${orderLabel}`)
    } else {
      lines.push('  REPROVADO — Dica sem Price válido para enviar a ordem')
    }
  } else if (betfairOdds > 0) {
    odds = betfairOdds
  }

  const oddLabel = `Odd ${exchangeName()}`
  for (const result of evaluateConditionResults(game, oddConditions, odds, oddLabel)) {
    lines.push(formatConditionCheckLine(result))
  }

  const oddRange = evaluateOddRangeCheck(odds, strategy.minOdds, strategy.maxOdds)
  if (oddRange) {
    lines.push(formatConditionCheckLine(oddRange))
  }

  if (odds !== undefined && odds > 0 && (strategy.disadvantageTicks ?? 0) > 0) {
    const orderOdds = applyDisadvantageTicks(
      odds,
      strategy.disadvantageTicks ?? 0,
      order?.side ?? strategy.side
    )
    const sendRange = evaluateOddRangeCheck(orderOdds, strategy.minOdds, strategy.maxOdds)
    if (sendRange && !sendRange.passed) {
      lines.push(
        formatConditionCheckLine({
          ...sendRange,
          label: 'Odd de envio (após ticks)'
        })
      )
    }
  }

  return lines
}
