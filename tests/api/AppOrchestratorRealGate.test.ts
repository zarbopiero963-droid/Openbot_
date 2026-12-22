import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// RC-B03: orchestrator and IPC with the real gate, ExecutionEngine and StorageManager; Electron,
// the bot and the provider sessions are mocked (level 1, LIVE OFF).
const m = vi.hoisted(() => ({
  userData: '',
  sent: [] as unknown[][],
  auth: { listener: null as null | ((session: object) => void), authorized: true },
  bot: { running: false, starts: 0 },
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
  login: null as null | (() => void),
  refused: false
}))
vi.mock('electron', () => ({
  ipcMain: { handle: (name: string, handler: (...args: unknown[]) => unknown) => { m.handlers.set(name, handler) }, on: vi.fn() },
  app: { getPath: () => m.userData },
  BrowserWindow: { getAllWindows: () => [{ isDestroyed: () => false, webContents: { send: (...args: unknown[]) => { m.sent.push(args) } } }] },
  shell: { openExternal: vi.fn() },
  session: { fromPartition: () => ({}) },
  safeStorage: { isEncryptionAvailable: () => false }
}))
vi.mock('../../src/main/window', () => ({ getMainWindow: () => trusted.window }))
vi.mock('@auth/index', () => ({
  authManager: {
    initialize: vi.fn(), getTokenStatus: () => ({ current: { label: 'x', state: 'none', backend: 'x' }, all: [] }), isAuthorized: () => m.auth.authorized,
    setBookmaker: vi.fn(), restoreSession: vi.fn(async () => ({ valid: false })), startPeriodicRefresh: vi.fn(),
    subscribe: (listener: (session: object) => void) => { m.auth.listener = listener }
  }
}))
vi.mock('../../src/api/BotEngine', () => ({
  botEngine: { isRunning: () => m.bot.running, stop: vi.fn(() => { m.bot.running = false }), start: vi.fn(async () => { m.bot.running = true; m.bot.starts++ }) }
}))
vi.mock('@api/index', () => ({ appOrchestrator: new Proxy({}, { get: (_t, key) => (...args: unknown[]) => (app as unknown as Record<PropertyKey, (...a: unknown[]) => unknown>)[key](...args) }) }))
vi.mock('@browser/index', () => ({
  betfairBrowser: new Proxy({}, { get: (_t, key) => key === 'getStatus' || key === 'checkSession' || key === 'loginWithBrowser' || key === 'login'
    ? () => { m.login?.(); return { status: 'connected', success: true } } : key === 'isAccessDenied' ? () => m.refused : vi.fn() })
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
import { realGate } from '../../src/execution/realGate'
import { registerIpcHandlers } from '../../src/main/ipc'
import { storageManager } from '@storage/index'
import { queryAll } from '../../src/storage/database'
import { trustedIpc } from '../helpers/trustedIpc'

const trusted = trustedIpc()

let app: AppOrchestrator
type Internals = { bookmaker: string | null; killSwitchTimer: NodeJS.Timeout | null; unmatchedRefreshTimer: NodeJS.Timeout | null; startUnmatchedRefresh(): void; simulationReconciliation: { stop(): void }; realOrderReconciliation: { stop(): void } }
const internals = () => app as unknown as Internals

beforeEach(async () => {
  m.userData = mkdtempSync(join(tmpdir(), 'openbot-gate-app-'))
  m.sent = []
  Object.assign(m.bot, { running: false, starts: 0 })
  m.login = null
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

const invoke = async (channel: string, ...args: unknown[]) => m.handlers.get(channel)!(trusted.event, ...args)
const save = async (settings: object) => storageManager.saveSettings({ ...(await storageManager.getSettings()), ...settings })
const PHRASE = 'ATIVAR LIVE'

describe('RC-B03 — LIVE and REAL need the user', () => {
  beforeEach(() => registerIpcHandlers())

  it('T-B03-05: set-mode REAL without the confirmation, or with a truthy value that is not true → refused', async () => {
    await invoke('app:set-live', true, PHRASE)
    for (const confirmation of [undefined, false, 1, 'true', {}]) {
      expect(await invoke('app:set-mode', 'REAL', confirmation)).toBe('SIMULATION')
    }
    expect(await invoke('app:set-mode', 'REAL', true)).toBe('REAL')
    expect(await invoke('app:get-real-gate')).toEqual({ live: true, mode: 'REAL', operative: true })
  })

  it('confirmed REAL with LIVE off → refused', async () => {
    expect(await invoke('app:set-mode', 'REAL', true)).toBe('SIMULATION')
  })

  it('LIVE: refused without the exact phrase or with the kill switch ON; enabling it does not change the mode', async () => {
    for (const phrase of [undefined, '', 'ativar live', `${PHRASE} `]) {
      await expect(invoke('app:set-live', true, phrase)).rejects.toThrow('digite exatamente')
    }
    await app.activateKillSwitch()
    await expect(invoke('app:set-live', true, PHRASE)).rejects.toThrow('Kill switch ativo')
    expect(realGate.getState().live).toBe(false)
    await app.deactivateKillSwitch(app.getKillSwitch().record!.id, true)
    expect(await invoke('app:set-live', true, PHRASE)).toEqual({ live: true, mode: 'SIMULATION', operative: false })
  })

  it('turning LIVE off stops a bot in REAL and leaves one in SIMULATION running', async () => {
    m.bot.running = true
    await invoke('app:set-live', false)
    expect(m.bot.running).toBe(true)
    await invoke('app:set-live', true, PHRASE)
    await invoke('app:set-mode', 'REAL', true)
    expect(await invoke('app:set-live', false)).toMatchObject({ live: false, operative: false })
    expect(m.bot.running).toBe(false)
  })

  it('REAL as the saved default needs a confirmation; other settings do not', async () => {
    await expect(invoke('app:save-settings', { defaultMode: 'REAL' })).rejects.toThrow('confirmação explícita')
    expect((await storageManager.getSettings()).defaultMode).toBe('SIMULATION')
    await invoke('app:save-settings', { dailyLimit: 7 })
    await invoke('app:save-settings', { defaultMode: 'REAL' }, true)
    expect(await storageManager.getSettings()).toMatchObject({ dailyLimit: 7, defaultMode: 'REAL' })
    expect(executionEngine.getMode()).toBe('SIMULATION')
  })
})

describe('RC-C01 — the history records every change of mode', () => {
  const modes = (): unknown[] => queryAll<Record<string, unknown>>("SELECT * FROM order_events WHERE event_type = 'MODE' ORDER BY id")
    .map((e) => [e.from_status, e.to_status, e.source, e.bookmaker])

  it('choice of the user, choice of a house, restart', async () => {
    await app.setLive(true, PHRASE)
    app.setOperationMode('REAL', true)
    app.setOperationMode('SIMULATION')
    await vi.waitFor(() => expect(modes()).toHaveLength(2))
    await save({ defaultMode: 'REAL' })
    internals().bookmaker = null
    await app.selectBookmaker('betfair')
    await vi.waitFor(() => expect(modes()).toHaveLength(3))
    clearInterval(internals().killSwitchTimer!)
    await storageManager.close()
    executionEngine.setMode('SIMULATION')
    app = new AppOrchestrator()
    internals().startUnmatchedRefresh = () => {}
    await app.initialize()
    await vi.waitFor(() => expect(modes()).toHaveLength(4))
    expect(modes()).toEqual([
      ['SIMULATION', 'REAL', 'OPERATOR', 'betfair'], ['REAL', 'SIMULATION', 'OPERATOR', 'betfair'],
      ['SIMULATION', 'REAL', 'APPLICATION', 'betfair'], ['SIMULATION', 'REAL', 'APPLICATION', expect.anything()]
    ])
  })
})

describe('T-B03-04 / T-B03-06 — saved REAL', () => {
  const select = async () => {
    internals().bookmaker = null
    return app.selectBookmaker('betfair')
  }

  it.each([['off', false], ['on', true]] as const)('house picker with defaultMode REAL, autoStartBot, LIVE %s: preserved, not operative, bot not started', async (_name, live) => {
    if (live) await app.setLive(true, PHRASE)
    await save({ defaultMode: 'REAL', autoStartBot: true })
    expect(await select()).toBe('REAL')
    expect(app.getRealGate()).toEqual({ live, mode: 'REAL', operative: false })
    expect(m.bot.starts).toBe(0)
    await expect(app.startBot()).rejects.toThrow('Bot não iniciado em REAL')
    expect(m.bot.starts).toBe(0)
    expect((await storageManager.getSettings()).defaultMode).toBe('REAL')
  })

  it('restart with REAL confirmed before: still not operative', async () => {
    await app.setLive(true, PHRASE)
    await save({ defaultMode: 'REAL', autoStartBot: true })
    app.setOperationMode('REAL', true)
    clearInterval(internals().killSwitchTimer!)
    await storageManager.close()
    app = new AppOrchestrator()
    internals().startUnmatchedRefresh = () => {}
    await app.initialize()
    expect(app.getRealGate()).toEqual({ live: true, mode: 'REAL', operative: false })
    expect(m.bot.starts).toBe(0)
  })

  it('counter-proof: with SIMULATION saved the automatic start works', async () => {
    await save({ defaultMode: 'SIMULATION', autoStartBot: true })
    expect(await select()).toBe('SIMULATION')
    await vi.waitFor(() => expect(m.bot.starts).toBe(1))
  })

  it('#78: refused by the house while preparing the session: no automatic start, which would log in again; the user can start it', async () => {
    const { betionalSession } = await import('../../src/betional/BetionalSession')
    const { ex96Session } = await import('../../src/ex96/Ex96Session')
    const { betionalProvider } = await import('../../src/betional/BetionalProvider')
    const { ex96Provider } = await import('../../src/ex96/Ex96Provider')
    for (const target of [betionalProvider, ex96Provider]) vi.spyOn(target, 'connect').mockResolvedValue(undefined as never)
    for (const session of [betionalSession, ex96Session]) {
      vi.spyOn(session, 'ensureSession').mockResolvedValue({ status: 'error', visible: false })
      vi.spyOn(session, 'isAccessDenied').mockImplementation(() => m.refused)
    }
    const starts = vi.spyOn(app, 'startBot').mockResolvedValue()
    try {
      for (const refused of [true, false]) {
        m.refused = refused
        for (const house of ['betional', 'ex96', 'betfair'] as const) {
          internals().bookmaker = null
          storageManager.setBookmaker(house)
          await app.selectBookmaker(house)
          await save({ defaultMode: 'SIMULATION', autoStartBot: true })
          internals().bookmaker = null
          m.bot.running = false
          starts.mockClear()
          await app.selectBookmaker(house)
          expect([house, refused, starts.mock.calls.length]).toEqual([house, refused, refused ? 0 : 1])
        }
      }
    } finally {
      m.refused = false
      vi.restoreAllMocks()
    }
  })

  it('mode changed while startBot is logging in: the bot does not start', async () => {
    await app.setLive(true, PHRASE)
    internals().bookmaker = 'betfair'
    m.login = () => { app.setOperationMode('REAL', true) }
    await expect(app.startBot()).rejects.toThrow('mudou durante o início')
    expect(m.bot.starts).toBe(0)
  })

  it('RC-A01: Futodds authorization lost while startBot is logging in: the bot does not start', async () => {
    internals().bookmaker = 'betfair'
    m.login = () => { m.auth.authorized = false }
    try {
      await expect(app.startBot()).rejects.toThrow('Autorização Futodds perdida')
      expect(m.bot.starts).toBe(0)
    } finally {
      m.auth.authorized = true
    }
  })

  it('LIVE turned off while startBot is logging in: the bot does not start', async () => {
    await app.setLive(true, PHRASE)
    app.setOperationMode('REAL', true)
    internals().bookmaker = 'betfair'
    let off: Promise<unknown> | undefined
    m.login = () => { off ??= app.setLive(false) }
    await expect(app.startBot()).rejects.toThrow('mudou durante o início')
    await off
    expect(m.bot.starts).toBe(0)
  })

  it('REAL confirmed while the automatic start is logging in: the bot does not start in REAL', async () => {
    await app.setLive(true, PHRASE)
    await save({ defaultMode: 'SIMULATION', autoStartBot: true })
    m.login = () => { app.setOperationMode('REAL', true) }
    await select().catch(() => undefined)
    await new Promise((done) => setTimeout(done, 50))
    expect(app.getOperationMode()).toBe('REAL')
    expect(m.bot.starts).toBe(0)
  })
})

describe('T-B05-05 — page of a game in the system browser', () => {
  it('only the site of the selected house, https, without affiliate parameters', async () => {
    const { shell } = await import('electron')
    internals().bookmaker = 'betdex'
    const open = async (betdexEventUrl: string) => {
      vi.mocked(shell.openExternal).mockClear()
      vi.spyOn(app, 'listMonitoredGames' as never).mockReturnValue({ live: [{ id: 'g', betdexEventId: '1', betdexEventUrl }], upcoming: [] } as never)
      await app.openMonitoredGame('g')
      return vi.mocked(shell.openExternal).mock.calls.map(([url]) => url)
    }
    expect(await open('https://www.betdex.com/events/1?ref=x')).toEqual(['https://www.betdex.com/events/1'])
    for (const url of ['https://4casters.io/1', 'http://www.betdex.com/1', 'https://betdex.com.evil.example/']) {
      await expect(open(url)).rejects.toThrow('Link da BetDEX inválido')
      expect(shell.openExternal).not.toHaveBeenCalled()
    }
  })
})

describe('RC-R02 — resolution of an uncertain order from the interface', () => {
  beforeEach(() => registerIpcHandlers())
  const request = { betId: 'b1', decision: 'NOT_PLACED', reason: 'conferido em Minhas apostas' }
  const uncertain = () => storageManager.saveBet({
    id: 'b1', strategyId: 's', strategyName: 'S', eventId: 'e', eventName: 'A v B', marketId: '1.2', marketName: 'MO', selectionId: '3', selectionName: 'A',
    side: 'BACK', odds: 2, stake: 10, status: 'UNKNOWN', mode: 'REAL', placedAt: '2026-12-01T10:00:00.000Z', clientReference: 'ref-1'
  })

  it('two steps, with LIVE off, the kill switch ON and REAL only restored: nothing of that opens a mutation', async () => {
    await uncertain()
    expect(await invoke('bets:to-review')).toMatchObject([{ kind: 'UNCERTAIN', blocked: expect.stringContaining('REAL'), evidence: 'NONE' }])
    expect(await invoke('bets:resolve-prepare', request)).toMatchObject({ ok: false, error: expect.stringContaining('SIMULATION') })
    executionEngine.setMode('REAL', { restore: true })
    await app.activateKillSwitch()
    const proposal = (await invoke('bets:resolve-prepare', request)) as { token: string }
    expect(proposal).toMatchObject({ ok: true, fromStatus: 'UNKNOWN', toStatus: 'VOIDED' })
    expect((await storageManager.getBets())[0].status).toBe('UNKNOWN')
    m.sent = []
    expect(await invoke('bets:resolve-confirm', proposal.token)).toEqual({ ok: true, status: 'VOIDED' })
    expect(m.sent.map(([channel]) => channel)).toContain('bets:updated')
    expect(await invoke('bets:to-review')).toMatchObject([{ kind: 'RESOLVED' }])
    expect(realGate.getState().operative).toBe(false)
    expect(app.getKillSwitch().active).toBe(true)
  })

  it('T-R02-05: the interface cannot delete the row, nor confirm without a proposal', async () => {
    await uncertain()
    expect(await invoke('bets:clear', ['b1'])).toBe(0)
    for (const token of [undefined, null, '', 'b1', { token: 1 }]) expect(await invoke('bets:resolve-confirm', token)).toMatchObject({ ok: false })
    expect((await storageManager.getBets())[0].status).toBe('UNKNOWN')
    // Every channel about orders: a new one must be classified here.
    expect([...m.handlers.keys()].filter((name) => name.startsWith('bets:')).sort()).toEqual(
      ['bets:clear', 'bets:events', 'bets:list', 'bets:resolve-confirm', 'bets:resolve-prepare', 'bets:to-review'])
  })
})
