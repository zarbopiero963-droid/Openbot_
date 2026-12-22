import { afterEach, describe, expect, it, vi } from 'vitest'

// RC-R01 (#88) T-R01-03: crash after the uncertain POST and restart. A separate process (real engine,
// storage and provider; Magic HTTP mocked) is killed right after handing the POST to the transport. This
// process then reopens the same SQLite file and runs the REAL read-only reconciliation: one tracked GET,
// the order adopted, 0 resends and 0 duplicates. Evidence level 1. LIVE OFF, no network, no account.

const t = vi.hoisted(() => ({
  posts: [] as string[],
  lookups: [] as string[],
  tracked: (async () => ({ kind: 'not-found' })) as (uuid: string) => Promise<unknown>
}))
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
        return t.tracked(uuid)
      },
      getOrder: async () => undefined,
      request: async () => { throw new Error('unexpected request') }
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

import { existsSync, mkdtempSync, readFileSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { spawn } from 'child_process'
import type { Signal } from '@bolt-types/index'
import { StorageManager } from '@storage/index'
import { ExecutionEngine } from '../../src/execution/ExecutionEngine'
import { MagicMarketsProvider } from '../../src/magicmarkets/MagicMarketsProvider'
import { magicRequestUuid } from '../../src/magicmarkets/magicOrderReference'
import { openRealGate } from '../helpers/liveGate'

// The child is a separate vitest process; its timeout must exceed the default 5 s test timeout (RC-N03).
const CHILD_PROCESS_TEST_TIMEOUT_MS = 60_000

const signal: Signal = {
  strategyId: 'r01-crash', strategyName: 'R01 crash', gameId: 'r01-g', eventId: 'local-ev-9', marketId: 'fb|mev9|for,ml,h', marketName: 'Resultado',
  selectionId: 'for,ml,h', selectionName: 'Home', side: 'BACK', odds: 2.1, orderOdds: 2.1, stake: 10,
  timestamp: '2026-12-21T10:00:00.000Z', reason: 'RC-R01 crash'
}

let storage: StorageManager | undefined
let dir: string | undefined
afterEach(async () => {
  if (storage) await storage.close()
  storage = undefined
  if (dir) rmSync(dir, { recursive: true, force: true })
  dir = undefined
})

function runChild(dataDir: string): Promise<{ code: number | null; signal: NodeJS.Signals | null; output: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [
      join(process.cwd(), 'node_modules/vitest/vitest.mjs'), 'run',
      join(process.cwd(), 'tests/helpers/crash-after-magic-post-child.test.ts'), '--reporter=dot'
    ], {
      cwd: process.cwd(),
      env: { ...process.env, OPENBOT_MAGIC_CRASH_DIR: dataDir, OPENBOT_MAGIC_CRASH_SIGNAL: JSON.stringify(signal) },
      stdio: ['ignore', 'pipe', 'pipe']
    })
    let output = ''
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => { output += chunk })
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => { output += chunk })
    child.on('error', reject)
    child.on('close', (code, sig) => resolve({ code, signal: sig, output }))
  })
}

function provider(): MagicMarketsProvider {
  const p = new MagicMarketsProvider({ sleep: async () => {} })
  ;(p as unknown as { connected: boolean }).connected = true
  return p
}

describe('RC-R01 — T-R01-03: process killed after the POST, restart, read-only recovery', () => {
  it('the persisted row is recovered by one tracked GET; the order is never sent again and never duplicated', async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-r01-crash-'))
    const s = new StorageManager()
    s.setBookmaker('magicmarkets')
    expect((await s.initialize(dir)).initialized).toBe(true)
    await openRealGate(s)
    await s.close()

    const child = await runChild(dir)
    expect(child.code === 0, child.output).toBe(false)
    const marker = join(dir, 'posted.txt')
    expect(existsSync(marker), child.output).toBe(true)
    const sentUuid = readFileSync(marker, 'utf8')

    // Restart: same database file, new process state.
    storage = new StorageManager()
    storage.setBookmaker('magicmarkets')
    expect((await storage.initialize(dir)).initialized).toBe(true)
    await openRealGate(storage)
    const [row] = await storage.getOrdersAwaitingReconciliation('REAL')
    expect(row).toMatchObject({ mode: 'REAL', strategyId: signal.strategyId })
    expect(['PENDING', 'UNKNOWN']).toContain(row.status)
    expect(magicRequestUuid(row.clientReference)).toBe(sentUuid)

    t.tracked = async () => ({
      kind: 'found',
      order: {
        order_id: 9101, order_type: 'normal', bet_type: 'for,ml,h', sport: 'fb', want_stake: ['USDT', 10], status: 'open',
        closed: false, close_reason: null, price: null, stake: null, event_info: { event_id: 'mev9' }, bets: []
      }
    })
    const engine = new ExecutionEngine()
    engine.setMode('REAL')
    const report = await engine.reconcileRealOrders(storage, provider())
    expect(report).toMatchObject({ scanned: 1, reconciled: 1, unresolved: 0 })
    expect(t.lookups).toEqual([sentUuid])
    const recovered = (await storage.getBets()).filter((b) => b.strategyId === signal.strategyId)
    expect(recovered).toHaveLength(1)
    expect(recovered[0]).toMatchObject({ status: 'UNMATCHED', externalBetId: '9101' })
    expect(storage.getAutoMutationGuard(recovered[0].id)).toMatchObject({ recovered: true })

    // The same signal after the restart: blocked as a duplicate, no POST from this process.
    const again = await engine.execute(signal, provider(), storage, 'Home v Away', 'Resultado')
    expect(again.success).toBe(false)
    expect(t.posts).toEqual([])
    expect((await storage.getBets()).filter((b) => b.strategyId === signal.strategyId)).toHaveLength(1)
  }, CHILD_PROCESS_TEST_TIMEOUT_MS)
})
