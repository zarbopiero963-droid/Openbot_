import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// RC-R02, T-R02-03: the read-only evidence of every bookmaker, with the REAL providers; only the browser
// sessions, `fetch`, credentials and logging are mocked (evidence level 1, no network, LIVE OFF).
const h = vi.hoisted(() => ({
  requests: [] as string[],
  reply: (() => null) as (path: string) => unknown,
  connected: true
}))
vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() }, formatEventLogPrefix: () => '' }))
vi.mock('@auth/index', () => ({ authManager: {} }))
vi.mock('@futodds/index', () => ({ futoddsClient: { getKnownGames: () => [] } }))
const answer = (method: string, path: string) => {
  h.requests.push(`${method} ${path}`)
  const data = h.reply(path)
  return data === null ? { ok: false, status: 404 } : { ok: true, status: 200, data }
}
vi.mock('electron', () => ({
  session: {
    fromPartition: () => ({
      fetch: async (url: string, init: { method?: string }) => {
        const reply = answer(init.method ?? 'GET', url)
        return { ok: reply.ok, status: reply.status, text: async () => JSON.stringify(reply.data ?? {}) }
      }
    })
  }
}))
vi.mock('@browser/BrowserManager', () => ({ BETFAIR_PARTITION: 'persist:test', browserManager: { getWebContents: () => null } }))
vi.mock('@browser/externalChrome', () => ({ externalChromeSession: { hasOpenPage: () => false, fetchJson: vi.fn() } }))
vi.mock('@browser/index', () => ({ betfairBrowser: { isConnected: () => h.connected, getWebContents: () => null } }))
vi.mock('../../src/ex96/Ex96Session', () => ({
  ex96Session: { isConnected: () => h.connected, requestJson: async (path: string, options?: { method?: string }) => answer(options?.method ?? 'GET', path) }
}))
vi.mock('../../src/betional/BetionalSession', () => ({
  betionalSession: { isConnected: () => h.connected, fetchJson: async (path: string, options?: { method?: string }) => answer(options?.method ?? 'GET', path) }
}))
vi.mock('../../src/magicmarkets/MagicApiKeyStore', () => ({ magicApiKeyStore: { retrieve: () => 'test-key-not-real' } }))
vi.mock('../../src/betdex/BetdexCredentialStore', async (original) => ({
  ...(await original<object>()),
  betdexCredentialStore: { retrieve: () => ({ walletId: 'app_wallet', apiKey: 'test-not-real' }), hasStoredCredentials: () => true }
}))
vi.mock('../../src/fourcasters/FourcastersCredentialStore', () => {
  const store = { retrieve: () => ({ apiKey: '4ck_TESTKEY1_synthetic-not-real' }), saveToken: () => {}, hasStoredCredentials: () => true }
  return { fourcastersCredentialStores: { fourcasters: store, golazo: store } }
})

import type { BetRecord } from '@bolt-types/index'
import { evidenceMismatch, type OrderEvidenceSource } from '../../src/execution/orderEvidence'
import { BetdexProvider } from '../../src/betdex/BetdexProvider'
import { BetfairProvider } from '../../src/betfair/BetfairProvider'
import { BetionalProvider } from '../../src/betional/BetionalProvider'
import { Ex96Provider } from '../../src/ex96/Ex96Provider'
import { FourcastersProvider } from '../../src/fourcasters/FourcastersProvider'
import { MagicMarketsProvider } from '../../src/magicmarkets/MagicMarketsProvider'

beforeEach(() => {
  h.requests = []
  h.reply = () => null
  h.connected = true
  vi.stubGlobal('fetch', vi.fn(async (input: URL | string, init: { method?: string }) => {
    const url = new URL(String(input))
    if (url.pathname.endsWith('/sessions')) return new Response(JSON.stringify({ sessions: [{ accessToken: 't', accessExpiresAt: '2099-01-01T00:00:00Z' }] }), { status: 200 })
    const reply = answer(init.method ?? 'GET', url.pathname)
    return new Response(JSON.stringify(reply.data ?? {}), { status: reply.status, headers: { 'Content-Type': 'application/json' } })
  }))
})
afterEach(() => {
  // Evidence is only ever read.
  expect(h.requests.filter((request) => !request.startsWith('GET '))).toEqual([])
  vi.unstubAllGlobals()
})

const GAME = 'a'.repeat(24)
const UREF = 'c'.repeat(32)
const UUID = '0f8fad5b-d9cb-469f-a165-70867728950e'
const BDX_REF = 'openbot-bdx-v1|e|ev|mk|oc|nonce'
const connected = <T extends object>(provider: T): T => Object.assign(provider, { connected: true })
const bet = (extra: Partial<BetRecord>): BetRecord => ({
  id: 'b1', strategyId: 's', strategyName: 'S', eventId: 'e', eventName: 'A v B', marketId: '1.2', marketName: 'MO', selectionId: '3', selectionName: 'A',
  side: 'BACK', odds: 2, stake: 10, status: 'UNKNOWN', mode: 'REAL', placedAt: '2026-12-01T10:00:00.000Z', ...extra
})

