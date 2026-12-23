// RC-G05 (UNAE 7), evidence level 1: replaced transports, no network, no account, LIVE OFF.
// What an adapter learned from one account is never used for the next one.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  account: 'A',
  status: () => ({ status: 'connected', opened: true }),
  log: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() },
  bf: { getBalance: vi.fn() }, bt: { fetchJson: vi.fn() }, ex: { requestJson: vi.fn() },
  bdx: { balances: vi.fn(), getOrder: vi.fn(async () => null) }, magic: { getBalance: vi.fn(), validateKey: vi.fn(async () => ({ valid: true })) },
  fc: { me: vi.fn(), betsByReference: vi.fn(async () => null) }
}))
vi.mock('@logging/index', () => ({ logger: m.log, formatEventLogPrefix: () => '' }))
vi.mock('electron', () => ({ session: {} }))
vi.mock('@browser/index', () => ({ betfairBrowser: { get account() { return m.account }, checkSession: async () => 'connected', isConnected: () => true, getWebContents: () => null, getStatus: m.status } }))
vi.mock('@browser/externalChrome', () => ({ externalChromeSession: { hasOpenPage: () => false } }))
vi.mock('../../src/betfair/BetfairApiExecutor', () => ({ betfairApiExecutor: m.bf }))
vi.mock('../../src/betional/BetionalSession', () => ({ betionalSession: { get account() { return m.account }, ensureSession: async () => true, isConnected: () => true, getStatus: m.status, ...m.bt } }))
vi.mock('../../src/ex96/Ex96Session', () => ({ EX96_HOST: 'test.invalid', ex96Session: { get account() { return m.account }, ensureSession: async () => true, isConnected: () => true, getStatus: m.status, ...m.ex } }))
vi.mock('../../src/betdex/BetdexApi', () => ({ betdexApi: { get walletId() { return m.account }, resetSession: () => {}, checkSession: async () => ({ ok: true }), ...m.bdx } }))
vi.mock('../../src/betdex/BetdexCredentialStore', () => ({ betdexCredentialStore: { hasStoredCredentials: () => true } }))
vi.mock('../../src/magicmarkets/MagicApi', async (actual) => ({ ...(await actual<object>()), magicApi: m.magic }))
vi.mock('../../src/magicmarkets/MagicApiKeyStore', () => ({ magicApiKeyStore: { hasStoredKey: () => true } }))
vi.mock('../../src/fourcasters/FourcastersApi', () => ({ fourcastersApis: { fourcasters: m.fc, golazo: m.fc } }))
vi.mock('../../src/fourcasters/FourcastersCredentialStore', () => ({ fourcastersCredentialStores: { fourcasters: { hasStoredCredentials: () => true }, golazo: { hasStoredCredentials: () => true } } }))
vi.mock('@futodds/index', () => ({ futoddsClient: { getCachedGames: () => [], getKnownGames: () => [] } }))
vi.mock('@auth/index', () => ({ authManager: { getStoredToken: async () => null } }))

import type { BettingProvider } from '@bolt-types/index'
import { AccountMemory, SignIns } from '../../src/execution/accountMemory'
import { BetfairProvider } from '../../src/betfair/BetfairProvider'
import { BetionalProvider } from '../../src/betional/BetionalProvider'
import { Ex96Provider } from '../../src/ex96/Ex96Provider'
import { BetdexProvider } from '../../src/betdex/BetdexProvider'
import { MagicMarketsProvider } from '../../src/magicmarkets/MagicMarketsProvider'
import { FourcastersProvider } from '../../src/fourcasters/FourcastersProvider'
import { schemaGuard } from '../../src/schema/SchemaGuard'

