import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// RC-A01 (I-08): real AuthManager and FutoddsApi; only `fetch` and the encrypted token file are replaced.
const h = vi.hoisted(() => ({ token: 'token-not-real' as string | null }))
vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))
vi.mock('../../src/auth/SecureTokenStore', () => ({
  secureTokenStore: {
    retrieve: () => h.token, hasStoredToken: () => h.token !== null, setBookmaker: vi.fn(),
    store: (token: string) => { h.token = token; return { ok: true, persisted: true } }, clear: () => { h.token = null }
  }
}))
import { AuthManager, isTransientStatus, MAX_SUSPENSION_MS } from '../../src/auth/AuthManager'
import { futoddsApi, MAX_RETRY_AFTER_MS, parseRetryAfterMs } from '../../src/futodds/FutoddsApi'
import type { SessionInfo } from '../../src/types'

const URL_ = 'https://futodds.invalid/live'
const reply = (status: number, headers: Record<string, string> = {}, body: unknown = {}) => async () =>
  new Response(JSON.stringify(body), { status, headers })
const valid = reply(200, {}, { success: true, data: [] })
const network = async () => { throw new TypeError('fetch failed') }
const fetchMock = vi.fn()
let auth: AuthManager
let events: SessionInfo[]
/** The answer includes the two internal retries of FutoddsApi (1 s and 2 s). */
const refresh = async () => {
  const result = auth.refreshAuthorization(URL_)
  await vi.advanceTimersByTimeAsync(3_000)
  return result
}
beforeEach(async () => {
  vi.useFakeTimers({ now: new Date('2026-12-22T10:00:00.000Z') })
  vi.stubGlobal('fetch', fetchMock.mockReset().mockImplementation(valid))
  Object.assign(futoddsApi, { pause: null })
  h.token = 'token-not-real'
  auth = new AuthManager()
  await auth.restoreSession(URL_)
  events = []
  auth.subscribe((session) => events.push(session))
  fetchMock.mockClear()
})
afterEach(() => {
  auth.stopPeriodicRefresh()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
const suspended = { authorized: false, suspended: true, tokenStored: true }

describe('T-A01-01 — temporary failure: session kept, no new order', () => {
  it.each([
    ['network failure', network], ['HTTP 408', reply(408)], ['HTTP 425', reply(425)], ['HTTP 429', reply(429)],
    ['HTTP 500', reply(500)], ['HTTP 503', reply(503)],
    ['reply that is not JSON', async () => new Response('<html>', { status: 200 })],
    ['reply without success', reply(200, {}, {})],
    ['reply without the list', reply(200, {}, { success: true })]
  ])('%s → suspended, then resumed by itself', async (_name, answer) => {
    fetchMock.mockImplementation(answer)
    expect(await refresh()).toMatchObject({ valid: false, transient: true })
    expect(auth.isAuthorized()).toBe(false)
    expect(auth.getSession()).toMatchObject(suspended)
    expect(auth.getSession().tokenRejected).toBeUndefined()
    fetchMock.mockImplementation(valid)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(auth.isAuthorized()).toBe(true)
    expect(auth.getSession().suspended).toBeUndefined()
    expect(events.map((event) => event.authorized)).toEqual([false, true])
  })

  it('a reply that never ends is a timeout, also while reading the body', async () => {
    fetchMock.mockImplementation(async (_url: string, init: RequestInit) => ({
      ok: true, status: 200,
      json: () => new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(Object.assign(new Error('x'), { name: 'AbortError' }))))
    }))
    const result = auth.refreshAuthorization(URL_)
    await vi.advanceTimersByTimeAsync(93_000)
    expect(await result).toMatchObject({ transient: true, error: 'Timeout na consulta Futodds' })
    expect(auth.getSession()).toMatchObject(suspended)
  })

  it('a session never confirmed is not suspended: it stays not authorized', async () => {
    auth.setBookmaker('betfair')
    fetchMock.mockImplementation(network)
    const restored = auth.restoreSession(URL_)
    await vi.advanceTimersByTimeAsync(3_000)
    expect(await restored).toMatchObject({ valid: false })
    await refresh()
    expect(auth.getSession()).toMatchObject({ authorized: false })
    expect(auth.getSession().suspended).toBeUndefined()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('T-A01-02 — waits', () => {
  it('429 with Retry-After: no request of any kind before the time asked', async () => {
    fetchMock.mockImplementation(reply(429, { 'Retry-After': '120' }))
    expect(await refresh()).toMatchObject({ transient: true, retryAfterMs: 120_000 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    fetchMock.mockImplementation(valid)
    expect(await futoddsApi.fetchMatches(URL_, 'token-not-real', { page: 2 })).toMatchObject({ ok: false, statusCode: 429 })
    await refresh() // manual request of the user
    await vi.advanceTimersByTimeAsync(113_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(auth.isAuthorized()).toBe(false)
    await vi.advanceTimersByTimeAsync(2_000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(auth.isAuthorized()).toBe(true)
  })

  it('a request already in its internal retries also respects the pause', async () => {
    fetchMock.mockImplementationOnce(reply(500)).mockImplementationOnce(reply(429, { 'Retry-After': '120' })).mockImplementation(valid)
    const first = futoddsApi.fetchMatches(URL_, 'token-not-real')
    await vi.advanceTimersByTimeAsync(0)
    await futoddsApi.fetchMatches(URL_, 'token-not-real')
    await vi.advanceTimersByTimeAsync(3_000)
    expect(await first).toMatchObject({ ok: false, statusCode: 429 })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('system clock moved back 2 hours: the pause does not get longer and a refusal is seen', async () => {
    fetchMock.mockImplementation(reply(429, { 'Retry-After': '30' }))
    await auth.refreshAuthorization(URL_)
    vi.setSystemTime(Date.now() - 2 * 60 * 60_000)
    fetchMock.mockImplementation(reply(401))
    await vi.advanceTimersByTimeAsync(31_000)
    expect(auth.getSession()).toMatchObject({ authorized: false, tokenRejected: true })
  })

  it('another token is not held back', async () => {
    fetchMock.mockImplementation(reply(429, { 'Retry-After': '120' }))
    await refresh()
    fetchMock.mockImplementation(valid)
    expect(await auth.validateToken('other-token', URL_)).toMatchObject({ valid: true })
  })

  it('503 with Retry-After is not retried at once; without it, the wait grows from 5 to 60 s', async () => {
    fetchMock.mockImplementation(reply(503, { 'Retry-After': 'Tue, 22 Dec 2026 10:01:00 GMT' }))
    expect(await refresh()).toMatchObject({ retryAfterMs: 60_000 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(57_000)
    fetchMock.mockClear()
    const at: number[] = []
    fetchMock.mockImplementation(async () => { at.push(Date.now()); return new Response('{}', { status: 429 }) })
    await vi.advanceTimersByTimeAsync(300_000)
    const waits = at.slice(1).map((time, i) => (time - at[i]) / 1000)
    expect(waits.slice(0, 5)).toEqual([10, 20, 40, 60, 60])
  })

  it('the periodic check does not add requests during the suspension', async () => {
    auth.startPeriodicRefresh(URL_, 1_000)
    fetchMock.mockImplementation(reply(429))
    await vi.advanceTimersByTimeAsync(5_900)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('manual checks during the wait do not postpone the retry', async () => {
    fetchMock.mockImplementation(reply(429))
    await auth.refreshAuthorization(URL_)
    for (let i = 0; i < 4; i++) {
      await vi.advanceTimersByTimeAsync(1_000)
      await auth.refreshAuthorization(URL_)
    }
    fetchMock.mockImplementation(valid)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(auth.isAuthorized()).toBe(true)
  })

  it('requests at the same time share one check', async () => {
    await Promise.all([auth.refreshAuthorization(URL_), auth.refreshAuthorization(URL_)])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await auth.refreshAuthorization(URL_)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('Retry-After values', () => {
    const now = Date.parse('2026-12-22T10:00:00Z')
    expect(parseRetryAfterMs('30', now)).toBe(30_000)
    expect(parseRetryAfterMs('Tue, 22 Dec 2026 10:00:30 GMT', now)).toBe(30_000)
    for (const value of [null, '', '0', 'soon', '-5', 'Tue, 22 Dec 2026 09:00:00 GMT']) expect(parseRetryAfterMs(value, now)).toBeUndefined()
    expect(parseRetryAfterMs('99999999', now)).toBe(MAX_RETRY_AFTER_MS)
  })
})

describe('T-A01-03 — the server refuses', () => {
  it.each([401, 403])('HTTP %s → revoked at once, also during a suspension', async (status) => {
    fetchMock.mockImplementation(reply(status))
    await refresh()
    expect(auth.getSession()).toMatchObject({ authorized: false, tokenRejected: true })
    expect(auth.getSession().suspended).toBeUndefined()
    expect(vi.getTimerCount()).toBe(0)

    fetchMock.mockImplementation(valid)
    await refresh()
    fetchMock.mockImplementation(network)
    await refresh()
    expect(auth.getSession()).toMatchObject(suspended)
    fetchMock.mockImplementation(reply(status))
    await vi.advanceTimersByTimeAsync(5_000)
    expect(auth.getSession()).toMatchObject({ authorized: false, tokenRejected: true })
    expect(auth.getSession().suspended).toBeUndefined()
  })

  it.each([['HTTP 404', reply(404)], ['success false', reply(200, {}, { success: false, error: 'x' })]])('%s is an answer: revoked, not suspended', async (_name, answer) => {
    fetchMock.mockImplementation(answer)
    await refresh()
    expect(auth.getSession()).toMatchObject({ authorized: false, tokenRejected: false })
    expect(auth.getSession().suspended).toBeUndefined()
  })

  it('an endpoint that cannot be used → not authorized', async () => {
    expect(await auth.refreshAuthorization('not a url')).toMatchObject({ valid: false })
    expect(auth.getSession()).toMatchObject({ authorized: false })
    expect(auth.getSession().suspended).toBeUndefined()
  })
})

describe('T-A01-04 — longest suspension', () => {
  it.each([['short waits', {}], ['a longer Retry-After', { 'Retry-After': '3000' }]] as const)('%s: revoked after 15 minutes, never authorized meanwhile', async (_name, headers) => {
    fetchMock.mockImplementation(reply(429, headers))
    await refresh()
    expect(MAX_SUSPENSION_MS).toBe(15 * 60_000)
    await vi.advanceTimersByTimeAsync(MAX_SUSPENSION_MS - 4_000)
    expect(auth.getSession()).toMatchObject(suspended)
    expect(events).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(4_000)
    expect(auth.getSession()).toMatchObject({ authorized: false, tokenRejected: false })
    expect(auth.getSession().suspended).toBeUndefined()
    expect(events).toHaveLength(2)
    expect(vi.getTimerCount()).toBe(0)
    await refresh()
    expect(auth.getSession().suspended).toBeUndefined()
  })
})

it.each([-2, 2])('T-A01-04 system clock moved by %s hours: still revoked after 15 minutes', async (hours) => {
  fetchMock.mockImplementation(reply(429))
  await auth.refreshAuthorization(URL_)
  vi.setSystemTime(Date.now() + hours * 60 * 60_000)
  await vi.advanceTimersByTimeAsync(MAX_SUSPENSION_MS - 1_000)
  expect(auth.getSession()).toMatchObject(suspended)
  await vi.advanceTimersByTimeAsync(1_000)
  expect(auth.getSession()).toMatchObject({ authorized: false })
  expect(auth.getSession().suspended).toBeUndefined()
})

describe('token or bookmaker changed', () => {
  it.each([
    ['bookmaker', () => auth.setBookmaker('ex96')], ['token removed', () => auth.clearToken()], ['new token', () => auth.storeTokenSecurely('new-token')]
  ])('%s: the answer to the older check is discarded and no retry stays pending', async (_name, change) => {
    for (const answer of [reply(401), valid]) {
      let release = () => {}
      fetchMock.mockImplementation(async () => { await new Promise<void>((resolve) => { release = resolve }); return answer() })
      const pending = auth.refreshAuthorization(URL_)
      await vi.advanceTimersByTimeAsync(0)
      await change()
      const before = auth.getSession()
      release()
      expect(await pending).toMatchObject({ valid: false })
      expect(auth.getSession()).toEqual(before)
      h.token = 'token-not-real'
    }
    fetchMock.mockImplementation(valid)
    await refresh()
    fetchMock.mockImplementation(network)
    await refresh()
    expect(vi.getTimerCount()).toBe(1)
    await change()
    expect(vi.getTimerCount()).toBe(0)
    expect(auth.getSession().suspended).toBeUndefined()
  })
})

it('a check asked after a token change is a new one, not the older one still pending', async () => {
  let release = () => {}
  fetchMock.mockImplementationOnce(async () => { await new Promise<void>((resolve) => { release = resolve }); return valid() })
  const older = auth.refreshAuthorization(URL_)
  await vi.advanceTimersByTimeAsync(0)
  await auth.storeTokenSecurely('new-token')
  expect(await auth.refreshAuthorization(URL_)).toMatchObject({ valid: true })
  release()
  expect(await older).toMatchObject({ valid: false })
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

describe('end of a suspension', () => {
  it('a manual check that succeeds cancels the retry, and a later suspension has the whole time again', async () => {
    fetchMock.mockImplementation(reply(429))
    await refresh()
    fetchMock.mockImplementation(valid)
    await refresh()
    expect(auth.isAuthorized()).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
    await vi.advanceTimersByTimeAsync(MAX_SUSPENSION_MS)
    fetchMock.mockImplementation(reply(429))
    await refresh()
    expect(auth.getSession()).toMatchObject(suspended)
  })

  it('after a refusal, a temporary failure does not bring the suspension back', async () => {
    fetchMock.mockImplementation(reply(429))
    await refresh()
    fetchMock.mockImplementation(reply(401))
    await refresh()
    expect(vi.getTimerCount()).toBe(0)
    fetchMock.mockImplementation(reply(429))
    await refresh()
    expect(auth.getSession()).toMatchObject({ authorized: false })
    expect(auth.getSession().suspended).toBeUndefined()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('shutdown with a check in progress: its answer plans no retry', async () => {
    let release = () => {}
    fetchMock.mockImplementation(async () => { await new Promise<void>((resolve) => { release = resolve }); return new Response('{}', { status: 429 }) })
    const pending = auth.refreshAuthorization(URL_)
    await vi.advanceTimersByTimeAsync(0)
    auth.stopPeriodicRefresh()
    release()
    await pending
    expect(vi.getTimerCount()).toBe(0)
  })

  it('shutdown leaves no retry pending', async () => {
    fetchMock.mockImplementation(reply(429))
    await refresh()
    auth.stopPeriodicRefresh()
    expect(vi.getTimerCount()).toBe(0)
    expect(auth.isAuthorized()).toBe(false)
  })
})

it('the session restored for the previous bookmaker does not authorize the new one', async () => {
  let release = () => {}
  fetchMock.mockImplementation(async () => { await new Promise<void>((resolve) => { release = resolve }); return valid() })
  const pending = auth.restoreSession(URL_)
  await vi.advanceTimersByTimeAsync(0)
  auth.setBookmaker('ex96')
  release()
  expect(await pending).toMatchObject({ valid: false })
  expect(auth.isAuthorized()).toBe(false)
})

it('a token checked for the previous bookmaker does not authorize the new one', async () => {
  let release = () => {}
  fetchMock.mockImplementation(async () => { await new Promise<void>((resolve) => { release = resolve }); return valid() })
  const pending = auth.validateToken('candidate', URL_)
  await vi.advanceTimersByTimeAsync(0)
  auth.setBookmaker('ex96')
  release()
  expect(await pending).toMatchObject({ valid: false })
  expect(auth.isAuthorized()).toBe(false)
})

it('classification of the HTTP status', () => {
  expect([undefined, 408, 425, 429, 500, 502, 599].every(isTransientStatus)).toBe(true)
  expect([0, 200, 400, 401, 403, 404, 410, 422].some(isTransientStatus)).toBe(false)
})