interface Case {
  name: string
  provider: () => OrderEvidenceSource
  bet: BetRecord
  id?: string
  /** What the bookmaker answers; `order` is merged into its order. */
  reply: (order: Record<string, unknown>) => (path: string) => unknown
  statuses: Array<[Record<string, unknown>, string | undefined]>
  /** Changes of its order that make it another one. */
  others: Array<Record<string, unknown>>
}
const magicOrder = (order: Record<string, unknown>) => ({
  status: 'ok', data: { order_id: 7, status: 'open', sport: 'fb', bet_type: 'for,ml,h', want_stake: ['USDT', 10], want_price: 2, event_info: { event_id: 'ev1' }, ...order }
})
const bdxOrder = (order: Record<string, unknown>) => ({
  orders: [{ id: 'bo1', reference: BDX_REF, walletId: 'app_wallet', stake: 10, stakeUnmatched: 10, price: 2, status: 'Unmatched', side: 'For', outcomeId: 'oc', market: { _ids: ['mk'] }, createdAt: '2026-12-01T10:00:01.000Z', ...order }],
  trades: [], markets: [{ id: 'mk', event: { _ids: ['ev'] } }]
})
const magicStatuses: Case['statuses'] = [
  [{}, 'UNMATCHED'], [{ status: 'done', stake: ['USDT', 10], price: 2 }, 'ACCEPTED'], [{ status: 'failed', bets: [] }, 'REJECTED'], [{ status: 'failed' }, undefined],
  [{ status: 'closed', close_reason: 'user', bets: [] }, 'CANCELLED'], [{ status: 'closed', close_reason: 'user' }, undefined], [{ status: 'full_void' }, 'VOIDED'], [{ status: 'partial_void', bets: [] }, undefined], [{ status: 'something-new' }, undefined]
]
const bdxStatuses: Case['statuses'] = [
  [{}, 'UNMATCHED'], [{ status: 'Matched', stakeUnmatched: 0 }, 'ACCEPTED'], [{ status: 'Won', stakeUnmatched: 0 }, 'ACCEPTED'], [{ status: 'Cancelled' }, 'LAPSED'],
  [{ status: 'Cancelled', stakeUnmatched: 4 }, 'ACCEPTED'], [{ status: 'Voided' }, 'VOIDED'], [{ status: 'Failed' }, 'REJECTED'], [{ status: 'Failed', stakeUnmatched: 0 }, undefined], [{ status: 'Failed', stakeUnmatched: undefined }, undefined], [{ status: 'New' }, undefined]
]
const ex96Row = (order: Record<string, unknown>) => ({ offerId: 'of1', marketId: '1.2', selectionId: '3', side: 'BACK', price: 2, averagePrice: 0, offerState: 'PLACED', sizePlaced: 10, sizeMatched: 0, sizeRemaining: 10, placedDate: Date.parse('2026-12-01T10:00:01.000Z'), ...order })

