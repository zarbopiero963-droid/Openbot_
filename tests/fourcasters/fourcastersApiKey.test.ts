import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Cifra de teste reversível: só para o cofre funcionar fora do Electron.
vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => 'gnome_libsecret',
    encryptString: (s: string) => Buffer.from(`enc:${Buffer.from(s, 'utf8').toString('base64')}`, 'utf8'),
    decryptString: (b: Buffer) => Buffer.from(b.toString('utf8').replace(/^enc:/, ''), 'base64').toString('utf8')
  }
}))
vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))

import { FourcastersApi } from '../../src/fourcasters/FourcastersApi'
import { FourcastersCredentialStore, extractFourcastersKeyId } from '../../src/fourcasters/FourcastersCredentialStore'
import type { FourcastersCredentials } from '../../src/fourcasters/types'

/** Chave sintética no formato documentado (4ck_<8>_<43><6>); não é uma credencial real. */
const SECRET_PART = `${'S'.repeat(43)}TEST01`
const SYNTHETIC_KEY = `4ck_TESTKEY1_${SECRET_PART}`

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })
}

function apiWith(creds: FourcastersCredentials | null, saveToken = vi.fn(), brand: 'fourcasters' | 'golazo' = 'fourcasters') {
  return new FourcastersApi({ brand, credentials: () => creds, saveToken })
}

describe('extractFourcastersKeyId', () => {
  it('returns only the public Key ID, never the secret', () => {
    expect(extractFourcastersKeyId(SYNTHETIC_KEY)).toBe('4ck_TESTKEY1')
    expect(extractFourcastersKeyId(`  ${SYNTHETIC_KEY}  `)).toBe('4ck_TESTKEY1')
    expect(extractFourcastersKeyId(SYNTHETIC_KEY)).not.toContain(SECRET_PART.slice(0, 4))
  })

  it('returns null for an empty key and a fixed mask for a key outside the documented format', () => {
    expect(extractFourcastersKeyId('   ')).toBeNull()
    expect(extractFourcastersKeyId('not-a-4casters-key-abcdefghijkl')).toBe('****')
  })
})

describe('FourcastersCredentialStore with API Key', () => {
  let dir: string

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'fc-apikey-'))
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it('stores the trimmed API Key encrypted, without username/password, and exposes only the Key ID', () => {
    const store = new FourcastersCredentialStore('fourcasters')
    store.initialize(dir)
    store.store({ apiKey: `  ${SYNTHETIC_KEY} ` })
    const raw = readFileSync(join(dir, 'fourcasters_credentials.enc'), 'utf8')
    expect(raw).not.toContain(SYNTHETIC_KEY)
    expect(store.retrieve()).toEqual({ apiKey: SYNTHETIC_KEY })
    expect(store.maskedKeyId()).toBe('4ck_TESTKEY1')
    expect(store.username()).toBeNull()
  })

  it('replacing legacy credentials with an API Key drops the stored password and token', () => {
    const store = new FourcastersCredentialStore('golazo')
    store.initialize(dir)
    store.store({ username: 'legacy-user', password: 'legacy-pass', token: 'legacy-token' })
    expect(store.retrieve()).toEqual({ username: 'legacy-user', password: 'legacy-pass', token: 'legacy-token' })
    store.store({ apiKey: SYNTHETIC_KEY })
    const decoded = Buffer.from(
      readFileSync(join(dir, 'golazo_credentials.enc'), 'utf8').replace(/^enc:/, ''),
      'base64'
    ).toString('utf8')
    expect(JSON.parse(decoded)).toEqual({ apiKey: SYNTHETIC_KEY })
  })

  it('keeps reading a legacy file written by previous versions', () => {
    const store = new FourcastersCredentialStore('fourcasters')
    store.initialize(dir)
    const legacy = JSON.stringify({ username: 'u', password: 'p', token: 't' })
    writeFileSync(join(dir, 'fourcasters_credentials.enc'), `enc:${Buffer.from(legacy).toString('base64')}`)
    expect(store.retrieve()).toEqual({ username: 'u', password: 'p', token: 't' })
    expect(store.maskedKeyId()).toBeNull()
  })

  it('saveToken never rewrites an API Key file', () => {
    const store = new FourcastersCredentialStore('fourcasters')
    store.initialize(dir)
    store.store({ apiKey: SYNTHETIC_KEY })
    store.saveToken('rotated-token')
    expect(store.retrieve()).toEqual({ apiKey: SYNTHETIC_KEY })
  })
})

