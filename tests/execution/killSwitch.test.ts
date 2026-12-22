import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// RC-B02: real KillSwitch, StorageManager, ExecutionEngine, SettlementService guard and BotEngine;
// providers are fakes counting calls (evidence level 1). LIVE OFF, no network.

const h = vi.hoisted(() => ({ bookmaker: 'betfair' as string }))
vi.mock('@api/activeProvider', () => ({ getActiveBookmaker: () => h.bookmaker }))
vi.mock('@telegram/index', () => ({ telegramNotifier: { notifyBetPlaced: vi.fn() } }))
vi.mock('@logging/index', () => ({
  logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() },
  formatEventLogPrefix: () => ''
}))

import { spawn, type ChildProcess } from 'child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'fs'
import initSqlJs from 'sql.js'
import { tmpdir } from 'os'
import { join, resolve } from 'path'
import type { BettingProvider, Bookmaker, PlaceBetResult, Signal } from '@bolt-types/index'
import { StorageManager } from '@storage/index'
import { initDatabase, queryAll, queryGet, runSql } from '../../src/storage/database'
import { KillSwitch, killSwitch } from '../../src/execution/killSwitch'
import { AMBIGUOUS_ORDER_GRACE_MS, ExecutionEngine } from '../../src/execution/ExecutionEngine'
import { realGate } from '../../src/execution/realGate'
import { openRealGate } from '../helpers/liveGate'

let dir: string
let storage: StorageManager
const children: ChildProcess[] = []

async function open(bookmaker: Bookmaker = 'betfair'): Promise<StorageManager> {
  h.bookmaker = bookmaker
  const manager = new StorageManager()
  manager.setBookmaker(bookmaker)
  expect(await manager.initialize(dir)).toMatchObject({ initialized: true })
  await openRealGate(manager)
  return manager
}
const flagFile = () => join(dir, 'openbot.db.kill-switch.json')
const row = () => queryGet<Record<string, unknown>>('SELECT * FROM kill_switch WHERE id = 1')!
const bets = () => queryAll<{ id: string; status: string; mode: string }>('SELECT id, status, mode FROM bets')

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'openbot-kill-'))
  storage = await open()
})
afterEach(async () => {
  for (const child of children.splice(0)) child.kill('SIGKILL')
  await storage.close()
  rmSync(dir, { recursive: true, force: true })
})

const signal = (id = 'e1'): Signal => ({
  strategyId: 's', strategyName: 'S', gameId: id, eventId: id, marketId: 'm', marketName: 'M', selectionId: 'x',
  selectionName: 'X', side: 'BACK', odds: 2, orderOdds: 2, stake: 5, timestamp: '2026-12-21T10:00:00.000Z', reason: 't'
})
function fake(result: PlaceBetResult | Error = { success: true, status: 'ACCEPTED', betId: 'b1' }, extra: object = {}) {
  const placeBet = vi.fn(async () => { if (result instanceof Error) throw result; return result })
  return { placeBet, provider: { placeBet, getMarketData: vi.fn(async () => null), ...extra } as unknown as BettingProvider }
}
function engine(mode: 'REAL' | 'SIMULATION'): ExecutionEngine {
  const instance = new ExecutionEngine()
  // Not through setMode('REAL'), which the switch refuses while ON.
  instance.setMode(mode, { restore: true })
  realGate.setMode(mode, true)
  return instance
}
const blockedResult = { success: false, status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'KILL_SWITCH' } }

