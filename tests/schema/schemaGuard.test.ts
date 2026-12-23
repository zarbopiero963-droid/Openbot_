// RC-G04, evidence level 1: synthetic answers in the form the parsers read, no network, LIVE OFF.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  log: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() },
  bt: { fetchJson: vi.fn() }, ex: { ensureSession: vi.fn(async () => true), requestJson: vi.fn(), evaluateInExchange: vi.fn() }
}))
vi.mock('@logging/index', () => ({ logger: m.log, formatEventLogPrefix: () => '' }))
vi.mock('electron', () => ({ session: {} }))
vi.mock('@browser/index', () => ({ betfairBrowser: { isConnected: () => true, getWebContents: () => null, getStatus: () => ({ status: 'connected' }) } }))
vi.mock('@browser/BrowserManager', () => ({ BETFAIR_PARTITION: 'test', browserManager: { getWebContents: () => null } }))
vi.mock('@browser/externalChrome', () => ({ externalChromeSession: { hasOpenPage: () => false } }))
vi.mock('../../src/betional/BetionalSession', () => ({ betionalSession: { isConnected: () => true, getStatus: () => ({ status: 'connected', opened: true }), ...m.bt } }))
vi.mock('../../src/ex96/Ex96Session', () => ({ EX96_HOST: 'test.invalid', ex96Session: { isConnected: () => true, getStatus: () => ({ status: 'connected', opened: true }), ...m.ex } }))
vi.mock('@futodds/index', () => ({ futoddsClient: { getCachedGames: () => [], getKnownGames: () => [{ id: 'g1', betionalEventId: 'ev1' }], getBetionalLink: () => undefined } }))
vi.mock('@auth/index', () => ({ authManager: { getStoredToken: async () => null } }))

import type { PlaceBetRequest, RecordableHouse } from '@bolt-types/index'
import { BetfairProvider } from '../../src/betfair/BetfairProvider'
import { betfairApiExecutor } from '../../src/betfair/BetfairApiExecutor'
import { BetionalProvider } from '../../src/betional/BetionalProvider'
import { Ex96Provider } from '../../src/ex96/Ex96Provider'
import { REGISTRY, endpointOf } from '../../src/schema/registry'
import { SchemaGuard, schemaGuard } from '../../src/schema/SchemaGuard'
import { violations, type Shape } from '../../src/schema/shape'
import { ANSWERS } from './answers'

const sleep = async (): Promise<void> => {}
const order = (over: Partial<PlaceBetRequest> = {}): PlaceBetRequest =>
  ({ eventId: 'g1', marketId: '1.9', selectionId: '10', side: 'BACK', odds: 2, stake: 10, orderType: 'LIMIT', clientReference: 'ref-1', ...over }) as PlaceBetRequest
const ok = (data: unknown) => ({ ok: true, status: 200, data })
const REFUSED = { status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'SCHEMA_CHANGED' } }

/** Every single change of one named field: removed, renamed, or of another kind, in one place or in all of them. */
function alterations(answer: unknown): Array<{ what: string; how: string; field: string; answer: unknown }> {
  const fields = new Set<string>()
  const collect = (value: unknown): void => {
    if (Array.isArray(value)) value.forEach(collect)
    else if (value && typeof value === 'object') for (const [name, item] of Object.entries(value)) { if (!/^\d/.test(name)) fields.add(name); collect(item) }
  }
  collect(answer)
  const change = (value: unknown, field: string, how: 'removed' | 'renamed' | 'emptied'): unknown => {
    if (Array.isArray(value)) return value.map((item) => change(item, field, how))
    if (!value || typeof value !== 'object') return value
    return Object.fromEntries(Object.entries(value).flatMap(([name, item]): Array<[string, unknown]> => {
      if (name !== field) return [[name, change(item, field, how)]]
      return how === 'removed' ? [] : how === 'renamed' ? [[`${name}New`, item]] : [[name, null]]
    }))
  }
  return [...fields].flatMap((field) => (['removed', 'renamed', 'emptied'] as const).map((how) => ({ what: `${field} ${how}`, how, field, answer: change(answer, field, how) })))
}

