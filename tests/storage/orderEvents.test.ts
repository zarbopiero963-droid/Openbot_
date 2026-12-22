import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@api/activeProvider', () => ({ getActiveBookmaker: () => 'betfair' }))
vi.mock('electron', () => ({ app: { getPath: () => '/tmp' }, session: {}, safeStorage: {} }))
vi.mock('@telegram/index', () => ({ telegramNotifier: { notifyBetPlaced: vi.fn() } }))
vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))
import { spawn } from 'child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import initSqlJs from 'sql.js'
import { tmpdir } from 'os'
import { join, resolve } from 'path'
import type { BetRecord, BetStatus, BettingProvider, OperationMode, PlaceBetResult, Signal } from '@bolt-types/index'
import { logger } from '@logging/index'
import { registerSecret } from '@secrets/index'
import { StorageManager } from '@storage/index'
import { queryAll, queryGet, runSql } from '../../src/storage/database'
import { ExecutionEngine } from '../../src/execution/ExecutionEngine'
import { orderAudit } from '../../src/execution/orderAudit'
import { killSwitch } from '../../src/execution/killSwitch'
import type { OrderReferenceLookup } from '../../src/execution/OrderReconciliationService'
import { openRealGate } from '../helpers/liveGate'

/** RC-C01: append-only history of the orders. */

let dir: string
let storage: StorageManager

const open = async (): Promise<StorageManager> => {
  const manager = new StorageManager()
  manager.setBookmaker('betfair')
  expect(await manager.initialize(dir)).toMatchObject({ initialized: true })
  return manager
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'openbot-c01-'))
  storage = await open()
})
afterEach(async () => {
  await storage.close()
  rmSync(dir, { recursive: true, force: true })
})

const bet = (id: string, extra: Partial<BetRecord> = {}): BetRecord => ({
  id, strategyId: 's', strategyName: 'S', eventId: 'e', eventName: 'A v B', marketId: 'm', marketName: 'MO', selectionId: 'x',
  selectionName: 'A', side: 'BACK', odds: 2, stake: 10, status: 'PENDING', mode: 'REAL', placedAt: '2026-12-22T10:00:00.000Z',
  clientReference: `ref-${id}`, ...extra
})
type Row = { event_type: string; bet_id: string | null; from_status: string | null; to_status: string | null; outcome: string | null; source: string; account_key: string | null; client_reference: string | null; external_bet_id: string | null; mode: string | null; payload: string | null }
const events = (id?: string): Row[] => queryAll(
  `SELECT e.*, p.payload_sanitized AS payload FROM order_events e LEFT JOIN order_event_payloads p ON p.event_id = e.id ${id ? 'WHERE bet_id = ?' : ''} ORDER BY e.id`, id ? [id] : []
)
const steps = (id: string): string[] => events(id).map((e) => `${e.event_type}:${e.from_status ?? ''}>${e.to_status ?? ''}:${e.source}`)
const path = (): string => join(dir, 'openbot.db')

