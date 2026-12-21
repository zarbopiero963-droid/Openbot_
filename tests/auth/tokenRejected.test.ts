import { beforeEach, describe, expect, it, vi } from 'vitest'

// RC-B02: only an explicit refusal by the server (401/403) marks the token as rejected.
const f = vi.hoisted(() => ({ result: {} as object }))
vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))
vi.mock('@futodds/FutoddsApi', () => ({ futoddsApi: { fetchMatches: async () => f.result } }))
vi.mock('../../src/auth/SecureTokenStore', () => ({ secureTokenStore: { retrieve: () => 'token-not-real', hasStoredToken: () => true } }))
import { AuthManager } from '../../src/auth/AuthManager'

describe('AuthManager.refreshAuthorization', () => {
  let auth: AuthManager
  beforeEach(() => { auth = new AuthManager() })
  it.each([
    ['HTTP 401', { ok: false, statusCode: 401, error: 'HTTP 401' }, true],
    ['HTTP 403', { ok: false, statusCode: 403, error: 'HTTP 403' }, true],
    ['HTTP 503', { ok: false, statusCode: 503, error: 'HTTP 503' }, false],
    ['network failure', { ok: false, error: 'fetch failed' }, false]
  ])('%s → session', async (_name, result, rejected) => {
    f.result = result
    await auth.refreshAuthorization('https://example.invalid')
    expect(auth.getSession()).toMatchObject({ authorized: false, tokenRejected: rejected })
  })
})