const CASES: Case[] = [
  {
    name: 'Betfair, by number', provider: () => new BetfairProvider(), bet: bet({}), id: '900',
    reply: (order) => () => [{ marketId: '1.2', selections: [{ selectionId: order.selectionId ?? 3, orders: [{ betId: '900', side: 'BACK', size: 10, price: 2, orderStatus: 'EXECUTABLE', sizeMatched: 0, ...order }] }] }],
    statuses: [[{}, 'UNMATCHED'], [{ orderStatus: 'EXECUTION_COMPLETE', sizeMatched: 10 }, 'ACCEPTED'], [{ orderStatus: 'CANCELLED' }, 'CANCELLED'], [{ orderStatus: 'CANCELLED', sizeMatched: 4 }, 'ACCEPTED'],
      [{ orderStatus: 'LAPSED' }, 'LAPSED'], [{ orderStatus: 'CANCELLED', sizeMatched: undefined }, undefined], [{ orderStatus: 'LAPSED', sizeMatched: undefined }, undefined],
      [{ orderStatus: 'VOIDED' }, 'VOIDED'], [{ orderStatus: 'WON', sizeMatched: 10 }, 'ACCEPTED']],
    others: [{ side: 'LAY' }, { side: undefined }, { size: 11 }, { size: undefined }, { selectionId: 4 }]
  },
  {
    name: 'Betional, by number', provider: () => new BetionalProvider(), bet: bet({ marketId: 'ev1|mk1', selectionId: 'r1' }), id: 'o1',
    reply: (order) => () => [{ id: 'o1', eventId: 'ev1', marketId: 'mk1', runnerId: 'r1', side: 'back', odds: 2, stake: 10, stakeMatched: 0, status: 'open', ...order }],
    statuses: [[{}, 'UNMATCHED'], [{ status: 'matched', stakeMatched: 10 }, 'ACCEPTED'], [{ stakeMatched: 3 }, 'ACCEPTED'], [{ status: 'cancelled' }, 'CANCELLED'],
      [{ status: 'cancelled', stakeMatched: 3 }, 'ACCEPTED'], [{ status: 'failed' }, 'REJECTED'], [{ status: 'failed', stakeMatched: 3 }, undefined],
      [{ status: 'cancelled', stakeMatched: undefined }, undefined], [{ status: 'failed', stakeMatched: undefined }, undefined]],
    others: [{ eventId: 'ev2' }, { marketId: 'mk2' }, { runnerId: 'r2' }, { side: 'lay' }, { stake: 11 }]
  },
  {
    name: '96EX, open offers', provider: () => new Ex96Provider(), bet: bet({}), id: 'of1',
    reply: (order) => (path) => ({ content: path.includes('betsType=won') ? [] : [ex96Row(order)], last: true, totalElements: 1 }),
    statuses: [[{}, 'UNMATCHED'], [{ offerState: 'MATCHED', sizeMatched: 10, sizeRemaining: 0 }, 'ACCEPTED'], [{ offerState: 'CANCELLED' }, 'CANCELLED'], [{ offerState: 'CANCELLED', sizeMatched: undefined }, undefined], [{ offerState: 'LAPSED', sizeMatched: '' }, undefined], [{ offerState: 'PENDING' }, undefined], [{ offerState: 'NEW' }, undefined]],
    others: [{ marketId: '1.3' }, { selectionId: '4' }, { side: 'LAY' }, { side: undefined }, { sizePlaced: 11 }, { placedDate: Date.parse('2026-11-30T00:00:00.000Z') }]
  },
  {
    name: '96EX, settled offers', provider: () => new Ex96Provider(), bet: bet({}), id: 'of1',
    reply: (order) => (path) => ({ content: path.includes('betsType=won') ? [ex96Row({ offerState: 'SETTLED', sizeMatched: 10, profit: 9, ...order })] : [], last: true, totalElements: 1 }),
    statuses: [[{}, 'ACCEPTED'], [{ offerState: 'LAPSED', sizeMatched: 0 }, 'LAPSED'], [{ offerState: 'LAPSED' }, 'ACCEPTED'], [{ offerState: 'LAPSED', sizeMatched: undefined }, undefined], [{ offerState: 'CANCELLED', sizeMatched: '' }, undefined], [{ offerState: 'VOIDED' }, 'VOIDED']],
    others: [{ marketId: '1.3' }, { selectionId: undefined }, { side: undefined }, { sizePlaced: undefined }]
  },
  {
    name: 'Magic Markets, by our request_uuid', provider: () => connected(new MagicMarketsProvider()), bet: bet({ marketId: 'fb|ev1|for,ml,h', selectionId: 'for,ml,h', clientReference: UUID }),
    reply: (order) => (path) => (path.includes(`/tracked/${UUID}/`) ? magicOrder(order) : null),
    statuses: magicStatuses, others: [{ bet_type: 'for,ml,a' }, { want_stake: ['USDT', 11] }]
  },
  {
    name: 'Magic Markets, by number after the purge', provider: () => connected(new MagicMarketsProvider()), bet: bet({ marketId: 'fb|ev1|for,ml,h', selectionId: 'for,ml,h', clientReference: UUID }), id: '7',
    reply: (order) => (path) => (path.endsWith('/orders/7/') ? magicOrder(order) : null),
    statuses: magicStatuses, others: [{ bet_type: 'against,ml,h' }, { event_info: { event_id: 'ev2' } }, { want_stake: ['USDT', 11] }, { want_stake: undefined }]
  },
  {
    name: 'BetDEX, by our reference', provider: () => connected(new BetdexProvider()), bet: bet({ marketId: 'betdex|ev|mk|oc', selectionId: 'oc', clientReference: BDX_REF }),
    reply: (order) => () => bdxOrder(order), statuses: bdxStatuses, others: []
  },
  {
    name: 'BetDEX, by number', provider: () => connected(new BetdexProvider()), bet: bet({ marketId: 'betdex|ev|mk|oc', selectionId: 'oc', clientReference: undefined }), id: 'bo1',
    reply: (order) => () => bdxOrder({ reference: undefined, ...order }), statuses: bdxStatuses,
    others: [{ outcomeId: 'oc2' }, { market: { _ids: ['mk2'] } }, { side: 'Against' }, { stake: 11 }, { walletId: 'another' }, { reference: 'someone-else' }, { createdAt: '2026-11-01T00:00:00Z' }]
  },
  {
    name: '4casters, by our userReference', provider: () => Object.assign(connected(new FourcastersProvider('fourcasters')), { accountIdentity: 'acc' }), bet: bet({ selectionId: `${GAME}|moneyline|home`, clientReference: `${GAME}/${UREF}` }),
    reply: (order) => () => ({ data: { unmatched: [{ userReference: UREF, gameID: GAME, type: 'moneyline', bet: 10, odds: 100, ...order }], matched: [], graded: [] } }),
    statuses: [[{}, 'UNMATCHED'], [{ userReference: 'd'.repeat(32) }, undefined], [{ game: 'b'.repeat(24) }, undefined]], others: []
  }
]