describe('T-C01-01 — one event per transition, in the same transaction', () => {
  const ALL: BetStatus[] = ['PENDING', 'ACCEPTED', 'REJECTED', 'SETTLED', 'UNMATCHED', 'LAPSED', 'CANCELLED', 'VOIDED', 'UNKNOWN']
  it.each(ALL.flatMap((from) => ALL.filter((to) => to !== from).map((to) => [from, to] as const)))('%s → %s', async (from, to) => {
    await storage.saveBet(bet('b1', { status: from }))
    await storage.updateBetStatus('b1', to)
    expect(steps('b1')).toEqual([`STATUS:>${from}:EXECUTION`, `STATUS:${from}>${to}:SETTLEMENT`])
  })

  it('an update that changes nothing adds nothing; a change of the data alone is DATA', async () => {
    await storage.saveBet(bet('b1', { status: 'ACCEPTED' }))
    await storage.updateBetStatus('b1', 'ACCEPTED')
    expect(events('b1')).toHaveLength(1)
    await storage.updateBetStatus('b1', 'ACCEPTED', undefined, 'ext-1', 2.5)
    expect(steps('b1')[1]).toBe('DATA:ACCEPTED>ACCEPTED:SETTLEMENT')
    expect(events('b1')[1]).toMatchObject({ external_bet_id: 'ext-1', client_reference: 'ref-b1', mode: 'REAL' })
    expect(JSON.parse(events('b1')[1].payload!)).toMatchObject({ odds: 2.5, stake: 10 })
    await storage.updateBetStatus('b1', 'LAPSED', undefined, undefined, undefined, 'expired')
    await storage.updateBetStatus('b1', 'VOIDED', undefined, undefined, undefined, 'expired')
    expect(events('b1').slice(2).map((e) => (JSON.parse(e.payload!) as { message: string | null }).message)).toEqual(['expired', null])
  })

  it.each([
    ['external id', 'external_bet_id', "'z'"], ['mode', 'mode', "'SIMULATION'"], ['bookmaker', 'bookmaker', "'betdex'"], ['reference', 'client_reference', "'z'"],
    ['event', 'event_id', "'z'"], ['market', 'market_id', "'z'"], ['selection', 'selection_id', "'z'"], ['side', 'side', "'LAY'"], ['stake', 'stake', '3'], ['odds', 'odds', '9'], ['result', 'result', '1'], ['status', 'status', "'UNKNOWN'"]
  ])('a statement outside the storage API leaves its event too: %s', async (_name, column, value) => {
    await storage.saveBet(bet('b1'))
    runSql(`UPDATE bets SET ${column} = ${value} WHERE id = 'b1'`)
    expect(events('b1')).toHaveLength(2)
    expect(events('b1')[1].source).toBe('UNSPECIFIED')
  })

  it('the id cannot change: the order would lose its history', async () => {
    await storage.saveBet(bet('b1'))
    expect(() => runSql("UPDATE bets SET id = 'b9' WHERE id = 'b1'")).toThrow('cannot be changed')
    expect(steps('b1')).toHaveLength(1)
  })

  it('the account known at the placement stays on every later event', async () => {
    await storage.saveBet(bet('b1'), undefined, 'acc-1')
    await storage.updateBetStatus('b1', 'SETTLED', 5)
    await storage.recordProviderResult('b1', 'X', 'SETTLEMENT', {})
    await storage.saveBet(bet('b1', { status: 'VOIDED' }))
    await storage.saveBet(bet('b2', { clientReference: 'ref-b1' }))
    expect(events('b1').map((e) => e.account_key)).toEqual(['acc-1', 'acc-1', 'acc-1', 'acc-1', 'acc-1'])
    runSql("DELETE FROM bets WHERE id = 'b2'")
    expect(events('b2').map((e) => e.account_key)).toEqual([null, null])
    await storage.saveBet(bet('b3'), undefined, 'acc-3')
    runSql("DELETE FROM bets WHERE id = 'b3'")
    expect(events('b3').at(-1)).toMatchObject({ event_type: 'DELETED', account_key: 'acc-3' })
  })

  it('an order removed and stored again under the same id', async () => {
    await storage.saveBet(bet('b1', { status: 'ACCEPTED' }))
    runSql("DELETE FROM bets WHERE id = 'b1'")
    await storage.saveBet(bet('b1'))
    expect(steps('b1').slice(1)).toEqual(['DELETED:ACCEPTED>:UNSPECIFIED', 'STATUS:>PENDING:EXECUTION'])
  })

  it('reconciliation, history clean-up and replaced rows', async () => {
    await storage.saveBet(bet('b1', { status: 'UNKNOWN' }))
    expect(await storage.applyReconciliationResult('b1', 'REAL', 'LAPSED', 'ext-1', undefined, undefined, 'acc-1')).toBe(true)
    expect(events('b1')[1]).toMatchObject({ from_status: 'UNKNOWN', to_status: 'LAPSED', source: 'RECONCILIATION', account_key: 'acc-1' })
    runSql("UPDATE bets SET settled_at = '2026-01-01', placed_at = '2026-01-01' WHERE id = 'b1'")
    expect(await storage.deleteBets(['b1'])).toBe(1)
    expect(steps('b1').at(-1)).toBe('DELETED:LAPSED>:OPERATOR')

    await storage.saveBet(bet('b2'))
    await storage.saveBet(bet('b2', { status: 'ACCEPTED' }))
    expect(steps('b2')).toEqual(['STATUS:>PENDING:EXECUTION', 'STATUS:PENDING>ACCEPTED:EXECUTION'])
    // Same reference, another id: SQLite removes the first row without a DELETE trigger.
    await storage.saveBet(bet('b3', { clientReference: 'ref-b2' }))
    expect(steps('b2').at(-1)).toBe('DELETED:ACCEPTED>:EXECUTION')
    expect(queryGet("SELECT source, account_key FROM order_event_context")).toEqual({ source: null, account_key: null })
  })

  it('kill switch, LIVE and mode', async () => {
    const state = await storage.activateKillSwitch('MANUAL', 'manual')
    await storage.withOrderExecutionLock(async () => undefined)
    runSql("UPDATE kill_switch SET detail = 'same activation' WHERE id = 1")
    // Another activation; the next locked operation writes the current one again.
    runSql("UPDATE kill_switch SET activation_id = 'other' WHERE id = 1")
    await storage.deactivateKillSwitch(state.record!.id)
    await storage.setLiveEnabled(true)
    await storage.setLiveEnabled(true)
    await storage.setLiveEnabled(false)
    await storage.recordModeChange('SIMULATION', 'REAL', 'OPERATOR')
    await storage.recordModeChange('REAL', 'REAL', 'OPERATOR')
    expect(events().map((e) => [e.event_type, e.from_status, e.to_status, e.outcome])).toEqual([
      ['KILL_SWITCH', 'OFF', 'ON', 'MANUAL'], ['KILL_SWITCH', 'ON', 'ON', 'MANUAL'], ['KILL_SWITCH', 'ON', 'ON', 'MANUAL'], ['KILL_SWITCH', 'ON', 'OFF', 'MANUAL'],
      ['LIVE', 'OFF', 'ON', null], ['LIVE', 'ON', 'OFF', null], ['MODE', 'SIMULATION', 'REAL', null]
    ])
    expect(events()[0].payload).toContain('manual')
  })

  it('changes of mode made together are recorded in their order, also after one that fails', async () => {
    const failing = vi.spyOn(storage, 'withOrderExecutionLock').mockRejectedValueOnce(new Error('lock'))
    await expect(storage.recordModeChange('SIMULATION', 'REAL', 'APPLICATION')).rejects.toThrow('lock')
    failing.mockRestore()
    const changes = Array.from({ length: 12 }, (_, i) => (i % 2 ? ['REAL', 'SIMULATION'] : ['SIMULATION', 'REAL']) as [OperationMode, OperationMode])
    await Promise.all(changes.map(([from, to]) => storage.recordModeChange(from, to, 'OPERATOR')))
    expect(events().filter((e) => e.event_type === 'MODE').map((e) => [e.from_status, e.to_status])).toEqual(changes)
  })

  it('changes of mode waiting for the lock are written before the storage closes, which does not wait forever', async () => {
    let free = (): void => {}
    const busy = storage.withOrderExecutionLock(() => new Promise<void>((resolve) => { free = resolve }))
    await vi.waitFor(() => expect(existsSync(`${path()}.order.lock`)).toBe(true))
    const waiting = [storage.recordModeChange('SIMULATION', 'REAL', 'OPERATOR'), storage.recordModeChange('REAL', 'SIMULATION', 'OPERATOR')]
    setTimeout(() => free(), 100)
    await storage.close()
    await Promise.all([busy, ...waiting])
    await storage.initialize(dir)
    expect(events().filter((e) => e.event_type === 'MODE')).toHaveLength(2)
    vi.spyOn(storage, 'withOrderExecutionLock').mockReturnValue(new Promise(() => {}))
    void storage.recordModeChange('SIMULATION', 'REAL', 'OPERATOR')
    await storage.close()
    vi.restoreAllMocks()
  })

  it('a change of mode never overwrites what another process stored meanwhile', async () => {
    await storage.saveBet(bet('b1'))
    const file = readFileSync(path())
    await storage.saveBet(bet('b2', { clientReference: 'ref-b2' }))
    const newer = readFileSync(path())
    // This process still holds the older copy in memory; the file on disk is the newer one.
    writeFileSync(path(), file)
    await storage.withOrderExecutionLock(async () => undefined)
    writeFileSync(path(), newer)
    const before = new Date().toISOString()
    await storage.recordModeChange('SIMULATION', 'REAL', 'OPERATOR')
    await storage.withOrderExecutionLock(async () => undefined)
    expect((await storage.getBets()).map((b) => b.id).sort()).toEqual(['b1', 'b2'])
    expect(JSON.parse(events().at(-1)!.payload!).changedAt >= before).toBe(true)
  })

  it('reconciliation decisions: one event when the outcome changes, not one per attempt', async () => {
    await storage.saveBet(bet('b1', { status: 'UNKNOWN' }))
    for (const outcome of ['not-found', 'not-found', 'skipped', 'ambiguous', 'not-found']) storage.recordReconciliation([{ betId: 'b1', outcome }], 'acc-1')
    const decisions = events('b1').filter((e) => e.event_type === 'RECONCILIATION')
    expect(decisions.map((e) => e.outcome)).toEqual(['not-found', 'ambiguous', 'not-found'])
    expect(decisions[0]).toMatchObject({ from_status: 'UNKNOWN', to_status: 'UNKNOWN', account_key: 'acc-1', client_reference: 'ref-b1' })
  })
})