beforeEach(() => { schemaGuard.reset(); vi.clearAllMocks() })

describe('drift — acceptance: every altered answer is noticed', () => {
  const houses = Object.keys(REGISTRY) as RecordableHouse[]

  it('there is a good answer for every address with a schema', () => {
    for (const house of houses) {
      const checked = Object.entries(REGISTRY[house]).filter(([, endpoint]) => endpoint.answer).map(([name]) => name).sort()
      expect(Object.keys(ANSWERS[house]).sort()).toEqual(checked)
    }
  })

  const cases = houses.flatMap((house) => Object.entries(ANSWERS[house]).flatMap(([name, { good, free, nullOk = [], renameOk = [] }]) => good.map((answer, index) => ({ house, name, index, answer, free, nullOk, renameOk }))))
  it.each(cases)('$house $name ($index)', ({ house, name, answer, free, nullOk, renameOk }) => {
    const { answer: shape, after, affects } = REGISTRY[house][name]
    expect(violations(shape as Shape, answer)).toEqual([])
    for (const altered of alterations(answer)) {
      const found = violations(shape as Shape, altered.answer)
      // `free`: fields that the code can do without, each one written down with the answer.
      if (free.includes(altered.field) || (altered.how === 'emptied' && nullOk.includes(altered.field)) || (altered.how === 'renamed' && renameOk.includes(altered.field))) continue
      expect(found, `${house} ${name}: ${altered.what}`).not.toEqual([])
      const guard = new SchemaGuard()
      for (let i = 0; i < after; i++) expect(guard.observe(house, name, altered.answer)).toBe(false)
      expect(guard.refuseOrder(house)).toMatchObject(REFUSED)
      expect(affects).toContain('placeOrder')
    }
  })

  it('a field declared free really is: it is not reported', () => {
    for (const { house, name, answer, free } of cases) {
      const reported = alterations(answer).filter((altered) => free.includes(altered.field) && violations(REGISTRY[house][name].answer as Shape, altered.answer).length > 0)
      expect(reported.map((altered) => `${house} ${name}: ${altered.what}`)).toEqual([])
    }
  })

  it.each(houses)('%s: an empty list and an unknown extra field are not a change', (house) => {
    for (const { house: of, name, answer } of cases) {
      if (of !== house || Array.isArray(answer)) continue
      expect(violations(REGISTRY[house][name].answer as Shape, { ...(answer as object), ...(/place|cancel/.test(name) ? {} : { somethingNew: { a: 1 } }) }), name).toEqual([])
    }
    const lists: Record<RecordableHouse, Array<[string, unknown]>> = {
      betfair: [['positions', []], ['searchOrders', { currentOrders: [] }], ['marketBook', { eventTypes: [] }], ['catalogue', { results: [], attachments: { markets: {} } }]],
      betional: [['orders', []], ['orders', { offers: [] }], ['positions', { settled: [] }], ['event', { id: 'e', markets: {} }]],
      ex96: [['openOffers', { content: [] }], ['openOffers', []], ['settledOffers', { content: [] }], ['event', {}], ['eventTabs', []], ['prices', { id: '1.9', rc: [] }]]
    }
    for (const [name, answer] of lists[house]) expect(violations(REGISTRY[house][name].answer as Shape, answer), name).toEqual([])
  })

  it('one wrong order in a list is enough; one odd market in a catalogue is not', () => {
    const [{ content }] = ANSWERS.ex96.openOffers.good as Array<{ content: object[] }>
    expect(violations(REGISTRY.ex96.openOffers.answer!, { content: [...content, { ...content[0], sizeMatched: undefined }] })).toEqual(['content[].sizeMatched'])
    const [event] = ANSWERS.ex96.event.good as Array<{ marketCatalogues: object[] }>
    expect(violations(REGISTRY.ex96.event.answer!, { marketCatalogues: [...event.marketCatalogues, { marketId: '1.10', runners: [] }] })).toEqual([])
  })

  it('markets that are not open may come without prices', () => {
    const book = (status: string) => ({ eventTypes: [{ eventNodes: [{ marketNodes: [{ marketId: '1.9', state: { status }, runners: [{ selectionId: 1 }] }] }] }] })
    expect(violations(REGISTRY.betfair.marketBook.answer!, book('SUSPENDED'))).toEqual([])
    expect(violations(REGISTRY.betfair.marketBook.answer!, book('OPEN'))).toEqual([expect.stringContaining('exchange em um mercado aberto')])
  })
})

