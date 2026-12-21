import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// RC-H04 (#23): the REAL FourcastersProvider + the REAL FourcastersApi; only `fetch` and the credential
// store are mocked. Counts POST /session/v3/place at the HTTP level (client-internal retries and the
// legacy re-login resend are invisible to adapter-level tests). Synthetic key, no network, no account.
// LIVE OFF, evidence level 1.

const creds = vi.hoisted(() => ({ value: { apiKey: '4ck_TESTKEY1_synthetic-not-real' } as Record<string, string> | null }))
vi.mock('../../src/fourcasters/FourcastersCredentialStore', () => {
  const store = { retrieve: () => creds.value, saveToken: () => {}, hasStoredCredentials: () => creds.value !== null }
  return { fourcastersCredentialStores: { fourcasters: store, golazo: store } }
})
vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))
vi.mock('@auth/index', () => ({ authManager: {} }))
vi.mock('@config/index', () => ({ deriveLinksEndpoint: vi.fn(), loadConfig: vi.fn(() => ({})) }))
vi.mock('@futodds/index', () => ({ futoddsClient: {} }))

import type { PlaceBetRequest } from '@bolt-types/index'
import { resolvePlacementStatus } from '../../src/execution/placeResultStatus'
import { fourcastersApis } from '../../src/fourcasters/FourcastersApi'
import { FOURCASTERS_LOOKUP_ATTEMPTS, FourcastersProvider } from '../../src/fourcasters/FourcastersProvider'

const GAME = 'a'.repeat(24)
const UREF = 'c'.repeat(32)
const REF = `${GAME}/${UREF}`
type Reply = { status: number; body?: unknown } | Error
let placeReplies: Reply[] = []
let lookupReplies: Reply[] = []
const calls: Array<{ method: string; path: string; auth?: string }> = []
const take = (list: Reply[]) => (list.length > 1 ? list.shift()! : list[0])
const json = (status: number, body: unknown) => new Response(JSON.stringify(body ?? {}), { status, headers: { 'Content-Type': 'application/json' } })

beforeEach(() => {
  creds.value = { apiKey: '4ck_TESTKEY1_synthetic-not-real' }
  fourcastersApis.fourcasters.resetSession()
  calls.length = 0
  placeReplies = []
  lookupReplies = [{ status: 200, body: { data: { unmatched: [], matched: [], graded: [] } } }]
  vi.stubGlobal('fetch', vi.fn(async (url: URL, init: { method: string; headers: Record<string, string> }) => {
    const u = new URL(String(url))
    calls.push({ method: init.method, path: u.pathname, auth: init.headers.Authorization })
    const next = u.pathname === '/session/v3/place' ? take(placeReplies)
      : u.pathname === '/user/getBetByUserReference' ? take(lookupReplies)
      : u.pathname === '/user/login' ? { status: 200, body: { data: { user: { auth: 'fresh-token' } } } }
      : { status: 404, body: {} }
    if (next instanceof Error) throw next
    return json(next.status, next.body)
  }))
})
let providers: FourcastersProvider[] = []
afterEach(async () => {
  vi.unstubAllGlobals()
  for (const p of providers) await p.disconnect()
  providers = []
})

function place(): ReturnType<FourcastersProvider['placeBet']> {
  const p = new FourcastersProvider('fourcasters', { sleep: async () => {} })
  ;(p as unknown as { connected: boolean }).connected = true
  providers.push(p)
  return p.placeBet({ marketId: '4c', selectionId: `${GAME}|moneyline|home||`, side: 'BACK', odds: 2, stake: 20, orderType: 'LIMIT', clientReference: REF } as PlaceBetRequest)
}
const posts = () => calls.filter((c) => c.method === 'POST' && c.path === '/session/v3/place')
const gets = () => calls.filter((c) => c.method === 'GET' && c.path === '/user/getBetByUserReference')

describe('RC-H04 — exactly one POST at the HTTP level', () => {
  it.each([
    ['network error', new Error('fetch failed')],
    ['HTTP 500', { status: 500, body: { error: 'internal' } }],
    ['HTTP 503 (server abort at 15 s)', { status: 503, body: { error: 'timeout' } }],
    ['HTTP 429', { status: 429, body: { error: 'rate limit' } }],
    ['HTTP 401 (key refused)', { status: 401, body: { error: 'InvalidCredentials' } }],
    ['200 with unreadable body', { status: 200, body: 'not json at all' }]
  ])('%s → UNKNOWN, 1 POST, read-only lookups only', async (_name, replyValue) => {
    placeReplies = [replyValue as Reply]
    const result = await place()
    expect(result).toMatchObject({ success: false, status: 'UNKNOWN' })
    expect(resolvePlacementStatus(result, 'fourcasters')).toBe('UNKNOWN')
    expect(posts()).toHaveLength(1)
    expect(gets()).toHaveLength(FOURCASTERS_LOOKUP_ATTEMPTS)
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1)
  })

  it('legacy token: 401 on the place is not resent after the re-login', async () => {
    creds.value = { username: 'u', password: 'p', token: 'stale-token' }
    placeReplies = [{ status: 401, body: { error: 'expired' } }]
    const result = await place()
    expect(result.status).toBe('UNKNOWN')
    expect(posts()).toHaveLength(1)
  })

  it('found by the lookup after a 502 → adopted, still 1 POST', async () => {
    placeReplies = [{ status: 502, body: {} }]
    lookupReplies = [{ status: 200, body: { data: { matched: [{ bet: 20, odds: 100, userReference: UREF, type: 'moneyline' }] } } }]
    const result = await place()
    expect(result).toMatchObject({ success: true, status: 'ACCEPTED', betId: REF })
    expect(posts()).toHaveLength(1)
    expect(gets()).toHaveLength(1)
  })

  it('no credentials → fails before fetch: NOT_SENT, no request at all', async () => {
    creds.value = null
    const result = await place()
    expect(result).toMatchObject({ status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'SESSION_UNAVAILABLE' } })
    expect(calls).toHaveLength(0)
  })

  it('confirmed response → ACCEPTED, no lookup (T-H04-02 at HTTP level)', async () => {
    placeReplies = [{ status: 200, body: { data: { createdSessions: [{ matched: [{ amount: 20, odds: 100 }], unmatched: {} }] } } }]
    expect(await place()).toMatchObject({ success: true, status: 'ACCEPTED', betId: REF })
    expect(posts()).toHaveLength(1)
    expect(gets()).toHaveLength(0)
  })
})
