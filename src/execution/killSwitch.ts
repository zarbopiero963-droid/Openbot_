import { createHash, randomUUID } from 'crypto'
import { existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'fs'
import { dirname } from 'path'
import { logger } from '@logging/index'
import { redact } from '@secrets/redact'
import { renameWithRetry } from '../storage/renameWithRetry'
import type { KillSwitchReason, KillSwitchRecord, KillSwitchState } from '@bolt-types/index'

/**
 * RC-B02 (AGENTS.md §5): kill switch of the execution layer.
 *
 * The authoritative state is a durable flag file next to the database. It is read synchronously
 * immediately before every mutative provider request, so an activation is effective at once in
 * every process, without waiting for the order lock held by a placement in progress, and it can be
 * recorded even when the database is unreadable. StorageManager mirrors it in the `kill_switch`
 * table while it owns the order lock; if either copy says ON, the switch is ON.
 *
 * Fail closed: an unreadable or corrupt flag file means ON. Only `clear()` turns the switch off,
 * and only for the exact activation the operator has seen.
 */
export type { KillSwitchReason, KillSwitchRecord, KillSwitchState }

const REASONS: ReadonlySet<string> = new Set<KillSwitchReason>([
  'MANUAL', 'AUTH_INVALID', 'AMBIGUOUS_UNRESOLVED', 'DB_INTEGRITY', 'DB_RESTORED', 'STATE_UNREADABLE'
])
const MAX_DETAIL = 300
const OFF: KillSwitchState = Object.freeze({ active: false })

export function isKillSwitchReason(value: unknown): value is KillSwitchReason {
  return typeof value === 'string' && REASONS.has(value)
}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === 'ENOENT'
}

/** Where the flag file waits while a deactivation verifies it. */
function clearingPath(flagPath: string): string {
  return `${flagPath}.clearing`
}

/** States that depend on a momentary access problem; a damaged file has the id of its content instead. */
const UNREACHABLE_IDS = ['unreadable', 'no-directory']

function unreadable(id: string, detail: string): KillSwitchState {
  return { active: true, record: { id, reason: 'STATE_UNREADABLE', detail, activatedAt: '' } }
}

function parseState(content: string): KillSwitchState {
  try {
    const value = JSON.parse(content) as Partial<KillSwitchRecord> | null
    if (value && typeof value.id === 'string' && value.id && isKillSwitchReason(value.reason)) {
      return {
        active: true,
        record: {
          id: value.id,
          reason: value.reason,
          detail: String(value.detail ?? ''),
          activatedAt: String(value.activatedAt ?? '')
        }
      }
    }
  } catch {
    // Corrupt content: still ON, identified by its bytes so that it can be cleared explicitly.
  }
  return unreadable(`corrupt-${createHash('sha256').update(content).digest('hex')}`, 'Arquivo de estado do kill switch ilegível')
}

export class KillSwitch {
  private flagPath: string | null = null
  /** Used only when the flag file cannot be written: the process stays stopped anyway. */
  private latch: KillSwitchRecord | null = null
  private lastActive = false
  private readonly listeners = new Set<(state: KillSwitchState) => void>()

  /** Called by StorageManager before the database is opened. */
  configure(flagPath: string): void {
    if (this.flagPath === flagPath) return
    this.flagPath = flagPath
    this.latch = null
    this.lastActive = false
  }

