import type {
  BettingProvider,
  BetRecord,
  OperationMode,
  PlaceBetRequest,
  PlaceBetResult,
  Signal
} from '@bolt-types/index'
import { logger } from '@logging/index'
import { describeDisadvantageOdds } from '@betfair/betfairOddsLadder'
import { describeBetionalDisadvantageOdds } from '../betional/betionalOdds'
import type { StorageManager } from '@storage/index'
import { getActiveBookmaker } from '@api/activeProvider'
import { currencyLabel } from '@bolt-types/houses'
import { telegramNotifier } from '@telegram/index'
import { buildLegacyOrderIdempotencyKey, buildOrderIdempotencyKey, persistedOrderStatus } from './orderLifecycle'
import { blocksDuplicateResend, resolvePlacementStatus } from './placeResultStatus'
import { killSwitch } from './killSwitch'
import { orderAudit } from './orderAudit'
import { realGate } from './realGate'
import { REAL_RECONCILIATION_BOOKMAKERS } from '@api/realOrderReconciliationTarget'
import { notSentRejection } from './notSent'
import { riskManager } from './RiskManager'
import { StorageBackedSimulationProvider, type SimulationExecutionAdapter } from './SimulationOrderAdapter'
import { AMBIGUOUS_ORDER_GRACE_MS, NotFoundBackoff, OrderReconciliationService, type OrderReferenceLookup, type ReconciliationReport } from './OrderReconciliationService'

export { AMBIGUOUS_ORDER_GRACE_MS }

export class ExecutionEngine {
  private mode: OperationMode = 'SIMULATION'
  private pendingKeys = new Set<string>()
  private readonly notFoundBackoff = new NotFoundBackoff(AMBIGUOUS_ORDER_GRACE_MS)
  private simulationAdapterFactory: (storage: StorageManager) => SimulationExecutionAdapter =
    (storage) => new StorageBackedSimulationProvider(storage)

  setSimulationAdapterFactory(factory: (storage: StorageManager) => SimulationExecutionAdapter): void {
    this.simulationAdapterFactory = factory
  }

  async reconcileSimulationOrders(storage: StorageManager): Promise<ReconciliationReport> {
    return storage.withOrderExecutionLock(async () => {
      // Refresh and serialize reconciliation with placements from other app instances.
      const expired = await storage.expireSimulatedOrders()
      const adapter = this.simulationAdapterFactory(storage)
      const report = await new OrderReconciliationService().reconcile(
        storage, adapter, 'SIMULATION', adapter.accountKey
      )
      this.recordReconciliation(storage, report, adapter.accountKey)
      return { ...report, expired }
    })
  }

  /** Read-only recovery for REAL PENDING/UNKNOWN rows; never submits or cancels an order. */
  async reconcileRealOrders(
    storage: StorageManager,
    provider: OrderReferenceLookup | null | undefined
  ): Promise<ReconciliationReport> {
    if (this.mode !== 'REAL') throw new Error('REAL order reconciliation requires explicit REAL mode')
    if (!provider?.accountKey?.trim()) throw new Error('Connected provider account identity is required for REAL reconciliation')
    return storage.withOrderExecutionLock(async () => {
      const report = await new OrderReconciliationService().reconcile(storage, provider, 'REAL', provider.accountKey, { backoff: this.notFoundBackoff })
      this.recordReconciliation(storage, report, provider.accountKey)
      await this.tripOnUnreconcilableOrders(storage, report)
      return report
    })
  }

