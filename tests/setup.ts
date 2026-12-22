import { randomUUID } from 'crypto'
import { rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach } from 'vitest'
import { killSwitch } from '../src/execution/killSwitch'
import { realGate } from '../src/execution/realGate'

/**
 * RC-B02: the kill switch is process-wide on purpose. Every test starts with its own state file, so
 * that an activation legitimately caused by one scenario never blocks the next one. Inside a test it
 * works exactly as in production; StorageManager.initialize() points it at its own database directory.
 */
let flagPath = ''

beforeEach(() => {
  flagPath = join(tmpdir(), `openbot-kill-switch-${process.pid}-${randomUUID()}.json`)
  killSwitch.configure(flagPath)
  // RC-B03: closed by default in the app. Open here for the tests that call one provider or a mocked
  // storage directly; StorageManager.initialize() loads the persisted value (OFF), as in the app.
  realGate.setLive(true)
  realGate.setMode('REAL', true)
})

afterEach(() => {
  rmSync(flagPath, { force: true })
})
