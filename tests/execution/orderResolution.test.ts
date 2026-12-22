import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@api/activeProvider', () => ({ getActiveBookmaker: () => 'betfair' }))
vi.mock('electron', () => ({ app: { getPath: () => '/tmp' }, session: {}, safeStorage: {} }))
vi.mock('@telegram/index', () => ({ telegramNotifier: { notifyBetPlaced: vi.fn() } }))
vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))
import { spawn } from 'child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir, userInfo } from 'os'
import { join, resolve } from 'path'
import initSqlJs from 'sql.js'
import type { BetRecord, OperationMode, OrderDecision, OrderResolutionRequest } from '@bolt-types/index'
import { registerSecret } from '@secrets/index'
import { StorageManager } from '@storage/index'
import { queryAll, queryGet, runSql } from '../../src/storage/database'
import { ExecutionEngine } from '../../src/execution/ExecutionEngine'
import { OrderResolutionService } from '../../src/execution/OrderResolutionService'
import type { OrderEvidence, OrderEvidenceSource } from '../../src/execution/orderEvidence'
import { blocksDuplicateResend } from '../../src/execution/placeResultStatus'

/** RC-R02: assisted resolution of the uncertain orders. Real storage, no network. */

let dir: string
let storage: StorageManager
let mode: OperationMode
let answer: OrderEvidence | null | undefined | Error
let source: (OrderEvidenceSource & { asked: Array<[string, string | undefined]>; connected: boolean }) | null
let clock: number
let service: OrderResolutionService

const path = (): string => join(dir, 'openbot.db')
const open = async (): Promise<StorageManager> => {
  const manager = new StorageManager()
  manager.setBookmaker('betfair')
  expect(await manager.initialize(dir)).toMatchObject({ initialized: true })
  return manager
}
const reopen = async (): Promise<void> => {
  await storage.close()
  storage = await open()
}
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'openbot-r02-'))
  storage = await open()
  mode = 'REAL'
  answer = undefined
  clock = Date.now()
  const asked: Array<[string, string | undefined]> = []
  source = {
    asked, connected: true, evidenceBy: 'ORDER_ID',
    isConnected: () => source!.connected,
    readOrderEvidence: async (bet, id) => {
      asked.push([bet.id, id])
      if (answer instanceof Error) throw answer
      return answer
    }
  }
  service = new OrderResolutionService({ get storage() { return storage }, mode: () => mode, source: () => source }, () => clock)
})
afterEach(async () => {
  await storage.close()
  rmSync(dir, { recursive: true, force: true })
})

const REASON = 'conferido em Minhas apostas'
const bet = (id: string, extra: Partial<BetRecord> = {}): BetRecord => ({
  id, strategyId: 's', strategyName: 'S', eventId: 'e', eventName: 'A v B', marketId: 'm', marketName: 'MO', selectionId: 'x',
  selectionName: 'A', side: 'BACK', odds: 2, stake: 10, status: 'UNKNOWN', mode: 'REAL', placedAt: '2026-12-01T10:00:00.000Z',
  clientReference: `ref-${id}`, ...extra
})
const found = (extra: Partial<OrderEvidence> = {}): OrderEvidence => ({
  externalBetId: 'ext-1', bookmaker: 'betfair', status: 'ACCEPTED', marketId: 'm', selectionId: 'x', side: 'BACK', requestedStake: 10, matchedStake: 10, matchedOdds: 2.1, ...extra
})
const row = (id: string): Record<string, unknown> => queryGet('SELECT * FROM bets WHERE id = ?', [id])!
type Resolution = { decision: string; outcome: string; refusal: string | null; author: string; reason: string; evidence: string; from_status: string; to_status: string; to_external_bet_id: string | null; created_at: string }
const resolutions = (id = 'b1'): Resolution[] => queryAll('SELECT * FROM order_resolutions WHERE bet_id = ? ORDER BY id', [id])
const history = (id = 'b1'): string[] => queryAll<{ event_type: string; outcome: string | null; source: string }>(
  'SELECT * FROM order_events WHERE bet_id = ? ORDER BY id', [id]).map((e) => [e.event_type, e.outcome, e.source].filter(Boolean).join(':'))
const resolveOrder = async (request: Partial<OrderResolutionRequest>) => {
  const proposal = await service.prepare({ betId: 'b1', decision: 'NOT_PLACED', reason: REASON, ...request })
  return proposal.ok ? service.confirm(proposal.token) : proposal
}
/** Refused in the first step: nothing of the row changes, one refusal in the history. */
const expectRefused = async (request: Partial<OrderResolutionRequest>, why: RegExp, id = 'b1'): Promise<void> => {
  const before = row(id)
  const count = resolutions(id).length
  const proposal = await service.prepare({ betId: id, decision: 'NOT_PLACED', reason: REASON, ...request })
  expect(proposal).toEqual({ ok: false, error: expect.stringMatching(why) })
  expect(row(id)).toEqual(before)
  expect(resolutions(id)).toHaveLength(count + 1)
  expect(resolutions(id).at(-1)).toMatchObject({ outcome: 'REFUSED', refusal: expect.stringMatching(why), from_status: before.status, to_status: before.status, author: userInfo().username })
  expect(history(id).at(-1)).toBe('RECONCILIATION:OPERATOR_REFUSED:OPERATOR')
}

