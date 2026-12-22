import { afterEach, describe, expect, it, vi } from 'vitest'

// RC-H03 (#22): real ExecutionEngine + real StorageManager + real MagicMarketsProvider; only the Magic
// HTTP client (magicApi), Telegram and logging are mocked (evidence level 1, LIVE OFF).
// The engine persists the client reference before the POST; Magic receives it as request_uuid. After a
// lost response the tracked lookup finds nothing → the row stays UNKNOWN, carries the same reference
// that was sent and nothing is sent again. Restart-time reconciliation (RC-R01, FU-H03-A) now repeats only
// the read-only tracked lookup: 404 → 'not-found', the row stays UNKNOWN (tests/magicmarkets/magicRestartReconcile.test.ts).

const t = vi.hoisted(() => ({ posts: [] as string[], lookups: [] as string[] }))

vi.mock('../../src/magicmarkets/MagicApi', async (importActual) => {
  const actual = await importActual<typeof import('../../src/magicmarkets/MagicApi')>()
  return {
    ...actual,
    magicApi: {
      createBetslip: async () => ({ ok: true, betslip: { betslip_id: 'bs1' } }),
      waitForQuote: async () => ({ betslip_id: 'bs1', price_list: [{ effective: { price: 2.1, min: '1', max: '100' } }] }),
      createOrder: async (input: { requestUuid: string }) => {
        t.posts.push(input.requestUuid)
        return { ok: false, status: 0, error: 'fetch failed' }
      },
      getTrackedOrder: async (uuid: string) => {
        t.lookups.push(uuid)
        return { kind: 'not-found' }
      },
      getOrder: async () => undefined,
      request: async () => {
        throw new Error('unexpected request')
      }
    }
  }
})
vi.mock('../../src/magicmarkets/MagicApiKeyStore', () => ({ magicApiKeyStore: {} }))
vi.mock('@api/activeProvider', () => ({ getActiveBookmaker: () => 'magicmarkets' }))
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
import { MAGIC_LOOKUP_ATTEMPTS, MagicMarketsProvider } from '../../src/magicmarkets/MagicMarketsProvider'
import { magicRequestUuid } from '../../src/magicmarkets/magicOrderReference'
import { openRealGate } from '../helpers/liveGate'

let storage: StorageManager | undefined
let dir: string | undefined
afterEach(async () => {
  if (storage) await storage.close()
  storage = undefined
  if (dir) rmSync(dir, { recursive: true, force: true })
  dir = undefined
  t.posts = []
  t.lookups = []
})

const signal: Signal = {
  strategyId: 'h03-s', strategyName: 'H03', gameId: 'h03-e', eventId: 'ev1', marketId: 'fb|ev1|for,ml,h', marketName: 'Resultado',
  selectionId: 'for,ml,h', selectionName: 'Home', side: 'BACK', odds: 2.1, orderOdds: 2.1, stake: 10,
  timestamp: '2026-12-21T10:00:00.000Z', reason: 'RC-H03'
}

async function open(): Promise<StorageManager> {
  const s = new StorageManager()
  s.setBookmaker('magicmarkets')
  expect((await s.initialize(dir!)).initialized).toBe(true)
  await openRealGate(s)
  return s
}

function provider(): MagicMarketsProvider {
  const p = new MagicMarketsProvider({ sleep: async () => {} })
  ;(p as unknown as { connected: boolean }).connected = true
  return p
}

describe('RC-H03 — Magic Markets uncertain placement across reconciliation and restart', () => {
  it('lost response → UNKNOWN persisted with the request_uuid sent; tracked lookup 404; restart → 0 resends', async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-h03-'))
    storage = await open()
    const engine = new ExecutionEngine()
    engine.setMode('REAL')

    const first = await engine.execute(signal, provider(), storage, 'Home v Away', 'Resultado')
    expect(first).toMatchObject({ success: false, status: 'UNKNOWN' })
    expect(t.posts).toHaveLength(1)
    expect(t.lookups).toEqual(Array(MAGIC_LOOKUP_ATTEMPTS).fill(t.posts[0]))
    const [row] = (await storage.getBets()).filter((b) => b.strategyId === signal.strategyId)
    expect(row).toMatchObject({ status: 'UNKNOWN', mode: 'REAL' })
    // The reference persisted before the POST is exactly the request_uuid Magic received.
    expect(magicRequestUuid(row.clientReference)).toBe(t.posts[0])

    const p = provider()
    const lookupsBefore = t.lookups.length
    const report = await new OrderReconciliationService().reconcile(storage, p as OrderReferenceLookup, 'REAL', p.accountKey)
    expect(report.outcomes).toEqual([{ betId: row.id, outcome: 'not-found' }])
    expect(t.lookups.slice(lookupsBefore)).toEqual([t.posts[0]])
    expect(t.posts).toHaveLength(1)

    await storage.close()
    storage = await open()
    const restarted = new ExecutionEngine()
    restarted.setMode('REAL')
    const again = await restarted.execute(signal, provider(), storage, 'Home v Away', 'Resultado')
    expect(again.success).toBe(false)
    expect(t.posts).toHaveLength(1)
    const rows = (await storage.getBets()).filter((b) => b.strategyId === signal.strategyId)
    expect(rows).toHaveLength(1)
    expect(rows[0].status).toBe('UNKNOWN')
  })
})