describe('state: durable, fail-closed, cleared only explicitly', () => {
  it('is OFF by default, also after the migration of the database', () => {
    expect(killSwitch.getState()).toEqual({ active: false })
    expect(row()).toMatchObject({ active: 0, acknowledged_bet_ids: '[]' })
  })

  it('activation writes the flag file and the database row, and survives a restart', async () => {
    await storage.activateKillSwitch('MANUAL', 'incidente')
    expect(JSON.parse(readFileSync(flagFile(), 'utf8'))).toMatchObject({ reason: 'MANUAL', detail: 'incidente' })
    expect(row()).toMatchObject({ active: 1, reason: 'MANUAL', detail: 'incidente' })
    await storage.close()
    storage = await open()
    expect(killSwitch.getState()).toMatchObject({ active: true, record: { reason: 'MANUAL' } })
  })

  it('a removed flag file is recreated from the database row', async () => {
    const { record } = await storage.activateKillSwitch('MANUAL', 'x')
    rmSync(flagFile())
    await storage.close()
    storage = await open()
    expect(killSwitch.getState().record).toEqual(record)
    expect(existsSync(flagFile())).toBe(true)
  })

  it.each([['empty', ''], ['truncated', '{"id":"a"'], ['foreign JSON', '[]'], ['unknown reason', '{"id":"a","reason":"X"}']])(
    'a corrupt flag file (%s) means ON and can be cleared only explicitly', async (_name, content) => {
      writeFileSync(flagFile(), content)
      const state = killSwitch.getState()
      expect(state).toMatchObject({ active: true, record: { reason: 'STATE_UNREADABLE' } })
      expect((await storage.deactivateKillSwitch(state.record!.id)).active).toBe(false)
    }
  )

  it('an inaccessible flag file means ON', () => {
    mkdirSync(flagFile())
    expect(killSwitch.getState()).toMatchObject({ active: true, record: { reason: 'STATE_UNREADABLE' } })
  })

  it('if the flag file cannot be written the process stays stopped', () => {
    const isolated = new KillSwitch()
    isolated.configure(join(dir, 'missing', 'flag.json'))
    isolated.activate('MANUAL', 'x')
    expect(isolated.isActive()).toBe(true)
    expect(isolated.clear('other')).toBe(false)
    expect(isolated.isActive()).toBe(true)
    mkdirSync(join(dir, 'missing'))
    expect(isolated.isActive()).toBe(true)
    expect(isolated.clear(isolated.getState().record!.id)).toBe(true)
    expect(isolated.isActive()).toBe(false)
  })

  it('a missing data directory is not a missing flag file → ON on every platform', () => {
    const isolated = new KillSwitch()
    isolated.configure(join(dir, 'absent', 'flag.json'))
    expect(isolated.getState().record?.reason).toBe('STATE_UNREADABLE')
    mkdirSync(join(dir, 'absent'))
    expect(isolated.isActive()).toBe(false)
  })

  it('an automatic activation while the data directory is away survives its return; the first reason stays', () => {
    const isolated = new KillSwitch()
    isolated.configure(join(dir, 'away', 'flag.json'))
    isolated.tripOnAuthFailure('X', 401)
    mkdirSync(join(dir, 'away'))
    expect(isolated.getState().record?.reason).toBe('AUTH_INVALID')
    isolated.trip('DB_INTEGRITY', 'later')
    expect(isolated.getState().record?.reason).toBe('AUTH_INVALID')
  })

  it('is configured even when the data directory cannot be created', async () => {
    writeFileSync(join(dir, 'file'), '')
    const configure = vi.spyOn(killSwitch, 'configure')
    expect((await new StorageManager().initialize(join(dir, 'file', 'sub'))).initialized).toBe(false)
    expect(configure).toHaveBeenCalledWith(join(dir, 'file', 'sub') + '/openbot.db.kill-switch.json')
    configure.mockRestore()
    expect(killSwitch.isActive()).toBe(true)
  })

  it('deactivation needs the exact activation: a newer one from another process is not lost', async () => {
    const first = await storage.activateKillSwitch('MANUAL', 'first')
    const other = new KillSwitch()
    other.configure(flagFile())
    const second = other.activate('MANUAL', 'second')
    expect((await storage.deactivateKillSwitch(first.record!.id)).record?.id).toBe(second.record!.id)
    expect((await storage.deactivateKillSwitch('')).active).toBe(true)
    expect((await storage.deactivateKillSwitch(second.record!.id)).active).toBe(false)
    expect(row()).toMatchObject({ active: 0 })
    expect(readdirSync(dir).filter((name) => /clearing|\.tmp$/.test(name))).toEqual([])
  })

  it('a crash between the row and the file during a deactivation leaves it ON', async () => {
    await storage.activateKillSwitch('MANUAL', 'x')
    runSql('UPDATE kill_switch SET active = 0 WHERE id = 1')
    await storage.close()
    storage = await open()
    expect(killSwitch.isActive()).toBe(true)
    expect(row()).toMatchObject({ active: 1 })
  })

  it('a crash while a deactivation verifies the file: a different activation is still in force, and clearable', async () => {
    const { record } = await storage.activateKillSwitch('MANUAL', 'newer')
    renameSync(flagFile(), `${flagFile()}.clearing`)
    runSql('UPDATE kill_switch SET active = 0 WHERE id = 1')
    expect(killSwitch.getState()).toMatchObject({ active: true, record: { id: record!.id } })
    await storage.close()
    storage = await open()
    expect((await storage.deactivateKillSwitch('older')).active).toBe(true)
    expect((await storage.deactivateKillSwitch(record!.id)).active).toBe(false)
    expect(readdirSync(dir).filter((name) => name.includes('kill-switch'))).toEqual([])
  })

  it('an activation written between the check and the move of the file is put back, not cleared', () => {
    const first = killSwitch.activate('MANUAL', 'first')
    const other = new KillSwitch()
    other.configure(flagFile())
    let second = ''
    const internals = killSwitch as unknown as { removeFlagFile(path: string, id: string): boolean }
    const original = internals.removeFlagFile.bind(killSwitch)
    vi.spyOn(internals, 'removeFlagFile').mockImplementation((path, id) => {
      second = other.activate('AUTH_INVALID', 'second').record!.id
      return original(path, id)
    })
    expect(killSwitch.clear(first.record!.id)).toBe(false)
    vi.restoreAllMocks()
    expect(killSwitch.getState()).toMatchObject({ active: true, record: { id: second } })
    expect(other.isActive()).toBe(true)
  })

  it('an automatic trip keeps the original reason', () => {
    killSwitch.activate('MANUAL', 'operatore')
    killSwitch.trip('AUTH_INVALID', 'altro')
    expect(killSwitch.getState().record).toMatchObject({ reason: 'MANUAL', detail: 'operatore' })
  })
})

