import { afterEach, describe, expect, it, vi } from 'vitest'

// RC-H05 (#24): real ExecutionEngine + real StorageManager + real Ex96Provider; only the 96EX
// browser session, Telegram and logging are mocked (evidence level 1, LIVE OFF). After a lost
// placeBets response every read-only lookup is empty → the row stays UNKNOWN (never REJECTED),
// restart-time reconciliation cannot resolve it (no client reference on 96EX) and keeps it UNKNOWN,
// and a restarted engine sends nothing again.

const LIST = '/customer/api/myBets?page=0&size=50&betsType=unmatched&betsType=matched'
const t = vi.hoisted(() => ({ posts: 0, lookups: 0, other: [] as string[] }))
vi.mock('../../src/ex96/Ex96Session', () => ({
  ex96Session: {
    isConnected: () => true,
    getStatus: () => ({ status: 'connected', opened: true }),
    requestJson: async (path: string) => {
      if (path === '/customer/api/placeBets') {
        t.posts++
        return { ok: false, status: 0, error: 'TypeError: Failed to fetch' }
      }
      if (path === LIST) {
        t.lookups++
        return { ok: true, status: 200, data: { content: [], last: true, totalElements: 0 } }
      }
      t.other.push(path)
      return { ok: false, status: 404 }
    }
  }
}))
vi.mock('@api/activeProvider', () => ({ getActiveBookmaker: () => 'ex96' }))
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
import { Ex96Provider } from '../../src/ex96/Ex96Provider'
import { EX96_LOOKUP_ATTEMPTS } from '../../src/ex96/ex96Uncertain'
import { openRealGate } from '../helpers/liveGate'

let storage: StorageManager | undefined
let dir: string | undefined
afterEach(async () => {
  if (storage) await storage.close()
  storage = undefined
  if (dir) rmSync(dir, { recursive: true, force: true })
  dir = undefined
  t.posts = 0
  t.lookups = 0
  t.other = []
})

const signal: Signal = {
  strategyId: 'h05-s', strategyName: 'H05', gameId: 'h05-e', eventId: '99', marketId: '1.234', marketName: 'Match Odds',
  selectionId: '58805', selectionName: 'Home', side: 'BACK', odds: 2, orderOdds: 2, stake: 10,
  timestamp: '2026-12-21T10:00:00.000Z', reason: 'RC-H05'
}

async function open(): Promise<StorageManager> {
  const s = new StorageManager()
  s.setBookmaker('ex96')
  expect((await s.initialize(dir!)).initialized).toBe(true)
  await openRealGate(s)
  return s
}

function provider(): Ex96Provider {
  const p = new Ex96Provider({ sleep: async () => {} })
  ;(p as unknown as { connected: boolean }).connected = true
  return p
}

describe('RC-H05 — 96EX uncertain placement across reconciliation and restart', () => {
  it('lost response → UNKNOWN persisted; empty lookups; reconciliation keeps UNKNOWN; restart → 0 resends', async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-h05-'))
    storage = await open()
    const engine = new ExecutionEngine()
    engine.setMode('REAL')

    const first = await engine.execute(signal, provider(), storage, 'Home v Away', 'Match Odds')
    expect(first).toMatchObject({ success: false, status: 'UNKNOWN' })
    expect(t.posts).toBe(1)
    expect(t.lookups).toBe(1 + EX96_LOOKUP_ATTEMPTS)
    const [row] = (await storage.getBets()).filter((b) => b.strategyId === signal.strategyId)
    expect(row).toMatchObject({ status: 'UNKNOWN', mode: 'REAL' })

    const report = await new OrderReconciliationService().reconcile(storage, provider(), 'REAL', 'ex96-acct')
    // No lookup by client reference exists for 96EX (FU-H05-A → RC-R02): the row is reported 'unsupported'.
    expect(report.outcomes).toEqual([{ betId: row.id, outcome: 'unsupported' }])
    expect((await storage.getBets()).find((b) => b.id === row.id)?.status).toBe('UNKNOWN')

    await storage.close()
    storage = await open()
    const restarted = new ExecutionEngine()
    restarted.setMode('REAL')
    const again = await restarted.execute(signal, provider(), storage, 'Home v Away', 'Match Odds')
    expect(again.success).toBe(false)
    expect(t.posts).toBe(1)
    const rows = (await storage.getBets()).filter((b) => b.strategyId === signal.strategyId)
    expect(rows).toHaveLength(1)
    expect(rows[0].status).toBe('UNKNOWN')
  })
})