type Adapter = BettingProvider & { getCachedBalance(): number }
/** `answer(null)`: the house does not answer. */
const HOUSES: Record<string, { create(): Adapter; answer(read: () => Promise<number | null>): void }> = {
  betfair: { create: () => new BetfairProvider(), answer: (read) => m.bf.getBalance.mockImplementation(async () => { const value = await read(); if (value === null) throw new Error('503'); return value }) },
  betional: { create: () => new BetionalProvider(), answer: (read) => m.bt.fetchJson.mockImplementation(async () => { const amount = await read(); return amount === null ? { ok: false, status: 503 } : { ok: true, status: 200, data: { amount } } }) },
  ex96: { create: () => new Ex96Provider(), answer: (read) => m.ex.requestJson.mockImplementation(async (url: string) => {
    const value = await read()
    return value === null ? { ok: false, status: 503 } : { ok: true, status: 200, data: url.includes('currency') ? { currencyCode: `C${value}`, minBetSize: value } : { avBalance: value } }
  }) },
  betdex: { create: () => new BetdexProvider(), answer: (read) => m.bdx.balances.mockImplementation(async () => { const value = await read(); if (value === null) throw new Error('503'); return [{ currencyId: 'USDC', balanceAvailable: value }] }) },
  magicmarkets: { create: () => new MagicMarketsProvider(), answer: (read) => m.magic.getBalance.mockImplementation(async () => { const balance = await read(); return balance === null ? { ok: false } : { ok: true, balance } }) },
  fourcasters: { create: () => new FourcastersProvider('fourcasters'), answer: (read) => m.fc.me.mockImplementation(async () => { const value = await read(); return value === null ? { ok: false, error: '503' } : { ok: true, data: { id: m.account, displayBalance: value } } }) }
}
/** Another account, as the application changes it: out, then in. */
const change = async (adapter: Adapter, account: string): Promise<void> => { await adapter.disconnect(); m.account = account; await adapter.connect().catch(() => undefined) }

beforeEach(() => { m.account = 'A'; schemaGuard.reset(); vi.clearAllMocks() })
afterEach(() => { vi.useRealTimers() })

describe.each(Object.keys(HOUSES))('%s — the balance belongs to one account', (house) => {
  const { create, answer } = HOUSES[house]

  it('read again at once for another account, and unknown when the house does not answer', async () => {
    const adapter = create()
    answer(async () => 50)
    await adapter.connect()
    expect(await adapter.getBalance()).toBe(50)
    answer(async () => 7)
    expect(await adapter.getBalance()).toBe(50) // same account, still recent
    await change(adapter, 'B')
    expect(await adapter.getBalance()).toBe(7)
    answer(async () => null)
    await change(adapter, 'C')
    expect(await adapter.getBalance()).toBe(0)
    expect(adapter.getCachedBalance()).toBe(0)
  })

  it('an answer that arrives after the change stays with the account that asked', async () => {
    const adapter = create()
    answer(async () => 1)
    await adapter.connect()
    ;(adapter as unknown as { invalidateBalanceCache(): void }).invalidateBalanceCache()
    let late = (_value: number): void => {}
    answer(() => new Promise((resolve) => { late = resolve }))
    const waiting = adapter.getBalance()
    await vi.waitFor(() => expect(late.length).toBe(1))
    const answered = late
    answer(async () => 7)
    await change(adapter, 'B')
    answered(5000)
    await waiting
    expect(await adapter.getBalance()).toBe(7)
    expect(adapter.getCachedBalance()).toBe(7)
  })
})