describe('T-R02-01 — nothing without evidence or a reasoned confirmation', () => {
  it.each<[string, Partial<OrderResolutionRequest>, RegExp]>([
    ['empty request', { decision: undefined as never, reason: undefined as never }, /decisão ausente/],
    ['unknown decision', { decision: 'DELETE' as never }, /decisão ausente/],
    ['no reason', { reason: '' }, /motivo obrigatório/],
    ['blank reason', { reason: ' '.repeat(40) }, /motivo obrigatório/],
    ['short reason', { reason: 'ok' }, /motivo obrigatório/],
    ['endless reason', { reason: 'x'.repeat(1001) }, /mais de 1000/],
    ['matched without its number', { decision: 'ACCEPTED' }, /informe o número/],
    ['open without its number', { decision: 'UNMATCHED' }, /informe o número/],
    ['"not placed" with a number', { externalBetId: 'ext-1' }, /com número na casa existe/],
    ['settled without a result', { decision: 'SETTLED' }, /resultado final/],
    ['settled with NaN', { decision: 'SETTLED', result: Number.NaN }, /resultado final/],
    ['a loss larger than the risk', { decision: 'SETTLED', result: -10.02 }, /resultado impossível/],
    ['an endless number', { decision: 'ACCEPTED', externalBetId: '9'.repeat(201) }, /número da ordem inválido/],
    ['evidence without a number', { decision: 'EVIDENCE' }, /resposta utilizável/],
    ['nothing to reopen', { decision: 'REOPEN' }, /não há resolução/]
  ])('%s', async (_name, request, why) => {
    await storage.saveBet(bet('b1'))
    await expectRefused(request, why)
  })

  it('the first step alone changes nothing; the second works once, and only for its own proposal', async () => {
    await storage.saveBet(bet('b1'))
    const before = row('b1')
    const proposal = await service.prepare({ betId: 'b1', decision: 'NOT_PLACED', reason: REASON })
    expect(proposal).toMatchObject({ ok: true, fromStatus: 'UNKNOWN', toStatus: 'VOIDED' })
    expect([row('b1'), resolutions()]).toEqual([before, []])
    expect(await service.confirm('another-token')).toMatchObject({ ok: false })
    expect(row('b1')).toEqual(before)
    const token = (proposal as { token: string }).token
    expect(await service.confirm(token)).toEqual({ ok: true, status: 'VOIDED' })
    expect(await service.confirm(token)).toMatchObject({ ok: false, error: expect.stringContaining('já usada') })
    expect(resolutions().map((r) => [r.outcome, r.refusal])).toEqual([['APPLIED', null], ['REFUSED', expect.stringContaining('já usada')]])
    expect(row('b1').status).toBe('VOIDED')
  })

  it('a new first step cancels the previous one of the same order', async () => {
    await storage.saveBet(bet('b1'))
    const first = await service.prepare({ betId: 'b1', decision: 'NOT_PLACED', reason: REASON }) as { token: string }
    await service.prepare({ betId: 'b1', decision: 'CLOSED_UNMATCHED', reason: REASON })
    expect(await service.confirm(first.token)).toMatchObject({ ok: false, error: expect.stringContaining('substituída') })
    expect(row('b1').status).toBe('UNKNOWN')
    expect(resolutions()).toMatchObject([{ outcome: 'REFUSED', decision: 'NOT_PLACED', reason: REASON }])
  })

  it('a confirmation that comes too late, or after a change of mode, is refused and recorded', async () => {
    await storage.saveBet(bet('b1'))
    const late = await service.prepare({ betId: 'b1', decision: 'NOT_PLACED', reason: REASON }) as { token: string }
    clock += 5 * 60_000 + 1
    expect(await service.confirm(late.token)).toMatchObject({ ok: false, error: expect.stringContaining('expirada') })
    const moved = await service.prepare({ betId: 'b1', decision: 'NOT_PLACED', reason: REASON }) as { token: string }
    mode = 'SIMULATION'
    expect(await service.confirm(moved.token)).toMatchObject({ ok: false, error: expect.stringContaining('modo') })
    expect(row('b1').status).toBe('UNKNOWN')
    expect(resolutions().map((r) => r.outcome)).toEqual(['REFUSED', 'REFUSED'])
  })

  it('a recent order cannot be declared without evidence: it may still appear', async () => {
    await storage.saveBet(bet('b1', { placedAt: new Date(clock - 15 * 60_000 + 1000).toISOString() }))
    for (const request of [{}, { decision: 'CLOSED_UNMATCHED' as const }, { decision: 'SETTLED' as const, result: 1 }]) await expectRefused(request, /espere 15 minutos/)
    clock += 1000
    expect(await resolveOrder({})).toEqual({ ok: true, status: 'VOIDED' })
  })

  it.each(['ACCEPTED', 'UNMATCHED', 'SETTLED', 'LAPSED', 'CANCELLED', 'VOIDED', 'REJECTED'] as const)('an order that is not uncertain (%s) is not touched', async (status) => {
    await storage.saveBet(bet('b1', { status, placedAt: new Date().toISOString() }))
    await expectRefused({}, /não está incerta/)
  })

  it('an unknown order: an answer, no event', async () => {
    expect(await service.prepare({ betId: 'nope', decision: 'NOT_PLACED', reason: REASON })).toEqual({ ok: false, error: 'Ordem não encontrada.' })
    expect(await service.prepare(undefined as never)).toMatchObject({ ok: false })
    expect(queryAll('SELECT * FROM order_resolutions')).toEqual([])
  })
})