describe('automatic cancellation', () => {
  const cancel = (send: () => Promise<{ ok: boolean; error?: string }>) => orderAudit.forOrder('b1', 'SETTLEMENT', storage, () => orderAudit.cancel('test', send))
  beforeEach(async () => {
    await openRealGate(storage)
    await storage.saveBet(bet('b1', { status: 'UNMATCHED', externalBetId: 'ext-1' }), undefined, 'acc-1')
  })
  const seen = (): unknown[] => events('b1').slice(1).map((e) => [e.event_type, e.outcome, e.source, e.account_key])

  it('repeated attempts add only a new outcome', async () => {
    await cancel(async () => ({ ok: false, error: 'busy' }))
    await cancel(async () => ({ ok: false, error: 'busy' }))
    await expect(cancel(async () => { throw new Error('timeout') })).rejects.toThrow('timeout')
    await cancel(async () => ({ ok: true }))
    expect(seen()).toEqual([
      ['PROVIDER_REQUEST', 'CANCEL', 'SETTLEMENT', 'acc-1'], ['PROVIDER_RESULT', 'CANCEL_NOT_CONFIRMED', 'SETTLEMENT', 'acc-1'],
      ['PROVIDER_RESULT', 'EXCEPTION', 'SETTLEMENT', 'acc-1'], ['PROVIDER_RESULT', 'CANCEL_CONFIRMED', 'SETTLEMENT', 'acc-1']
    ])
    expect(events('b1')[2].payload).toContain('busy')
  })

  it('request not recordable and exception of the house: the outcome keeps both', async () => {
    vi.spyOn(storage, 'recordProviderRequest').mockRejectedValue(new Error('disk full'))
    await expect(cancel(async () => { throw new Error('timeout') })).rejects.toThrow('timeout')
    expect(JSON.parse(events('b1').at(-1)!.payload!)).toEqual({ requestNotRecorded: 'disk full', error: 'timeout' })
  })

  it('history closed (application closing): the cancellation still leaves, and the missing record is logged', async () => {
    const logged = vi.spyOn(logger, 'error')
    await storage.close()
    const send = vi.fn(async () => ({ ok: true }))
    expect(await cancel(send)).toEqual({ ok: true })
    expect(send).toHaveBeenCalledTimes(1)
    expect(logged.mock.calls.filter(([, source]) => source === 'OrderAudit').map(([text]) => text)).toEqual([
      expect.stringContaining('enviado sem registro do pedido'), expect.stringContaining('resposta CANCEL_CONFIRMED não registrada')
    ])
  })

  it('confirmed, but the outcome cannot be stored: the answer stands and no false outcome is recorded', async () => {
    let before: Buffer
    const result = await cancel(async () => {
      before = readFileSync(path())
      rmSync(path())
      mkdirSync(join(path(), 'x'), { recursive: true })
      return { ok: true }
    })
    rmSync(path(), { recursive: true })
    writeFileSync(path(), before!)
    await storage.withOrderExecutionLock(async () => undefined)
    expect(result).toEqual({ ok: true })
    expect(seen()).toEqual([['PROVIDER_REQUEST', 'CANCEL', 'SETTLEMENT', 'acc-1']])
  })
})

