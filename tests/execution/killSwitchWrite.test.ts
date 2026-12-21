import { afterEach, describe, expect, it, vi } from 'vitest'

// RC-B02, review #96 observation 5: the target of the rename is briefly held by another process (Windows).
const busy = vi.hoisted(() => ({ failures: 0, code: 'EPERM' }))
vi.mock('fs', async (original) => {
  const fs = await original<typeof import('fs')>()
  return {
    ...fs,
    renameSync: (from: string, to: string) => {
      if (busy.failures > 0) {
        busy.failures--
        throw Object.assign(new Error(busy.code), { code: busy.code })
      }
      fs.renameSync(from, to)
    }
  }
})
vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))

import { existsSync, mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

// tests/setup.ts has already loaded the module with the real fs: load it again with the simulated one.
vi.resetModules()
const { KillSwitch } = await import('../../src/execution/killSwitch')

const dir = mkdtempSync(join(tmpdir(), 'openbot-kill-write-'))
afterEach(() => { busy.failures = 0 })

describe('RC-B02 — writing the flag file', () => {
  it.each([
    ['EPERM', 4, true], ['EBUSY', 1, true], // transient: the other processes see it at once
    ['EPERM', 50, false], ['ENOSPC', 1, false] // not written: this process is stopped anyway
  ] as const)('%s ×%i → file written: %s; always ON here', (code, failures, written) => {
    const file = join(dir, `${code}-${failures}.json`)
    const kill = new KillSwitch()
    kill.configure(file)
    Object.assign(busy, { code, failures })
    kill.activate('MANUAL', 'x')
    expect(existsSync(file)).toBe(written)
    expect(kill.isActive()).toBe(true)
    if (code === 'ENOSPC') rmSync(dir, { recursive: true, force: true })
  })
})
