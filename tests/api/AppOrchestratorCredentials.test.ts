import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

// RC-B06: what the interface receives. Real stores, orchestrator, IPC wrapper; Electron, providers and Futodds replaced.
const m = vi.hoisted(() => ({ handlers: new Map<string, (...args: unknown[]) => unknown>(), lines: [] as string[], sender: {} }))
vi.mock('electron', () => ({
  app: { getPath: () => '/nonexistent-openbot-test', getVersion: () => '0.0.0' },
  BrowserWindow: { getAllWindows: () => [] }, BrowserView: class {}, shell: {}, session: { fromPartition: () => ({}) },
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
