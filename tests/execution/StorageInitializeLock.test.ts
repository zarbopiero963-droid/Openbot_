import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))

import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { StorageManager } from '@storage/index'

// RC-N03 (Issue #16): storage.initialize() reads and migrates the database file only while it
// owns the cross-process order lock. An unlocked read in a second process makes the lock owner's
// atomic rename fail with EPERM on Windows (T-N03-05: 2497/3000 EPERM with a concurrent reader,
// 0/3000 without), which surfaced as "scanned 2, reconciled 1" in the cross-process e2e test.

let dir: string | undefined
let storage: StorageManager | undefined

afterEach(async () => {
  if (storage) await storage.close()
  storage = undefined
  if (dir) rmSync(dir, { recursive: true, force: true })
  dir = undefined
})

describe('RC-N03 — StorageManager.initialize under the cross-process order lock', () => {
  it('waits while another live process owns the order lock and reads the DB only after release', async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-n03-init-lock-'))
    const lockPath = join(dir, 'openbot.db.order.lock')
    // Owner = a live process (this one) with a foreign token: the lock is held, not stale.
    writeFileSync(lockPath, JSON.stringify({ pid: process.pid, token: 'other-owner', createdAt: Date.now() }))
    storage = new StorageManager()
    storage.setBookmaker('betfair')
    let settled = false
    const init = storage.initialize(dir).then((status) => { settled = true; return status })
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(settled).toBe(false)
    expect(existsSync(join(dir, 'openbot.db'))).toBe(false)
    rmSync(lockPath)
    const status = await init
    expect(status.initialized).toBe(true)
    expect(existsSync(join(dir, 'openbot.db'))).toBe(true)
  })

  it('releases the order lock after initialization', async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-n03-init-release-'))
    storage = new StorageManager()
    storage.setBookmaker('betfair')
    expect((await storage.initialize(dir)).initialized).toBe(true)
    expect(existsSync(join(dir, 'openbot.db.order.lock'))).toBe(false)
    // The lock is reusable by order operations right after start-up.
    await expect(storage.withOrderExecutionLock(async () => 'ok')).resolves.toBe('ok')
  })

  it('creates a missing user-data directory before taking the lock (fresh install)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-n03-init-fresh-'))
    const nested = join(dir, 'nested', 'userData')
    storage = new StorageManager()
    storage.setBookmaker('betfair')
    expect((await storage.initialize(nested)).initialized).toBe(true)
    expect(existsSync(join(nested, 'openbot.db'))).toBe(true)
    expect(existsSync(join(nested, 'openbot.db.order.lock'))).toBe(false)
  })
})
