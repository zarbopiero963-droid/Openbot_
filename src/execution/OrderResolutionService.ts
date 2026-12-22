import { randomUUID } from 'crypto'
import { userInfo } from 'os'
import type {
  BetRecord, BetStatus, OperationMode, OrderDecision, OrderResolutionProposal, OrderResolutionRequest, OrderResolutionResult, OrderToReview
} from '@bolt-types/index'
import type { StorageManager } from '@storage/index'
import { AMBIGUOUS_ORDER_GRACE_MS } from './OrderReconciliationService'
import { evidenceMismatch, type OrderEvidence, type OrderEvidenceSource } from './orderEvidence'
import { betLiability } from './RiskManager'
import { StorageBackedSimulationProvider } from './SimulationOrderAdapter'

const PROPOSAL_LIFETIME_MS = 5 * 60_000
const MAX_PROPOSALS_KEPT = 200
const LOOKUP_TIMEOUT_MS = 30_000
const MIN_REASON_LENGTH = 10
const MAX_REASON_LENGTH = 1_000

const DECISIONS: ReadonlySet<OrderDecision> = new Set<OrderDecision>([
  'EVIDENCE', 'NOT_PLACED', 'CLOSED_UNMATCHED', 'UNMATCHED', 'ACCEPTED', 'SETTLED', 'REOPEN'
])

/** Status of a declared decision. An order declared "not placed" is VOIDED, not REJECTED: it never allows a resend. */
const DECLARED_STATUS: Partial<Record<OrderDecision, BetStatus>> = {
  NOT_PLACED: 'VOIDED', CLOSED_UNMATCHED: 'CANCELLED', UNMATCHED: 'UNMATCHED', ACCEPTED: 'ACCEPTED', SETTLED: 'SETTLED'
}

/** RC-C03: an open order already has its status; only how it ended is missing. */
const OVERDUE_DECISIONS: ReadonlySet<OrderDecision> = new Set<OrderDecision>(['EVIDENCE', 'CLOSED_UNMATCHED', 'SETTLED'])

/** Provider statuses that do not contradict what the operator declares. */
const COMPATIBLE: Partial<Record<OrderDecision, ReadonlyArray<OrderEvidence['status']>>> = {
  NOT_PLACED: [], CLOSED_UNMATCHED: ['LAPSED', 'CANCELLED', 'VOIDED', 'REJECTED'], UNMATCHED: ['UNMATCHED'], ACCEPTED: ['ACCEPTED'], SETTLED: ['ACCEPTED']
}

interface Proposal {
  betId: string
  decision: OrderDecision
  reason: string
  version: string
  mode: OperationMode
  toStatus: BetStatus
  externalBetId?: string
  result?: number
  matchedStake?: number
  matchedOdds?: number
  remainingStake?: number
  evidence: Record<string, unknown>
  expiresAt: number
  /** Why its token no longer works. A spent proposal is kept only to record the refusal of a late confirmation. */
  spent?: string
}

export interface OrderResolutionContext {
  storage: StorageManager
  /** Mode the application is in now. */
  mode(): OperationMode
  /** Provider of the selected bookmaker; read only. */
  source(): OrderEvidenceSource | null
}

type Lookup = { answer: 'found'; order: OrderEvidence } | { answer: 'not-found' | 'unavailable' | 'timeout' | 'other-account' | 'account-changed' }

class Refused extends Error {}

/**
 * RC-R02: the operator resolves an order nobody can reconcile automatically, in two steps. `prepare` checks the
 * request, asks the bookmaker (reads only) and changes nothing; `confirm` applies exactly that proposal, only if
 * the row has not changed since. Every resolution and every refusal is stored in the append-only history. There
 * is no way to send, cancel or delete an order from here.
 */
export class OrderResolutionService {
  private readonly proposals = new Map<string, Proposal>()

  constructor(private readonly context: OrderResolutionContext, private readonly now: () => number = Date.now) {}

  list(): OrderToReview[] {
    const source = this.context.source()
    const mode = this.context.mode()
    return this.context.storage.getOrdersToReview().map(({ accountChangedAt, ...item }) => ({
      ...item,
      otherAccount: item.bet.mode === 'REAL' && (this.isOtherAccount(source, item.accountKey) ||
        Boolean(accountChangedAt && item.bet.placedAt < accountChangedAt)),
      evidence: item.bet.mode === 'SIMULATION' ? 'REFERENCE' : source?.isConnected() ? source.evidenceBy : 'NONE',
      ...(item.bet.mode === mode ? {} : { blocked: `Ordem ${item.bet.mode}: mude para o modo ${item.bet.mode} para resolvê-la.` })
    }))
  }

