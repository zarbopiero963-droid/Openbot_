import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

// RC-B06: what the interface receives. Real stores, orchestrator, IPC wrapper; Electron, providers and Futodds replaced.
const m = vi.hoisted(() => ({ handlers: new Map<string, (...args: unknown[]) => unknown>(), lines: [] as string[], sender: {}, windows: [] as unknown[] }))
vi.mock('electron', () => ({
  app: { getPath: () => '/nonexistent-openbot-test', getVersion: () => '0.0.0' },
  BrowserWindow: { getAllWindows: () => m.windows }, BrowserView: class {}, shell: {}, session: { fromPartition: () => ({}) },
  ipcMain: { handle: (name: string, fn: (...args: unknown[]) => unknown) => m.handlers.set(name, fn), on: vi.fn() },
  safeStorage: { isEncryptionAvailable: () => true, getSelectedStorageBackend: () => 'basic_text', encryptString: () => { throw new Error('must not be used') }, decryptString: () => '' }
}))
vi.mock('@logging/index', async (original) => {
  const add = (line: string) => { m.lines.push(line) }
  return { ...(await original<object>()), logger: { info: add, warning: add, error: add, debug: add, getHistory: () => [] } }
})
vi.mock('../../src/main/security', () => ({ isTrustedIpcSender: () => true }))
vi.mock('../../src/main/window', () => ({ getMainWindow: () => null }))

import { appOrchestrator } from '../../src/api'
import { authManager } from '../../src/auth'
import { futoddsClient } from '../../src/futodds'
import { betdexCredentialStore, betdexProvider } from '../../src/betdex'
import { fourcastersApis, fourcastersCredentialStores } from '../../src/fourcasters'
import { magicApiKeyStore, magicMarketsProvider } from '../../src/magicmarkets'
import { secureTokenStore } from '../../src/auth/SecureTokenStore'
import { telegramCredentialStore } from '../../src/telegram'
import { betfairBrowser } from '../../src/browser'
import { betionalSession } from '../../src/betional/BetionalSession'
import { ex96Session } from '../../src/ex96/Ex96Session'
import { setActiveBookmaker } from '../../src/api/activeProvider'
import { storageManager } from '../../src/storage'
import { registerIpcHandlers } from '../../src/main/ipc'
import type { CredentialInventory } from '../../src/types'

const S = 'orchestrator-synthetic-1'
const OLD = 'orchestrator-synthetic-0'
const DIR = '/nonexistent-openbot-test'
const call = async (name: string, ...args: unknown[]) => await m.handlers.get(name)!({ sender: m.sender }, ...args)

// The storage without a keyring exists on Linux only: the same case on every machine that runs the tests.
const realPlatform = process.platform
const setPlatform = (value: string) => Object.defineProperty(process, 'platform', { value, configurable: true })
afterAll(() => { setPlatform(realPlatform) })

registerIpcHandlers()
for (const store of [magicApiKeyStore, betdexCredentialStore, fourcastersCredentialStores.fourcasters, telegramCredentialStore]) store.initialize(DIR)
authManager.initialize(DIR)

beforeEach(() => {
  vi.restoreAllMocks()
  setPlatform('linux')
  m.lines.length = 0
  for (const store of [magicApiKeyStore, betdexCredentialStore, fourcastersCredentialStores.fourcasters, telegramCredentialStore]) store.clear()
})