describe('T-R02-02 — a confirmed resolution, its record and its effects', () => {
  it.each<[OrderDecision, Partial<OrderResolutionRequest>, Record<string, unknown>, number]>([
    ['NOT_PLACED', {}, { status: 'VOIDED', result: 0, external_bet_id: null }, 0],
    ['CLOSED_UNMATCHED', {}, { status: 'CANCELLED', result: 0 }, 0],
    ['UNMATCHED', { externalBetId: ' ext-1 ' }, { status: 'UNMATCHED', result: null, settled_at: null, external_bet_id: 'ext-1' }, 10],
    ['ACCEPTED', { externalBetId: 'ext-1' }, { status: 'ACCEPTED', result: null, settled_at: null, external_bet_id: 'ext-1' }, 10],
    ['SETTLED', { result: -9.999 }, { status: 'SETTLED', result: -10 }, 0]
  ])('%s', async (decision, request, expected, exposure) => {
    await storage.saveBet(bet('b1', { statusMessage: 'sem resposta' }))
    expect(await storage.getOpenExposure('REAL')).toBe(10)
    expect(await resolveOrder({ decision, ...request })).toEqual({ ok: true, status: expected.status })
    await reopen()
    expect(row('b1')).toMatchObject({ ...expected, stake: 10, odds: 2, recovered_at: expect.any(String) })
    expect(Boolean(row('b1').settled_at)).toBe(exposure === 0)
    expect(await storage.getOpenExposure('REAL')).toBe(exposure)
    expect(resolutions()).toEqual([expect.objectContaining({
      decision, outcome: 'APPLIED', refusal: null, author: userInfo().username, reason: REASON, from_status: 'UNKNOWN', to_status: expected.status,
      created_at: expect.stringMatching(/^20\d\d-/), evidence: expect.stringContaining('declaração do operador')
    })])
    expect(history()).toEqual(['STATUS:EXECUTION', 'STATUS:OPERATOR', `RECONCILIATION:OPERATOR_${decision}:OPERATOR`])
    const payload = JSON.parse((await storage.getOrderEvents('b1')).at(-1)!.payload!) as Record<string, unknown>
    expect(payload).toMatchObject({ author: userInfo().username, reason: REASON, decision })
    // Never sent again, whatever the operator declared, and never cancelled automatically.
    const stored = (await storage.getBets())[0]
    expect(blocksDuplicateResend(stored.status, Boolean(stored.externalBetId))).toBe(true)
    expect(storage.getAutoMutationGuard('b1').recovered).toBe(true)
  })

  it('limits of a declared result: BACK and LAY', async () => {
    await storage.saveBet(bet('b1', { side: 'LAY', odds: 4 }))
    await expectRefused({ decision: 'SETTLED', result: -30.02 }, /resultado impossível/)
    await expectRefused({ decision: 'SETTLED', result: 10.02 }, /resultado impossível/)
    expect(await resolveOrder({ decision: 'SETTLED', result: -30 })).toMatchObject({ ok: true })
    expect((await storage.getRiskSnapshot('REAL', { strategyId: 's', eventId: 'e', marketId: 'm' })).resultToday).toBe(-30)
  })

  // RC-D01, B-3 of the review of #108: `against` is stored with its own price and stake; what it can lose is the stake.
  it.each([[1.5, 20, -20, 10], [3, 10, -10, 20]])('real LAY of Magic Markets at %s, stake %s: from %s to its own gain', async (odds, stake, loss, gain) => {
    storage.setBookmaker('magicmarkets')
    const lay = { side: 'LAY' as const, marketId: 'fb|e|against,h', odds, stake }
    await storage.saveBet(bet('b1', lay))
    await expectRefused({ decision: 'SETTLED', result: loss - 0.02 }, /resultado impossível/)
    // As for a BACK, the price may have been up to half better than asked.
    await expectRefused({ decision: 'SETTLED', result: stake * (odds * 1.5 - 1) + 0.02 }, /resultado impossível/)
    expect(await resolveOrder({ decision: 'SETTLED', result: loss })).toMatchObject({ ok: true })
    await storage.saveBet(bet('b2', lay))
    expect(await resolveOrder({ betId: 'b2', decision: 'SETTLED', result: gain })).toMatchObject({ ok: true })
    expect((await storage.getRiskSnapshot('REAL', { strategyId: 's', eventId: 'e', marketId: 'm' })).resultToday).toBe(loss + gain)
  })

  it('an order that already has a number keeps it, and exists', async () => {
    await storage.saveBet(bet('b1', { status: 'PENDING', externalBetId: 'ext-1' }))
    await expectRefused({}, /já deu um número/)
    await expectRefused({ decision: 'ACCEPTED', externalBetId: 'ext-2' }, /não é o registrado/)
    expect(await resolveOrder({ decision: 'ACCEPTED' })).toMatchObject({ ok: true })
    expect(row('b1').external_bet_id).toBe('ext-1')
  })

  it('a number that belongs to another bet is refused, also if taken between the two steps', async () => {
    await storage.saveBet(bet('b1'))
    await storage.saveBet(bet('b2', { status: 'ACCEPTED', externalBetId: 'ext-2' }))
    await expectRefused({ decision: 'ACCEPTED', externalBetId: 'ext-2' }, /outra aposta/)
    const proposal = await service.prepare({ betId: 'b1', decision: 'ACCEPTED', externalBetId: 'ext-3', reason: REASON }) as { token: string }
    await storage.updateBetStatus('b2', 'ACCEPTED', undefined, 'ext-3')
    expect(await service.confirm(proposal.token)).toMatchObject({ ok: false, error: expect.stringContaining('outra aposta') })
    expect(row('b1').status).toBe('UNKNOWN')
  })

  it('a secret typed in the reason is not stored', async () => {
    registerSecret('r02-very-secret-value-123456')
    await storage.saveBet(bet('b1'))
    answer = found({ externalBetId: 'r02-very-secret-value-123456' })
    await service.prepare({ betId: 'b1', decision: 'CLOSED_UNMATCHED', externalBetId: 'ext-1', reason: REASON })
    expect(resolutions()[0].refusal).toContain('ordem ***')
    answer = undefined
    await resolveOrder({ reason: 'verificado com r02-very-secret-value-123456' })
    expect(readFileSync(path()).includes('r02-very-secret-value-123456')).toBe(false)
  })

  it('the record is append-only and does not expire', async () => {
    await storage.saveBet(bet('b1'))
    await resolveOrder({})
    const before = resolutions()
    for (const sql of ["UPDATE order_resolutions SET reason = 'x'", 'DELETE FROM order_resolutions', "INSERT OR REPLACE INTO order_resolutions SELECT * FROM order_resolutions"]) {
      expect(() => runSql(sql)).toThrow(/append-only/)
    }
    expect(resolutions()).toEqual(before)
    for (const column of ['reason', 'evidence']) {
      expect(() => runSql(`INSERT INTO order_resolutions (bet_id, bookmaker, mode, decision, outcome, author, reason, evidence, from_status, to_status)
        SELECT bet_id, bookmaker, mode, decision, outcome, author, ${column === 'reason' ? "' '" : 'reason'}, ${column === 'evidence' ? "''" : 'evidence'}, from_status, to_status FROM order_resolutions`)).toThrow(/CHECK/)
    }
  })

  it('all or nothing: a resolution whose record cannot be written changes nothing', async () => {
    await storage.saveBet(bet('b1'))
    const proposal = await service.prepare({ betId: 'b1', decision: 'NOT_PLACED', reason: REASON }) as { token: string }
    runSql("CREATE TRIGGER broken BEFORE INSERT ON order_events WHEN NEW.outcome = 'OPERATOR_NOT_PLACED' BEGIN SELECT RAISE(ABORT, 'disk'); END")
    await expect(service.confirm(proposal.token)).rejects.toThrow(/disk/)
    expect(row('b1').status).toBe('UNKNOWN')
    expect(resolutions()).toEqual([])
    await reopen()
    expect(row('b1').status).toBe('UNKNOWN')
    expect(resolutions()).toEqual([])
  })
})