  /**
   * RC-B02: a REAL order whose lookup is contradictory (`ambiguous`, `mismatch`), or that is still
   * uncertain after AMBIGUOUS_ORDER_GRACE_MS, cannot be reconciled automatically: stop every new
   * mutation. Orders the operator acknowledged when turning the switch off do not count again.
   */
  private async tripOnUnreconcilableOrders(storage: StorageManager, report: ReconciliationReport): Promise<void> {
    if (report.unresolved === 0 || killSwitch.isActive()) return
    const contradictory = new Set(
      report.outcomes.filter((item) => item.outcome === 'ambiguous' || item.outcome === 'mismatch').map((item) => item.betId)
    )
    const acknowledged = storage.getKillSwitchAcknowledgedBetIds()
    const bet = (await storage.getOrdersAwaitingReconciliation('REAL')).find((item) => {
      if (acknowledged.has(item.id)) return false
      const ageMs = Date.now() - new Date(item.placedAt).getTime()
      return contradictory.has(item.id) || !(ageMs < AMBIGUOUS_ORDER_GRACE_MS)
    })
    if (bet) killSwitch.trip('AMBIGUOUS_UNRESOLVED', `Ordem REAL ${bet.id} (${bet.eventName}) sem reconciliação possível`)
  }

  /** The changes of the orders already carry their events: a decision that cannot be recorded stops nothing. */
  private recordReconciliation(storage: StorageManager, report: ReconciliationReport, accountKey: string): void {
    try {
      storage.recordReconciliation(report.outcomes, accountKey)
    } catch (error) {
      logger.error(`Decisão de reconciliação não registrada: ${error instanceof Error ? error.message : String(error)}`, 'ExecutionEngine')
    }
  }

  async cancelSimulationOrder(externalBetId: string, storage: StorageManager): Promise<boolean> {
    return storage.withOrderExecutionLock(async () =>
      killSwitch.blockMutation('cancelamento SIM') ? false : storage.cancelSimulatedProviderOrder(externalBetId)
    )
  }

  private async notifyTelegram(bet: BetRecord, storage: StorageManager): Promise<void> {
    try {
      const settings = await storage.getSettings()
      telegramNotifier.notifyBetPlaced(bet, getActiveBookmaker(), settings)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      logger.warning(`Não foi possível preparar o alerta Telegram: ${message}`, 'ExecutionEngine')
    }
  }

  /**
   * RC-B02: with the kill switch ON, switching to REAL is refused (returns false). `restore` is only
   * for reloading a mode the user had already saved (start-up, bookmaker selection): the switch still
   * blocks every mutation, and the read-only reconciliation of orders in flight needs REAL mode.
   * RC-B03: a restored REAL is not confirmed, so it never places; a new REAL also needs LIVE enabled.
   * The caller is responsible for the user's explicit confirmation.
   */
  setMode(mode: OperationMode, options: { restore?: boolean } = {}): boolean {
    if (mode === 'REAL' && !options.restore && !realGate.getState().operative && killSwitch.blockMutation('mudança para o modo REAL')) {
      return false
    }
    if (mode === 'REAL' && !options.restore && !realGate.getState().live) {
      logger.warning('LIVE desativado: mudança para o modo REAL recusada', 'ExecutionEngine')
      return false
    }
    this.mode = mode
    realGate.setMode(mode, !options.restore)
    logger.info(`Modo de operação: ${mode}${mode === 'REAL' && options.restore ? ' (não operativo até a confirmação)' : ''}`, 'ExecutionEngine')
    return true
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
    marketName: string,
    /** Mode the caller's risk checks were made for; a different mode now refuses the order. */
    checkedMode?: OperationMode,
    /** RC-A01: why the caller may no longer place (asked while owning the order lock and again just before sending), or null. */
    notAuthorized?: () => string | null
  ): Promise<PlaceBetResult> {
    return storage.withOrderExecutionLock(async () => {
      // Freeze the mode for this in-flight placement; UI mode changes affect only later orders.
      const placementMode = this.mode
      const unauthorized = notAuthorized?.()
      const result = unauthorized
        ? notSentRejection('NOT_AUTHORIZED', `${unauthorized} — ordem não enviada`)
        : checkedMode && checkedMode !== placementMode
        ? notSentRejection('REAL_DISABLED', 'Modo de operação alterado durante o ciclo; ordem não enviada')
        : await this.executeLocked(signal, provider, storage, eventName, marketName, placementMode, notAuthorized)
      return { ...result, placementMode }
    })
  }