describe('migration 021', () => {
  it('is additive, with a verified backup of the existing database', async () => {
    runSql("INSERT INTO settings (bookmaker, key, value) VALUES ('betfair', 'defaultMode', '\"SIMULATION\"')")
    await storage.close()
    const path = join(dir, 'openbot.db')
    const SQL = await initSqlJs()
    const legacy = new SQL.Database(readFileSync(path))
    legacy.run('DROP TABLE kill_switch')
    legacy.run("DELETE FROM migrations WHERE id = '021'")
    const original = Buffer.from(legacy.export())
    legacy.close()
    writeFileSync(path, original)
    storage = await open()
    expect(readFileSync(`${path}.pre-021.bak`).equals(original)).toBe(true)
    expect(row()).toMatchObject({ active: 0 })
    expect((await storage.getSettings()).defaultMode).toBe('SIMULATION')
  })
})

describe('T-B02-01 / T-B02-07 — ExecutionEngine', () => {
  it.each(['REAL', 'SIMULATION'] as const)('%s: no provider call and no stored order when ON', async (mode) => {
    await storage.activateKillSwitch('MANUAL', 'x')
    const { placeBet, provider } = fake()
    const instance = engine(mode)
    const adapter = vi.fn()
    instance.setSimulationAdapterFactory(() => ({ placeSimulatedOrder: adapter }) as never)
    expect(await instance.execute(signal(), provider, storage, 'A v B', 'M')).toMatchObject(blockedResult)
    expect(placeBet).not.toHaveBeenCalled()
    expect(adapter).not.toHaveBeenCalled()
    expect(bets()).toEqual([])
  })

  it('counter-proof: the same placement is sent when OFF, and again after an explicit deactivation', async () => {
    const { placeBet, provider } = fake()
    const instance = engine('REAL')
    expect((await instance.execute(signal('e1'), provider, storage, 'A v B', 'M')).status).toBe('ACCEPTED')
    const { record } = await storage.activateKillSwitch('MANUAL', 'x')
    await instance.execute(signal('e2'), provider, storage, 'C v D', 'M')
    expect(placeBet).toHaveBeenCalledTimes(1)
    await storage.deactivateKillSwitch(record!.id)
    expect((await instance.execute(signal('e2'), provider, storage, 'C v D', 'M')).status).toBe('ACCEPTED')
    expect(placeBet).toHaveBeenCalledTimes(2)
  })

  it.each(['REAL', 'SIMULATION'] as const)('%s: activation while the order is being stored → not sent, row REJECTED', async (mode) => {
    const { placeBet, provider } = fake()
    const instance = engine(mode)
    const adapter = vi.fn()
    instance.setSimulationAdapterFactory(() => ({ placeSimulatedOrder: adapter }) as never)
    const saveBet = storage.saveBet.bind(storage)
    vi.spyOn(storage, 'saveBet').mockImplementation(async (...args) => {
      await saveBet(...args)
      killSwitch.activate('MANUAL', 'race')
    })
    expect(await instance.execute(signal(), provider, storage, 'A v B', 'M')).toMatchObject(blockedResult)
    expect(placeBet).not.toHaveBeenCalled()
    expect(adapter).not.toHaveBeenCalled()
    expect(bets()).toMatchObject([{ status: 'REJECTED' }])
  })

  it('SIM: activation while the market snapshot is being read → no paper order', async () => {
    const provider = { getMarketData: vi.fn(async () => {
      killSwitch.activate('MANUAL', 'during snapshot')
      return { id: 'm', eventId: 'e1', name: 'M', status: 'OPEN', selections: [{ id: 'x', name: 'X', layOffers: [{ odds: 2, available: 100 }], backOffers: [] }] }
    }) } as unknown as BettingProvider
    expect(await engine('SIMULATION').execute(signal(), provider, storage, 'A v B', 'M')).toMatchObject(blockedResult)
    expect(queryAll('SELECT * FROM simulated_provider_orders')).toEqual([])
    expect(bets()).toMatchObject([{ status: 'REJECTED' }])
  })

  it('SIM cancellation is blocked too', async () => {
    await storage.activateKillSwitch('MANUAL', 'x')
    const spy = vi.spyOn(storage, 'cancelSimulatedProviderOrder')
    expect(await engine('SIMULATION').cancelSimulationOrder('b', storage)).toBe(false)
    expect(spy).not.toHaveBeenCalled()
  })
})