  async prepare(request: OrderResolutionRequest): Promise<OrderResolutionProposal> {
    const { storage } = this.context
    const betId = String(request?.betId ?? '')
    // Under the order lock the database is read again and no placement is in flight.
    const current = await storage.withOrderExecutionLock(async () => storage.getOrderForResolution(betId))
    if (!current) return { ok: false, error: 'Ordem não encontrada.' }
    try {
      const proposal = await this.check(request, current)
      const token = randomUUID()
      for (const item of this.proposals.values()) if (item.betId === betId) item.spent ??= 'proposta substituída por outra mais recente: repita a primeira etapa'
      this.proposals.set(token, proposal)
      for (const key of this.proposals.keys()) if (this.proposals.size > MAX_PROPOSALS_KEPT) this.proposals.delete(key)
      const { decision, toStatus, externalBetId, result } = proposal
      return { ok: true, token, betId, decision, fromStatus: current.bet.status, toStatus, externalBetId, result, evidence: String(proposal.evidence.summary) }
    } catch (error) {
      const refusal = error instanceof Refused ? error.message : `verificação não concluída: ${error instanceof Error ? error.message : String(error)}`
      await this.refuse(betId, request, refusal)
      return { ok: false, error: refusal }
    }
  }

  /** Second step. A token works once; expired, or for a row that changed, it is refused and nothing changes. */
  async confirm(token: string): Promise<OrderResolutionResult> {
    const { storage } = this.context
    const proposal = this.proposals.get(token)
    if (!proposal) return { ok: false, error: 'Confirmação desconhecida: repita a primeira etapa.' }
    const { spent } = proposal
    proposal.spent ??= 'confirmação já usada: repita a primeira etapa'
    const refused = await storage.withOrderExecutionLock(async () => {
      const refusal = spent ?? (this.now() > proposal.expiresAt
        ? 'confirmação expirada: repita a primeira etapa'
        : proposal.mode !== this.context.mode() ? 'o modo de operação mudou desde a primeira etapa' : undefined)
      return storage.resolveOrder({ ...proposal, refusal, author: author() })
    })
    return refused ? { ok: false, error: refused } : { ok: true, status: proposal.toStatus }
  }

  private async refuse(betId: string, request: OrderResolutionRequest, refusal: string): Promise<void> {
    const { storage } = this.context
    await storage.withOrderExecutionLock(async () => storage.resolveOrder({
      betId, refusal, author: author(), evidence: { summary: 'nenhuma' },
      decision: DECISIONS.has(request.decision) ? request.decision : 'INVALID' as OrderDecision,
      reason: String(request.reason ?? '').slice(0, MAX_REASON_LENGTH)
    }))
  }

