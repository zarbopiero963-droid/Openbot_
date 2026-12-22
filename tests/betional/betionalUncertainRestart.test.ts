import { afterEach, describe, expect, it, vi } from 'vitest'

// RC-H02: real ExecutionEngine + real StorageManager + real BetionalProvider; only the authenticated
// browser session (fetchJson), Telegram and logging are mocked (evidence level 1, LIVE OFF).
// Betional exposes no client-reference lookup: the persisted row stays UNKNOWN (fail-closed),
// reconciliation reports 'unsupported', and nothing is sent again after a crash and restart.

const t = vi.hoisted(() => ({ posts: 0, lists: 0 }))

vi.mock('../../src/betional/BetionalSession', () => ({
  betionalSession: {
    isConnected: () => true,
    fetchJson: async (url: string, options?: { method?: string }) => {
      if (options?.method === 'POST') {
        t.posts++
        return { ok: false, status: 0, error: 'TypeError: Failed to fetch' }
      }
      if (url.startsWith('/api/orders?limit=')) {
        t.lists++
        return { ok: true, status: 200, data: [] }
      }
      return { ok: false, status: 404 }
    }
  }
}))
vi.mock('@api/activeProvider', () => ({ getActiveBookmaker: () => 'betional' }))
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
import { OrderReconciliationService, type OrderReferenceLookup } from '../../src/execution/OrderReconciliationService'
import { BETIONAL_LOOKUP_ATTEMPTS, BetionalProvider } from '../../src/betional/BetionalProvider'
import { openRealGate } from '../helpers/liveGate'

let storage: StorageManager | undefined
let dir: string | undefined
afterEach(async () => {
  if (storage) await storage.close()
  storage = undefined
  if (dir) rmSync(dir, { recursive: true, force: true })
  dir = undefined
  t.posts = 0
  t.lists = 0
})

const signal: Signal = {
  strategyId: 'h02-s', strategyName: 'H02', gameId: 'h02-e', eventId: 'h02-e', marketId: 'ev1|mk1', marketName: 'Resultado',
  selectionId: 'r1', selectionName: 'Home', side: 'BACK', odds: 2, orderOdds: 2, stake: 5,
  timestamp: '2026-12-21T10:00:00.000Z', reason: 'RC-H02'
}

async function open(): Promise<StorageManager> {
  const s = new StorageManager()
  s.setBookmaker('betional')
  expect((await s.initialize(dir!)).initialized).toBe(true)
  await openRealGate(s)
  return s
}

const provider = () => new BetionalProvider({ sleep: async () => {} })

describe('RC-H02 — Betional uncertain placement across reconciliation and restart', () => {
  it('lost response → UNKNOWN persisted; lookup finds nothing; restart → 0 resends, 0 duplicates', async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-h02-'))
    storage = await open()
    const engine = new ExecutionEngine()
    engine.setMode('REAL')

    const first = await engine.execute(signal, provider(), storage, 'Home v Away', 'Resultado')
    expect(first).toMatchObject({ success: false, status: 'UNKNOWN' })
    expect(t.posts).toBe(1)
    expect(t.lists).toBe(1 + BETIONAL_LOOKUP_ATTEMPTS)
    const [row] = (await storage.getBets()).filter((b) => b.strategyId === signal.strategyId)
    expect(row).toMatchObject({ status: 'UNKNOWN', mode: 'REAL' })

    const p = provider()
    expect(typeof (p as unknown as Partial<OrderReferenceLookup>).findOrdersByClientReference).toBe('undefined')
    const report = await new OrderReconciliationService().reconcile(storage, p as unknown as OrderReferenceLookup, 'REAL', 'acct')
    expect(report.outcomes).toEqual([{ betId: row.id, outcome: 'unsupported' }])

    await storage.close()
    storage = await open()
    const restarted = new ExecutionEngine()
    restarted.setMode('REAL')
    const again = await restarted.execute(signal, provider(), storage, 'Home v Away', 'Resultado')
    expect(again.success).toBe(false)
    expect(t.posts).toBe(1)
    const rows = (await storage.getBets()).filter((b) => b.strategyId === signal.strategyId)
    expect(rows).toHaveLength(1)
    expect(rows[0].status).toBe('UNKNOWN')
  })
})
