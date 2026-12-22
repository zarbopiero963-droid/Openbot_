import { afterEach, describe, expect, it, vi } from 'vitest'

// RC-H04 (#23): real ExecutionEngine + real StorageManager + real FourcastersProvider; only the 4casters
// HTTP client, Telegram and logging are mocked (evidence level 1, LIVE OFF). The engine persists the
// client reference before the POST; 4casters receives its userReference. After a lost response every
// read-only lookup is empty → the row stays UNKNOWN (never REJECTED), restart-time reconciliation by the
// same reference reports 'not-found' and keeps it UNKNOWN, and a restarted engine sends nothing again.

const t = vi.hoisted(() => ({ posts: [] as string[], lookups: [] as string[] }))
vi.mock('../../src/fourcasters/FourcastersApi', () => {
  const api = {
    placeOrder: async (order: { userReference: string }) => {
      t.posts.push(order.userReference)
      return { ok: false, status: 0, error: 'fetch failed' }
    },
    betsByReference: async (userReference: string) => {
      t.lookups.push(userReference)
      return { unmatched: [], matched: [], graded: [] }
    },
    cancelByReference: async () => {
      throw new Error('unexpected cancel')
    },
    singleOrderbook: async () => undefined
  }
  return { fourcastersApis: { fourcasters: api, golazo: api } }
})
vi.mock('../../src/fourcasters/FourcastersCredentialStore', () => ({ fourcastersCredentialStores: { fourcasters: {}, golazo: {} } }))
vi.mock('@api/activeProvider', () => ({ getActiveBookmaker: () => 'fourcasters' }))
vi.mock('@telegram/index', () => ({ telegramNotifier: { notifyBetPlaced: vi.fn() } }))
vi.mock('@auth/index', () => ({ authManager: {} }))
vi.mock('@futodds/index', () => ({ futoddsClient: {} }))
vi.mock('@logging/index', () => ({
  logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() },
  formatEventLogPrefix: () => ''
}))

import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import type { Signal } from '@bolt-types/index'
import { StorageManager } from '@storage/index'
import { ExecutionEngine } from '../../src/execution/ExecutionEngine'
import { OrderReconciliationService } from '../../src/execution/OrderReconciliationService'
import { FOURCASTERS_LOOKUP_ATTEMPTS, FourcastersProvider, parseFourcastersBetId } from '../../src/fourcasters/FourcastersProvider'
import { openRealGate } from '../helpers/liveGate'

const GAME = 'a'.repeat(24)
let storage: StorageManager | undefined
let dir: string | undefined
let providers: FourcastersProvider[] = []
afterEach(async () => {
  if (storage) await storage.close()
  storage = undefined
  if (dir) rmSync(dir, { recursive: true, force: true })
  dir = undefined
  for (const p of providers) await p.disconnect()
  providers = []
  t.posts = []
  t.lookups = []
})

const signal: Signal = {
  strategyId: 'h04-s', strategyName: 'H04', gameId: 'h04-e', eventId: 'ev1', marketId: `4c|${GAME}|ml`, marketName: 'Moneyline',
  selectionId: `${GAME}|moneyline|home||`, selectionName: 'Home', side: 'BACK', odds: 2, orderOdds: 2, stake: 20,
  timestamp: '2026-12-21T10:00:00.000Z', reason: 'RC-H04'
}

async function open(): Promise<StorageManager> {
  const s = new StorageManager()
  s.setBookmaker('fourcasters')
  expect((await s.initialize(dir!)).initialized).toBe(true)
  await openRealGate(s)
  return s
}

function provider(): FourcastersProvider {
  const p = new FourcastersProvider('fourcasters', { sleep: async () => {} })
  ;(p as unknown as { connected: boolean; accountIdentity: string }).connected = true
  ;(p as unknown as { accountIdentity: string }).accountIdentity = 'fc-acct'
  providers.push(p)
  return p
}

describe('RC-H04 — 4casters uncertain placement across reconciliation and restart', () => {
  it('lost response → UNKNOWN persisted with the userReference sent; empty lookups; restart → 0 resends', async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-h04-'))
    storage = await open()
    const engine = new ExecutionEngine()
    engine.setMode('REAL')

    const first = await engine.execute(signal, provider(), storage, 'Home v Away', 'Moneyline')
    expect(first).toMatchObject({ success: false, status: 'UNKNOWN' })
    expect(t.posts).toHaveLength(1)
    expect(t.lookups).toEqual(Array(FOURCASTERS_LOOKUP_ATTEMPTS).fill(t.posts[0]))
    const [row] = (await storage.getBets()).filter((b) => b.strategyId === signal.strategyId)
    expect(row).toMatchObject({ status: 'UNKNOWN', mode: 'REAL' })
    // The reference persisted before the POST carries exactly the userReference 4casters received.
    expect(parseFourcastersBetId(row.clientReference)).toEqual({ gameID: GAME, userReference: t.posts[0] })

    const report = await new OrderReconciliationService().reconcile(storage, provider(), 'REAL', 'fc-acct')
    expect(report.outcomes).toEqual([{ betId: row.id, outcome: 'not-found' }])
    expect((await storage.getBets()).find((b) => b.id === row.id)?.status).toBe('UNKNOWN')

    await storage.close()
    storage = await open()
    const restarted = new ExecutionEngine()
    restarted.setMode('REAL')
    const again = await restarted.execute(signal, provider(), storage, 'Home v Away', 'Moneyline')
    expect(again.success).toBe(false)
    expect(t.posts).toHaveLength(1)
    const rows = (await storage.getBets()).filter((b) => b.strategyId === signal.strategyId)
    expect(rows).toHaveLength(1)
    expect(rows[0].status).toBe('UNKNOWN')
  })
})
