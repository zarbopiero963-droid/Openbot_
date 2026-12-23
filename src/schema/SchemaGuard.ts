import type { PlaceBetResult, ProviderCapabilities, ProviderCapability, RecordableHouse } from '@bolt-types/index'
import { logger } from '@logging/index'
import { notSentRejection } from '../execution/notSent'
import { REGISTRY } from './registry'
import { judge } from './shape'

/**
 * RC-G04: notices when a house changes the format of its answers. While a field that the code needs is not as expected, no
 * new order goes to that house and the capabilities that depend on it are BLOCKED. Reading goes on: an answer that shows
 * that same field good again is what lifts the block. One that does not hold it (an empty list, another market) proves
 * nothing: it neither blocks nor lifts. Cancelling is never blocked.
 * In memory: a restart begins again from the first answers.
 */
export class SchemaGuard {
  /** House and address → field → readings in a row in which it was wrong. */
  private readonly states = new Map<string, Map<string, number>>()

  /**
   * Judges an answer that the house gave with success. True when the code can read it. What is not data (a page, an empty
   * body) is a failed read, not a new format.
   */
  observe(house: RecordableHouse, endpoint: string, answer: unknown): boolean {
    return this.observeAll(house, endpoint, [answer])
  }

  /** The messages of one reading, which counts once: a field is wrong when it is in all those that should hold it. */
  observeAll(house: RecordableHouse, endpoint: string, answers: unknown[]): boolean {
    const { answer: shape, after } = REGISTRY[house][endpoint]
    const data = answers.filter((answer) => answer !== null && typeof answer === 'object')
    if (!shape || data.length === 0) return true
    const { wrong, confirmed } = judge(shape, data)
    const key = `${house}/${endpoint}`
    const fields = this.states.get(key) ?? new Map<string, number>()
    const before = this.blocking(fields, after)
    for (const field of confirmed) fields.delete(field)
    for (const field of wrong) fields.set(field, (fields.get(field) ?? 0) + 1)
    this.states.set(key, fields)
    const now = this.blocking(fields, after)
    // The names of the fields only: the values are of the account.
    if (now.some((field) => !before.includes(field))) logger.error(`${house}: o formato da resposta de «${endpoint}» mudou (${now.join(', ')}). Novas ordens REAL desta casa bloqueadas`, 'SchemaGuard')
    else if (before.length > 0 && now.length === 0) this.lifted(house, endpoint)
    return wrong.length === 0
  }

  /** The code read the same datum in another way: the address is not needed, and may not be asked again. */
  obtained(house: RecordableHouse, endpoint: string): void {
    const key = `${house}/${endpoint}`
    const blocked = this.blocking(this.states.get(key) ?? new Map(), REGISTRY[house][endpoint].after).length > 0
    this.states.delete(key)
    if (blocked) this.lifted(house, endpoint)
  }

  private lifted(house: RecordableHouse, endpoint: string): void {
    logger.info(`${house}: os dados de «${endpoint}» voltaram a ser lidos no formato esperado`, 'SchemaGuard')
  }

  private blocking(fields: Map<string, number>, after: number): string[] {
    return [...fields].filter(([, wrong]) => wrong >= after).map(([field]) => field).sort()
  }

  /** What is blocked now: address and fields. */
  drifts(house: RecordableHouse): Array<{ endpoint: string; fields: string[] }> {
    return Object.entries(REGISTRY[house])
      .map(([endpoint, { after }]) => ({ endpoint, fields: this.blocking(this.states.get(`${house}/${endpoint}`) ?? new Map(), after) }))
      .filter(({ fields }) => fields.length > 0)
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

  /** Asked right before the request that creates an order leaves, with no wait in between: null, or why it must not. */
  blockOrder(house: RecordableHouse): { reason: 'SCHEMA_CHANGED'; message: string } | null {
    const drifts = this.drifts(house)
    if (drifts.length === 0) return null
    const what = drifts.map(({ endpoint, fields }) => `${endpoint}: ${fields.join(', ')}`).join('; ')
    return { reason: 'SCHEMA_CHANGED', message: `Ordem não enviada: o formato das respostas da casa mudou (${what}). Confira as apostas no site; atualize ou reinicie o OpenBot` }
  }

  refuseOrder(house: RecordableHouse): PlaceBetResult | null {
    const blocked = this.blockOrder(house)
    return blocked && notSentRejection(blocked.reason, blocked.message)
  }

  reset(): void {
    this.states.clear()
  }
}

export const schemaGuard = new SchemaGuard()