describe('reopening: a new event, never a deletion', () => {
  it.each<[OrderDecision, Partial<OrderResolutionRequest>]>([['NOT_PLACED', {}], ['ACCEPTED', { externalBetId: 'ext-1' }], ['SETTLED', { result: 4 }]])('%s → UNKNOWN as before', async (decision, request) => {
    await storage.saveBet(bet('b1', { statusMessage: 'sem resposta' }))
    const before = row('b1')
    await resolveOrder({ decision, ...request })
    // Declared accepted, and placed long ago: to be checked again, and still reopenable.
    expect(service.list()).toMatchObject([{ kind: decision === 'ACCEPTED' ? 'OVERDUE' : 'RESOLVED', reopenable: true, resolution: { decision, reason: REASON } }])
    expect(await resolveOrder({ decision: 'REOPEN', reason: 'número errado, era outra' })).toEqual({ ok: true, status: 'UNKNOWN' })
    expect(row('b1')).toEqual({ ...before, recovered_at: expect.any(String) })
    expect(await storage.getOpenExposure('REAL')).toBe(10)
    expect(resolutions().map((r) => r.decision)).toEqual([decision, 'REOPEN'])
    await expectRefused({ decision: 'REOPEN' }, /não há resolução/)
    expect(await resolveOrder({ decision: 'CLOSED_UNMATCHED' })).toMatchObject({ ok: true })
  })

  it('listed for 30 days', async () => {
    await storage.saveBet(bet('b1'))
    await resolveOrder({})
    const now = Date.now()
    const time = vi.spyOn(Date, 'now')
    try {
      time.mockReturnValue(now + 30 * 86_400_000 - 5_000)
      expect(service.list()).toHaveLength(1)
      time.mockReturnValue(now + 30 * 86_400_000 + 5_000)
      expect(service.list()).toEqual([])
    } finally {
      time.mockRestore()
    }
  })

  it('not after the bookmaker has updated the order', async () => {
    await storage.saveBet(bet('b1'))
    await resolveOrder({ decision: 'ACCEPTED', externalBetId: 'ext-1' })
    await storage.updateBetStatus('b1', 'SETTLED', 5, 'ext-1')
    expect(service.list()).toEqual([])
    await expectRefused({ decision: 'REOPEN' }, /já atualizou/)
  })
})

describe('T-R02-03 — evidence read from the bookmaker', () => {
  it.each(['ACCEPTED', 'UNMATCHED', 'LAPSED', 'CANCELLED', 'VOIDED', 'REJECTED'] as const)('%s: state, exposure and record', async (status) => {
    await storage.saveBet(bet('b1'))
    answer = found({ status })
    const proposal = await service.prepare({ betId: 'b1', decision: 'EVIDENCE', externalBetId: 'ext-1', reason: REASON })
    expect(proposal).toMatchObject({ ok: true, toStatus: status, externalBetId: 'ext-1', evidence: expect.stringContaining('ordem ext-1') })
    expect(await service.confirm((proposal as { token: string }).token)).toEqual({ ok: true, status })
    expect(source!.asked).toEqual([['b1', 'ext-1']])
    expect(row('b1')).toMatchObject({ status, external_bet_id: 'ext-1', stake: 10, odds: 2, result: ['LAPSED', 'CANCELLED', 'VOIDED'].includes(status) ? 0 : null })
    expect(await storage.getOpenExposure('REAL')).toBe(status === 'ACCEPTED' || status === 'UNMATCHED' ? 10 : 0)
    expect(JSON.parse(resolutions()[0].evidence)).toMatchObject({ order: { externalBetId: 'ext-1', status } })
  })

  it.each<[string, Partial<OrderEvidence>, RegExp]>([
    ['another market', { marketId: 'm2' }, /mercado/], ['no market', { marketId: undefined }, /mercado/],
    ['another selection', { selectionId: 'y' }, /seleção/], ['no selection', { selectionId: undefined }, /seleção/],
    ['another side', { side: 'LAY' }, /lado/], ['no side', { side: undefined }, /lado/],
    ['another stake', { requestedStake: 10.02 }, /stake/], ['no stake', { requestedStake: undefined }, /stake/], ['NaN stake', { requestedStake: Number.NaN }, /stake/],
    ['another event', { eventId: 'e2' }, /evento/], ['another reference', { clientReference: 'ref-b9' }, /referência/],
    ['made before the bet', { createdAt: Date.parse('2026-12-01T09:54:59.000Z') }, /anterior/], ['no number', { externalBetId: ' ' }, /número/]
  ])('an order that is not provably this one is refused: %s', async (_name, extra, why) => {
    await storage.saveBet(bet('b1'))
    answer = found(extra)
    await expectRefused({ decision: 'EVIDENCE', externalBetId: 'ext-1' }, why)
  })

  it('found by our own random reference: missing data is allowed, contradicting data is not', async () => {
    source = Object.assign(source!, { evidenceBy: 'REFERENCE' as const, accountKey: 'acc-1' })
    await storage.saveBet(bet('b1'), undefined, 'acc-1')
    const own = { externalBetId: 'ext-1', bookmaker: 'betfair' as const, clientReference: 'ref-b1', accountKey: 'acc-1', status: 'ACCEPTED' as const }
    answer = { ...own, side: 'LAY' }
    await expectRefused({ decision: 'EVIDENCE' }, /lado/)
    answer = { ...own, accountKey: 'acc-2' }
    await expectRefused({ decision: 'EVIDENCE' }, /outra conta/)
    answer = own
    expect(await resolveOrder({ decision: 'EVIDENCE' })).toMatchObject({ ok: true })
    expect(source.asked.at(-1)).toEqual(['b1', undefined])
  })

  it.each<[string, OrderEvidence | null | undefined | Error, RegExp]>([
    ['not found', null, /não prova que ela não existe/], ['unusable', undefined, /resposta utilizável/], ['failing', new Error('HTTP 500'), /resposta utilizável/]
  ])('%s is never evidence', async (_name, given, why) => {
    await storage.saveBet(bet('b1'))
    answer = given
    await expectRefused({ decision: 'EVIDENCE', externalBetId: 'ext-1' }, why)
  })

  it('no answer in 30 seconds is not evidence', async () => {
    await storage.saveBet(bet('b1'))
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      let asked!: () => void
      const reached = new Promise<void>((done) => { asked = done })
      source!.readOrderEvidence = () => { asked(); return new Promise(() => {}) }
      const pending = service.prepare({ betId: 'b1', decision: 'EVIDENCE', externalBetId: 'ext-1', reason: REASON })
      await reached
      await vi.advanceTimersByTimeAsync(30_000)
      vi.useRealTimers()
      expect(await pending).toEqual({ ok: false, error: 'a casa não respondeu à consulta' })
    } finally {
      vi.useRealTimers()
    }
  })

  it.each<[OrderDecision, OrderEvidence['status'], boolean]>([
    ['CLOSED_UNMATCHED', 'ACCEPTED', false], ['CLOSED_UNMATCHED', 'UNMATCHED', false], ['CLOSED_UNMATCHED', 'LAPSED', true],
    ['ACCEPTED', 'LAPSED', false], ['ACCEPTED', 'ACCEPTED', true], ['UNMATCHED', 'ACCEPTED', false], ['SETTLED', 'UNMATCHED', false], ['SETTLED', 'ACCEPTED', true]
  ])('the operator declares %s, the bookmaker says %s → accepted: %s', async (decision, status, ok) => {
    await storage.saveBet(bet('b1'))
    answer = found({ status })
    const request = { decision, externalBetId: 'ext-1', ...(decision === 'SETTLED' ? { result: 1 } : {}) }
    if (ok) expect(await resolveOrder(request)).toMatchObject({ ok: true })
    else await expectRefused(request, /a casa responde outra coisa/)
  })

  it('"not placed" is refused when the bookmaker finds the order, allowed with its "not found" in the record', async () => {
    source = Object.assign(source!, { evidenceBy: 'REFERENCE' as const })
    await storage.saveBet(bet('b1'))
    answer = found({ status: 'LAPSED' })
    await expectRefused({}, /a casa responde outra coisa/)
    answer = null
    expect(await resolveOrder({})).toMatchObject({ ok: true })
    expect(resolutions().at(-1)!.evidence).toContain('não encontra a ordem pela nossa referência')
  })

  it('an order that already has a number is not another order found by our reference', async () => {
    source = Object.assign(source!, { evidenceBy: 'REFERENCE' as const })
    await storage.saveBet(bet('b1', { status: 'PENDING', externalBetId: 'ext-9' }))
    answer = found({ clientReference: 'ref-b1' })
    await expectRefused({ decision: 'EVIDENCE' }, /não é o registrado/)
  })

  it('found by our reference with a number that already belongs to another bet: refused in the first step', async () => {
    source = Object.assign(source!, { evidenceBy: 'REFERENCE' as const })
    await storage.saveBet(bet('b1'))
    await storage.saveBet(bet('b2', { status: 'ACCEPTED', externalBetId: 'ext-1' }))
    answer = found({ clientReference: 'ref-b1' })
    await expectRefused({ decision: 'EVIDENCE' }, /outra aposta/)
  })

  it('an account that is not the one of the order proves nothing, and is shown', async () => {
    source = Object.assign(source!, { evidenceBy: 'REFERENCE' as const, accountKey: 'acc-2' })
    await storage.saveBet(bet('b1'), undefined, 'acc-1')
    answer = null
    expect(service.list()).toMatchObject([{ accountKey: 'acc-1', otherAccount: true }])
    await expectRefused({ decision: 'EVIDENCE' }, /a conta conectada não é/)
    expect(source.asked).toEqual([])
    expect(await resolveOrder({})).toMatchObject({ ok: true })
    expect(resolutions().at(-1)!.evidence).toContain('conta conectada não é a que enviou')
  })

  it('FU-R01-B: a change of the Magic key marks the orders sent before it', async () => {
    await storage.saveBet(bet('b1'))
    expect(service.list()[0].otherAccount).toBe(false)
    await storage.recordAccountChange('betfair')
    await storage.saveBet(bet('b2', { placedAt: new Date(Date.now() + 1000).toISOString() }))
    expect(service.list().map((item) => [item.bet.id, item.otherAccount])).toEqual([['b2', false], ['b1', true]])
    await reopen()
    expect(service.list().find((item) => item.bet.id === 'b1')!.otherAccount).toBe(true)
  })
})

