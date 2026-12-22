import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// RC-B02: orchestrator wiring with the real KillSwitch, ExecutionEngine and StorageManager; Electron,
// the bot and the provider sessions are mocked (level 1, LIVE OFF).
const m = vi.hoisted(() => ({
  userData: '',
  sent: [] as unknown[][],
  auth: { listener: null as null | ((session: object) => void), authorized: true, suspended: false },
  bot: { running: true }
}))
vi.mock('electron', () => ({
  app: { getPath: () => m.userData },
  BrowserWindow: { getAllWindows: () => [{ isDestroyed: () => false, webContents: { send: (...args: unknown[]) => { m.sent.push(args) } } }] },
  shell: { openExternal: vi.fn() },
  session: { fromPartition: () => ({}) },
  safeStorage: { isEncryptionAvailable: () => false }
}))
vi.mock('@auth/index', () => ({
  authManager: {
    initialize: vi.fn(), getTokenStatus: () => ({ current: { label: 'x', state: 'none', backend: 'x' }, all: [] }), isAuthorized: () => m.auth.authorized, getSession: () => ({ authorized: m.auth.authorized, suspended: m.auth.suspended }),
    setBookmaker: vi.fn(), restoreSession: vi.fn(async () => { throw new Error('test: selection stops here') }),
    subscribe: (listener: (session: object) => void) => { m.auth.listener = listener }
  }
}))
vi.mock('../../src/api/BotEngine', () => ({
  botEngine: { isRunning: () => m.bot.running, stop: vi.fn(() => { m.bot.running = false }), start: vi.fn(async () => { m.bot.running = true }) }
}))
vi.mock('@logging/index', () => ({
  logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn(), setMinLevel: vi.fn() },
  formatEventLogPrefix: () => ''
}))

import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { AppOrchestrator } from '../../src/api/AppOrchestrator'
import { executionEngine } from '../../src/execution/ExecutionEngine'
import { killSwitch } from '../../src/execution/killSwitch'
import { storageManager } from '@storage/index'

let app: AppOrchestrator
type Internals = { bookmaker: string | null; killSwitchTimer: NodeJS.Timeout | null; unmatchedRefreshTimer: NodeJS.Timeout | null; startUnmatchedRefresh(): void; simulationReconciliation: { stop(): void }; realOrderReconciliation: { stop(): void } }
const internals = () => app as unknown as Internals

beforeEach(async () => {
  m.userData = mkdtempSync(join(tmpdir(), 'openbot-kill-app-'))
  m.sent = []
  m.bot.running = true
  storageManager.setBookmaker('betfair')
  app = new AppOrchestrator()
  internals().startUnmatchedRefresh = () => {}
  await app.initialize()
  internals().bookmaker = 'betfair'
})
afterEach(async () => {
  clearInterval(internals().killSwitchTimer!)
  executionEngine.setMode('SIMULATION')
  // Background reconciliations hold the order lock (a directory in userData): stop them and wait for it.
  internals().simulationReconciliation.stop()
  internals().realOrderReconciliation.stop()
  await storageManager.withOrderExecutionLock(async () => {})
  await storageManager.close()
  rmSync(m.userData, { recursive: true, force: true })
})
// The orchestrators of the previous cases stay subscribed (one per process in the app): distinct states only.
const states = () => [...new Set(m.sent.filter(([channel]) => channel === 'app:kill-switch-changed').map(([, state]) => (state as { active: boolean }).active))]