describe('T-B02-05 — change of mode', () => {
  it('SIMULATION → REAL is refused when ON; restoring a saved mode and leaving REAL are allowed', () => {
    const instance = new ExecutionEngine()
    instance.setMode('SIMULATION')
    killSwitch.activate('MANUAL', 'x')
    expect(instance.setMode('REAL')).toBe(false)
    expect(instance.getMode()).toBe('SIMULATION')
    expect(instance.setMode('REAL', { restore: true })).toBe(true)
    expect(instance.setMode('REAL'), 'a restored REAL cannot be confirmed either').toBe(false)
    expect(instance.setMode('SIMULATION')).toBe(true)
    expect(instance.getMode()).toBe('SIMULATION')
  })
})

describe('T-B02-06 / T-B02-07 — two processes and crash', () => {
  async function child(scenario: 'normal' | 'crash') {
    const process_ = spawn(process.execPath, [
      resolve('tests/helpers/run-typescript-child.mjs'), resolve('tests/helpers/kill-switch-child.ts'), dir, scenario
    ], { stdio: ['pipe', 'pipe', 'inherit'] })
    children.push(process_)
    let output = ''
    process_.stdout.on('data', (chunk: Buffer) => { output += chunk.toString() })
    const until = (text: string) => vi.waitFor(() => { if (!output.includes(text)) throw new Error(`waiting for ${text}: ${output}`) }, { timeout: 25_000, interval: 20 })
    const exited = new Promise<void>((done) => process_.once('exit', () => done()))
    await until('READY')
    return { until, exited, activate: async () => { process_.stdin.write('ACTIVATE\n'); await until('ACTIVATED') } }
  }

  it('A activates while B stores an order: B sends nothing', async () => {
    const a = await child('normal')
    const { placeBet, provider } = fake()
    const saveBet = storage.saveBet.bind(storage)
    vi.spyOn(storage, 'saveBet').mockImplementation(async (...args) => { await saveBet(...args); await a.activate() })
    expect(await engine('REAL').execute(signal(), provider, storage, 'A v B', 'M')).toMatchObject(blockedResult)
    expect(placeBet).not.toHaveBeenCalled()
    await a.until('PERSISTED')
  }, 40_000)

  it('A activates while the request of B is in flight: B keeps UNKNOWN, never resends, sends nothing more', async () => {
    const a = await child('normal')
    const placeBet = vi.fn(async () => { await a.activate(); throw new Error('timeout') })
    const provider = { placeBet } as unknown as BettingProvider
    const instance = engine('REAL')
    expect((await instance.execute(signal('e1'), provider, storage, 'A v B', 'M')).status).toBe('UNKNOWN')
    await a.until('PERSISTED')
    expect(await instance.execute(signal('e1'), provider, storage, 'A v B', 'M')).toMatchObject(blockedResult)
    expect(await instance.execute(signal('e2'), provider, storage, 'C v D', 'M')).toMatchObject(blockedResult)
    expect(placeBet).toHaveBeenCalledTimes(1)
    expect(bets()).toMatchObject([{ status: 'UNKNOWN', mode: 'REAL' }])
    expect(killSwitch.getState().record).toMatchObject({ reason: 'MANUAL', detail: 'attivato dal processo A' })
  }, 40_000)

  it('crash right after the activation: still ON after the restart, no mutation, row aligned', async () => {
    const a = await child('crash')
    await a.activate()
    await a.exited
    await storage.close()
    storage = await open()
    expect(killSwitch.getState()).toMatchObject({ active: true, record: { detail: 'attivato dal processo A' } })
    expect(row()).toMatchObject({ active: 1 })
    const { placeBet, provider } = fake()
    await engine('REAL').execute(signal(), provider, storage, 'A v B', 'M')
    expect(placeBet).not.toHaveBeenCalled()
  }, 40_000)
})

