import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

// RC-C04: the orchestrator with the real storage; Electron, the bot and the sessions are mocked (level 1, LIVE OFF).
const m = vi.hoisted(() => ({ userData: '', running: false, quit: vi.fn() }))
vi.mock('electron', () => ({
  app: { getPath: () => m.userData, quit: m.quit },
  BrowserWindow: { getAllWindows: () => [] },
  shell: { openExternal: vi.fn() },
  session: { fromPartition: () => ({}) },
  safeStorage: { isEncryptionAvailable: () => false }
}))
vi.mock('@auth/index', () => ({
  authManager: { initialize: vi.fn(), getTokenStatus: () => ({ current: { label: 'x', state: 'none', backend: 'x' }, all: [] }), isAuthorized: () => true, getSession: () => ({}), subscribe: vi.fn() }
}))
vi.mock('../../src/api/BotEngine', () => ({ botEngine: { isRunning: () => m.running, stop: vi.fn() } }))
vi.mock('@logging/index', () => ({
  logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn(), setMinLevel: vi.fn(), getDirectory: () => '/logs' },
  formatEventLogPrefix: () => ''
}))

import { AppOrchestrator } from '../../src/api/AppOrchestrator'
import { storageManager } from '@storage/index'

type Internals = { killSwitchTimer: NodeJS.Timeout; backupTimer: NodeJS.Timeout; startUnmatchedRefresh(): void; backupIfDue(): Promise<void> }
let app: AppOrchestrator
const internals = () => app as unknown as Internals
const copies = (): string[] => app.getBackupStatus().backups.map((item) => item.kind)

beforeEach(async () => {
  m.userData = mkdtempSync(join(tmpdir(), 'openbot-backup-app-'))
  m.running = false
  m.quit.mockClear()
  storageManager.setBookmaker('betfair')
  mkdirSync(join(m.userData, 'diagnostics'))
  writeFileSync(join(m.userData, 'diagnostics', 'network-ex96--1600000000000.json'), '{}')
  app = new AppOrchestrator()
  internals().startUnmatchedRefresh = () => {}
  await app.initialize()
  await vi.waitFor(() => expect(copies()).toEqual(['auto']))
})
afterEach(async () => {
  vi.useRealTimers()
  clearInterval(internals().killSwitchTimer)
  clearInterval(internals().backupTimer)
  await storageManager.withOrderExecutionLock(async () => {})
  await storageManager.close()
  rmSync(m.userData, { recursive: true, force: true })
})

it('a copy at the start when none of today exists; a failure is reported and never thrown', async () => {
  await internals().backupIfDue()
  expect(copies()).toEqual(['auto'])
  vi.spyOn(storageManager, 'backupIfDue').mockRejectedValueOnce(new Error('disk full'))
  await expect(internals().backupIfDue()).resolves.toBeUndefined()
})

it('restore: exact phrase, bot stopped, then the application closes', async () => {
  const { name } = await app.createBackup()
  expect(app.getBackupStatus()).toMatchObject({ logDirectory: '/logs', directory: join(m.userData, 'backups') })
  for (const phrase of ['', 'restaurar', 'RESTAURAR ']) await expect(app.restoreBackup(name, phrase)).rejects.toThrow('digite RESTAURAR')
  m.running = true
  await expect(app.restoreBackup(name, 'RESTAURAR')).rejects.toThrow('Pare o bot')
  m.running = false
  await expect(app.restoreBackup('missing.db', 'RESTAURAR')).rejects.toThrow('não encontrada')
  expect(readdirSync(m.userData).filter((file) => file.includes('restore-request'))).toEqual([])
  vi.useFakeTimers({ toFake: ['setTimeout'] })
  await app.restoreBackup(name, 'RESTAURAR')
  expect(app.getBackupStatus().pendingRestore).toBe(name)
  expect(m.quit).not.toHaveBeenCalled()
  ;(app as unknown as { bookmaker: string }).bookmaker = 'betfair'
  await expect(app.startBot()).rejects.toThrow('Restauração pedida')
  vi.advanceTimersByTime(1000)
  expect(m.quit).toHaveBeenCalledTimes(1)
})

it('RC-G03: a network recording older than 14 days is deleted when the application starts', () => {
  expect(existsSync(join(m.userData, 'diagnostics'))).toBe(true)
  expect(existsSync(join(m.userData, 'diagnostics', 'network-ex96--1600000000000.json'))).toBe(false)
})