describe('SchemaGuard', () => {
  it('blocks after the declared number of wrong answers in a row, and the next good one lifts it', () => {
    const { after } = REGISTRY.ex96.prices
    expect(after).toBe(3)
    const wrong = { id: '1.9' }, good = { id: '1.9', rc: [] }
    schemaGuard.observe('ex96', 'prices', wrong)
    schemaGuard.observe('ex96', 'prices', wrong)
    schemaGuard.observe('ex96', 'prices', good)
    schemaGuard.observe('ex96', 'prices', wrong)
    schemaGuard.observe('ex96', 'prices', wrong)
    expect(schemaGuard.refuseOrder('ex96')).toBeNull()
    schemaGuard.observe('ex96', 'prices', wrong)
    expect(schemaGuard.drifts('ex96')).toEqual([{ endpoint: 'prices', fields: ['rc'] }])
    schemaGuard.observe('ex96', 'prices', good)
    expect(schemaGuard.refuseOrder('ex96')).toBeNull()
  })

  it('another address, or something that is not data, does not lift it', () => {
    schemaGuard.observe('betional', 'positions', {})
    schemaGuard.observe('betional', 'orders', [])
    schemaGuard.observe('betional', 'positions', '<html>')
    schemaGuard.observe('betional', 'positions', null)
    expect(schemaGuard.drifts('betional')).toEqual([{ endpoint: 'positions', fields: ['settled'] }])
  })

  it('a page in place of the data is a failed read, not a new format', () => {
    for (const answer of ['<html>', '', null, undefined, 7]) expect(schemaGuard.observe('ex96', 'openOffers', answer)).toBe(true)
    expect(schemaGuard.refuseOrder('ex96')).toBeNull()
  })

  it('it is of that house only, and is written in the log once, without the values', () => {
    schemaGuard.observe('ex96', 'balance', { saldo: 98765 })
    schemaGuard.observe('ex96', 'balance', { saldo: 98765 })
    expect(schemaGuard.refuseOrder('betfair')).toBeNull()
    expect(m.log.error).toHaveBeenCalledOnce()
    expect(m.log.error.mock.calls[0][0]).toContain('avBalance|balance')
    expect(JSON.stringify([m.log.error.mock.calls, schemaGuard.refuseOrder('ex96')])).not.toContain('98765')
  })
})