describe('orders placed through the engine', () => {
  const signal: Signal = {
    strategyId: 's', strategyName: 'S', gameId: 'e', eventId: 'e', marketId: 'm', marketName: 'MO', selectionId: 'home', selectionName: 'Home',
    side: 'BACK', odds: 2, orderOdds: 2, stake: 5, timestamp: '2026-12-22T10:00:00.000Z', reason: 'RC-C01'
  }
  const real = async (place: () => Promise<PlaceBetResult>) => {
    await openRealGate(storage)
    const engine = new ExecutionEngine()
    engine.setMode('REAL')
    const provider = { accountKey: 'acc-1', placeBet: vi.fn(place), createClientReference: () => 'ref-1' } as unknown as BettingProvider
    await engine.execute(signal, provider, storage, 'Home v Away', 'MO')
    const id = events().find((e) => e.bet_id)!.bet_id!
    return { id, list: events(id), provider }
  }

  it('REAL (simulated house): request before the call, answer and status together', async () => {
    let atCall: string[] = []
    const { id, list } = await real(async () => {
      atCall = events().filter((e) => e.bet_id).map((e) => e.event_type)
      return { success: true, status: 'ACCEPTED', betId: 'ext-1', matchedOdds: 2.1 } as PlaceBetResult
    })
    expect(atCall).toEqual(['STATUS', 'PROVIDER_REQUEST'])
    expect(steps(id)).toEqual([
      'STATUS:>PENDING:EXECUTION', 'PROVIDER_REQUEST:PENDING>PENDING:EXECUTION', 'PROVIDER_RESULT:PENDING>PENDING:EXECUTION', 'STATUS:PENDING>ACCEPTED:EXECUTION'
    ])
    expect(list.map((e) => e.outcome)).toEqual([null, 'PLACE', 'ACCEPTED', null])
    expect(list.every((e) => e.account_key === 'acc-1' && e.mode === 'REAL' && e.client_reference)).toBe(true)
    expect(JSON.parse(list[1].payload!)).toMatchObject({ selectionId: 'home', stake: 5 })
    expect(JSON.parse(list[2].payload!)).toMatchObject({ betId: 'ext-1', matchedOdds: 2.1 })
    expect((await storage.getOrderEvents(id)).map((e) => e.type)).toEqual(list.map((e) => e.event_type))
  })

  it.each([
    ['thrown', async () => { throw new Error('socket hang up') }, 'EXCEPTION', 'socket hang up'],
    ['unproven rejection', async () => ({ success: false, status: 'REJECTED', error: 'HTTP 504' }) as PlaceBetResult, 'REJECTED', 'HTTP 504']
  ])('REAL %s: the raw answer stays in the history of an UNKNOWN order', async (_name, place, outcome, text) => {
    const { list } = await real(place as () => Promise<PlaceBetResult>)
    expect(list.at(-1)).toMatchObject({ event_type: 'STATUS', to_status: 'UNKNOWN' })
    expect(list.at(-2)).toMatchObject({ event_type: 'PROVIDER_RESULT', outcome })
    expect(list.at(-2)!.payload).toContain(text)
  })

  it('the request cannot be recorded → nothing is sent', async () => {
    vi.spyOn(storage, 'recordProviderRequest').mockRejectedValue(new Error('disk full'))
    await openRealGate(storage)
    const engine = new ExecutionEngine()
    engine.setMode('REAL')
    const placeBet = vi.fn()
    await expect(engine.execute(signal, { placeBet } as unknown as BettingProvider, storage, 'Home v Away', 'MO')).rejects.toThrow('disk full')
    expect(placeBet).not.toHaveBeenCalled()
    expect((await storage.getBets()).map((b) => b.status)).toEqual(['PENDING'])
  })

  it('REAL: the cancellation of the remainder is recorded inside its own placement', async () => {
    const { list } = await real(async () => {
      expect((await orderAudit.cancel('test', async () => ({ ok: true }))).ok).toBe(true)
      return { success: false, status: 'CANCELLED', betId: 'ext-1' } as PlaceBetResult
    })
    expect(list.map((e) => e.outcome)).toEqual([null, 'PLACE', 'CANCEL', 'CANCEL_CONFIRMED', 'CANCELLED', null])
  })

  it('an order blocked before the call has no request', async () => {
    await openRealGate(storage)
    const engine = new ExecutionEngine()
    engine.setMode('REAL')
    const save = storage.saveBet.bind(storage)
    vi.spyOn(storage, 'saveBet').mockImplementation(async (...args) => { await save(...args); killSwitch.trip('MANUAL', 'test') })
    const placeBet = vi.fn()
    await engine.execute(signal, { placeBet } as unknown as BettingProvider, storage, 'Home v Away', 'MO')
    expect(placeBet).not.toHaveBeenCalled()
    const id = events().find((e) => e.bet_id)!.bet_id!
    expect(steps(id)).toEqual(['STATUS:>PENDING:EXECUTION', 'STATUS:PENDING>REJECTED:EXECUTION'])
  })

  it('SIM: paper orders have their history too', async () => {
    const engine = new ExecutionEngine()
    const provider = { getMarketData: async (id: string) => ({ id, eventId: 'e', name: 'MO', type: 'MATCH_ODDS', status: 'OPEN',
      selections: [{ id: 'home', name: 'Home', backOdds: 2, backAvailable: 100, layOdds: 2.02, layAvailable: 100 }] }) } as unknown as BettingProvider
    const result = await engine.execute(signal, provider, storage, 'Home v Away', 'MO')
    expect(result.success).toBe(true)
    const list = events().filter((e) => e.bet_id)
    expect(list.every((e) => e.mode === 'SIMULATION' && e.account_key === 'simulation:betfair')).toBe(true)
    expect(list.map((e) => e.event_type).filter((type) => type !== 'DATA')).toEqual(['STATUS', 'PROVIDER_REQUEST', 'PROVIDER_RESULT', 'STATUS'])
    expect(list.at(-1)).toMatchObject({ from_status: 'PENDING', to_status: result.status, account_key: 'simulation:betfair' })
  })
})

