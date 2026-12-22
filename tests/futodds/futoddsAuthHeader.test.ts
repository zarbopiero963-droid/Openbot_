import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadConfig } from '../../src/config'
import { FutoddsApi } from '../../src/futodds/FutoddsApi'
import { logger } from '../../src/logging'

const URL_ = 'https://futodds.invalid/live?api_token=left-by-an-old-config&x=1'
const TOKEN = 'synthetic+token/with=symbols'
const fetchMock = vi.fn()
const sent = () => ({ url: String(fetchMock.mock.lastCall![0]), headers: fetchMock.mock.lastCall![1].headers as Record<string, string> })

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', fetchMock)
  for (const name of ['log', 'warn', 'error'] as const) vi.spyOn(console, name).mockImplementation(() => {})
  fetchMock.mockReset().mockImplementation(async () => new Response(JSON.stringify({ success: true, data: [] })))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('T-B06-02 — Futodds token', () => {
  it('goes in the Authorization header, never in the address', async () => {
    expect(await new FutoddsApi().fetchMatches(URL_, TOKEN, { page: 1 })).toMatchObject({ ok: true })
    expect(sent()).toEqual({ url: 'https://futodds.invalid/live?x=1&page=1', headers: { Accept: 'application/json', Authorization: `Bearer ${TOKEN}` } })
  })

  it('an address of the operator that still carries a token is cleaned when read', () => {
    vi.stubEnv('FUTODDS_API_ENDPOINT', URL_)
    vi.stubEnv('FUTODDS_UPCOMING_ENDPOINT', 'https://futodds.invalid/upcoming?api_token=old')
    expect(loadConfig()).toMatchObject({ futoddsApiEndpoint: 'https://futodds.invalid/live?x=1', futoddsUpcomingEndpoint: 'https://futodds.invalid/upcoming' })
  })

  it('a refusal is not repeated with the token in the address', async () => {
    fetchMock.mockImplementation(async () => new Response('{}', { status: 401 }))
    expect(await new FutoddsApi().fetchMatches(URL_, TOKEN)).toMatchObject({ ok: false, statusCode: 401 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(sent().url).not.toContain('api_token')
  })

  it('in the address only when the operator asks for it', async () => {
    vi.stubEnv('FUTODDS_TOKEN_IN_URL', 'true')
    await new FutoddsApi().fetchMatches(URL_, TOKEN)
    expect(new URL(sent().url).searchParams.get('api_token')).toBe(TOKEN)
    expect(sent().headers).toEqual({ Accept: 'application/json' })
  })

  it('an error that repeats the token shows it neither in the result nor in the log', async () => {
    const before = logger.getHistory().length
    fetchMock.mockImplementation(async () => { throw new Error(`cannot reach https://x.invalid/?q=${encodeURIComponent(TOKEN)} ${TOKEN}`) })
    const pending = new FutoddsApi().fetchMatches(URL_, TOKEN)
    await vi.advanceTimersByTimeAsync(5000)
    const text = JSON.stringify([await pending, logger.getHistory().slice(before)])
    expect(text).toContain('cannot reach')
    expect(text).not.toContain(TOKEN)
    expect(text).not.toContain(encodeURIComponent(TOKEN))
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ success: false, error: `bad ${TOKEN}` })))
    expect(JSON.stringify(await new FutoddsApi().fetchMatches(URL_, TOKEN))).toContain('bad ***MASKED***')
  })
})
