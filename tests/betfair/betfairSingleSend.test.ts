import { beforeEach, describe, expect, it, vi } from 'vitest'

// RC-H01 (D-AMB-3, D-AMB-6, I-05): one transmission per Betfair order. Deterministic mocks of
// the three transports (external Chrome, page, Electron partition); evidence level 1; no network,
// no real account, LIVE OFF.

type Fetch = { ok: boolean; status?: number; data?: unknown; error?: string }
const t = vi.hoisted(() => ({
  chromeOpen: false,
  pageUrl: '' as string,
  calls: [] as Array<{ transport: string; url: string; method: string; body?: unknown }>,
  respond: (() => ({ ok: false, error: 'unset' })) as (transport: string, url: string, method: string, body?: unknown) => Fetch
}))

function record(transport: string, url: string, method: string, body?: unknown): Fetch {
  t.calls.push({ transport, url, method, body })
  return t.respond(transport, url, method, body)
}

vi.mock('electron', () => ({
  session: {
    fromPartition: () => ({
      fetch: async (url: string, init: { method?: string; body?: string }) => {
        const r = record('partition', url, init.method ?? 'GET', init.body ? JSON.parse(init.body) : undefined)
        if (!r.status && r.error) throw new Error(r.error)
        return { ok: r.ok, status: r.status ?? 200, text: async () => (typeof r.data === 'string' ? r.data : JSON.stringify(r.data ?? '')) }
      }
    })
  }
}))
vi.mock('@browser/BrowserManager', () => ({
  BETFAIR_PARTITION: 'persist:betfair-test',
  browserManager: {
    getWebContents: () => (t.pageUrl ? {
      getURL: () => t.pageUrl,
      executeJavaScript: async (script: string) => {
        const url = /fetch\("([^"]+)"/.exec(script)?.[1] ?? ''
        const method = /method: "([A-Z]+)"/.exec(script)?.[1] ?? 'GET'
        const bodyMatch = /body: ("(?:[^"\\]|\\.)*")/.exec(script)
        const body = bodyMatch ? JSON.parse(JSON.parse(bodyMatch[1])) : undefined
        return record('page', url, method, body)
      }
    } : null)
  }
}))
vi.mock('@browser/externalChrome', () => ({
  externalChromeSession: {
    hasOpenPage: () => t.chromeOpen,
    fetchJson: async (url: string, options?: { method?: string; body?: unknown }) =>
      record('chrome', url, options?.method ?? (options?.body !== undefined ? 'POST' : 'GET'), options?.body)
  }
}))
vi.mock('@logging/index', () => ({
  logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() },
  formatEventLogPrefix: () => ''
}))

import type { PlaceBetRequest } from '@bolt-types/index'
import { BetfairApiExecutor, betfairCustomerRef, provesBetfairRequestNotExecuted } from '../../src/betfair/BetfairApiExecutor'
import { resolvePlacementStatus } from '../../src/execution/placeResultStatus'
import { logger } from '@logging/index'
import { schemaGuard } from '../../src/schema/SchemaGuard'

// RC-G04: a format that changed in one test must not stop the orders of the next.
beforeEach(() => schemaGuard.reset())

const BR = 'https://www.betfair.bet.br/exchange/plus/'
const INTL = 'https://www.betfair.com/exchange/plus/'
const REF = 'a1b2c3d4e5f60718293a4b5c6d7e8f90'
const BR_ENDPOINTS = ['etx-json-rpc-place', 'etx-json-rpc-placeOrders', 'etx-placeOrders-rest', 'etx-json-rpc-aping', 'ero-global-placeOrders']

const req = (over: Partial<PlaceBetRequest> = {}): PlaceBetRequest => ({
  marketId: '1.234', selectionId: '5678', side: 'BACK', odds: 2, stake: 10, orderType: 'LIMIT', clientReference: REF, ...over
} as PlaceBetRequest)

const isPlacement = (c: { url: string; method: string }) => c.method === 'POST' && !c.url.includes('/imply')
const placements = () => t.calls.filter(isPlacement)

const notExecuted: Fetch = { ok: true, status: 200, data: [{ jsonrpc: '2.0', id: '1.234', error: { code: -32601, message: 'Method not found' } }] }
const accepted: Fetch = { ok: true, status: 200, data: { status: 'SUCCESS', instructionReports: [{ status: 'SUCCESS', betId: '345', sizeMatched: 10, averagePriceMatched: 2 }] } }