describe('decisions of the reconciliation', () => {
  it('REAL: the changed order and the decision carry the account', async () => {
    await openRealGate(storage)
    await storage.saveBet(bet('b1', { status: 'UNKNOWN' }))
    await storage.saveBet(bet('b2', { status: 'UNKNOWN', eventId: 'e2' }))
    const engine = new ExecutionEngine()
    engine.setMode('REAL')
    const lookup = {
      bookmaker: 'betfair', accountKey: 'acc-1', referenceLookupMode: 'REAL',
      findOrdersByClientReference: async (reference: string) => reference === 'ref-b2' ? [] : [{
        bookmaker: 'betfair', accountKey: 'acc-1', clientReference: reference, externalBetId: 'ext-1', eventId: 'e', marketId: 'm', selectionId: 'x', side: 'BACK', status: 'ACCEPTED', requestedStake: 10
      }]
    } as unknown as OrderReferenceLookup
    await engine.reconcileRealOrders(storage, lookup)
    await engine.reconcileRealOrders(storage, lookup)
    const seen = (id: string): unknown[] => events(id).slice(1).map((e) => [e.event_type, e.from_status, e.to_status, e.outcome, e.source, e.account_key])
    expect(seen('b1')).toEqual([
      ['STATUS', 'UNKNOWN', 'ACCEPTED', null, 'RECONCILIATION', 'acc-1'], ['RECONCILIATION', 'ACCEPTED', 'ACCEPTED', 'reconciled', 'RECONCILIATION', 'acc-1']
    ])
    expect(seen('b2')).toEqual([['RECONCILIATION', 'UNKNOWN', 'UNKNOWN', 'not-found', 'RECONCILIATION', 'acc-1']])
  })

  it('SIM: the decision is recorded; a failure to record it stops nothing', async () => {
    await storage.saveBet(bet('b1', { status: 'UNKNOWN', mode: 'SIMULATION' }))
    const engine = new ExecutionEngine()
    await engine.reconcileSimulationOrders(storage)
    expect(events('b1').at(-1)).toMatchObject({ event_type: 'RECONCILIATION', outcome: 'not-found', account_key: 'simulation:betfair' })
    vi.spyOn(storage, 'recordReconciliation').mockImplementation(() => { throw new Error('disk full') })
    await expect(engine.reconcileSimulationOrders(storage)).resolves.toMatchObject({ scanned: 1 })
  })

  it('SIM ledger: the matched stake is a DATA event of its source', async () => {
    await storage.saveBet(bet('b1', { status: 'UNMATCHED', mode: 'SIMULATION' }))
    await storage.updateSimulatedBetMatchedStake('b1', 4, 2.2)
    expect(steps('b1').at(-1)).toBe('DATA:UNMATCHED>UNMATCHED:SIM_LEDGER')
    expect(JSON.parse(events('b1').at(-1)!.payload!)).toMatchObject({ stake: 4, odds: 2.2 })
  })
})