describe('RC-B02 — AppOrchestrator', () => {
  it('manual activation stops the bot, informs the UI and is persistent', async () => {
    expect(await app.activateKillSwitch()).toMatchObject({ active: true, record: { reason: 'MANUAL' } })
    expect(m.bot.running).toBe(false)
    expect(states()).toEqual([true])
    expect(app.getKillSwitch().active).toBe(true)
  })

  it('while ON: the bot does not start, REAL is refused as mode and as saved default', async () => {
    await app.activateKillSwitch()
    await expect(app.startBot()).rejects.toThrow('Kill switch ativo')
    app.setOperationMode('REAL', true)
    expect(app.getOperationMode()).toBe('SIMULATION')
    await expect(app.saveSettings({ defaultMode: 'REAL' })).rejects.toThrow('Kill switch ativo')
    expect((await storageManager.getSettings()).defaultMode).toBe('SIMULATION')
  })

  it('deactivation needs the confirmation and the exact activation; the bot stays stopped', async () => {
    const { record } = await app.activateKillSwitch()
    await expect(app.deactivateKillSwitch(record!.id, false)).rejects.toThrow('confirmação')
    await expect(app.deactivateKillSwitch('other', true)).rejects.toThrow('continua ativo')
    expect(app.getKillSwitch().active).toBe(true)
    expect(await app.deactivateKillSwitch(record!.id, true)).toEqual({ active: false })
    expect(m.bot.running).toBe(false)
    expect(states()).toEqual([true, false])
  })

  it('a token refused by the server with the bot running activates it; other losses only stop the bot', () => {
    m.auth.listener!({ authorized: false, tokenStored: true })
    expect(killSwitch.isActive()).toBe(false)
    expect(m.bot.running).toBe(false)
    m.auth.listener!({ authorized: false, tokenStored: true, tokenRejected: true })
    expect(killSwitch.isActive()).toBe(false)
    m.bot.running = true
    m.auth.listener!({ authorized: false, tokenStored: true, tokenRejected: true })
    expect(killSwitch.getState().record?.reason).toBe('AUTH_INVALID')
  })

  it('RC-A01: a suspended verification neither stops the bot nor activates it; the revocation does', () => {
    m.bot.running = true
    m.auth.listener!({ authorized: false, tokenStored: true, suspended: true })
    expect(m.bot.running).toBe(true)
    expect(m.sent.some(([channel]) => channel === 'auth:unauthorized')).toBe(false)
    expect(killSwitch.isActive()).toBe(false)
    m.auth.listener!({ authorized: false, tokenStored: true })
    expect(m.bot.running).toBe(false)
  })

  it('RC-A01: while suspended the user can leave REAL but not enter it, and the bot does not start', async () => {
    await storageManager.setLiveEnabled(true)
    app.setOperationMode('REAL', true)
    expect(app.getOperationMode()).toBe('REAL')
    Object.assign(m.auth, { authorized: false, suspended: true })
    try {
      await expect(app.startBot()).rejects.toThrow('suspensa')
      app.setOperationMode('SIMULATION')
      expect(app.getOperationMode()).toBe('SIMULATION')
      app.setOperationMode('REAL', true)
      expect(app.getOperationMode()).toBe('SIMULATION')
      m.auth.suspended = false
      await expect(app.startBot()).rejects.toThrow('Informe o token')
    } finally {
      Object.assign(m.auth, { authorized: true, suspended: false })
    }
  })

  it('selecting a bookmaker in REAL mode with an order left without confirmation → ON', async () => {
    await storageManager.saveSettings({ ...(await storageManager.getSettings()), defaultMode: 'REAL' })
    await storageManager.saveBet({
      id: 'lost', strategyId: 's', strategyName: 'S', eventId: 'e', eventName: 'A v B', marketId: 'm', marketName: 'M', selectionId: 'x',
      selectionName: 'X', side: 'BACK', odds: 2, stake: 1, status: 'PENDING', mode: 'REAL', placedAt: new Date().toISOString(), clientReference: 'ref'
    }, 'dup')
    internals().bookmaker = null
    await expect(app.selectBookmaker('betfair')).rejects.toThrow('selection stops here')
    expect(app.getKillSwitch().record?.reason).toBe('AMBIGUOUS_UNRESOLVED')
    expect(app.getUncertainRealOrderCount()).toBe(1)
  })
})