function useTransport(executor: BetfairApiExecutor, transport: 'chrome' | 'page' | 'partition', site = BR) {
  executor.setSiteUrl(site)
  t.chromeOpen = transport === 'chrome'
  t.pageUrl = transport === 'page' ? `${site}football/market/1.234` : ''
}

beforeEach(() => {
  t.calls = []
  t.chromeOpen = false
  t.pageUrl = ''
  vi.mocked(logger.warning).mockClear()
})

const TRANSPORTS = ['chrome', 'page', 'partition'] as const

describe('RC-H01 — single transmission per placement', () => {
  it.each(TRANSPORTS)('T-H01-01/08 lost response on %s → UNKNOWN; 0 POSTs on the other transports or endpoints', async (transport) => {
    const ex = new BetfairApiExecutor()
    useTransport(ex, transport)
    t.respond = (_tr, url) => (url.includes('/imply') ? { ok: true, status: 200, data: {} } : { ok: false, error: 'net::ERR_TIMED_OUT' })
    const result = await ex.placeBet(null, req())
    expect(result.status).toBe('UNKNOWN')
    expect(resolvePlacementStatus(result, 'betfair')).toBe('UNKNOWN')
    expect(placements()).toHaveLength(1)
    expect(placements()[0].transport).toBe(transport)
  })

  it.each([500, 503, 404, 400])('T-H01-02/06 first BR endpoint answers HTTP %s → UNKNOWN; 0 POSTs on the other 4 endpoints', async (status) => {
    const ex = new BetfairApiExecutor()
    useTransport(ex, 'partition')
    t.respond = (_tr, url) => (url.includes('/imply') ? { ok: true, status: 200, data: {} } : { ok: false, status, data: { error: 'x' } })
    const result = await ex.placeBet(null, req())
    expect(result).toMatchObject({ success: false, status: 'UNKNOWN' })
    expect(result.rejectionEvidence).toBeUndefined()
    expect(placements()).toHaveLength(1)
  })

  it('T-H01-03 SUCCESS without betId → PENDING, never ACCEPTED/UNMATCHED', async () => {
    const ex = new BetfairApiExecutor()
    useTransport(ex, 'partition', INTL)
    t.respond = (_tr, url, method) => (method === 'POST' && !url.includes('/imply') ? { ok: true, status: 200, data: { status: 'SUCCESS' } } : { ok: true, status: 200, data: {} })
    const result = await ex.placeBet(null, req())
    expect(result).toMatchObject({ success: false, status: 'PENDING' })
    expect(result.betId).toBeUndefined()
    expect(resolvePlacementStatus(result, 'betfair')).toBe('PENDING')
    expect(placements()).toHaveLength(1)
  })

  it('T-H01-04 proven not executed (JSON-RPC -32601) → next endpoint, recorded, same customerRef', async () => {
    const ex = new BetfairApiExecutor()
    useTransport(ex, 'page')
    let n = 0
    t.respond = (_tr, url) => (url.includes('/imply') ? { ok: true, status: 200, data: {} } : ++n === 1 ? notExecuted : accepted)
    const result = await ex.placeBet(null, req())
    expect(result).toMatchObject({ success: true, status: 'ACCEPTED', betId: '345' })
    expect(placements()).toHaveLength(2)
    const refs = placements().map((c) => JSON.stringify(c.body).match(/"customerRef":"([^"]+)"/)?.[1])
    expect(refs).toEqual([REF, REF])
    expect(vi.mocked(logger.warning).mock.calls.some(([m]) => String(m).includes('não executado'))).toBe(true)
  })

  it('T-H01-04 missing or invalid client reference → NOT_SENT before any POST (no Date.now fallback)', async () => {
    const ex = new BetfairApiExecutor()
    useTransport(ex, 'partition')
    t.respond = () => accepted
    for (const clientReference of [undefined, '', 'x'.repeat(33), 'bad ref!']) {
      const result = await ex.placeBet(null, req({ clientReference }))
      expect(result).toMatchObject({ status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'CLIENT_REFERENCE_INVALID' } })
    }
    expect(t.calls).toHaveLength(0)
  })

  it('M-1: a JSON-RPC-shaped -32601 on a REST endpoint is NOT proof: BR chain stops at the REST endpoint → UNKNOWN', async () => {
    const ex = new BetfairApiExecutor()
    useTransport(ex, 'partition')
    t.respond = (_tr, url) => (url.includes('/imply') ? { ok: true, status: 200, data: {} } : notExecuted)
    const result = await ex.placeBet(null, req())
    expect(result.status).toBe('UNKNOWN')
    expect(result.rejectionEvidence).toBeUndefined()
    expect(resolvePlacementStatus(result, 'betfair')).toBe('UNKNOWN')
    // 2 JSON-RPC endpoints proven not executed, then etx-placeOrders-rest (REST): stop there.
    expect(placements()).toHaveLength(3)
    expect(placements()[2].url).toContain('/transactional/v1.0/placeOrders')
  })

  it('M-1: international site (REST global endpoint only) answering -32601 → UNKNOWN, never NOT_SENT', async () => {
    const ex = new BetfairApiExecutor()
    useTransport(ex, 'chrome', INTL)
    t.respond = (_tr, url) => (url.includes('/imply') ? { ok: true, status: 200, data: {} } : notExecuted)
    const result = await ex.placeBet(null, req())
    expect(result.status).toBe('UNKNOWN')
    expect(result.rejectionEvidence).toBeUndefined()
    expect(placements()).toHaveLength(1)
  })

  it('status 0 with a JSON-RPC protocol body is not proof (no response received) → UNKNOWN, 1 POST', async () => {
    const ex = new BetfairApiExecutor()
    useTransport(ex, 'chrome')
    t.respond = (_tr, url) => (url.includes('/imply') ? { ok: true, status: 200, data: {} } : { ok: false, status: 0, data: notExecuted.data })
    const result = await ex.placeBet(null, req())
    expect(result.status).toBe('UNKNOWN')
    expect(placements()).toHaveLength(1)
  })

  it('SUCCESS without betId inside a BR JSON-RPC batch → PENDING, 1 POST', async () => {
    const ex = new BetfairApiExecutor()
    useTransport(ex, 'page')
    t.respond = (_tr, url) => (url.includes('/imply') ? { ok: true, status: 200, data: {} } : { ok: true, status: 200, data: [{ jsonrpc: '2.0', id: '1.234', result: { status: 'SUCCESS' } }] })
    const result = await ex.placeBet(null, req())
    expect(result).toMatchObject({ success: false, status: 'PENDING' })
    expect(placements()).toHaveLength(1)
  })

  it('o-1: the transport error is kept in the diagnostic when there is no response body', async () => {
    const ex = new BetfairApiExecutor()
    useTransport(ex, 'chrome')
    t.respond = (_tr, url) => (url.includes('/imply') ? { ok: true, status: 200, data: {} } : { ok: false, error: 'net::ERR_TIMED_OUT' })
    const result = await ex.placeBet(null, req())
    expect(result.error).toContain('net::ERR_TIMED_OUT')
  })

  describe('T-H01-05 matrix: every reachable first-uncertain endpoint × 3 transports', () => {
    // Only JSON-RPC endpoints can be proven not executed, so on the BR site the uncertain send can
    // fall on endpoints 0–2 (2 = first REST endpoint, where the chain always stops); the global
    // endpoint is the first send on the international site. etx-json-rpc-aping (BR #3) and the
    // global endpoint are never reached on BR after a REST answer (asserted below).
    const scenarios: Array<{ site: string; proven: number; label: string }> = [
      { site: BR, proven: 0, label: BR_ENDPOINTS[0] },
      { site: BR, proven: 1, label: BR_ENDPOINTS[1] },
      { site: BR, proven: 2, label: BR_ENDPOINTS[2] },
      { site: INTL, proven: 0, label: BR_ENDPOINTS[4] }
    ]
    for (const transport of TRANSPORTS) {
      for (const sc of scenarios) {
        it(`${transport} × ${sc.label} → exactly 1 possibly-executed transmission, then stop`, async () => {
          const ex = new BetfairApiExecutor()
          useTransport(ex, transport, sc.site)
          let n = 0
          t.respond = (_tr, url) => (url.includes('/imply') ? { ok: true, status: 200, data: {} } : n++ < sc.proven ? notExecuted : { ok: false, error: 'socket hang up' })
          const result = await ex.placeBet(null, req())
          expect(result.status).toBe('UNKNOWN')
          const sent = placements()
          expect(sent).toHaveLength(sc.proven + 1)
          expect(new Set(sent.map((c) => c.transport))).toEqual(new Set([transport]))
          expect(sent.some((c) => JSON.stringify(c.body).includes('SportsAPING/v1.0/placeOrders'))).toBe(false)
        })
      }
    }
  })

  it.each([
    ['empty body', { ok: true, status: 200, data: '' }],
    ['non-JSON body', { ok: true, status: 200, data: '<html>gateway</html>' }],
    ['unknown JSON', { ok: true, status: 200, data: { foo: 1 } }],
    ['JSON-RPC business error (not a protocol error)', { ok: true, status: 200, data: [{ error: { code: -32099, message: 'INSUFFICIENT_FUNDS' } }] }],
    ['mixed batch (one protocol error, one other)', { ok: true, status: 200, data: [{ error: { code: -32601 } }, { error: { code: 1 } }] }]
  ] as Array<[string, Fetch]>)('T-H01-07 %s → UNKNOWN, never ACCEPTED, no further POST', async (_name, response) => {
    const ex = new BetfairApiExecutor()
    useTransport(ex, 'chrome')
    t.respond = (_tr, url) => (url.includes('/imply') ? { ok: true, status: 200, data: {} } : response)
    const result = await ex.placeBet(null, req())
    expect(result.status).toBe('UNKNOWN')
    expect(placements()).toHaveLength(1)
  })

  it('a betId-bearing acceptance never borrows fill data from another order of the same market', async () => {
    const ex = new BetfairApiExecutor()
    useTransport(ex, 'partition', INTL)
    t.respond = (_tr, url, method) => {
      if (method === 'POST' && !url.includes('/imply')) return { ok: true, status: 200, data: { status: 'SUCCESS', instructionReports: [{ status: 'SUCCESS', betId: '345' }] } }
      if (method === 'GET') return { ok: true, status: 200, data: { eventTypes: [] } }
      return { ok: true, status: 200, data: {} }
    }
    const spy = vi.spyOn(ex as unknown as { resolvePlacedOrderFromMarket: () => Promise<unknown> }, 'resolvePlacedOrderFromMarket')
      .mockResolvedValue({ betId: '999', matchedOdds: 3.5, matched: true })
    const result = await ex.placeBet(null, req())
    expect(spy).toHaveBeenCalled()
    expect(result).toMatchObject({ success: true, betId: '345', status: 'UNMATCHED', matched: false })
    expect(result.matchedOdds).toBeUndefined()
  })

  it('T-H01-10 reads keep the transport fallback (chrome → page → partition)', async () => {
    const ex = new BetfairApiExecutor()
    ex.setSiteUrl(BR)
    t.chromeOpen = true
    t.pageUrl = `${BR}football/market/1.234`
    t.respond = (tr) => (tr === 'partition' ? { ok: true, status: 200, data: { ok: 1 } } : { ok: false, status: 500 })
    const result = await ex.getMarketBook(null, ['1.234'])
    expect(result.ok).toBe(true)
    expect(t.calls.map((c) => c.transport)).toEqual(['chrome', 'page', 'partition'])
  })
})

