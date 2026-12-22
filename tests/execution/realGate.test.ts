import { mkdtempSync, readdirSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BettingProvider, PlaceBetResult, Signal } from '@bolt-types/index'

// RC-B03: the REAL gate with the real ExecutionEngine and StorageManager; the provider is a spy (level 1, LIVE OFF).
vi.mock('@logging/index', () => ({
  logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() },
  formatEventLogPrefix: () => ''
}))
vi.mock('@api/activeProvider', () => ({ getActiveBookmaker: () => 'betfair' }))

import { StorageManager } from '@storage/index'
import { queryAll, queryGet, runSql } from '@storage/database'
import { ExecutionEngine } from '../../src/execution/ExecutionEngine'
import { RealGate, realGate } from '../../src/execution/realGate'

let dir: string
let storage: StorageManager
const open = async () => {
  storage = new StorageManager()
  storage.setBookmaker('betfair')
  expect((await storage.initialize(dir)).initialized).toBe(true)
}
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'openbot-gate-'))
  await open()
})
afterEach(async () => {
  await storage.close()
  rmSync(dir, { recursive: true, force: true })
})

const signal: Signal = {
  strategyId: 's', strategyName: 'S', gameId: 'e1', eventId: 'e1', marketId: 'm', marketName: 'M', selectionId: 'x',
  selectionName: 'X', side: 'BACK', odds: 2, orderOdds: 2, stake: 5, timestamp: '2026-12-22T10:00:00.000Z', reason: 't'
}
function spyProvider(during: () => void = () => {}) {
  const placeBet = vi.fn(async (): Promise<PlaceBetResult> => { during(); return { success: true, status: 'ACCEPTED', betId: 'b1' } })
  return { placeBet, provider: { placeBet, getMarketData: vi.fn(async () => null) } as unknown as BettingProvider }
}
const run = (engine: ExecutionEngine, provider: BettingProvider, checkedMode?: 'REAL' | 'SIMULATION') =>
  engine.execute(signal, provider, storage, 'A v B', 'M', checkedMode)
const notSent = { success: false, status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'REAL_DISABLED' } }
const bets = () => queryAll<{ status: string; mode: string }>('SELECT status, mode FROM bets')

describe('gate state', () => {
  it('a new gate is closed', () => {
    const gate = new RealGate()
    expect(gate.getState()).toEqual({ live: false, mode: 'SIMULATION', operative: false })
    expect(gate.blockMutation('x')).toMatchObject({ reason: 'REAL_DISABLED' })
  })

  it('a confirmation given with LIVE off, or before LIVE was turned off, never counts later', () => {
    const gate = new RealGate()
    gate.setMode('REAL', true)
    gate.setLive(true)
    expect(gate.getState().operative).toBe(false)
    gate.setMode('REAL', true)
    expect(gate.getState().operative).toBe(true)
    gate.setLive(false)
    gate.setLive(true)
    expect(gate.getState().operative).toBe(false)
  })

  it('tells which condition is missing', () => {
    const gate = new RealGate()
    expect(gate.closedBecause()).toBe('LIVE desativado')
    gate.setLive(true)
    expect(gate.closedBecause()).toBe('modo SIMULATION')
    gate.setMode('REAL', false)
    expect(gate.closedBecause()).toContain('não confirmado')
    gate.setMode('REAL', true)
    expect(gate.closedBecause()).toBeNull()
  })
})

describe('LIVE persistence', () => {
  it('OFF on a new database; the explicit choice survives a restart, the confirmation does not', async () => {
    expect(realGate.getState().live).toBe(false)
    await storage.setLiveEnabled(true)
    realGate.setMode('REAL', true)
    await storage.close()
    realGate.setLive(false)
    await open()
    expect(realGate.getState()).toEqual({ live: true, mode: 'REAL', operative: false })
  })

  it('turning it off acts at once, also while an order holds the lock', async () => {
    await storage.setLiveEnabled(true)
    let release: (() => void) | undefined
    const held = storage.withOrderExecutionLock(() => new Promise<void>((done) => { release = done }))
    await vi.waitFor(() => expect(release).toBeDefined())
    const off = storage.setLiveEnabled(false)
    expect(realGate.getState().live).toBe(false)
    release!()
    await Promise.all([held, off])
    expect(queryGet('SELECT enabled FROM live_gate WHERE id = 1')).toEqual({ enabled: 0 })
  })

  it('existing database without the table: verified backup, then OFF', async () => {
    runSql('DROP TABLE live_gate')
    runSql("DELETE FROM migrations WHERE id = '022'")
    await storage.close()
    realGate.setLive(true)
    await open()
    expect(realGate.getState().live).toBe(false)
    expect(queryGet('SELECT enabled FROM live_gate WHERE id = 1')).toEqual({ enabled: 0 })
    expect(readdirSync(dir).some((name) => name.includes('022'))).toBe(true)
  })

  it.each([
    ['row missing', 'DELETE FROM live_gate'],
    ['table missing', 'DROP TABLE live_gate'],
    ['unexpected value', "UPDATE live_gate SET enabled = 'yes'"]
  ])('%s → OFF', async (_name, sql) => {
    await storage.setLiveEnabled(true)
    await storage.withOrderExecutionLock(async () => { runSql(sql) })
    await storage.withOrderExecutionLock(async () => {})
    expect(realGate.getState().live).toBe(false)
  })
})