describe('sign-in made on the page of the house, without the application', () => {
  it.each(['betfair', 'betional', 'ex96'])('%s: nothing of the previous account is left', async (house) => {
    const adapter = HOUSES[house].create()
    HOUSES[house].answer(async () => 50)
    await adapter.connect()
    m.account = 'B'
    expect(adapter.getCachedBalance()).toBe(0)
    HOUSES[house].answer(async () => 7)
    expect(await adapter.getBalance()).toBe(7)
  })

  it('96EX: currency and smallest stake are read again for the new account', async () => {
    const adapter = new Ex96Provider()
    HOUSES.ex96.answer(async () => 50)
    await adapter.connect()
    expect([adapter.getCurrencyCode(), adapter.getMinBetSize()]).toEqual(['C50', 50])
    m.account = 'B'
    HOUSES.ex96.answer(async () => 7)
    await adapter.getBalance()
    expect([adapter.getCurrencyCode(), adapter.getMinBetSize()]).toEqual(['C7', 7])
    ;(adapter as unknown as { invalidateBalanceCache(): void }).invalidateBalanceCache()
    m.ex.requestJson.mockClear()
    await adapter.getBalance()
    expect(m.ex.requestJson).toHaveBeenCalledTimes(1) // the limits once for each account
  })
})

describe('cancellation at the end of the time of an order', () => {
  it.each([['betdex', 'getOrder'], ['fourcasters', 'betsByReference']] as const)('%s: not asked with the credentials of another account', async (house, read) => {
    vi.useFakeTimers()
    const adapter = HOUSES[house].create() as Adapter & { scheduleExpiry(id: string, seconds: number): void }
    HOUSES[house].answer(async () => 1)
    await adapter.connect()
    const asked = (m.bdx as Record<string, unknown>)[read] ?? (m.fc as Record<string, unknown>)[read]
    const id = `${'a'.repeat(24)}/${'c'.repeat(32)}`
    adapter.scheduleExpiry(id, 1)
    await vi.advanceTimersByTimeAsync(1000)
    expect(asked).toHaveBeenCalledTimes(1)
    adapter.scheduleExpiry(id, 1)
    m.account = 'B'
    await adapter.connect()
    await vi.advanceTimersByTimeAsync(1000)
    expect(asked).toHaveBeenCalledTimes(1)
    expect(m.log.warning).toHaveBeenCalledWith(expect.stringContaining('a conta mudou'), expect.any(String))
  })
})

describe('the parts', () => {
  it('AccountMemory: same account same memory, another one starts empty, the old one does not come back', () => {
    const memory = new AccountMemory(() => ({ value: 0 }))
    const first = memory.of('A')
    first.value = 5
    expect(memory.of('A').value).toBe(5)
    expect(memory.of('B').value).toBe(0)
    expect(memory.of('A').value).toBe(0)
    memory.of('A').value = 3
    memory.forget()
    expect(memory.of('A').value).toBe(0)
  })

  it('SignIns: a sign-out or an expiry is a new account; a check, an error or a second notice is not', () => {
    const signIns = new SignIns()
    const steps: Array<[string, string, boolean]> = [
      ['disconnected', 'connecting', false], ['connecting', 'connected', false], ['connected', 'connected', false], ['connected', 'error', false],
      ['error', 'connected', false], ['connected', 'expired', true], ['expired', 'expired', false], ['expired', 'connected', false], ['connected', 'disconnected', true], ['disconnected', 'disconnected', false]
    ]
    for (const [previous, next, changes] of steps) {
      const before = signIns.account
      signIns.onStatus(previous, next)
      expect(signIns.account !== before, `${previous} -> ${next}`).toBe(changes)
    }
  })

  it('the three real sessions tell their account from their status', async () => {
    const { BrowserManager } = await vi.importActual<typeof import('../../src/browser/BrowserManager')>('../../src/browser/BrowserManager')
    const { BetionalSession } = await vi.importActual<typeof import('../../src/betional/BetionalSession')>('../../src/betional/BetionalSession')
    const { Ex96Session } = await vi.importActual<typeof import('../../src/ex96/Ex96Session')>('../../src/ex96/Ex96Session')
    for (const session of [new BrowserManager(), new BetionalSession(), new Ex96Session()] as unknown as Array<{ account: string; setStatus(next: string): void }>) {
      session.setStatus('connected')
      const first = session.account
      session.setStatus('connected')
      expect(session.account).toBe(first)
      session.setStatus('expired')
      session.setStatus('connected')
      expect(session.account).not.toBe(first)
    }
  })
})