describe('T-G04-01 — an answer without a field: capability BLOCKED, orders fail closed', () => {
  const offer = { offerId: 'o1', marketId: '1.9', selectionId: 10, side: 'BACK', price: 2, averagePrice: 2, offerState: 'MATCHED', sizePlaced: 10, sizeMatched: 10, sizeRemaining: 0 }

  it('96EX: the list before the order has no matched size → nothing is sent; a good list → sent', async () => {
    const { sizeMatched: _gone, ...without } = offer
    let list: object[] = [without]
    const posts: string[] = []
    m.ex.requestJson.mockImplementation(async (url: string, options?: { method?: string }) => {
      if (options?.method === 'POST') { posts.push(url); return ok({ '1.9': { status: 'OK', offerIds: { a: 'o1' }, betDelay: 0 } }) }
      return ok({ content: list })
    })
    const provider = new Ex96Provider({ sleep })
    expect(provider.capabilities().placeOrder.status).toBe('SUPPORTED')
    expect(await provider.placeBet(order())).toMatchObject(REFUSED)
    expect(posts).toEqual([])
    const now = provider.capabilities()
    expect(now.placeOrder).toEqual({ status: 'BLOCKED', note: expect.stringContaining('content[].sizeMatched') })
    expect(now.orderStatus.status).toBe('BLOCKED')
    // Cancelling is never blocked, and what was missing before stays as declared.
    expect(now.cancelOrder.status).toBe('SUPPORTED')
    expect(now.openOrders.status).toBe('UNSUPPORTED')
    list = [offer]
    expect(await provider.placeBet(order())).toMatchObject({ status: 'ACCEPTED', betId: 'o1' })
    expect(provider.capabilities().placeOrder.status).toBe('SUPPORTED')
  })

  it('96EX: an answer to an order in an unknown format → UNKNOWN, and no other order until a restart', async () => {
    const posts: string[] = []
    m.ex.requestJson.mockImplementation(async (url: string, options?: { method?: string }) => {
      if (options?.method === 'POST') { posts.push(url); return ok({ result: { offer: 1 } }) }
      return ok({ content: [] })
    })
    const provider = new Ex96Provider({ sleep })
    expect(await provider.placeBet(order())).toMatchObject({ status: 'UNKNOWN' })
    expect(await provider.placeBet(order())).toMatchObject(REFUSED)
    expect(posts).toHaveLength(1)
  })

  it('a refusal of the house in its own words is not a change of format', async () => {
    m.ex.requestJson.mockImplementation(async (_url: string, options?: { method?: string }) => ok(options?.method === 'POST' ? { message: 'Market suspended' } : { content: [] }))
    const provider = new Ex96Provider({ sleep })
    expect(await provider.placeBet(order())).toMatchObject({ status: 'UNKNOWN' })
    expect(provider.capabilities().placeOrder.status).toBe('SUPPORTED')
  })

  it('Betional: a settled result without its amount → settledResult and orders BLOCKED, nothing booked', async () => {
    const calls: string[] = []
    m.bt.fetchJson.mockImplementation(async (url: string, options?: { method?: string }) => {
      if (options?.method === 'POST') calls.push(url)
      return ok(url === '/api/positions' ? { settled: [{ offerId: 'o1', result: 5 }] } : [])
    })
    const provider = new BetionalProvider({ sleep })
    expect(await provider.readSettledProfit('o1')).toBeNull()
    expect(provider.capabilities().settledResult.status).toBe('BLOCKED')
    expect(await provider.placeBet(order({ marketId: 'ev1|mk1', selectionId: 'r1' }))).toMatchObject(REFUSED)
    expect(calls).toEqual([])
  })

  it('Betfair: an order without its state → nothing is sent', async () => {
    const sent = vi.spyOn(betfairApiExecutor, 'sendMutationOnce')
    const read = vi.spyOn(betfairApiExecutor, 'fetchWithSession').mockResolvedValue(ok([{ marketId: '1.9', selections: [{ selectionId: 10, orders: [{ betId: '1:7' }] }] }]))
    await betfairApiExecutor.getMarketPositionViews(null, ['1.9'])
    const provider = new BetfairProvider()
    expect(provider.capabilities().orderStatus.status).toBe('BLOCKED')
    expect(await provider.placeBet(order())).toMatchObject(REFUSED)
    expect(sent).not.toHaveBeenCalled()
    sent.mockRestore(); read.mockRestore()
  })

  it('the simulator does not take prices in an unknown format for "no offers"', async () => {
    const read = vi.spyOn(betfairApiExecutor, 'fetchWithSession').mockResolvedValue(ok({ eventTypes: [{ eventNodes: [{ marketNodes: [{ marketId: '1.9', state: { status: 'OPEN' }, runners: [{ selectionId: 10, prices: {} }] }] }] }] }))
    await expect(new BetfairProvider().getMarketData('1.9')).rejects.toMatchObject({ kind: 'DATA_UNAVAILABLE', message: expect.stringContaining('formato') })
    read.mockRestore()
    const network = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ id: 'ev1', markets: { mk1: { id: 'mk1', name: 'M', marketType: 'T', status: 'open', runners: { r1: { id: 'r1', name: 'A', back: {} } } } } })))
    await expect(new BetionalProvider({ sleep }).getMarketData('ev1|mk1')).rejects.toMatchObject({ kind: 'DATA_UNAVAILABLE', message: expect.stringContaining('formato') })
    network.mockRestore()
  })

  it('Betfair balance: the first address without it is no error if another gives it', async () => {
    const answers = [ok({}), ok({ availableToBetBalance: 12.5 })]
    const read = vi.spyOn(betfairApiExecutor, 'fetchWithSession').mockImplementation(async () => answers.shift() ?? ok({}))
    expect(await betfairApiExecutor.getBalance(null)).toBe(12.5)
    expect(schemaGuard.drifts('betfair')).toEqual([])
    expect(await betfairApiExecutor.getBalance(null)).toBe(0)
    expect(schemaGuard.drifts('betfair')).toEqual([{ endpoint: 'wallets', fields: ['saldo'] }])
    read.mockRestore()
  })
})

