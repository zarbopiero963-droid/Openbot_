import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))

// RC-N03 (Issue #16, signature S3, diagnostic round 3): on Windows, opening the order lock with
// 'wx' while the previous owner's lock file is being deleted fails with EPERM. That is a transient
// state of the lock, not a failure of the operation: acquisition keeps waiting within its deadline.
const injected: { code: string; remaining: number } = { code: 'EPERM', remaining: 0 }
vi.mock('fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fs/promises')>()
  return {
    ...actual,
    open: vi.fn(async (...args: Parameters<typeof actual.open>) => {
      if (String(args[0]).endsWith('.order.lock') && args[1] === 'wx' && injected.remaining > 0) {
        injected.remaining--
        throw Object.assign(new Error(`${injected.code}: operation not permitted, open '${String(args[0])}'`), { code: injected.code })
      }
      return actual.open(...args)
    })
  }
})

import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { StorageManager } from '@storage/index'

const realPlatform = process.platform
function setPlatform(value: NodeJS.Platform) {
  Object.defineProperty(process, 'platform', { value, configurable: true })
}

let dir: string | undefined
let storage: StorageManager | undefined

afterEach(async () => {
  setPlatform(realPlatform)
  injected.remaining = 0
  if (storage) await storage.close()
  storage = undefined
  if (dir) rmSync(dir, { recursive: true, force: true })
  dir = undefined
})

async function freshStorage() {
  dir = mkdtempSync(join(tmpdir(), 'openbot-n03-s3-'))
  storage = new StorageManager()
  storage.setBookmaker('betfair')
  return storage
}

describe('RC-N03 — S3: transient Windows errors while acquiring the order lock', () => {
  for (const code of ['EPERM', 'EACCES', 'EBUSY']) {
    it(`win32: ${code} on open('wx') is a transient lock state — initialize and the order lock still succeed`, async () => {
      setPlatform('win32')
      const s = await freshStorage()
      injected.code = code
      injected.remaining = 3
      expect((await s.initialize(dir!)).initialized).toBe(true)
      injected.remaining = 3
      await expect(s.withOrderExecutionLock(async () => 'ok')).resolves.toBe('ok')
      expect(injected.remaining).toBe(0)
    })
  }

  it('non-Windows: EPERM on open(\'wx\') is a real error and is not masked', async () => {
    setPlatform('linux')
    const s = await freshStorage()
    injected.code = 'EPERM'
    injected.remaining = 1
    const status = await s.initialize(dir!)
    expect(status.initialized).toBe(false)
    expect(status.error).toMatch(/EPERM/)
  })
})