  private async executeLocked(
    signal: Signal,
    provider: BettingProvider,
    storage: StorageManager,
    eventName: string,
    marketName: string,
    executionMode: OperationMode,
    notAuthorized?: () => string | null
  ): Promise<PlaceBetResult> {
    // RC-B02: checked while owning the order lock, before anything is stored or sent (SIM included).
    const blocked = killSwitch.blockMutation(`${eventName} — nova ordem`)
    if (blocked) return notSentRejection('KILL_SWITCH', blocked)
    if (executionMode === 'REAL') {
      // RC-B03: LIVE was re-read from the database when the lock was taken.
      const closed = realGate.closedBecause()
      if (closed) return notSentRejection('REAL_DISABLED', `${closed} — ordem não enviada`)
      await this.tripOnOrphanedOrders(storage)
      const orphaned = killSwitch.blockMutation(`${eventName} — nova ordem`)
      if (orphaned) return notSentRejection('KILL_SWITCH', orphaned)
    }

    const dupKey = this.buildDuplicationKey(signal.strategyId, signal.eventId, signal.marketId, signal.selectionId, signal.side)

    if (this.pendingKeys.has(dupKey)) {
      return {
        success: false,
        status: 'REJECTED',
        error: 'Entrada duplicada detectada — aguardando confirmação'
      }
    }

    const betId = crypto.randomUUID()
    const placedAt = new Date().toISOString()
    const orderOdds = signal.orderOdds
    const placementLabel =
      getActiveBookmaker() === 'betional'
        ? describeBetionalDisadvantageOdds(signal.odds, signal.disadvantageTicks ?? 0, signal.side)
        : describeDisadvantageOdds(signal.odds, signal.disadvantageTicks ?? 0, signal.side)

    // Reserve the identity before the first asynchronous storage read. Otherwise two
    // concurrent execute() calls can both observe no prior row and place twice.
    this.pendingKeys.add(dupKey)
    const legacyDupKey = buildLegacyOrderIdempotencyKey({
      strategyId: signal.strategyId,
      eventId: signal.eventId,
      marketId: signal.marketId
    })
    let existing: BetRecord | null
    try {
      existing = await storage.getBetByDuplicationKey(dupKey, legacyDupKey, {
        strategyId: signal.strategyId, eventId: signal.eventId, marketId: signal.marketId
      })
    } catch (error) {
      this.pendingKeys.delete(dupKey)
      throw error
    }
    if (existing && blocksDuplicateResend(existing.status, Boolean(existing.externalBetId), Boolean(existing.reviewMark))) {
      this.pendingKeys.delete(dupKey)
      return {
        success: false,
        status: 'REJECTED',
        error: 'Aposta já registrada para este evento/estratégia'
      }
    }

    // RC-D01: this refusal never changes, so a row at each cycle would only fill the history.
    const unsupportedOrder = executionMode === 'REAL' ? provider.unsupportedRealOrder?.(signal) : undefined
    if (unsupportedOrder) {
      this.pendingKeys.delete(dupKey)
      logger.warning(`${eventName} — ${unsupportedOrder}`, 'ExecutionEngine', { strategyId: signal.strategyId })
      return notSentRejection('ORDER_NOT_SUPPORTED', unsupportedOrder)
    }

    const limits = await this.checkLimits(signal, storage, eventName, executionMode)
    if (!limits.approved) {
      this.pendingKeys.delete(dupKey)
      return notSentRejection('RISK_LIMIT', limits.reason)
    }

    try {
        const requestWithoutReference: PlaceBetRequest = {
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
          currentScore: signal.currentScore,
          maxLiability: limits.maxLiability
        }
        const clientReference = executionMode === 'SIMULATION'
          ? `sim-${crypto.randomUUID()}`
          : (provider.createClientReference?.(requestWithoutReference) ?? crypto.randomUUID().replace(/-/g, ''))
        const placementRequest: PlaceBetRequest = { ...requestWithoutReference, clientReference }
      if (executionMode === 'SIMULATION') {
        logger.info(
          `[SIMULAÇÃO] ${eventName} — ${signal.strategyName} — ${signal.selectionName} @ ${placementLabel} stake ${signal.stake}`,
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
          mode: 'SIMULATION',
          placedAt,
          clientReference,
          tipId: signal.tipId
        }
        const simulationAccount = `simulation:${getActiveBookmaker()}`
        await storage.saveBet(pendingBet, dupKey, simulationAccount)
        const lateBlock = await this.rejectIfBlocked('SIMULATION', betId, eventName, storage, notAuthorized)
        if (lateBlock) return lateBlock

        let result: PlaceBetResult
        try {
          const simulationAdapter = this.simulationAdapterFactory(storage)
          await storage.recordProviderRequest(betId, 'PLACE', 'EXECUTION', placementRequest)
          result = await simulationAdapter.placeSimulatedOrder(placementRequest, pendingBet, provider)
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          await storage.updateBetStatus(betId, 'UNKNOWN', undefined, undefined, undefined, message,
            { accountKey: simulationAccount, result: { outcome: 'EXCEPTION', data: { error: message } } })
          logger.warning(`${eventName} — simulazione con esito incerto; reference ${clientReference} conservata per riconciliazione`, 'ExecutionEngine', { strategyId: signal.strategyId })
          return { success: false, status: 'UNKNOWN', error: message }
        }

        const nextStatus = result.success ? persistedOrderStatus(result) : result.status
        if (result.success && result.matchedStake !== undefined) {
          await storage.updateSimulatedBetMatchedStake(betId, result.matchedStake, result.matchedOdds)
        }
        await storage.updateBetStatus(
          betId,
          nextStatus,
          undefined,
          result.betId,
          result.matchedOdds,
          result.message ?? result.error,
          { accountKey: simulationAccount, result: { outcome: result.status, data: result } }
        )
        const completedBet: BetRecord = {
          ...pendingBet,
          status: nextStatus,
          stake: result.matchedStake ?? pendingBet.stake,
          externalBetId: result.betId,
          statusMessage: result.message ?? result.error,
          odds: result.matchedOdds ?? pendingBet.odds
        }
        if (nextStatus === 'ACCEPTED' || nextStatus === 'UNMATCHED') {
          await this.notifyTelegram(completedBet, storage)
        }
        return result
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
        clientReference,
        tipId: signal.tipId
      }

      const accountKey = (provider as Partial<OrderReferenceLookup>).accountKey
      await storage.saveBet(pendingBet, dupKey, accountKey)
      const lateBlock = await this.rejectIfBlocked('REAL', betId, eventName, storage, notAuthorized)
      if (lateBlock) return lateBlock
      // If this cannot be written nothing is sent: the row stays PENDING and blocks a new order.
      await storage.recordProviderRequest(betId, 'PLACE', 'EXECUTION', placementRequest)

      let result: PlaceBetResult
      const createsBefore = realGate.createCount()
      try {
        result = await realGate.runPlacement(() => orderAudit.forOrder(betId, 'EXECUTION', storage, () => provider.placeBet(placementRequest)))
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        if (provider.gatesEveryCreate === true && realGate.createCount() === createsBefore) {
          // FU-G01-C: no request that can make an order was allowed, and from now on this placement finds
          // the gate closed: the failure of a read before the order is a certain "not sent".
          const refused = notSentRejection('PRE_SEND_ERROR', `Ordem não enviada: falha antes do envio (${message})`)
          await storage.updateBetStatus(betId, 'REJECTED', undefined, undefined, undefined, refused.error,
            { accountKey, result: { outcome: 'NOT_SENT', data: refused } })
          logger.warning(`${eventName} — ${refused.error}`, 'ExecutionEngine', { strategyId: signal.strategyId })
          return refused
        }
        // A thrown placement (transport, timeout, crash in the adapter) is uncertain: the
        // provider may have accepted the order. Keep the reference for read-only reconciliation.
        await storage.updateBetStatus(betId, 'UNKNOWN', undefined, undefined, undefined, message,
          { accountKey, result: { outcome: 'EXCEPTION', data: { error: message } } })
        logger.warning(`${eventName} — resultado incerto (exceção no envio); reinvio bloqueado até reconciliação`, 'ExecutionEngine', { strategyId: signal.strategyId })
        this.tripOnUnreconcilablePlacement(provider, betId, eventName)
        return { success: false, status: 'UNKNOWN', error: message }
      }

      const storedStatus = resolvePlacementStatus(result, getActiveBookmaker())
      // PENDING without the provider's order id cannot be followed either.
      if (storedStatus === 'UNKNOWN' || (storedStatus === 'PENDING' && !result.betId)) this.tripOnUnreconcilablePlacement(provider, betId, eventName)
      // success + REJECTED/SETTLED is contradictory: persisted as UNKNOWN, never as accepted.
      const contradictorySuccess = result.success && storedStatus === 'UNKNOWN' && result.status !== 'UNKNOWN'
      if (result.success && !contradictorySuccess) {
        const nextStatus = storedStatus
        const recordedOdds = result.matchedOdds ?? orderOdds
        const closedWithoutFill = nextStatus === 'LAPSED' || nextStatus === 'CANCELLED' || nextStatus === 'VOIDED'
        await storage.updateBetStatus(
          betId,
          nextStatus,
          closedWithoutFill ? 0 : undefined,
          result.betId,
          result.matchedOdds,
          result.message,
          { accountKey, result: { outcome: result.status, data: result } },
          result
        )
        logger.info(
          nextStatus === 'UNMATCHED'
            ? result.betId
              ? `${eventName} — ordem unmatched — betId ${result.betId} @ ${orderOdds.toFixed(2)}, aguardando corresponder`
              : `${eventName} — ordem unmatched @ ${orderOdds.toFixed(2)}, aguardando corresponder`
            : nextStatus === 'LAPSED'
              ? `${eventName} — não correspondida${result.message ? ` — ${result.message}` : ''} @ ${orderOdds.toFixed(2)}`
              : nextStatus === 'PENDING' || nextStatus === 'UNKNOWN'
              ? `${eventName} — resultado incerto (${nextStatus})${result.betId ? ` — betId ${result.betId}` : ''}; reinvio bloqueado até reconciliação`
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
        const uncertain = storedStatus === 'PENDING' || storedStatus === 'UNKNOWN'
        await storage.updateBetStatus(betId, storedStatus, undefined,
          uncertain ? result.betId : undefined, undefined, result.error ?? result.message,
          { accountKey, result: { outcome: result.status, data: result } })
        logger.warning(uncertain
          ? `${eventName} — resultado incerto (${storedStatus}); reinvio bloqueado até reconciliação`
          : `${eventName} — ordem rejeitada — ${result.error}`, 'ExecutionEngine', { strategyId: signal.strategyId })
        if (storedStatus !== result.status || result.success) {
          // The caller sees the persisted status: an unproven rejection or a contradictory
          // success is reported as an unsuccessful UNKNOWN (counted conservatively by BotEngine).
          return { ...result, success: false, status: storedStatus }
        }
      }

      return result
    } finally {
      this.pendingKeys.delete(dupKey)
    }
  }

  /**
   * RC-B04: operating limits for every order, whoever starts it. Settings and exposure are read from the
   * database while owning the order lock (reloaded when it was taken), so orders of another process count.
   */
  private async checkLimits(signal: Signal, storage: StorageManager, eventName: string, mode: OperationMode): Promise<{ approved: boolean; reason: string; maxLiability: number }> {
    let reason: string
    try {
      const settings = await storage.getSettings()
      const result = riskManager.checkLimits(signal, settings, storage.getRiskSnapshot(mode, signal), currencyLabel(getActiveBookmaker()))
      if (result.approved) return { approved: true, reason: '', maxLiability: result.maxLiability }
      reason = result.reason ?? 'Ordem rejeitada pelos limites operacionais'
    } catch (error) {
      reason = `Ordem rejeitada: limites operacionais não verificáveis (${error instanceof Error ? error.message : String(error)})`
    }
    logger.warning(`${eventName} — ${reason}`, 'ExecutionEngine', { strategyId: signal.strategyId })
    return { approved: false, reason, maxLiability: 0 }
  }

  /** The switch may have been turned on (even by another process), REAL left, or the authorization lost, while the row was being stored. */
  private async rejectIfBlocked(mode: OperationMode, betId: string, eventName: string, storage: StorageManager, notAuthorized?: () => string | null): Promise<PlaceBetResult | null> {
    const operation = `${eventName} — nova ordem`
    const killed = mode === 'REAL' ? null : killSwitch.blockMutation(operation)
    const unauthorized = notAuthorized?.()
    const blocked = unauthorized ? { reason: 'NOT_AUTHORIZED' as const, message: `${unauthorized} — ordem não enviada` } : mode === 'REAL' ? realGate.blockMutation(operation) : killed && { reason: 'KILL_SWITCH' as const, message: killed }
    if (!blocked) return null
    await storage.updateBetStatus(betId, 'REJECTED', undefined, undefined, undefined, blocked.message, {})
    return notSentRejection(blocked.reason, blocked.message)
  }

  private hasAutomaticReconciliation(): boolean {
    const bookmaker = getActiveBookmaker()
    return Boolean(bookmaker && REAL_RECONCILIATION_BOOKMAKERS.includes(bookmaker))
  }

  /** Start-up or bookmaker selection in REAL mode: takes the order lock, reads only. */
  async checkOrphanedOrders(storage: StorageManager): Promise<void> {
    if (this.mode !== 'REAL' || this.hasAutomaticReconciliation()) return
    await storage.withOrderExecutionLock(() => this.tripOnOrphanedOrders(storage))
  }

  /**
   * RC-B02: a REAL row still PENDING/UNKNOWN without the provider's order id, read while owning the
   * order lock (so no placement is in flight), is the trace of a crash or of a lost answer. Where no
   * automatic reconciliation exists nobody will ever resolve it: stop until the operator has seen it.
   */
  private async tripOnOrphanedOrders(storage: StorageManager): Promise<void> {
    if (this.hasAutomaticReconciliation() || killSwitch.isActive()) return
    const uncertain = (await storage.getOrdersAwaitingReconciliation('REAL')).filter((item) => !item.externalBetId)
    if (uncertain.length === 0) return
    const acknowledged = storage.getKillSwitchAcknowledgedBetIds()
    const bet = uncertain.find((item) => !acknowledged.has(item.id))
    if (bet) killSwitch.trip('AMBIGUOUS_UNRESOLVED', `Ordem REAL ${bet.id} (${bet.eventName}) sem confirmação da casa e sem reconciliação automática`)
  }

  /**
   * RC-B02: the automatic REAL reconciliation exists only for providers with a reviewed lookup by
   * client reference; for any other, an uncertain order can only be resolved by the operator.
   */
  private tripOnUnreconcilablePlacement(provider: BettingProvider, betId: string, eventName: string): void {
    const lookup = provider as Partial<OrderReferenceLookup>
    if (this.hasAutomaticReconciliation() && lookup.referenceLookupMode === 'REAL') return
    killSwitch.trip('AMBIGUOUS_UNRESOLVED', `Ordem REAL ${betId} (${eventName}) com resultado incerto, sem reconciliação automática nesta casa`)
  }
}

export const executionEngine = new ExecutionEngine()