describe('T-C01-02 — change and event: both or neither', () => {
  beforeEach(async () => { await storage.saveBet(bet('b1')) })

  it('the event cannot be written → the order does not change', async () => {
    runSql('DROP TABLE order_event_payloads')
    await expect(storage.updateBetStatus('b1', 'ACCEPTED')).rejects.toThrow()
    expect(queryGet("SELECT status FROM bets WHERE id = 'b1'")).toEqual({ status: 'PENDING' })
    expect(queryAll("SELECT id FROM order_events WHERE bet_id = 'b1'")).toHaveLength(1)
  })

  it('the file cannot be replaced → neither in memory nor on disk', async () => {
    const before = readFileSync(path())
    // A directory in place of the file makes the atomic replacement fail on every platform.
    rmSync(path())
    mkdirSync(join(path(), 'x'), { recursive: true })
    await expect(storage.updateBetStatus('b1', 'ACCEPTED')).rejects.toThrow()
    rmSync(path(), { recursive: true })
    writeFileSync(path(), before)
    expect(queryGet("SELECT status FROM bets WHERE id = 'b1'")).toEqual({ status: 'PENDING' })
    expect(steps('b1')).toHaveLength(1)
    await storage.close()
    storage = await open()
    expect(steps('b1')).toHaveLength(1)
  })

  it('process killed at an arbitrary moment, five times: last event = stored state, no gap in the history', async () => {
    await storage.close()
    let changes = 0
    for (let run = 0; run < 5; run++) {
      const child = spawn(process.execPath, [resolve('tests/helpers/run-typescript-child.mjs'), resolve('tests/helpers/order-events-child.ts'), dir], { stdio: ['ignore', 'pipe', 'inherit'] })
      await new Promise<void>((ready, failed) => {
        child.stdout.on('data', (chunk: Buffer) => chunk.toString().includes('READY') && ready())
        child.once('exit', () => failed(new Error('child ended before it was killed')))
      })
      await new Promise((done) => setTimeout(done, 60 + run * 37))
      const gone = new Promise((done) => child.once('exit', done))
      child.kill('SIGKILL')
      await gone
      const db = new (await initSqlJs()).Database(readFileSync(path()))
      const read = (sql: string): unknown[][] => db.exec(sql)[0]?.values ?? []
      const history = read("SELECT id, from_status, to_status FROM order_events WHERE bet_id = 'b1' ORDER BY id")
      expect(read("SELECT status FROM bets WHERE id = 'b1'")[0][0]).toBe(history.at(-1)![2])
      history.slice(1).forEach((event, n) => {
        expect(event[1]).toBe(history[n][2])
        expect(event[0]).toBe((history[n][0] as number) + 1)
      })
      changes = history.length
      db.close()
    }
    expect(changes).toBeGreaterThan(5)
    rmSync(`${path()}.order.lock`, { force: true, recursive: true })
    storage = await open()
  }, 60_000)
})