describe('every answer that the adapters interpret is judged', () => {
  const blocked = (house: RecordableHouse) => schemaGuard.drifts(house).map((item) => item.endpoint)
  const eventFor = (runner: object) => ({ id: 'ev1', markets: { m1: { id: 'mk1', name: 'M', status: 'open', runners: { a: { id: 'r1', name: 'A', ...runner } } } } })

  it('96EX: currency, balance, settled offers and cancel', async () => {
    m.ex.requestJson.mockImplementation(async (url: string) => {
      if (url.includes('betsType=won')) return ok({ content: [{ offerId: 'o1' }] })
      if (url.includes('myBets')) return ok({ content: [{ offerId: 'o1', marketId: '1.9', selectionId: 10, side: 'BACK', price: 2, offerState: 'PLACED', sizePlaced: 10, sizeMatched: 0, sizeRemaining: 10 }] })
      return ok({ other: {} })
    })
    const provider = new Ex96Provider({ sleep })
    await provider.connect()
    await provider.getBalance()
    expect(blocked('ex96')).toEqual(['balance', 'currency'])
    await provider.readSettledOffer('o1')
    expect(blocked('ex96')).toContain('settledOffers')
    expect(await provider.cancelBet('o1')).toBe(false)
    expect(blocked('ex96')).toEqual(['balance', 'cancel', 'currency', 'settledOffers'])
  })

  it('96EX: event and tabs, three in a row', async () => {
    m.ex.requestJson.mockImplementation(async (url: string) => ok(url.includes('/tabs/') ? [{ catalogues: [] }] : { marketCatalogues: [{ id: 1 }] }))
    m.ex.evaluateInExchange.mockResolvedValue({ fresh: [], stale: [] })
    for (let i = 0; i < 3; i++) await new Ex96Provider({ sleep }).getMarkets('g1').catch(() => [])
    expect(blocked('ex96')).toEqual(['event', 'eventTabs'])
  })

  it('Betional: an answer to an order in an unknown format', async () => {
    m.bt.fetchJson.mockImplementation(async (_url: string, options?: { method?: string }) => ok(options?.method === 'POST' ? { result: 1 } : []))
    expect(await new BetionalProvider({ sleep }).placeBet(order({ marketId: 'ev1|mk1', selectionId: 'r1' }))).toMatchObject({ status: 'UNKNOWN' })
    expect(blocked('betional')).toEqual(['place'])
  })

  it('Betional balance: wrong only without either address, and either lifts it', async () => {
    let client: object = {}
    m.bt.fetchJson.mockImplementation(async (url: string) => ok(url === '/api/wallet/balance' ? { value: 1 } : client))
    await new BetionalProvider({ sleep }).getBalance()
    expect(blocked('betional')).toEqual(['wallet'])
    client = { balance: '7.5' }
    expect(await new BetionalProvider({ sleep }).getBalance()).toBe(7.5)
    expect(blocked('betional')).toEqual([])
    schemaGuard.observe('betional', 'wallet', {})
    m.bt.fetchJson.mockImplementation(async () => ok({ amount: 3 }))
    expect(await new BetionalProvider({ sleep }).getBalance()).toBe(3)
    expect(blocked('betional')).toEqual([])
  })

  it('Betional: the signal still reads an event in a format that has changed, as before', async () => {
    const network = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(eventFor({}))))
    try {
      expect(await new BetionalProvider({ sleep }).getMarkets('g1')).toBeInstanceOf(Array)
      for (let i = 0; i < 2; i++) await new BetionalProvider({ sleep }).getMarkets('g1')
      expect(blocked('betional')).toEqual(['event'])
    } finally { network.mockRestore() }
  })

  it('Betfair: catalogue, search of the orders, answer to an order; the balance that comes back lifts', async () => {
    let answer: unknown = { other: 1 }
    const read = vi.spyOn(betfairApiExecutor, 'fetchWithSession').mockImplementation(async () => ok(answer))
    const sent = vi.spyOn(betfairApiExecutor, 'sendMutationOnce').mockResolvedValue({ ...ok({ other: 1 }), transport: 'page' } as never)
    try {
      expect(await betfairApiExecutor.placeBet(null, order())).toMatchObject({ status: 'UNKNOWN' })
      expect(blocked('betfair')).toEqual(['place'])
      expect(sent).toHaveBeenCalledOnce()
      await betfairApiExecutor.searchOrders(null, '1:7')
      expect(blocked('betfair')).toEqual(['place', 'searchOrders'])
      for (let i = 0; i < 3; i++) await betfairApiExecutor.getMarketsForEvent(null, '7')
      expect(blocked('betfair')).toEqual(['catalogue', 'place', 'searchOrders'])
      await betfairApiExecutor.getBalance(null)
      expect(blocked('betfair')).toContain('wallets')
      answer = { availableToBetBalance: 4 }
      await betfairApiExecutor.getBalance(null)
      expect(blocked('betfair')).not.toContain('wallets')
    } finally { read.mockRestore(); sent.mockRestore() }
  })

  it('a capability that the house never had does not become BLOCKED', () => {
    schemaGuard.observe('ex96', 'balance', {})
    const declared = new Ex96Provider({ sleep }).capabilities()
    const none = { ...declared, balance: { status: 'UNSUPPORTED', note: 'x' } } as typeof declared
    expect(schemaGuard.capabilities('ex96', none).balance).toEqual({ status: 'UNSUPPORTED', note: 'x' })
  })
})