describe('RC-B06 — credentials seen by the interface', () => {
  it('no protected storage: the credential works, the user is told it was not written', async () => {
    vi.spyOn(magicMarketsProvider, 'connect').mockResolvedValue(undefined as never)
    vi.spyOn(betdexProvider, 'connect').mockResolvedValue(undefined as never)
    const notice = expect.stringContaining('Vale até fechar o OpenBot')
    expect(await call('magic:store-key', S)).toEqual({ valid: true, notice })
    expect(await call('betdex:store-credentials', 'APPID12345-User-1', S)).toEqual({ valid: true, notice })
    expect(await call('telegram:store-token', S)).toEqual({ valid: true, notice })
    expect(await call('magic:status')).toMatchObject({ stored: true, credential: { state: 'memory' } })
    const inventory = (await call('app:get-credentials')) as CredentialInventory
    expect(inventory).toMatchObject({ backend: 'basic_text', protected: false, futodds: { state: 'none' } })
    expect(inventory.items.map((item) => item.state)).toEqual(['memory', 'memory', 'memory'])
    expect(JSON.stringify([inventory, m.lines])).not.toContain(S)
  })

  it('refused by the service: the previous credential comes back and the error does not repeat the new one', async () => {
    magicApiKeyStore.store(OLD)
    betdexCredentialStore.store({ walletId: 'APPID12345-User-1', apiKey: OLD })
    fourcastersCredentialStores.fourcasters.store({ apiKey: OLD })
    vi.spyOn(magicMarketsProvider, 'connect').mockRejectedValue(new Error(`refused ${S}`))
    vi.spyOn(betdexProvider, 'connect').mockRejectedValue(new Error(`refused ${S}`))
    vi.spyOn(fourcastersApis.fourcasters, 'checkLogin').mockResolvedValue({ ok: false, error: `refused ${S}` } as never)
    for (const args of [['magic:store-key', S], ['betdex:store-credentials', 'APPID12345-User-2', S], ['fourcasters:store-credentials', 'fourcasters', S]] as const) {
      expect(await call(...args)).toEqual({ valid: false, error: 'refused ***MASKED***' })
    }
    expect(magicApiKeyStore.retrieve()).toBe(OLD)
    expect(betdexCredentialStore.retrieve()).toEqual({ walletId: 'APPID12345-User-1', apiKey: OLD })
    expect(fourcastersCredentialStores.fourcasters.retrieve()).toEqual({ apiKey: OLD })
  })

  it('refused while the house was connected: connected again with the previous credential', async () => {
    magicApiKeyStore.store(OLD)
    vi.spyOn(magicMarketsProvider, 'isConnected').mockReturnValue(true)
    const used: Array<string | null> = []
    const connect = vi.spyOn(magicMarketsProvider, 'connect').mockImplementation(async () => {
      used.push(magicApiKeyStore.retrieve())
      if (used.length === 1) throw new Error('refused')
    })
    expect(await call('magic:store-key', S)).toEqual({ valid: false, error: 'refused' })
    expect(used).toEqual([S, OLD])
    connect.mockReset().mockRejectedValue(new Error('offline'))
    expect(await call('magic:store-key', S)).toEqual({ valid: false, error: 'offline' })
    expect(m.lines.join()).toContain('a reconexão falhou: offline')
    vi.spyOn(magicMarketsProvider, 'isConnected').mockReturnValue(false)
    connect.mockClear()
    await call('magic:store-key', S)
    expect(connect).toHaveBeenCalledTimes(1)
    // Another house chosen during the check: the previous one is not connected again.
    vi.spyOn(magicMarketsProvider, 'isConnected').mockReturnValue(true)
    connect.mockReset().mockImplementation(async () => {
      setActiveBookmaker('betdex')
      throw new Error('refused')
    })
    try {
      await call('magic:store-key', S)
    } finally {
      setActiveBookmaker(null)
    }
    expect(connect).toHaveBeenCalledTimes(1)
  })

  it('two changes at the same time: the refusal of the first does not touch the second', async () => {
    magicApiKeyStore.store(OLD)
    const replies: Array<(accepted: boolean) => void> = []
    vi.spyOn(magicMarketsProvider, 'connect').mockImplementation(() => new Promise<void>((resolve, reject) => {
      replies.push((accepted) => (accepted ? resolve() : reject(new Error('refused'))))
    }))
    const wrong = call('magic:store-key', 'orchestrator-wrong')
    const good = call('magic:store-key', S)
    await vi.waitFor(() => expect(replies).toHaveLength(1))
    replies[0](false)
    expect(await wrong).toMatchObject({ valid: false })
    await vi.waitFor(() => expect(replies).toHaveLength(2))
    replies[1](true)
    expect(await good).toMatchObject({ valid: true })
    expect(magicApiKeyStore.retrieve()).toBe(S)
  })

  it('FU-R01-B: only a different Magic key, accepted by the service, is a possible change of account', async () => {
    const changed = vi.spyOn(storageManager, 'recordAccountChange').mockResolvedValue(undefined)
    const connect = vi.spyOn(magicMarketsProvider, 'connect').mockResolvedValue(undefined as never)
    magicApiKeyStore.store(OLD)
    await call('magic:store-key', OLD)
    connect.mockRejectedValueOnce(new Error('refused'))
    await call('magic:store-key', S)
    expect(changed).not.toHaveBeenCalled()
    await call('magic:store-key', S)
    expect(changed.mock.calls).toEqual([['magicmarkets']])
  })

  it('the history shows no credential, even in a message written before this version', async () => {
    magicApiKeyStore.store(S)
    vi.spyOn(storageManager, 'getBets').mockResolvedValue([{ id: 'b', statusMessage: `received ${S}` }] as never)
    const text = JSON.stringify(await call('bets:list'))
    expect(text).toContain('received ***MASKED***')
    expect(text).not.toContain(S)
  })

  it('the state of the houses, sent directly to the window, carries no credential', async () => {
    magicApiKeyStore.store(S)
    const send = vi.fn()
    m.windows = [{ isDestroyed: () => false, webContents: { send } }]
    const listeners: Array<(status: never) => void> = []
    for (const source of [betfairBrowser, betionalSession, ex96Session]) {
      vi.spyOn(source, 'subscribe').mockImplementation((listener) => { listeners.push(listener as never); return () => {} })
    }
    vi.spyOn(betfairBrowser, 'setMainWindow').mockReturnValue(undefined)
    vi.spyOn(betfairBrowser, 'enableNetworkDebug').mockReturnValue(undefined)
    await appOrchestrator.setupBetfairBrowser({} as never)
    for (const listener of listeners) listener({ status: 'error', error: `received ${S}` } as never)
    ;(appOrchestrator as unknown as { broadcastKillSwitch(state: object): void }).broadcastKillSwitch({ active: true, record: { detail: `received ${S}` } })
    m.windows = []
    expect(send.mock.calls.map(([channel]) => channel)).toEqual(['betfair:status', 'betional:status', 'ex96:status', 'app:kill-switch-changed'])
    expect(JSON.stringify(send.mock.calls)).not.toContain(S)
    expect(JSON.stringify(send.mock.calls).match(/received \*{3}MASKED/g)).toHaveLength(4)
  })

  it('Futodds token: notice, refusal, thrown error without the token', async () => {
    vi.spyOn(futoddsClient, 'fetchLiveGames').mockResolvedValue({ success: true, games: [] } as never)
    vi.spyOn(appOrchestrator, 'startUpcomingCatalog').mockReturnValue(undefined as never)
    expect(await call('auth:store-token', ` ${S} `)).toMatchObject({ success: true, notice: expect.any(String) })
    expect(await authManager.getStoredToken()).toBe(S)
    expect(authManager.getSession().tokenStored).toBe(true)
    vi.spyOn(authManager, 'refreshAuthorization').mockRejectedValue(new Error(`broken ${S}`))
    await expect(call('auth:refresh')).rejects.toThrow('broken ***MASKED***')
    const before = authManager.getSession()
    vi.spyOn(secureTokenStore, 'store').mockReturnValue({ ok: false, persisted: false, error: 'supplied' })
    vi.spyOn(secureTokenStore, 'hasStoredToken').mockReturnValue(false)
    vi.spyOn(secureTokenStore, 'status').mockReturnValue({ label: 'x', state: 'blocked', backend: 'basic_text', help: 'procedure' })
    const heard = vi.fn()
    const stop = authManager.subscribe(heard)
    heard.mockClear()
    expect(await call('auth:store-token', S)).toEqual({ success: false, gamesCount: 0, error: 'supplied' })
    expect(heard).not.toHaveBeenCalled()
    expect(authManager.getSession()).toEqual(before)
    expect(await authManager.restoreSession('https://futodds.invalid/')).toEqual({ valid: false, error: 'procedure' })
    stop()
    vi.spyOn(authManager, 'storeTokenSecurely').mockResolvedValue({ ok: false, persisted: false, error: 'x' })
    expect(await call('auth:store-token', S)).toEqual({ success: false, gamesCount: 0, error: 'x' })
  })
})