describe('automatic activation: outcomes that cannot be reconciled', () => {
  const unknown: PlaceBetResult = { success: false, status: 'UNKNOWN', error: 'lost' }

  it.each([['UNKNOWN result', unknown], ['thrown error', new Error('timeout')]] as const)(
    'provider without automatic reconciliation, %s → ON, persisted', async (_name, result) => {
      await engine('REAL').execute(signal(), fake(result).provider, storage, 'A v B', 'M')
      expect(killSwitch.getState()).toMatchObject({ active: true, record: { reason: 'AMBIGUOUS_UNRESOLVED' } })
      expect(row()).toMatchObject({ active: 1, reason: 'AMBIGUOUS_UNRESOLVED' })
    }
  )

  it('a certain rejection does not activate it', async () => {
    const rejected: PlaceBetResult = { success: false, status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'INVALID_STAKE' } }
    await engine('REAL').execute(signal(), fake(rejected).provider, storage, 'A v B', 'M')
    expect(killSwitch.isActive()).toBe(false)
  })

  it('a success without the provider order id (PENDING) → ON', async () => {
    await engine('REAL').execute(signal(), fake({ success: true, status: 'PENDING' }).provider, storage, 'A v B', 'M')
    expect(bets()).toMatchObject([{ status: 'PENDING' }])
    expect(killSwitch.getState().record?.reason).toBe('AMBIGUOUS_UNRESOLVED')
  })

  it('PENDING with the provider order id is followed normally → OFF', async () => {
    await engine('REAL').execute(signal(), fake({ success: true, status: 'PENDING', betId: 'p1' }).provider, storage, 'A v B', 'M')
    await engine('REAL').execute(signal('e2'), fake().provider, storage, 'C v D', 'M')
    expect(killSwitch.isActive()).toBe(false)
  })

  /** A placement whose process died after the row was stored: the provider answer never came. */
  async function crashDuringPlacement(bookmaker: Bookmaker): Promise<void> {
    await storage.close()
    storage = await open(bookmaker)
    const update = vi.spyOn(storage, 'updateBetStatus').mockRejectedValue(new Error('process killed'))
    await engine('REAL').execute(signal(), fake(new Error('gone')).provider, storage, 'A v B', 'M').catch(() => undefined)
    update.mockRestore()
    expect(killSwitch.isActive()).toBe(false)
    await storage.close()
    storage = await open(bookmaker)
    expect(bets()).toMatchObject([{ status: 'PENDING', mode: 'REAL' }])
  }

  it.each(['betfair', 'ex96', 'betional', 'fourcasters', 'golazo'] as const)(
    '%s: PENDING row left by a crash → the next REAL order is not sent, ON; not again once acknowledged', async (bookmaker) => {
      await crashDuringPlacement(bookmaker)
      const { placeBet, provider } = fake()
      expect(await engine('REAL').execute(signal('e2'), provider, storage, 'C v D', 'M')).toMatchObject(blockedResult)
      expect(placeBet).not.toHaveBeenCalled()
      const { record } = killSwitch.getState()
      expect(record?.reason).toBe('AMBIGUOUS_UNRESOLVED')
      expect(storage.countUncertainRealOrders()).toBe(1)
      await storage.deactivateKillSwitch(record!.id)
      expect((await engine('REAL').execute(signal('e2'), provider, storage, 'C v D', 'M')).status).toBe('ACCEPTED')
      expect(killSwitch.isActive()).toBe(false)
    }
  )

  it('the same row is found at start-up in REAL mode, and ignored in SIMULATION', async () => {
    await crashDuringPlacement('betfair')
    await engine('SIMULATION').checkOrphanedOrders(storage)
    expect(killSwitch.isActive()).toBe(false)
    await engine('REAL').checkOrphanedOrders(storage)
    expect(killSwitch.getState().record?.reason).toBe('AMBIGUOUS_UNRESOLVED')
  })

  it('with automatic reconciliation the row is left to it', async () => {
    await crashDuringPlacement('magicmarkets')
    await engine('REAL').execute(signal('e2'), fake().provider, storage, 'C v D', 'M')
    expect(killSwitch.isActive()).toBe(false)
  })

  async function magicUncertain(matches: unknown[] | null) {
    await storage.close()
    storage = await open('magicmarkets')
    const lookup = {
      bookmaker: 'magicmarkets' as const, accountKey: 'acc', referenceLookupMode: 'REAL' as const,
      createClientReference: () => 'ref-1', findOrdersByClientReference: vi.fn(async () => matches as never)
    }
    const instance = engine('REAL')
    await instance.execute(signal(), fake(unknown, lookup).provider, storage, 'A v B', 'M')
    return { instance, lookup }
  }

  it('provider with a reviewed lookup: not at once, only when it stays uncertain beyond the grace time', async () => {
    const { instance, lookup } = await magicUncertain([])
    await instance.reconcileRealOrders(storage, lookup)
    expect(killSwitch.isActive()).toBe(false)
    await storage.withOrderExecutionLock(async () => {
      runSql('UPDATE bets SET placed_at = ?', [new Date(Date.now() - AMBIGUOUS_ORDER_GRACE_MS - 1000).toISOString()])
    })
    await instance.reconcileRealOrders(storage, lookup)
    expect(killSwitch.getState().record?.reason).toBe('AMBIGUOUS_UNRESOLVED')
  })

  it('a contradictory lookup activates it at once; an acknowledged order does not activate it again', async () => {
    const { instance, lookup } = await magicUncertain([{}, {}])
    await instance.reconcileRealOrders(storage, lookup)
    const state = killSwitch.getState()
    expect(state.record?.reason).toBe('AMBIGUOUS_UNRESOLVED')
    await storage.deactivateKillSwitch(state.record!.id)
    await instance.reconcileRealOrders(storage, lookup)
    expect(killSwitch.isActive()).toBe(false)
    expect(bets()).toMatchObject([{ status: 'UNKNOWN' }])
  })

  it('a refused deactivation (stale id) does not acknowledge the uncertain orders', async () => {
    await engine('REAL').execute(signal(), fake(unknown).provider, storage, 'A v B', 'M')
    expect((await storage.deactivateKillSwitch('stale')).active).toBe(true)
    expect(row()).toMatchObject({ active: 1, acknowledged_bet_ids: '[]' })
  })

  it('the read-only reconciliation keeps working while ON', async () => {
    const { instance, lookup } = await magicUncertain([{
      clientReference: 'ref-1', externalBetId: 'x1', bookmaker: 'magicmarkets', accountKey: 'acc', status: 'ACCEPTED',
      eventId: 'e1', marketId: 'm', selectionId: 'x', side: 'BACK', requestedStake: 5
    }])
    await storage.activateKillSwitch('MANUAL', 'x')
    expect(await instance.reconcileRealOrders(storage, lookup)).toMatchObject({ reconciled: 1 })
    expect(bets()).toMatchObject([{ status: 'ACCEPTED' }])
  })
})

