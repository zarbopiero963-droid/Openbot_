import type { PlaceBetResult, ProviderCapabilities, ProviderCapability, RecordableHouse } from '@bolt-types/index'
import { logger } from '@logging/index'
import { notSentRejection } from '../execution/notSent'
import { REGISTRY } from './registry'
import { violations } from './shape'

interface State { wrong: number; fields: string[] }

/**
 * RC-G04: notices when a house changes the format of its answers. While an answer that the code needs is not the expected
 * one, no new order goes to that house and the capabilities that depend on it are BLOCKED. Reading goes on, because the
 * next good answer of the same address is what lifts the block; cancelling is never blocked.
 * In memory: a restart begins again from the first answers.
 */
export class SchemaGuard {
  private readonly states = new Map<string, State>()

  /**
   * Judges an answer that the house gave with success. True when the code can read it. What is not data (a page, an empty
   * body) is a failed read, not a new format: it neither blocks nor lifts.
   */
  observe(house: RecordableHouse, endpoint: string, answer: unknown): boolean {
    const { answer: shape, after } = REGISTRY[house][endpoint]
    if (!shape || answer === null || typeof answer !== 'object') return true
    const fields = violations(shape, answer)
    const key = `${house}/${endpoint}`
    const before = this.states.get(key)
    if (fields.length === 0) {
      if (before && before.wrong >= after) logger.info(`${house}: a resposta de «${endpoint}» voltou ao formato esperado`, 'SchemaGuard')
      this.states.delete(key)
      return true
    }
    const wrong = (before?.wrong ?? 0) + 1
    this.states.set(key, { wrong, fields })
    // The names of the fields only: the values are of the account.
    if (wrong === after) logger.error(`${house}: o formato da resposta de «${endpoint}» mudou (${fields.join(', ')}). Novas ordens REAL desta casa bloqueadas`, 'SchemaGuard')
    return false
  }

  /** What is blocked now: address and fields. */
  drifts(house: RecordableHouse): Array<{ endpoint: string; fields: string[] }> {
    return [...this.states]
      .filter(([key, state]) => key.startsWith(`${house}/`) && state.wrong >= REGISTRY[house][key.slice(house.length + 1)].after)
      .map(([key, state]) => ({ endpoint: key.slice(house.length + 1), fields: state.fields }))
      .sort((a, b) => (a.endpoint < b.endpoint ? -1 : 1))
  }

  /** The declared capabilities, with BLOCKED in place of SUPPORTED where a format has changed. */
  capabilities(house: RecordableHouse, declared: ProviderCapabilities): ProviderCapabilities {
    const drifts = this.drifts(house)
    if (drifts.length === 0) return declared
    const now = { ...declared }
    for (const { endpoint, fields } of drifts) {
      for (const capability of REGISTRY[house][endpoint].affects as ProviderCapability[]) {
        if (now[capability].status === 'SUPPORTED') now[capability] = Object.freeze({ status: 'BLOCKED', note: `o formato de «${endpoint}» mudou: ${fields.join(', ')}` })
      }
    }
    return Object.freeze(now)
  }

  /** For an adapter, right before the request that creates an order: null, or the refusal. */
  refuseOrder(house: RecordableHouse): PlaceBetResult | null {
    const drifts = this.drifts(house)
    if (drifts.length === 0) return null
    const what = drifts.map(({ endpoint, fields }) => `${endpoint}: ${fields.join(', ')}`).join('; ')
    return notSentRejection('SCHEMA_CHANGED', `Ordem não enviada: o formato das respostas da casa mudou (${what}). Confira as apostas no site; atualize ou reinicie o OpenBot`)
  }

  reset(): void {
    this.states.clear()
  }
}

export const schemaGuard = new SchemaGuard()