describe('FourcastersApi with API Key', () => {
  const originalFetch = globalThis.fetch

  afterEach(() => {
    globalThis.fetch = originalFetch
    vi.restoreAllMocks()
  })

  it('sends the raw key in Authorization on GET /user/getMe, without /user/login', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ data: { user: { id: 'u1', username: 'bot', displayBalance: 150 } } })
    )
    globalThis.fetch = fetchMock as typeof fetch
    const res = await apiWith({ apiKey: ` ${SYNTHETIC_KEY} ` }).checkLogin()
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.data.displayBalance).toBe(150)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toBe('https://api.4casters.io/user/getMe')
    expect((init?.headers as Record<string, string>).Authorization).toBe(SYNTHETIC_KEY)
  })

  it('ignores X-Auth-Token rotation when authenticating with a key', async () => {
    const saveToken = vi.fn()
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ data: { user: { id: 'u1' } } }, 200, { 'X-Auth-Token': 'rotated-token' })
    )
    globalThis.fetch = fetchMock as typeof fetch
    const api = apiWith({ apiKey: SYNTHETIC_KEY }, saveToken)
    await api.me()
    await api.me()
    expect(saveToken).not.toHaveBeenCalled()
    for (const [, init] of fetchMock.mock.calls) {
      expect((init?.headers as Record<string, string>).Authorization).toBe(SYNTHETIC_KEY)
    }
  })

  it('maps documented key errors without retrying and without falling back to login', async () => {
    const cases: Array<[number, string, RegExp]> = [
      [401, 'InvalidCredentials', /inválida, malformada ou revogada/i],
      [401, 'ApiKeyExpired', /expirada/i],
      [403, 'ApiKeyIpNotAllowed', /IP atual não autorizado/i],
      [403, 'AccountFrozen', /congelada/i],
      [403, 'LoginSessionRequired', /exige sessão do site/i]
    ]
    for (const [status, code, expected] of cases) {
      const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ error: { message: code, code: status } }, status))
      globalThis.fetch = fetchMock as typeof fetch
      const res = await apiWith({ apiKey: SYNTHETIC_KEY }, vi.fn(), 'golazo').me()
      expect(res.ok).toBe(false)
      if (!res.ok) {
        expect(res.status).toBe(status)
        expect(res.error).toMatch(expected)
        expect(res.error).toContain('Golazo')
        expect(res.error).not.toContain(SECRET_PART)
      }
      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/user/login'))).toBe(false)
    }
  })

  it('never re-sends an order after a server error or a lost response (single POST, caller reconciles)', async () => {
    const order = {
      gameID: 'g1', type: 'moneyline' as const, side: 'home', odds: 120, bet: 10,
      orderType: 'fillAndKill' as const, userReference: 'ref-1'
    }
    const serverError = vi.fn().mockResolvedValue(jsonResponse({ error: 'boom' }, 503))
    globalThis.fetch = serverError as typeof fetch
    const r1 = await apiWith({ apiKey: SYNTHETIC_KEY }).placeOrder(order)
    expect(r1.ok).toBe(false)
    expect(serverError).toHaveBeenCalledTimes(1)

    const lost = vi.fn().mockRejectedValue(new Error('socket hang up'))
    globalThis.fetch = lost as typeof fetch
    const r2 = await apiWith({ apiKey: SYNTHETIC_KEY }).placeOrder(order)
    expect(r2.ok).toBe(false)
    expect(lost).toHaveBeenCalledTimes(1)
    const [url, init] = lost.mock.calls[0]
    expect(String(url)).toBe('https://api.4casters.io/session/v3/place')
    expect((init?.headers as Record<string, string>).Authorization).toBe(SYNTHETIC_KEY)
  })

  it('reports a missing credential as an API Key prompt without calling the network', async () => {
    const fetchMock = vi.fn()
    globalThis.fetch = fetchMock as typeof fetch
    const res = await apiWith(null).checkLogin()
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error).toMatch(/Informe a API Key da 4casters/)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('keeps the legacy username/password path: login first, then Bearer token', async () => {
    const saveToken = vi.fn()
    const fetchMock = vi.fn(async (url: string | URL) =>
      String(url).endsWith('/user/login')
        ? jsonResponse({ data: { user: { auth: 'legacy-token' } } })
        : jsonResponse({ data: { user: { id: 'u1' } } })
    )
    globalThis.fetch = fetchMock as typeof fetch
    const res = await apiWith({ username: 'u', password: 'p' }, saveToken).checkLogin()
    expect(res.ok).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(String(fetchMock.mock.calls[0][0])).toContain('/user/login')
    expect((fetchMock.mock.calls[1][1]?.headers as Record<string, string>).Authorization).toBe('Bearer legacy-token')
    expect(saveToken).toHaveBeenCalledWith('legacy-token')
  })
})