describe('T-C01-03 — append-only', () => {
  beforeEach(async () => {
    await storage.saveBet(bet('b1'))
    await storage.updateBetStatus('b1', 'ACCEPTED')
  })
  it.each([
    ["UPDATE order_events SET to_status = 'REJECTED'"],
    ['DELETE FROM order_events'],
    ["INSERT OR REPLACE INTO order_events (id, event_type, source) VALUES (1, 'STATUS', 'x')"],
    ["UPDATE order_event_payloads SET payload_sanitized = '{}'"],
    ["INSERT OR REPLACE INTO order_event_payloads (event_id, payload_sanitized) VALUES (1, '{}')"],
    ['DELETE FROM order_event_payloads']
  ])('%s → refused', (sql) => {
    const before = events()
    expect(() => runSql(sql)).toThrow(/append-only|cannot be/)
    expect(events()).toEqual(before)
  })
})

describe('expiry of the details', () => {
  const age = (days: number): string => new Date(Date.now() - days * 86_400_000).toISOString()
  const insert = (betId: string, createdAt: string): void => {
    runSql("INSERT INTO order_events (event_type, bet_id, source, created_at) VALUES ('PROVIDER_RESULT', ?, 'EXECUTION', ?)", [betId, createdAt])
    runSql("INSERT INTO order_event_payloads VALUES ((SELECT max(id) FROM order_events), '{}')")
  }
  it('at start-up: only details over a year old, never an event, never an uncertain order', async () => {
    await storage.saveBet(bet('closed', { status: 'SETTLED' }))
    await storage.saveBet(bet('open', { status: 'UNKNOWN' }))
    await storage.saveBet(bet('pending'))
    insert('closed', age(400)); insert('closed', age(300)); insert('open', age(400)); insert('pending', age(400))
    const total = events().length
    await storage.close()
    storage = await open()
    expect(events()).toHaveLength(total)
    expect(events('closed').map((e) => e.payload !== null)).toEqual([true, false, true])
    for (const id of ['open', 'pending']) expect(events(id).map((e) => e.payload !== null)).toEqual([true, true])
  })
})

describe('T-C01-04 — payloads without secrets', () => {
  it('a credential repeated by a provider is hidden in every event', async () => {
    const secret = 'c01-very-secret-value-123456'
    registerSecret(secret)
    await storage.saveBet(bet('b1', { statusMessage: `saved ${secret}` }))
    await storage.recordProviderRequest('b1', 'PLACE', 'EXECUTION', { headers: { Authorization: `Bearer ${secret}` }, note: secret })
    await storage.recordProviderResult('b1', 'EXCEPTION', 'EXECUTION', { nested: [{ error: `token=${secret}` }], apiKey: 'another-secret-value' })
    await storage.updateBetStatus('b1', 'UNKNOWN', undefined, undefined, undefined, `refused ${secret}`, { result: { outcome: 'EXCEPTION', data: { error: secret } } })
    expect(events('b1')).toHaveLength(5)
    expect(readFileSync(path()).includes(secret)).toBe(false)
    expect(readFileSync(path()).includes('another-secret-value')).toBe(false)
    for (const event of events('b1')) expect(() => JSON.parse(event.payload!)).not.toThrow()
    await storage.recordProviderResult('b1', 'LONG', 'EXECUTION', { error: `${'x'.repeat(3_990)} token=${secret}` })
    const long = JSON.parse(events('b1').at(-1)!.payload!) as { text: string }
    expect(long.text).toHaveLength(4_000)
    expect(long.text).not.toContain('c01-')
    // A secret across the limit must be hidden before the text is cut.
    await storage.recordProviderResult('b1', 'CUT', 'EXECUTION', { note: `${'x'.repeat(3_975)} ${secret} ${'x'.repeat(50)}` })
    expect(events('b1').at(-1)!.payload).not.toContain('c01-')
  })
})

