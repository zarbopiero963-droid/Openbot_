import type {
  BettingProvider,
  BetRecord,
  OperationMode,
  PlaceBetResult,
  Signal
} from '@bolt-types/index'
import { logger } from '@logging/index'
import { describeDisadvantageOdds } from '@betfair/betfairOddsLadder'
import { describeBetionalDisadvantageOdds } from '../betional/betionalOdds'
import type { StorageManager } from '@storage/index'
import { getActiveBookmaker } from '@api/activeProvider'
import { telegramNotifier } from '@telegram/index'
import { buildLegacyOrderIdempotencyKey, buildOrderIdempotencyKey, persistedOrderStatus } from './orderLifecycle'

export class ExecutionEngine {
  private mode: OperationMode = 'SIMULATION'
  private pendingKeys = new Set<string>()

  private async notifyTelegram(bet: BetRecord, storage: StorageManager): Promise<void> {
    try {
      const settings = await storage.getSettings()
      telegramNotifier.notifyBetPlaced(bet, getActiveBookmaker(), settings)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      logger.warning(`Não foi possível preparar o alerta Telegram: ${message}`, 'ExecutionEngine')
    }
  }

  setMode(mode: OperationMode): void {
    this.mode = mode
    logger.info(`Modo de operação: ${mode}`, 'ExecutionEngine')
  }

  getMode(): OperationMode {
    return this.mode
  }

  buildDuplicationKey(strategyId: string, eventId: string, marketId: string, selectionId = '', side: Signal['side'] = 'BACK'): string {
    return buildOrderIdempotencyKey({ strategyId, eventId, marketId, selectionId, side })
  }

  isDuplicate(strategyId: string, eventId: string, marketId: string, selectionId = '', side: Signal['side'] = 'BACK'): boolean {
    const key = this.buildDuplicationKey(strategyId, eventId, marketId, selectionId, side)
    return this.pendingKeys.has(key)
  }