describe('the list of the orders to check', () => {
  it('uncertain orders of the selected bookmaker with their evidence; the others are not listed', async () => {
    await storage.saveBet(bet('b1'), undefined, 'acc-1')
    await storage.recordProviderResult('b1', 'EXCEPTION', 'EXECUTION', {})
    storage.recordReconciliation([{ betId: 'b1', outcome: 'not-found' }], 'acc-1')
    await storage.saveBet(bet('b2', { status: 'ACCEPTED', placedAt: new Date().toISOString() }))
    await storage.saveBet(bet('b3', { status: 'REJECTED' }))
    expect(service.list()).toEqual([expect.objectContaining({
      kind: 'UNCERTAIN', accountKey: 'acc-1', evidence: 'ORDER_ID', otherAccount: false,
      lastLookup: { outcome: 'not-found', at: expect.any(String) }, lastProviderResult: { outcome: 'EXCEPTION', at: expect.any(String) }
    })])
    source!.connected = false
    expect(service.list()[0].evidence).toBe('NONE')
    storage.setBookmaker('betdex')
    expect(service.list()).toEqual([])
  })

  it('a refusal of the operator does not hide or repeat the outcome of the reconciliation', async () => {
    await storage.saveBet(bet('b1'))
    storage.recordReconciliation([{ betId: 'b1', outcome: 'not-found' }], 'a')
    await service.prepare({ betId: 'b1', decision: 'NOT_PLACED', reason: '' })
    storage.recordReconciliation([{ betId: 'b1', outcome: 'not-found' }], 'a')
    expect(history().filter((event) => event.includes('not-found'))).toHaveLength(1)
    expect(service.list()[0].lastLookup?.outcome).toBe('not-found')
  })
})