describe('automatic activation: damaged database', () => {
  it('at start-up → ON, storage not initialised, durable flag', async () => {
    await storage.close()
    writeFileSync(join(dir, 'openbot.db'), Buffer.alloc(8192, 7))
    const damaged = new StorageManager()
    expect((await damaged.initialize(dir)).initialized).toBe(false)
    expect(killSwitch.getState().record?.reason).toBe('DB_INTEGRITY')
    expect(existsSync(flagFile())).toBe(true)
  })

  it('while running → the placement fails, nothing is sent, ON', async () => {
    writeFileSync(join(dir, 'openbot.db'), Buffer.alloc(8192, 7))
    const { placeBet, provider } = fake()
    await expect(engine('REAL').execute(signal(), provider, storage, 'A v B', 'M')).rejects.toThrow()
    expect(placeBet).not.toHaveBeenCalled()
    expect(killSwitch.getState().record?.reason).toBe('DB_INTEGRITY')
  })

  it('damage that still opens is found by the integrity check alone', async () => {
    for (let i = 0; i < 30; i++) runSql("INSERT INTO settings (bookmaker, key, value) VALUES ('betfair', ?, ?)", [`k${i}`, 'x'.repeat(200)])
    await storage.close()
    const path = join(dir, 'openbot.db')
    const original = readFileSync(path)
    const pageSize = original.readUInt16BE(16)
    let foundOnlyByTheCheck = 0
    // Three such pages are enough: every page means several flushed writes, slow on Windows CI.
    for (let page = 1; page < original.length / pageSize && foundOnlyByTheCheck < 3; page++) {
      const bytes = Buffer.from(original)
      bytes.fill(0, page * pageSize, (page + 1) * pageSize)
      writeFileSync(path, bytes)
      // Same opening and migrations, without the check: does the damage go unnoticed?
      const unnoticed = await initDatabase(path).then(() => true, () => false)
      if (unnoticed) foundOnlyByTheCheck++
      writeFileSync(path, bytes)
      const damaged = new StorageManager()
      if ((await damaged.initialize(dir)).initialized) await damaged.close()
      expect(killSwitch.getState().record?.reason, `page ${page}`).toBe('DB_INTEGRITY')
      expect(killSwitch.clear(killSwitch.getState().record!.id)).toBe(true)
    }
    expect(foundOnlyByTheCheck).toBe(3)
  })

  it('an index that no longer matches its table (reported, not thrown) → ON', async () => {
    runSql("INSERT INTO settings (bookmaker, key, value) VALUES ('betfair', 'integrityprobe', 'x')")
    await storage.close()
    const path = join(dir, 'openbot.db')
    const bytes = readFileSync(path)
    bytes.write('integritypr0be', bytes.indexOf('integrityprobe'))
    writeFileSync(path, bytes)
    expect((await storage.initialize(dir)).initialized).toBe(true)
    await openRealGate(storage)
    expect(killSwitch.getState().record).toMatchObject({ reason: 'DB_INTEGRITY', detail: expect.stringContaining('index') })
  })

  it('a missing state row → ON', async () => {
    await storage.withOrderExecutionLock(async () => { runSql('DELETE FROM kill_switch') })
    expect(killSwitch.getState().record?.reason).toBe('DB_INTEGRITY')
  })
})
