import { AsyncLocalStorage } from 'async_hooks'
import { logger } from '@logging/index'
import type { NotSentReason, OperationMode, RealGateState } from '@bolt-types/index'
import { killSwitch } from './killSwitch'

/** `create` makes or changes an order; `cancel` only removes the unmatched part of one already sent. */
export type MutationKind = 'create' | 'cancel'

export interface BlockedMutation {
  reason: Extract<NotSentReason, 'KILL_SWITCH' | 'REAL_DISABLED'>
  message: string
}

/**
 * RC-B03: a request that changes something at a real bookmaker leaves only when all of these hold:
 * kill switch OFF, LIVE enabled (persisted, OFF by default), REAL mode, and REAL confirmed by the user
 * in this session. A REAL mode restored from the settings is not confirmed: it allows the read-only
 * recovery of orders already sent, never a mutation. Everything is closed until proven open.
 */
export class RealGate {
  private live = false
  private mode: OperationMode = 'SIMULATION'
  private confirmed = false
  private readonly placement = new AsyncLocalStorage<{ open: boolean }>()

  getState(): RealGateState {
    return { live: this.live, mode: this.mode, operative: this.closedBecause() === null }
  }

  /** Copy of the persisted flag; turning it off also withdraws the confirmation. */
  setLive(enabled: boolean): void {
    this.live = enabled === true
    if (!this.live) this.confirmed = false
  }

  setMode(mode: OperationMode, confirmed: boolean): void {
    this.mode = mode
    this.confirmed = mode === 'REAL' && confirmed && this.live
  }

  /** Why no REAL mutation may start now, or null when it may (the kill switch is checked apart). */
  closedBecause(): string | null {
    if (!this.live) return 'LIVE desativado'
    if (this.mode !== 'REAL') return 'modo SIMULATION'
    return this.confirmed ? null : 'modo REAL ainda não confirmado nesta sessão'
  }

  /**
   * Gate used immediately before every mutative provider request; null means it may be sent. If the
   * user leaves REAL while a placement is running, only the `cancel` of its own unmatched remainder is
   * still allowed: stopping there would leave an order open and unwatched. Its `create` is not, however
   * far the preparation has gone. Without an explicit kind a request counts as `create`.
   * Turning LIVE off, like the kill switch, stops them too.
   */
  blockMutation(operation: string, kind: MutationKind = 'create'): BlockedMutation | null {
    const killed = killSwitch.blockMutation(operation)
    if (killed) return { reason: 'KILL_SWITCH', message: killed }
    if (kind === 'cancel' && this.live && this.placement.getStore()?.open) return null
    const closed = this.closedBecause()
    if (!closed) return null
    logger.warning(`${closed}: ${operation} não enviado`, 'RealGate')
    return { reason: 'REAL_DISABLED', message: `${closed} — operação não enviada` }
  }

  /** Runs one REAL placement. Timers it leaves behind inherit the context, but find it closed. */
  async runPlacement<T>(place: () => Promise<T>): Promise<T> {
    const context = { open: this.closedBecause() === null }
    try {
      return await this.placement.run(context, place)
    } finally {
      context.open = false
    }
  }
}

export const realGate = new RealGate()