describe.each(CASES)('$name', ({ provider, bet: record, id, reply, statuses, others }) => {
  it.each(statuses)('%j → %s', async (order, status) => {
    h.reply = reply(order)
    const source = provider()
    const evidence = await source.readOrderEvidence(record, id)
    if (status === undefined) {
      expect(evidence).toBeUndefined()
      return
    }
    expect(evidence).toMatchObject({ status, externalBetId: id ?? expect.any(String) })
    expect(evidenceMismatch(record, evidence!, source.accountKey)).toBeNull()
    expect(h.requests.length).toBeGreaterThan(0)
  })

  it.each(others.map((order) => [order]))('another order is never this one: %j', async (order) => {
    h.reply = reply(order)
    const source = provider()
    const evidence = await source.readOrderEvidence(record, id)
    expect(evidence ? evidenceMismatch(record, evidence, source.accountKey) : 'no evidence').toEqual(expect.any(String))
  })

  it('an answer that is refused, empty or not understood is not evidence', async () => {
    for (const given of [null, {}, [], 'text']) {
      h.reply = () => given
      expect((await provider().readOrderEvidence(record, id)) ?? null).toBeNull()
    }
  })

  it('disconnected: nothing is asked', async () => {
    h.connected = false
    h.reply = reply({})
    const source = Object.assign(provider(), 'connected' in provider() ? { connected: false } : {})
    expect(await source.readOrderEvidence(record, id)).toBeUndefined()
    expect(h.requests).toEqual([])
  })
})

describe('what the bookmaker did not say is not shown as said', () => {
  it.each(CASES.filter(({ name }) => /^(Betfair|Betional|96EX)/.test(name)))('$name: no matched amount', async ({ provider, bet: record, id, reply }) => {
    h.reply = reply({ sizeMatched: undefined, stakeMatched: undefined })
    const evidence = await provider().readOrderEvidence(record, id)
    expect(evidence).toBeTruthy()
    expect(evidence!.matchedStake).toBeUndefined()
  })

  it('Betfair: the number is the one it answers with, unless the row already has its own', async () => {
    h.reply = CASES[0].reply({})
    expect(await new BetfairProvider().readOrderEvidence(bet({}), '1:900')).toMatchObject({ externalBetId: '900' })
    expect(await new BetfairProvider().readOrderEvidence(bet({ externalBetId: '1:900' }), '1:900')).toMatchObject({ externalBetId: '1:900' })
  })
})

describe('what cannot be asked is not asked', () => {
  it.each([['Betfair', () => new BetfairProvider()], ['Betional', () => new BetionalProvider()], ['96EX', () => new Ex96Provider()]] as Array<[string, () => OrderEvidenceSource]>)('%s without an order number', async (_name, provider) => {
    expect(provider().evidenceBy).toBe('ORDER_ID')
    expect(await provider().readOrderEvidence(bet({}))).toBeUndefined()
    expect(h.requests).toEqual([])
  })

  it('Magic Markets: a purged order (404) is null by reference; a number that is not a number is not sent', async () => {
    const record = bet({ marketId: 'fb|ev1|for,ml,h', selectionId: 'for,ml,h', clientReference: UUID })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ status: 'error', code: 'not_found' }), { status: 404, headers: { 'Content-Type': 'application/json' } })))
    expect(await connected(new MagicMarketsProvider()).readOrderEvidence(record)).toBeNull()
    vi.mocked(fetch).mockClear()
    expect(await connected(new MagicMarketsProvider()).readOrderEvidence(record, '../7')).toBeUndefined()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('4casters: nothing found is null, a number that is not ours is not asked', async () => {
    const record = bet({ selectionId: `${GAME}|moneyline|home`, clientReference: `${GAME}/${UREF}` })
    h.reply = () => ({ data: { unmatched: [], matched: [], graded: [] } })
    const provider = Object.assign(connected(new FourcastersProvider('fourcasters')), { accountIdentity: 'acc' })
    expect(await provider.readOrderEvidence(record)).toBeNull()
    h.requests = []
    expect(await provider.readOrderEvidence(record, 'other/number')).toBeUndefined()
    expect(h.requests).toEqual([])
  })
})