const LEGACY_DROP = `DROP TRIGGER order_events_bet_id; DROP TRIGGER order_events_bet_insert; DROP TRIGGER order_events_bet_update; DROP TRIGGER order_events_bet_delete;
  DROP TRIGGER order_events_bet_replaced; DROP TRIGGER order_events_kill_switch; DROP TRIGGER order_events_live;
  DROP TABLE order_events; DROP TABLE order_event_payloads; DROP TABLE order_event_context;`

describe('T-C01-05 / T-C01-06 — migration and previous version', () => {
  /** The file as an earlier version leaves it: rows present, later migrations not applied. */
  const legacy = async (level: 19 | 20 | 22): Promise<Buffer> => {
    await storage.saveBet(bet('old-1', { status: 'SETTLED', result: 3, statusMessage: 'old text' }))
    await storage.saveBet(bet('old-2', { status: 'UNKNOWN', mode: 'SIMULATION' }))
    await storage.close()
    const db = new (await initSqlJs()).Database(readFileSync(path()))
    db.exec(LEGACY_DROP + "DELETE FROM migrations WHERE id = '023';")
    if (level < 22) db.exec("DROP TABLE live_gate; DROP TABLE kill_switch; DELETE FROM migrations WHERE id IN ('021', '022');")
    if (level < 20) db.exec("ALTER TABLE bets DROP COLUMN recovered_at; DELETE FROM migrations WHERE id = '020';")
    writeFileSync(path(), Buffer.from(db.export()))
    db.close()
    return readFileSync(path())
  }

  it.each([19, 20, 22] as const)('from %i: verified backup, one BASELINE per row, data unchanged, not repeated', async (level) => {
    const original = await legacy(level)
    storage = await open()
    expect(readFileSync(`${path()}.pre-023.bak`).equals(original)).toBe(true)
    expect(steps('old-1')).toEqual(['BASELINE:>SETTLED:MIGRATION'])
    expect(steps('old-2')).toEqual(['BASELINE:>UNKNOWN:MIGRATION'])
    expect(events('old-1')[0].payload).toBeNull()
    expect((await storage.getBets()).map((b) => [b.id, b.status, b.stake, b.result])).toEqual(expect.arrayContaining([['old-1', 'SETTLED', 10, 3], ['old-2', 'UNKNOWN', 10, undefined]]))
    await storage.updateBetStatus('old-2', 'LAPSED')
    expect(steps('old-2').at(-1)).toBe('STATUS:UNKNOWN>LAPSED:SETTLEMENT')
    await storage.close()
    storage = await open()
    expect(events()).toHaveLength(3)
    expect(readdirSync(dir).filter((name) => name.includes('pre-023'))).toHaveLength(1)
  })

  it('a migration that fails leaves the file as it was', async () => {
    await legacy(22)
    const db = new (await initSqlJs()).Database(readFileSync(path()))
    db.exec('CREATE TABLE order_event_context (id INTEGER)')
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

  it('the statements of the previous version work on a migrated file, and still leave events', async () => {
    await storage.saveBet(bet('b1'))
    await storage.close()
    const db = new (await initSqlJs()).Database(readFileSync(path()))
    db.run("UPDATE bets SET status = 'ACCEPTED', result = NULL, settled_at = NULL, external_bet_id = COALESCE('e', external_bet_id), status_message = NULL WHERE id = 'b1' AND bookmaker = 'betfair'")
    db.run("UPDATE kill_switch SET active = 1, activation_id = 'a', reason = 'OPERATOR' WHERE id = 1")
    db.run("DELETE FROM bets WHERE id = 'b1'")
    writeFileSync(path(), Buffer.from(db.export()))
    db.close()
    storage = await open()
    expect(steps('b1').slice(1)).toEqual(['STATUS:PENDING>ACCEPTED:UNSPECIFIED', 'DELETED:ACCEPTED>:UNSPECIFIED'])
    expect(existsSync(`${path()}.pre-023.bak`)).toBe(false)
  })
})

describe('reading', () => {
  it('only the orders of the selected bookmaker', async () => {
    await storage.saveBet(bet('b1'))
    expect(await storage.getOrderEvents('b1')).toHaveLength(1)
    expect(await storage.getOrderEvents('missing')).toEqual([])
    storage.setBookmaker('betdex')
    expect(await storage.getOrderEvents('b1')).toEqual([])
  })
})