describe('shape', () => {
  it('empty text is neither an amount nor an identifier; the second name counts when the first is null', () => {
    const shape: Shape = { fields: { id: 'id', 'a|b': 'amount' } }
    expect(violations(shape, { id: 'x', a: null, b: '2' })).toEqual([])
    expect(violations(shape, { id: ' ', a: '' })).toEqual(['a|b', 'id'])
    expect(violations(shape, { id: 0, a: 'two' })).toEqual(['a|b'])
  })
})

describe('registry', () => {
  it('finds the address of an observed request', () => {
    const of = (house: RecordableHouse, method: string, url: string) => endpointOf(house, method, url)
    expect(of('ex96', 'GET', 'https://ex.96ex.one/customer/api/myBets?page=0&betsType=unmatched')).toBe('openOffers')
    expect(of('ex96', 'GET', 'https://ex.96ex.one/customer/api/myBets?page=0&betsType=won&betsType=lost')).toBe('settledOffers')
    expect(of('ex96', 'GET', 'https://ex.96ex.one/customer/api/event/details/123')).toBe('event')
    expect(of('betional', 'GET', 'https://exchange-api.betional.com/api/events/ab?marketIds=x')).toBe('eventPrices')
    expect(of('betional', 'POST', 'https://betional.com/api/orders')).toBe('place')
    expect(of('betional', 'GET', 'https://betional.com/api/ordersX')).toBeUndefined()
    expect(of('betfair', 'GET', 'https://etx.betfair.bet.br/www/etx-json-rpc')).toBeUndefined()
  })
})