describe('T-R02-05 — a row cannot be deleted to free the exposure', () => {
  it('uncertain, resolved and legacy rows survive every deletion the application offers', async () => {
    const old = '2026-01-01T00:00:00.000Z'
    for (const id of ['unknown', 'resolved', 'reopened', 'legacy', 'plain']) await storage.saveBet(bet(id, { placedAt: old, ...(id === 'legacy' || id === 'plain' ? { status: 'REJECTED' } : {}) }))
    runSql("UPDATE bets SET review_mark = 'LEGACY_REJECTED' WHERE id = 'legacy'")
    await resolveOrder({ betId: 'resolved' })
    runSql("UPDATE bets SET settled_at = ? WHERE id = 'resolved'", [old])
    await resolveOrder({ betId: 'reopened' })
    await resolveOrder({ betId: 'reopened', decision: 'REOPEN' })
    expect(await storage.deleteBets(['unknown', 'resolved', 'reopened', 'legacy', 'plain'])).toBe(1)
    expect((await storage.getBets()).map((item) => item.id).sort()).toEqual(['legacy', 'reopened', 'resolved', 'unknown'])
    expect(await storage.getOpenExposure('REAL')).toBe(20)
  })

  it('no resolution code deletes orders or can send, change or cancel one', () => {
    for (const file of ['OrderResolutionService.ts', 'orderEvidence.ts']) {
      expect(readFileSync(resolve('src/execution', file), 'utf8')).not.toMatch(/placeBet|cancelBet|deleteBets|DELETE FROM|request\('POST/)
    }
  })
})

/** The file as the version before RC-R02 leaves it. */
async function asBefore024(): Promise<Buffer> {
  await storage.close()
  const db = new (await initSqlJs()).Database(readFileSync(path()))
  db.exec("DROP TABLE order_resolutions; DROP TABLE account_changes; ALTER TABLE bets DROP COLUMN review_mark; DELETE FROM migrations WHERE id = '024';")
  writeFileSync(path(), Buffer.from(db.export()))
  db.close()
  return readFileSync(path())
}

describe('T-R02-06 — REAL rejections stored before the evidence rule', () => {
  const seed = async (): Promise<void> => {
    await storage.saveBet(bet('legacy', { status: 'REJECTED', statusMessage: 'timeout' }), 'key-legacy')
    await storage.saveBet(bet('with-id', { status: 'REJECTED', externalBetId: 'x1' }))
    await storage.saveBet(bet('sim', { status: 'REJECTED', mode: 'SIMULATION' }))
    await storage.saveBet(bet('settled', { status: 'SETTLED', result: 3 }))
    // What the 023 baseline found in the file.
    for (const id of ['legacy', 'with-id', 'sim', 'settled']) runSql("INSERT INTO order_events (event_type, bet_id, to_status, bookmaker, source) SELECT 'BASELINE', id, status, bookmaker, 'MIGRATION' FROM bets WHERE id = ?", [id])
    // Rejected later, with the evidence rule in force: nothing to check.
    await storage.saveBet(bet('new', { status: 'REJECTED' }))
  }

  it('marked by a backed up migration; no other column of any row changes, no order event is added', async () => {
    await seed()
    const rows = queryAll<Record<string, unknown>>('SELECT * FROM bets ORDER BY id').map(({ review_mark: _mark, ...data }) => data)
    const events = queryAll('SELECT * FROM order_events')
    const original = await asBefore024()
    storage = await open()
    expect(readFileSync(`${path()}.pre-024.bak`).equals(original)).toBe(true)
    expect(queryAll<Record<string, unknown>>('SELECT * FROM bets ORDER BY id').map(({ review_mark: _mark, ...data }) => data)).toEqual(rows)
    expect(queryAll('SELECT * FROM order_events')).toEqual(events)
    expect(queryAll('SELECT id, review_mark FROM bets WHERE review_mark IS NOT NULL')).toEqual([{ id: 'legacy', review_mark: 'LEGACY_REJECTED' }])
    expect(service.list().map((item) => [item.bet.id, item.kind])).toEqual([['legacy', 'LEGACY_REJECTED']])
    await reopen()
    expect(readdirSync(dir).filter((name) => name.includes('pre-024'))).toHaveLength(1)
  })

  it.each<[OrderDecision, number]>([['EVIDENCE', 10], ['ACCEPTED', 10], ['UNMATCHED', 10], ['SETTLED', 0]])('%s, then reopened: uncertain, never out of the exposure', async (decision, exposure) => {
    await seed()
    await asBefore024()
    storage = await open()
    if (decision !== 'SETTLED') answer = found({ status: decision === 'UNMATCHED' ? 'UNMATCHED' : 'ACCEPTED' })
    expect(await resolveOrder({ betId: 'legacy', decision, externalBetId: 'ext-1', ...(decision === 'SETTLED' ? { result: 5 } : {}) })).toMatchObject({ ok: true })
    expect(await storage.getOpenExposure('REAL')).toBe(exposure)
    expect(await resolveOrder({ betId: 'legacy', decision: 'REOPEN' })).toEqual({ ok: true, status: 'UNKNOWN' })
    expect(await storage.getOpenExposure('REAL')).toBe(10)
    expect(row('legacy')).toMatchObject({ external_bet_id: null, review_mark: 'LEGACY_REJECTED', status_message: expect.stringContaining('a verificar') })
    expect(service.list()).toMatchObject([{ kind: 'UNCERTAIN' }])
    answer = undefined
    expect(await resolveOrder({ betId: 'legacy' })).toEqual({ ok: true, status: 'VOIDED' })
  })

  it('never sent again, before and after it was checked; the financial data stays the same', async () => {
    await seed()
    await asBefore024()
    storage = await open()
    const blocked = async (): Promise<boolean> => {
      const existing = await storage.getBetByDuplicationKey('key-legacy')
      return Boolean(existing && blocksDuplicateResend(existing.status, Boolean(existing.externalBetId), Boolean(existing.reviewMark)))
    }
    expect(await blocked()).toBe(true)
    const before = row('legacy')
    expect(await resolveOrder({ betId: 'legacy' })).toEqual({ ok: true, status: 'REJECTED' })
    expect(row('legacy')).toMatchObject({ ...before, review_mark: 'REVIEWED', recovered_at: expect.any(String), status_message: expect.stringContaining('operador') })
    expect(await blocked()).toBe(true)
    expect(service.list()).toMatchObject([{ kind: 'RESOLVED' }])
    expect(await resolveOrder({ betId: 'legacy', decision: 'REOPEN' })).toEqual({ ok: true, status: 'REJECTED' })
    expect(row('legacy')).toEqual({ ...before, recovered_at: expect.any(String) })
    // It was accepted after all: from now on it counts, and reopening does not take it away.
    expect(await resolveOrder({ betId: 'legacy', decision: 'ACCEPTED', externalBetId: 'x9' })).toMatchObject({ ok: true })
    expect(await storage.getOpenExposure('REAL')).toBe(10)
  })

  it('a migration that fails leaves the file as it was', async () => {
    await seed()
    await asBefore024()
    const db = new (await initSqlJs()).Database(readFileSync(path()))
    db.exec('CREATE TABLE account_changes (id INTEGER)')
    writeFileSync(path(), Buffer.from(db.export()))
    db.close()
    const original = readFileSync(path())
    const manager = new StorageManager()
    manager.setBookmaker('betfair')
    expect((await manager.initialize(dir)).initialized).toBe(false)
    expect(readFileSync(path()).equals(original)).toBe(true)
    rmSync(path())
    storage = await open()
  })
})

describe('T-R02-07 — two resolutions of the same order', () => {
  it('two windows of the application share one service: the one that loses is recorded too', async () => {
    await storage.saveBet(bet('b1'))
    const [a, b] = [
      await service.prepare({ betId: 'b1', decision: 'NOT_PLACED', reason: REASON }), await service.prepare({ betId: 'b1', decision: 'CLOSED_UNMATCHED', reason: REASON })
    ] as Array<{ token: string }>
    const results = await Promise.all([service.confirm(a.token), service.confirm(b.token)])
    expect(results.map((result) => result.ok)).toEqual([false, true])
    // Both wait for the same lock: which one is recorded first is not fixed.
    expect(resolutions().map((r) => [r.decision, r.outcome]).sort()).toEqual([['CLOSED_UNMATCHED', 'APPLIED'], ['NOT_PLACED', 'REFUSED']])
  })

  it('another bookmaker selected between the two steps, or during the lookup: refused and recorded', async () => {
    await storage.saveBet(bet('b1'))
    const proposal = await service.prepare({ betId: 'b1', decision: 'NOT_PLACED', reason: REASON }) as { token: string }
    storage.setBookmaker('ex96')
    expect(await service.confirm(proposal.token)).toMatchObject({ ok: false, error: expect.stringContaining('casa selecionada mudou') })
    storage.setBookmaker('betfair')
    source!.readOrderEvidence = async () => { storage.setBookmaker('ex96'); return found() }
    expect(await service.prepare({ betId: 'b1', decision: 'EVIDENCE', externalBetId: 'ext-1', reason: REASON })).toMatchObject({ ok: false, error: expect.stringContaining('casa selecionada mudou') })
    storage.setBookmaker('betfair')
    expect(row('b1').status).toBe('UNKNOWN')
    expect(resolutions().map((r) => r.outcome)).toEqual(['REFUSED', 'REFUSED'])
  })

  it('two windows: one is applied, the other refused and recorded', async () => {
    await storage.saveBet(bet('b1'))
    const other = new OrderResolutionService({ storage, mode: () => 'REAL', source: () => null })
    const [a, b] = await Promise.all([
      service.prepare({ betId: 'b1', decision: 'NOT_PLACED', reason: REASON }), other.prepare({ betId: 'b1', decision: 'CLOSED_UNMATCHED', reason: REASON })
    ]) as Array<{ token: string }>
    const results = await Promise.all([service.confirm(a.token), other.confirm(b.token)])
    expect(results.filter((result) => result.ok)).toHaveLength(1)
    expect(resolutions().map((r) => r.outcome).sort()).toEqual(['APPLIED', 'REFUSED'])
    expect(resolutions().find((r) => r.outcome === 'REFUSED')!.refusal).toContain('mudou desde a primeira etapa')
  })

  it.each([['the bookmaker answers', async () => { await storage.updateBetStatus('b1', 'ACCEPTED', undefined, 'ext-7') }], ['only its data change', async () => { runSql('UPDATE bets SET stake = 5') }]])(
    'when %s between the two steps, that stands', async (_name, change) => {
      await storage.saveBet(bet('b1'))
      const proposal = await service.prepare({ betId: 'b1', decision: 'NOT_PLACED', reason: REASON }) as { token: string }
      await change()
      const before = row('b1')
      expect(await service.confirm(proposal.token)).toMatchObject({ ok: false })
      expect(row('b1')).toEqual(before)
    })

  it('two processes on the same file: one applied, one refused, both in the record', async () => {
    await storage.saveBet(bet('b1'))
    await storage.close()
    const run = (decision: string) => {
      const child = spawn(process.execPath, [resolve('tests/helpers/run-typescript-child.mjs'), resolve('tests/helpers/resolve-order-child.ts'), dir, 'b1', decision], { stdio: ['pipe', 'pipe', 'inherit'] })
      let out = ''
      child.stdout.on('data', (chunk: Buffer) => { out += chunk.toString() })
      const until = (text: string) => vi.waitFor(() => { if (!out.includes(text)) throw new Error(`no ${text}`) }, { timeout: 40_000, interval: 20 })
      return { ready: () => until('READY'), go: () => child.stdin.write('go\n'), result: async () => { await until('RESULT'); return JSON.parse(out.split('RESULT ')[1]) as { ok: boolean } } }
    }
    const children = [run('NOT_PLACED'), run('CLOSED_UNMATCHED')]
    await Promise.all(children.map((child) => child.ready()))
    children.forEach((child) => child.go())
    const results = await Promise.all(children.map((child) => child.result()))
    storage = await open()
    expect(results.filter((result) => result.ok)).toHaveLength(1)
    expect(resolutions().map((r) => r.outcome).sort()).toEqual(['APPLIED', 'REFUSED'])
    expect(row('b1').status).toBe(resolutions().find((r) => r.outcome === 'APPLIED')!.to_status)
    expect(existsSync(path())).toBe(true)
  }, 60_000)
})

describe('T-R02-08 — SIMULATION and REAL never mix', () => {
  const sim = (id: string, extra: Partial<BetRecord> = {}): BetRecord => bet(id, { mode: 'SIMULATION', ...extra })
  const ledger = (id: string, extra: Record<string, unknown> = {}) => storage.saveSimulatedProviderOrder({
    clientReference: `ref-${id}`, externalBetId: `sim-${id}`, bookmaker: 'betfair', accountKey: 'simulation:betfair', status: 'ACCEPTED',
    eventId: 'e', marketId: 'm', selectionId: 'x', side: 'BACK', ...extra
  } as never)

  it('in SIMULATION a REAL order is refused, and the other way round', async () => {
    await storage.saveBet(bet('b1'))
    await storage.saveBet(sim('s1'))
    mode = 'SIMULATION'
    await expectRefused({}, /a ordem é REAL e o modo atual é SIMULATION/)
    expect(service.list().find((item) => item.bet.id === 'b1')!.blocked).toContain('REAL')
    expect(service.list().find((item) => item.bet.id === 's1')).not.toHaveProperty('blocked')
    mode = 'REAL'
    await expectRefused({ betId: 's1' }, /a ordem é SIMULATION/, 's1')
  })

  it('in SIMULATION the only evidence is the local ledger; REAL rows and the bookmaker are not touched', async () => {
    await storage.saveBet(bet('b1'))
    await storage.saveBet(sim('s1'))
    await ledger('s1')
    const real = row('b1')
    mode = 'SIMULATION'
    answer = found({ status: 'LAPSED' })
    await expectRefused({ betId: 's1' }, /a casa responde outra coisa/, 's1')
    await expectRefused({ betId: 's1', decision: 'ACCEPTED', externalBetId: 'z' }, /em SIMULATION/, 's1')
    expect(await resolveOrder({ betId: 's1', decision: 'EVIDENCE' })).toEqual({ ok: true, status: 'ACCEPTED' })
    expect(row('s1')).toMatchObject({ status: 'ACCEPTED', external_bet_id: 'sim-s1', mode: 'SIMULATION' })
    expect(row('b1')).toEqual(real)
    expect(source!.asked).toEqual([])
    await expectRefused({ betId: 's1', decision: 'REOPEN' }, /não há resolução/, 's1')
  })

  it('a ledger that cannot be read does not prove that the SIM order is missing', async () => {
    await storage.saveBet(sim('s1'))
    await ledger('s1')
    runSql('ALTER TABLE simulated_provider_orders RENAME TO broken')
    mode = 'SIMULATION'
    await expectRefused({ betId: 's1' }, /ambíguo/, 's1')
  })

  it('a SIM order missing from the ledger can be declared not placed', async () => {
    await storage.saveBet(sim('s1', { placedAt: new Date().toISOString() }))
    mode = 'SIMULATION'
    expect(await resolveOrder({ betId: 's1' })).toEqual({ ok: true, status: 'VOIDED' })
    expect(await storage.getOpenExposure('SIMULATION')).toBe(0)
  })
})

describe('the engine after a resolution', () => {
  it.each([['betfair', '900', '1:900'], ['betfair', '1:900', '900'], ['betfair', '900', '0900'], ['magicmarkets', '7', '007']] as const)(
    '%s: %s is already used, so %s is refused as well', async (bookmaker, used, typed) => {
      storage.setBookmaker(bookmaker)
      await storage.saveBet(bet('one', { externalBetId: used, status: 'CANCELLED' }))
      await storage.saveBet(bet('b1'))
      for (const decision of ['EVIDENCE', 'CLOSED_UNMATCHED', 'ACCEPTED'] as const) await expectRefused({ decision, externalBetId: typed }, /outra aposta/)
      answer = found({ externalBetId: typed })
      await expectRefused({ decision: 'EVIDENCE', externalBetId: '55' }, /outra aposta/)
      expect(await storage.getOpenExposure('REAL')).toBe(10)
      // Another number that only contains it is another order.
      await storage.saveBet(bet('longer', { externalBetId: '66123' }))
      answer = found({ externalBetId: '6612' })
      expect(await service.prepare({ betId: 'b1', decision: 'EVIDENCE', externalBetId: '6612', reason: REASON })).toMatchObject({ ok: true })
      answer = found({ externalBetId: typed })
      expect(await resolveOrder({ decision: 'CLOSED_UNMATCHED', externalBetId: `5${used.replace('1:', '')}` })).toMatchObject({ ok: false })
      answer = undefined
      expect(await resolveOrder({ decision: 'CLOSED_UNMATCHED', externalBetId: `5${used.replace('1:', '')}` })).toMatchObject({ ok: true })
    })

  it('"not found" after a change of key is recorded as proving nothing', async () => {
    await storage.saveBet(bet('b1'))
    Object.assign(source!, { evidenceBy: 'REFERENCE' })
    answer = null
    const evidence = async (): Promise<string> => (await service.prepare({ betId: 'b1', decision: 'NOT_PLACED', reason: REASON }) as { evidence: string }).evidence
    expect(await evidence()).toContain('não encontra a ordem pela nossa referência')
    await storage.recordAccountChange('betfair')
    expect(await evidence()).toContain('mudou desde o envio: não prova nada')
    await storage.saveBet(bet('b2', { placedAt: new Date(Date.now() + 60_000).toISOString() }))
    await expectRefused({ decision: 'EVIDENCE' }, /isso não prova/, 'b2')
    await expectRefused({ decision: 'EVIDENCE' }, /mudou desde o envio/)
  })

  it.each([
    ['a gain far beyond the price', { odds: 3, side: 'BACK' as const }, 1000, undefined, false],
    ['a better price than asked', { odds: 3, side: 'BACK' as const }, 35, undefined, true],
    ['just beyond', { odds: 3, side: 'BACK' as const }, 35.02, undefined, false],
    ['the price the bookmaker gives', { odds: 3, side: 'BACK' as const }, 50, 6, true]
  ])('declared result: %s', async (_name, order, result, matchedOdds, ok) => {
    await storage.saveBet(bet('b1', order))
    if (matchedOdds) answer = found({ matchedOdds })
    expect(await resolveOrder({ decision: 'SETTLED', result, externalBetId: 'ext-1' })).toMatchObject({ ok })
  })

  it('an old order that is not found is not asked for at every cycle', async () => {
    await storage.saveBet(bet('b1'))
    const engine = new ExecutionEngine()
    engine.setMode('REAL', { restore: true })
    const lookup = { bookmaker: 'betfair' as const, accountKey: 'a', referenceLookupMode: 'REAL' as const, findOrdersByClientReference: vi.fn(async () => null) }
    for (let cycle = 0; cycle < 3; cycle++) expect(await engine.reconcileRealOrders(storage, lookup)).toMatchObject({ unresolved: 1 })
    expect(lookup.findOrdersByClientReference).toHaveBeenCalledTimes(1)
  })

  it('REAL lookups do not touch a resolved order any more', async () => {
    await storage.saveBet(bet('b1'))
    await resolveOrder({})
    const engine = new ExecutionEngine()
    engine.setMode('REAL', { restore: true })
    const lookup = { bookmaker: 'betfair' as const, accountKey: 'a', referenceLookupMode: 'REAL' as const, findOrdersByClientReference: vi.fn(async () => null) }
    expect(await engine.reconcileRealOrders(storage, lookup)).toMatchObject({ scanned: 0 })
    expect(lookup.findOrdersByClientReference).not.toHaveBeenCalled()
  })
})