describe('RC-H01 helpers', () => {
  it('customerRef is the client reference when valid (≤ 32 chars), otherwise absent', () => {
    expect(betfairCustomerRef(REF)).toBe(REF)
    expect(betfairCustomerRef(' ' + REF + ' ')).toBe(REF)
    expect(betfairCustomerRef(undefined)).toBeUndefined()
    expect(betfairCustomerRef('x'.repeat(33))).toBeUndefined()
  })
  it.each([
    [{ ok: false, error: 'timeout' }, false],
    [{ ok: false, status: 0, data: [{ error: { code: -32601 } }] }, false],
    [{ ok: true, status: 200, data: { error: { code: -32700 } } }, true],
    [{ ok: true, status: 200, data: [{ error: { code: -32600 } }, { error: { code: -32601 } }] }, true],
    [{ ok: true, status: 200, data: [{ error: { code: -32601 } }, { result: {} }] }, false],
    [{ ok: true, status: 200, data: { error: { code: -32000 } } }, false],
    [{ ok: false, status: 404, data: 'Method not found' }, false]
  ] as Array<[Fetch, boolean]>)('provesBetfairRequestNotExecuted(%j) = %s', (result, expected) => {
    expect(provesBetfairRequestNotExecuted(result)).toBe(expected)
  })
})