  subscribe(listener: (state: KillSwitchState) => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  getState(): KillSwitchState {
    const state = this.readState()
    if (state.active !== this.lastActive) {
      this.lastActive = state.active
      this.notify(state)
    }
    return state
  }

  isActive(): boolean {
    return this.getState().active
  }

  /**
   * Gate used immediately before every mutative provider request. Returns the message to report
   * when the request must not be sent, or null when it may be sent.
   */
  blockMutation(operation: string): string | null {
    const state = this.getState()
    if (!state.active) return null
    const reason = state.record?.reason ?? 'STATE_UNREADABLE'
    logger.warning(`Kill switch ativo (${reason}): ${operation} não enviado`, 'KillSwitch')
    return `Kill switch ativo (${reason}) — operação não enviada`
  }

  activate(reason: KillSwitchReason, detail: string): KillSwitchState {
    const record: KillSwitchRecord = {
      id: randomUUID(),
      reason,
      detail: redact(detail).slice(0, MAX_DETAIL),
      activatedAt: new Date().toISOString()
    }
    this.write(record)
    logger.error(`KILL SWITCH ATIVADO (${reason}): ${record.detail}`, 'KillSwitch')
    const state = this.readState()
    this.lastActive = state.active
    this.notify(state)
    return state
  }

  /**
   * Automatic activation: an activation already in force keeps its original reason. ON only because
   * the state cannot be reached now is not an activation: it may read OFF again later, so this one is kept.
   */
  trip(reason: KillSwitchReason, detail: string): void {
    const { active, record } = this.getState()
    if (active && !UNREACHABLE_IDS.includes(record?.id ?? '')) logger.warning(`Kill switch já ativo; outro motivo: ${reason} — ${detail}`, 'KillSwitch')
    else this.activate(reason, detail)
  }

  /** RC-C04: a fact the operator must read before turning the switch off, also when it was already on. */
  tripAlways(reason: KillSwitchReason, detail: string): void {
    this.trip(reason, detail)
    const { record } = this.getState()
    const text = redact(detail).slice(0, MAX_DETAIL)
    if (!record || record.reason === 'STATE_UNREADABLE' || record.detail.startsWith(text)) return
    this.write({ ...record, detail: `${text} — ${record.detail}`.slice(0, MAX_DETAIL) })
  }

  /** The provider refused the credentials of a mutative request: stop every further mutation. */
  tripOnAuthFailure(provider: string, httpStatus: number | undefined): void {
    if (httpStatus === 401 || httpStatus === 403) {
      this.trip('AUTH_INVALID', `${provider}: autenticação recusada em uma operação de ordem (HTTP ${httpStatus})`)
    }
  }

  /** RC-C04 (FU-B06-D): the text of an activation written by an older version, without its secrets. Same activation. */
  redactDetail(): void {
    const { record } = this.getState()
    if (!record || this.latch || record.reason === 'STATE_UNREADABLE') return
    const detail = redact(record.detail)
    if (detail !== record.detail) this.write({ ...record, detail })
  }

  /** Recreates the flag file from the database copy (the file was removed or lost). */
  restore(record: KillSwitchRecord): void {
    if (this.isActive()) return
    this.write(record)
    logger.error(`Kill switch restaurado a partir do banco de dados (${record.reason})`, 'KillSwitch')
    this.getState()
  }

  /**
   * Turns the switch off only if `expectedId` is still the activation in force. Call it while owning
   * the order lock (one clearer at a time). The file is moved aside before being checked, so an
   * activation written meanwhile by another process is never lost; while aside it still counts as ON
   * (see readState), so there is no moment, nor crash, in which that activation is not in force.
   */
  clear(expectedId: string): boolean {
    if (this.getState().record?.id !== expectedId) return false
    try {
      if (this.flagPath && !this.removeFlagFile(this.flagPath, expectedId)) return false
    } catch (error) {
      logger.error(`Kill switch não desativado: ${error instanceof Error ? error.message : String(error)}`, 'KillSwitch')
      return false
    }
    this.latch = null
    const state = this.getState()
    if (!state.active) logger.warning('Kill switch desativado pelo operador', 'KillSwitch')
    return !state.active
  }

  /** True when the flag file of `expectedId` is gone (or there was none). Throws if it cannot tell. */
  private removeFlagFile(flagPath: string, expectedId: string): boolean {
    const aside = clearingPath(flagPath)
    try {
      renameSync(flagPath, aside)
    } catch (error) {
      if (!isMissing(error)) throw error
      // No flag file: a leftover of an interrupted clear, or an activation living only in the latch.
    }
    let content: string
    try {
      content = readFileSync(aside, 'utf8')
    } catch (error) {
      if (isMissing(error)) return true
      throw error
    }
    if (parseState(content).record?.id === expectedId) {
      unlinkSync(aside)
      return true
    }
    // Another activation: put the file back; the operator has to see it before turning it off.
    this.latch = null
    renameSync(aside, flagPath)
    return false
  }

  private write(record: KillSwitchRecord): void {
    if (!this.flagPath) {
      this.latch = record
      return
    }
    const temporaryPath = `${this.flagPath}.${process.pid}.${randomUUID()}.tmp`
    try {
      writeFileSync(temporaryPath, JSON.stringify(record), { mode: 0o600, flush: true })
      renameWithRetry(temporaryPath, this.flagPath)
      this.latch = null
    } catch (error) {
      this.latch = record
      try { unlinkSync(temporaryPath) } catch { /* the temporary file may not exist */ }
      logger.error(
        `Kill switch ativo só neste processo, arquivo não gravado: ${error instanceof Error ? error.message : String(error)}`,
        'KillSwitch'
      )
    }
  }

  private readState(): KillSwitchState {
    if (this.latch) return { active: true, record: this.latch }
    if (!this.flagPath) return OFF
    // The flag file is read again at the end: a clear in another process may be putting it back.
    for (const path of [this.flagPath, clearingPath(this.flagPath), this.flagPath]) {
      try {
        return parseState(readFileSync(path, 'utf8'))
      } catch (error) {
        if (!isMissing(error)) {
          const code = (error as NodeJS.ErrnoException).code
          return unreadable('unreadable', `Estado do kill switch inacessível (${code ?? 'erro'})`)
        }
      }
    }
    // Without the data directory there is no state to read. Windows reports it as a missing file.
    if (!existsSync(dirname(this.flagPath))) {
      return unreadable('no-directory', 'Estado do kill switch inacessível (pasta de dados ausente)')
    }
    return OFF
  }

  private notify(state: KillSwitchState): void {
    for (const listener of this.listeners) {
      try {
        listener(state)
      } catch (error) {
        logger.error(`Falha ao propagar o kill switch: ${error instanceof Error ? error.message : String(error)}`, 'KillSwitch')
      }
    }
  }
}

export const killSwitch = new KillSwitch()