describe('T-B03-01 — ExecutionEngine', () => {
  it('REAL with LIVE off → REJECTED in the engine, provider never called, nothing stored', async () => {
    const engine = new ExecutionEngine()
    engine.setMode('REAL', { restore: true })
    realGate.setMode('REAL', true)
    const { placeBet, provider } = spyProvider()
    expect(await run(engine, provider)).toMatchObject({ ...notSent, placementMode: 'REAL' })
    expect(placeBet).not.toHaveBeenCalled()
    expect(bets()).toEqual([])
  })

  it('LIVE on but REAL only restored → refused; after the confirmation it is sent (counter-proof)', async () => {
    await storage.setLiveEnabled(true)
    const engine = new ExecutionEngine()
    engine.setMode('REAL', { restore: true })
    const { placeBet, provider } = spyProvider()
    expect(await run(engine, provider)).toMatchObject(notSent)
    expect(placeBet).not.toHaveBeenCalled()
    expect(engine.setMode('REAL')).toBe(true)
    expect(await run(engine, provider)).toMatchObject({ success: true, placementMode: 'REAL' })
    expect(placeBet).toHaveBeenCalledTimes(1)
  })

  it('LIVE turned off in the database by another process is seen by the next order', async () => {
    await storage.setLiveEnabled(true)
    const engine = new ExecutionEngine()
    engine.setMode('REAL')
    await storage.withOrderExecutionLock(async () => { runSql('UPDATE live_gate SET enabled = 0') })
    const { placeBet, provider } = spyProvider()
    expect(await run(engine, provider)).toMatchObject(notSent)
    expect(placeBet).not.toHaveBeenCalled()
  })

  it('REAL left while the row is being stored → not sent, row REJECTED', async () => {
    await storage.setLiveEnabled(true)
    const engine = new ExecutionEngine()
    engine.setMode('REAL')
    const save = storage.saveBet.bind(storage)
    vi.spyOn(storage, 'saveBet').mockImplementation(async (...args) => { await save(...args); engine.setMode('SIMULATION') })
    const { placeBet, provider } = spyProvider()
    expect(await run(engine, provider)).toMatchObject({ ...notSent, placementMode: 'REAL' })
    expect(placeBet).not.toHaveBeenCalled()
    expect(bets()).toEqual([{ status: 'REJECTED', mode: 'REAL' }])
  })
})

describe('T-B03-02 / T-B03-08 — mode of the placement', () => {
  it('the mode changed during the placement: the result keeps the mode it was sent in', async () => {
    await storage.setLiveEnabled(true)
    const engine = new ExecutionEngine()
    engine.setMode('REAL')
    const { provider } = spyProvider(() => { engine.setMode('SIMULATION') })
    expect(await run(engine, provider)).toMatchObject({ success: true, placementMode: 'REAL' })
    expect(engine.getMode()).toBe('SIMULATION')
  })

  it.each([['SIMULATION', 'REAL'], ['REAL', 'SIMULATION']] as const)('risk checked in %s, engine now in %s → not sent', async (checked, current) => {
    await storage.setLiveEnabled(true)
    const engine = new ExecutionEngine()
    engine.setMode(current)
    const { placeBet, provider } = spyProvider()
    expect(await run(engine, provider, checked)).toMatchObject(notSent)
    expect(placeBet).not.toHaveBeenCalled()
    expect(bets()).toEqual([])
  })

  it('neither enabling LIVE nor an order in SIMULATION ever leads to REAL; a new REAL is refused with LIVE off', async () => {
    const engine = new ExecutionEngine()
    engine.setMode('SIMULATION')
    expect(engine.setMode('REAL')).toBe(false)
    await storage.setLiveEnabled(true)
    const { placeBet, provider } = spyProvider()
    expect((await run(engine, provider)).placementMode).toBe('SIMULATION')
    expect(engine.getMode()).toBe('SIMULATION')
    expect(realGate.getState().operative).toBe(false)
    expect(placeBet).not.toHaveBeenCalled()
  })
})