  private async check(
    request: OrderResolutionRequest,
    current: NonNullable<ReturnType<StorageManager['getOrderForResolution']>>
  ): Promise<Proposal> {
    const { bet, version, reopenTo, accountKey, accountChangedAt } = current
    const { decision } = request
    if (!DECISIONS.has(decision)) throw new Refused('decisão ausente ou desconhecida')
    const reason = typeof request.reason === 'string' ? request.reason.trim() : ''
    if (reason.length < MIN_REASON_LENGTH) throw new Refused(`motivo obrigatório (pelo menos ${MIN_REASON_LENGTH} caracteres)`)
    if (reason.length > MAX_REASON_LENGTH) throw new Refused(`motivo com mais de ${MAX_REASON_LENGTH} caracteres`)
    const mode = this.context.mode()
    if (bet.mode !== mode) throw new Refused(`a ordem é ${bet.mode} e o modo atual é ${mode}`)
    const base = { betId: bet.id, decision, reason, version, mode, expiresAt: this.now() + PROPOSAL_LIFETIME_MS }

    if (decision === 'REOPEN') {
      if (!reopenTo) throw new Refused('não há resolução manual a reabrir, ou a casa já atualizou a ordem')
      return { ...base, toStatus: reopenTo, evidence: { summary: reopenTo === 'UNKNOWN' || reopenTo === 'PENDING' ? 'reabertura: a ordem volta a incerta e conta na exposição' : 'reabertura: a ordem volta ao estado anterior à resolução' } }
    }
    const legacy = bet.status === 'REJECTED' && bet.reviewMark === 'LEGACY_REJECTED'
    const overdue = this.context.storage.isOverdue(bet)
    if (bet.status !== 'PENDING' && bet.status !== 'UNKNOWN' && !legacy && !overdue) throw new Refused(`a ordem não está incerta (${bet.status})`)

    if (overdue && !OVERDUE_DECISIONS.has(decision)) throw new Refused(`a ordem já consta como ${bet.status}: leia o estado na casa ou informe como terminou`)
    if (decision === 'CLOSED_UNMATCHED' && (bet.matchedStake ?? 0) > 0) throw new Refused(`${bet.matchedStake} já constava como correspondido: informe o resultado final`)

    const typed = typeof request.externalBetId === 'string' ? request.externalBetId.trim() : ''
    if (typed.length > 200) throw new Refused('número da ordem inválido')
    if (typed && bet.externalBetId && typed !== bet.externalBetId) throw new Refused('o número da ordem não é o registrado na aposta')
    const externalBetId = bet.externalBetId ?? (typed || undefined)
    if (externalBetId && this.context.storage.isExternalBetIdUsed(externalBetId, bet)) throw new Refused('esse número já pertence a outra aposta')

    if (mode === 'SIMULATION' && decision !== 'EVIDENCE' && decision !== 'NOT_PLACED') {
      throw new Refused('em SIMULATION a ordem só pode ser lida no registro simulado ou declarada não registrada')
    }
    const lookup = await this.lookup(bet, externalBetId, accountKey, accountChangedAt)
    // The answer may be of another bookmaker, selected while this one was being asked.
    if (!this.context.storage.getOrderForResolution(bet.id)) throw new Refused('a casa selecionada mudou durante a consulta')

    if (decision === 'EVIDENCE') {
      if (lookup.answer !== 'found') throw new Refused(EVIDENCE_REFUSAL[lookup.answer])
      const { order } = lookup
      const mismatch = evidenceMismatch(bet, order, this.source(bet)?.accountKey)
      if (mismatch) throw new Refused(`a ordem lida na casa não corresponde: ${mismatch}`)
      if (this.context.storage.isExternalBetIdUsed(order.externalBetId, bet)) throw new Refused('esse número já pertence a outra aposta')
      // As for the settlement: a part already read as matched does not become "nothing matched", unless it was voided.
      if ((bet.matchedStake ?? 0) > 0 && !((order.matchedStake ?? 0) > 0) && order.status !== 'ACCEPTED' && order.status !== 'VOIDED') {
        throw new Refused(`${bet.matchedStake} já constava como correspondido e a casa agora informa ${describe(order)}: informe o resultado final`)
      }
      if (overdue && order.status === bet.status) throw new Refused(`a casa confirma o estado atual: ${describe(order)}`)
      return {
        ...base, toStatus: order.status, externalBetId: order.externalBetId, matchedStake: order.matchedStake, matchedOdds: order.matchedOdds, remainingStake: order.remainingStake,
        evidence: { summary: `${describe(order)}; ${order.clientReference ? 'identificada pela nossa referência' : 'identificada por mercado, seleção, lado e stake'}`, order }
      }
    }

    if (decision === 'NOT_PLACED' && bet.externalBetId) throw new Refused('a casa já deu um número a esta ordem: ela existe')
    if (decision === 'NOT_PLACED' && typed) throw new Refused('uma ordem com número na casa existe')
    if ((decision === 'ACCEPTED' || decision === 'UNMATCHED') && !externalBetId) {
      throw new Refused('informe o número da ordem na casa: sem ele ela não pode ser acompanhada')
    }
    if (mode === 'REAL' && this.now() - new Date(bet.placedAt).getTime() < AMBIGUOUS_ORDER_GRACE_MS) {
      throw new Refused('espere 15 minutos desde o envio: a ordem ainda pode aparecer na casa')
    }
    if (mode === 'SIMULATION' && bet.clientReference && lookup.answer === 'unavailable') throw new Refused('registro simulado ambíguo')
    const contradicts = lookup.answer === 'found' && !COMPATIBLE[decision]?.includes(lookup.order.status)
    if (contradicts) throw new Refused(`a casa responde outra coisa: ${describe(lookup.order)}. Use a evidência da casa`)
    const result = decision === 'SETTLED' ? checkedResult(bet, this.context.storage.getBookmaker(), request.result, lookup.answer === 'found' ? lookup.order.matchedOdds : undefined) : undefined
    const seen = lookup.answer === 'found' ? describe(lookup.order) : LOOKUP_SUMMARY[lookup.answer]
    const warning = decision === 'CLOSED_UNMATCHED' && bet.status === 'ACCEPTED' ? '; ATENÇÃO: a ordem constava como correspondida, em quantidade não informada, e sairá da exposição' : ''
    return {
      ...base, externalBetId, result,
      // The financial data of a legacy rejection declared "not placed" stays as it is: it is only marked as checked.
      toStatus: legacy && decision === 'NOT_PLACED' ? 'REJECTED' : DECLARED_STATUS[decision] as BetStatus,
      evidence: { summary: `declaração do operador; ${seen}${warning}`, lookup: lookup.answer === 'found' ? lookup.order : lookup.answer }
    }
  }