  async execute(
    signal: Signal,
    provider: BettingProvider,
    storage: StorageManager,
    eventName: string,
    marketName: string
  ): Promise<PlaceBetResult> {
    const dupKey = this.buildDuplicationKey(signal.strategyId, signal.eventId, signal.marketId, signal.selectionId, signal.side)

    if (this.pendingKeys.has(dupKey)) {
      return {
        success: false,
        status: 'REJECTED',
        error: 'Entrada duplicada detectada — aguardando confirmação'
      }
    }

    const legacyDupKey = buildLegacyOrderIdempotencyKey({
      strategyId: signal.strategyId,
      eventId: signal.eventId,
      marketId: signal.marketId
    })
    const existing = await storage.getBetByDuplicationKey(dupKey, legacyDupKey, {
      strategyId: signal.strategyId, eventId: signal.eventId, marketId: signal.marketId
    })
    if (
      existing &&
      (['ACCEPTED', 'PENDING', 'UNKNOWN', 'UNMATCHED', 'SETTLED', 'LAPSED', 'CANCELLED', 'VOIDED'].includes(
        existing.status
      ) ||
        (existing.status === 'REJECTED' && Boolean(existing.externalBetId)))
    ) {
      return {
        success: false,
        status: 'REJECTED',
        error: 'Aposta já registrada para este evento/estratégia'
      }
    }

    this.pendingKeys.add(dupKey)

    const betId = crypto.randomUUID()
    const placedAt = new Date().toISOString()
    const orderOdds = signal.orderOdds
    const placementLabel =
      getActiveBookmaker() === 'betional'
        ? describeBetionalDisadvantageOdds(signal.odds, signal.disadvantageTicks ?? 0, signal.side)
        : describeDisadvantageOdds(signal.odds, signal.disadvantageTicks ?? 0, signal.side)

    try {
      if (this.mode === 'SIMULATION') {
        logger.info(
          `[SIMULAÇÃO] ${eventName} — ${signal.strategyName} — ${signal.selectionName} @ ${placementLabel} stake ${signal.stake}`,
          'ExecutionEngine',
          { strategyId: signal.strategyId }
        )

        const bet: BetRecord = {
          id: betId,
          strategyId: signal.strategyId,
          strategyName: signal.strategyName,
          eventId: signal.eventId,
          eventName,
          marketId: signal.marketId,
          marketName,
          selectionId: signal.selectionId,
          selectionName: signal.selectionName,
          side: signal.side,
          odds: orderOdds,
          stake: signal.stake,
          status: 'ACCEPTED',
          mode: 'SIMULATION',
          placedAt,
          tipId: signal.tipId
        }

        await storage.saveBet(bet, dupKey)
        await this.notifyTelegram(bet, storage)

        return { success: true, status: 'ACCEPTED', betId, message: 'Aposta simulada registrada' }
      }

      logger.info(
        `${eventName} — enviando ordem @ ${placementLabel}${signal.persistInPlay ? ' · manter ao vivo' : ''}${
          signal.exchangeMode ? ` · ${signal.exchangeMode}` : ''
        }${
          signal.orderDurationSeconds ? ` · ${signal.orderDurationSeconds}s` : ''
        }`,
        'ExecutionEngine',
        { strategyId: signal.strategyId }
      )

      const pendingBet: BetRecord = {
        id: betId,
        strategyId: signal.strategyId,
        strategyName: signal.strategyName,
        eventId: signal.eventId,
        eventName,
        marketId: signal.marketId,
        marketName,
        selectionId: signal.selectionId,
        selectionName: signal.selectionName,
        side: signal.side,
        odds: orderOdds,
        stake: signal.stake,
        status: 'PENDING',
        mode: 'REAL',
        placedAt,
        tipId: signal.tipId
      }

      await storage.saveBet(pendingBet, dupKey)

      const result = await provider.placeBet({
        marketId: signal.marketId,
        selectionId: signal.selectionId,
        eventId: signal.eventId,
        side: signal.side,
        odds: orderOdds,
        stake: signal.stake,
        orderType: 'LIMIT',
        strategyId: signal.strategyId,
        persistenceType: signal.persistInPlay ? 'PERSIST' : 'LAPSE',
        exchangeMode: signal.exchangeMode,
        orderDurationSeconds: signal.orderDurationSeconds,
        minOdds: signal.minOdds,
        maxOdds: signal.maxOdds,
        eventName,
        selectionName: signal.selectionName,
        currentScore: signal.currentScore
      })

      if (result.success) {
        const nextStatus = persistedOrderStatus(result)
        const recordedOdds = result.matchedOdds ?? orderOdds
        const closedWithoutFill = nextStatus === 'LAPSED' || nextStatus === 'CANCELLED' || nextStatus === 'VOIDED'
        await storage.updateBetStatus(
          betId,
          nextStatus,
          closedWithoutFill ? 0 : undefined,
          result.betId,
          result.matchedOdds,
          result.message
        )
        logger.info(
          nextStatus === 'UNMATCHED'
            ? result.betId
              ? `${eventName} — ordem unmatched — betId ${result.betId} @ ${orderOdds.toFixed(2)}, aguardando corresponder`
              : `${eventName} — ordem unmatched @ ${orderOdds.toFixed(2)}, aguardando corresponder`
            : nextStatus === 'LAPSED'
              ? `${eventName} — não correspondida${result.message ? ` — ${result.message}` : ''} @ ${orderOdds.toFixed(2)}`
              : result.betId
                ? `${eventName} — ordem aceita — betId ${result.betId} @ ${recordedOdds.toFixed(2)}`
                : `${eventName} — ordem aceita @ ${recordedOdds.toFixed(2)}`,
          'ExecutionEngine',
          { strategyId: signal.strategyId }
        )
        if (nextStatus === 'ACCEPTED' || nextStatus === 'UNMATCHED') {
          await this.notifyTelegram(
            {
              ...pendingBet,
              status: nextStatus,
              odds: recordedOdds,
              externalBetId: result.betId,
              statusMessage: result.message
            },
            storage
          )
        }
      } else {
        const uncertain = result.status === 'PENDING' || result.status === 'UNKNOWN'
        await storage.updateBetStatus(betId, uncertain ? result.status : 'REJECTED', undefined,
          uncertain ? result.betId : undefined, undefined, result.error)
        logger.warning(uncertain
          ? `${eventName} — resultado incerto (${result.status}); reinvio bloqueado até reconciliação`
          : `${eventName} — ordem rejeitada — ${result.error}`, 'ExecutionEngine', { strategyId: signal.strategyId })
      }

      return result
    } finally {
      this.pendingKeys.delete(dupKey)
    }
  }
}

export const executionEngine = new ExecutionEngine()
