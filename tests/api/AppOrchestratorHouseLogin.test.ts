import { afterEach, describe, expect, it, vi } from 'vitest'

// RC-B05 (#78, review #100 o-5): starting the bot asks the house for one login. The sessions are stubs (level 1).
vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/openbot-test-userdata' }, ipcMain: { handle: vi.fn(), on: vi.fn() }, shell: {},
  BrowserWindow: class {}, BrowserView: class {}, session: { fromPartition: () => ({}) }, safeStorage: { isEncryptionAvailable: () => false }
}))
vi.mock('@logging/index', () => ({
  logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() }, formatEventLogPrefix: () => '', maskSensitiveData: (value: unknown) => value
}))

import { AppOrchestrator } from '../../src/api/AppOrchestrator'
import { betfairBrowser } from '../../src/browser/BetfairBrowser'
import { betfairProvider } from '../../src/betfair/BetfairProvider'
import { betionalSession } from '../../src/betional/BetionalSession'
import { ex96Session } from '../../src/ex96/Ex96Session'
import { ex96Provider } from '../../src/ex96/Ex96Provider'

afterEach(() => vi.restoreAllMocks())

describe.each([
  ['Betfair', betfairBrowser, 'ensureBetfairLoginForBot'],
  ['Betional', betionalSession, 'ensureBetionalLoginForBot'],
  ['96EX', ex96Session, 'ensureEx96LoginForBot']
] as const)('%s: login when the bot starts', (_name, session, method) => {
  const start = async (status: string, success: boolean) => {
    const calls: string[] = []
    let current = status
    vi.spyOn(betfairProvider, 'connect').mockResolvedValue(undefined as never)
    vi.spyOn(ex96Provider, 'connect').mockResolvedValue(undefined as never)
    vi.spyOn(session, 'getStatus').mockImplementation(() => ({ status: current, visible: false }) as never)
    vi.spyOn(session, 'checkSession').mockImplementation(async () => { calls.push('check'); return current as never })
    vi.spyOn(session, 'setAutoReloginEnabled').mockImplementation((enabled: boolean) => { calls.push(`automatic ${enabled}`) })
    vi.spyOn(session, 'loginWithBrowser').mockImplementation(async () => {
      calls.push('login')
      if (success) current = 'connected'
      return { success, error: success ? undefined : 'recusou' }
    })
    const run = (AppOrchestrator.prototype as unknown as Record<string, () => Promise<void>>)[method].call({})
    return { calls, error: await run.then(() => null, (err: Error) => err.message) }
  }

  it('the automatic login is enabled only after the login of the start', async () => {
    expect(await start('expired', true)).toEqual({ calls: ['check', 'login', 'automatic true'], error: null })
  })
  it('already connected: enabled, no login', async () => {
    expect(await start('connected', true)).toEqual({ calls: ['automatic true'], error: null })
  })
  it('refused: one login, never enabled', async () => {
    expect(await start('expired', false)).toEqual({ calls: ['check', 'login', 'automatic false'], error: 'recusou' })
  })
})

describe('RC-D05: account of the commission', () => {
  it('the one of the house in use; null without a house or without an account', () => {
    const account = (bookmaker: string | null) => AppOrchestrator.prototype.getCommissionAccount.call({ bookmaker } as never)
    const house = betfairProvider as unknown as { commissionAccount?: string }
    expect(account('betfair')).toBeNull()
    house.commissionAccount = 'conta-1'
    try {
      expect([account('betfair'), account(null)]).toEqual(['conta-1', null])
    } finally {
      delete house.commissionAccount
    }
  })
})
