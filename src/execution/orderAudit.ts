import { AsyncLocalStorage } from 'async_hooks'
import { logger } from '@logging/index'
import { realGate } from './realGate'

export interface OrderAuditRecorder {
  recordProviderRequest(betId: string, action: 'PLACE' | 'CANCEL', source: 'EXECUTION' | 'SETTLEMENT', request: unknown): Promise<void>
  recordProviderResult(betId: string, outcome: string, source: 'EXECUTION' | 'SETTLEMENT', result: unknown): Promise<void>
}

interface OrderContext {
  betId: string
  source: 'EXECUTION' | 'SETTLEMENT'
  recorder: OrderAuditRecorder
}

const textOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

/**
 * RC-C01: tells the adapters which order they are working on, so that every automatic cancellation is in
 * its history at the exact point where it is sent. Expiry timers inherit the context of their placement.
 */
export class OrderAudit {
  private readonly context = new AsyncLocalStorage<OrderContext>()

  forOrder<T>(betId: string, source: OrderContext['source'], recorder: OrderAuditRecorder, run: () => Promise<T>): Promise<T> {
    return this.context.run({ betId, source, recorder }, run)
  }

  /** `send` is the cancellation request itself. Nothing is sent, or recorded, if the gate is closed; nothing is sent if the request cannot be recorded. */
  async cancel<T extends { ok: boolean; error?: string }>(operation: string, send: () => Promise<T>): Promise<T | { ok: false; error: string }> {
    const order = this.context.getStore()
    if (!order) return send()
    const blocked = realGate.blockMutation(operation, 'cancel')
    if (blocked) return { ok: false, error: blocked.message }
    try {
      await order.recorder.recordProviderRequest(order.betId, 'CANCEL', order.source, { operation })
    } catch (error) {
      logger.error(`${operation} não enviado: pedido não registrado no histórico (${textOf(error)})`, 'OrderAudit')
      return { ok: false, error: `cancelamento não enviado: ${textOf(error)}` }
    }
    let result: T
    try {
      result = await send()
    } catch (error) {
      await this.outcome(order, 'EXCEPTION', { error: textOf(error) })
      throw error
    }
    await this.outcome(order, result.ok ? 'CANCEL_CONFIRMED' : 'CANCEL_NOT_CONFIRMED', result.ok ? {} : { error: result.error })
    return result
  }

  /** The answer of the provider stands even if it cannot be stored: the history then shows a request without outcome. */
  private async outcome(order: OrderContext, outcome: string, data: unknown): Promise<void> {
    try {
      await order.recorder.recordProviderResult(order.betId, outcome, order.source, data)
    } catch (error) {
      logger.error(`Aposta ${order.betId}: resposta ${outcome} não registrada no histórico (${textOf(error)})`, 'OrderAudit')
    }
  }
}

export const orderAudit = new OrderAudit()