  private source(bet: BetRecord): OrderEvidenceSource | null {
    return bet.mode === 'SIMULATION' ? simulatedEvidence(this.context.storage) : this.context.source()
  }

  private isOtherAccount(source: OrderEvidenceSource | null, accountKey?: string): boolean {
    return Boolean(accountKey && source?.isConnected() && source.accountKey && source.accountKey !== accountKey)
  }

  private async lookup(bet: BetRecord, externalBetId: string | undefined, accountKey: string | undefined, accountChangedAt: string | undefined): Promise<Lookup> {
    const source = this.source(bet)
    if (!source?.isConnected() || (source.evidenceBy === 'ORDER_ID' && !externalBetId)) return { answer: 'unavailable' }
    // "Not found" in an account that did not send the order means nothing.
    if (this.isOtherAccount(source, accountKey)) return { answer: 'other-account' }
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const order = await Promise.race([
        source.readOrderEvidence(bet, externalBetId),
        new Promise<'timeout'>((resolve) => { timer = setTimeout(() => resolve('timeout'), LOOKUP_TIMEOUT_MS) })
      ])
      if (order === 'timeout') return { answer: 'timeout' }
      if (order === null) return { answer: bet.mode === 'REAL' && accountChangedAt && bet.placedAt < accountChangedAt ? 'account-changed' : 'not-found' }
      return order ? { answer: 'found', order } : { answer: 'unavailable' }
    } catch {
      return { answer: 'unavailable' }
    } finally {
      if (timer) clearTimeout(timer)
    }
  }
}

const LOOKUP_SUMMARY: Record<Exclude<Lookup['answer'], 'found'>, string> = {
  'not-found': 'a casa não encontra a ordem pela nossa referência',
  unavailable: 'consulta à casa não disponível',
  timeout: 'a casa não respondeu à consulta',
  'other-account': 'a conta conectada não é a que enviou a ordem',
  'account-changed': 'a casa não encontra a ordem, mas a chave ou conta mudou desde o envio: não prova nada'
}

const EVIDENCE_REFUSAL: Record<Exclude<Lookup['answer'], 'found'>, string> = {
  'not-found': 'a casa não encontra a ordem (isso não prova que ela não existe)',
  unavailable: 'a casa não deu uma resposta utilizável: confira a conexão e o número da ordem',
  timeout: 'a casa não respondeu à consulta',
  'other-account': 'a conta conectada não é a que enviou a ordem',
  'account-changed': 'a casa não encontra a ordem, mas a chave ou conta mudou desde o envio'
}

function describe(order: OrderEvidence): string {
  return `ordem ${order.externalBetId}: ${order.status}${order.requestedStake === undefined ? '' : `, stake ${order.requestedStake}`}${
    order.requestedOdds === undefined ? '' : ` @ ${order.requestedOdds}`}${order.matchedStake === undefined ? '' : `, correspondido ${order.matchedStake}`}`
}

/**
 * A declared result cannot be a larger loss than the risk of the order, nor a gain the order could not make. A BACK
 * may have been matched at a better price than asked: up to half more, or the price the bookmaker gives.
 * RC-D01: a LAY of Magic Markets (only REAL orders get here) has the price and the stake of the `against` bet itself, as a BACK (FU-D01-A).
 */
function checkedResult(bet: BetRecord, house: string | null, value: unknown, matchedOdds = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Refused('informe o resultado final (lucro ou prejuízo)')
  const result = Math.round(value * 100) / 100
  const side = house === 'magicmarkets' ? 'BACK' : bet.side
  const maxLoss = betLiability(side, bet.stake, bet.limitOdds ?? bet.odds)
  const maxGain = side === 'LAY' ? bet.stake : bet.stake * (Math.max(bet.odds * 1.5, matchedOdds) - 1)
  if (result < -maxLoss - 0.005 || result > maxGain + 0.005) throw new Refused(`resultado impossível para esta ordem (entre ${(-maxLoss).toFixed(2)} e ${maxGain.toFixed(2)})`)
  return result
}

/** The user of this computer: OpenBot has no accounts of its own. */
function author(): string {
  try {
    return userInfo().username || 'operador'
  } catch {
    return 'operador'
  }
}

/** In SIMULATION the only "bookmaker" is the local ledger. */
function simulatedEvidence(storage: StorageManager): OrderEvidenceSource {
  const ledger = new StorageBackedSimulationProvider(storage)
  return {
    evidenceBy: 'REFERENCE',
    accountKey: ledger.accountKey,
    isConnected: () => true,
    readOrderEvidence: async (bet) => {
      if (!bet.clientReference) return undefined
      const found = await ledger.findOrdersByClientReference(bet.clientReference)
      return found === null ? null : found.length === 1 ? found[0] : undefined
    }
  }
}
