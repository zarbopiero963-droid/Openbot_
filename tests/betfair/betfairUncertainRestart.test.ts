import { afterEach, describe, expect, it, vi } from 'vitest'

// RC-H01 T-H01-09 / T-H01-11: real ExecutionEngine + real StorageManager + real BetfairProvider and
// BetfairApiExecutor; only the three transports, the browser session and logging are mocked.
// Lookup by customerRef is not available for Betfair (no documented/verified endpoint): the row
// stays UNKNOWN (fail-closed) and is never sent again, including after a crash and restart.

const t = vi.hoisted(() => ({ posts: 0 }))

vi.mock('electron', () => ({
  session: {
    fromPartition: () => ({
      fetch: async (url: string, init: { method?: string }) => {
        if ((init.method ?? 'GET') === 'POST' && !url.includes('/imply')) {
          t.posts++
          throw new Error('net::ERR_CONNECTION_RESET')
        }
        return { ok: true, status: 200, text: async () => '{}' }
      }
    })
  }
}))
vi.mock('@browser/BrowserManager', () => ({ BETFAIR_PARTITION: 'persist:betfair-test', browserManager: { getWebContents: () => null } }))
vi.mock('@browser/externalChrome', () => ({ externalChromeSession: { hasOpenPage: () => false, fetchJson: vi.fn() } }))
vi.mock('@browser/index', () => ({ betfairBrowser: { isConnected: () => true, getWebContents: () => null } }))
vi.mock('@api/activeProvider', () => ({ getActiveBookmaker: () => 'betfair' }))
vi.mock('@telegram/index', () => ({ telegramNotifier: { notifyBetPlaced: vi.fn() } }))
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
import { BetfairProvider } from '../../src/betfair/BetfairProvider'
import { openRealGate } from '../helpers/liveGate'

let storage: StorageManager | undefined
let dir: string | undefined
afterEach(async () => {
  if (storage) await storage.close()
  storage = undefined
  if (dir) rmSync(dir, { recursive: true, force: true })
  dir = undefined
  t.posts = 0
})

const signal: Signal = {
  strategyId: 'h01-s', strategyName: 'H01', gameId: 'h01-e', eventId: 'h01-e', marketId: '1.234', marketName: 'Match Odds',
  selectionId: '5678', selectionName: 'Home', side: 'BACK', odds: 2, orderOdds: 2, stake: 5,
  timestamp: '2026-12-21T10:00:00.000Z', reason: 'RC-H01'
}

async function open(): Promise<StorageManager> {
  const s = new StorageManager()
  s.setBookmaker('betfair')
  expect((await s.initialize(dir!)).initialized).toBe(true)
  await openRealGate(s)
  return s
}

describe('RC-H01 — Betfair uncertain placement across reconciliation and restart', () => {
  it('T-H01-09/11: lost response → UNKNOWN; lookup unavailable keeps UNKNOWN; restart → 0 resends, 0 duplicates', async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-h01-'))
    storage = await open()
    const provider = new BetfairProvider()
    const engine = new ExecutionEngine()
    engine.setMode('REAL')

    const first = await engine.execute(signal, provider, storage, 'Home v Away', 'Match Odds')
    expect(first).toMatchObject({ success: false, status: 'UNKNOWN' })
    expect(t.posts).toBe(1)
    const [row] = (await storage.getBets()).filter((b) => b.strategyId === signal.strategyId)
    expect(row).toMatchObject({ status: 'UNKNOWN', mode: 'REAL' })
    expect(row.clientReference).toMatch(/^[A-Za-z0-9_-]{1,32}$/)

    // Betfair exposes no verified lookup by customerRef: reconciliation must leave it UNKNOWN.
    expect(typeof (provider as unknown as Partial<OrderReferenceLookup>).findOrdersByClientReference).toBe('undefined')
    const report = await new OrderReconciliationService().reconcile(storage, provider as unknown as OrderReferenceLookup, 'REAL', 'acct')
    expect(report.outcomes).toEqual([{ betId: row.id, outcome: 'unsupported' }])

    // crash + restart
    await storage.close()
    storage = await open()
    const restarted = new ExecutionEngine()
    restarted.setMode('REAL')
    const again = await restarted.execute(signal, new BetfairProvider(), storage, 'Home v Away', 'Match Odds')
    expect(again.success).toBe(false)
    expect(t.posts).toBe(1)
    const rows = (await storage.getBets()).filter((b) => b.strategyId === signal.strategyId)
    expect(rows).toHaveLength(1)
    expect(rows[0].status).toBe('UNKNOWN')
  })
})
