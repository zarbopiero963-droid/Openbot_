import { readdirSync, readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it, vi } from 'vitest'
import { parseRecording, replay, type Replay } from '../helpers/networkReplay'
import { NetworkRedactor } from '../../src/browser/networkRedaction'
import type { DiagnosticSessionReport } from '../../src/types/index'

const house = vi.hoisted(() => {
  const state = { replay: null as Replay | null }
  const read = (url: string, options?: object) => state.replay!.fetchJson(url, options)
  return Object.assign(state, { session: { isConnected: () => true, getStatus: () => ({ status: 'connected', opened: true }), fetchJson: read, requestJson: read } })
})
vi.mock('../../src/betional/BetionalSession', () => ({ betionalSession: house.session }))
vi.mock('../../src/ex96/Ex96Session', () => ({ EX96_HOST: 'ex.96ex.one', ex96Session: house.session }))
import { BetionalProvider } from '../../src/betional/BetionalProvider'
import { Ex96Provider } from '../../src/ex96/Ex96Provider'

const FOLDER = join(__dirname, '../fixtures/network')
const read = (name: string) => readFileSync(join(FOLDER, name), 'utf8')
const load = (name: string) => parseRecording(read(`${name}-synthetic.json`))

describe('fixtures', () => {
  const files = readdirSync(FOLDER)
  it('one for each house', () => { expect(files.sort()).toEqual(['betfair-synthetic.json', 'betional-synthetic.json', 'ex96-synthetic.json']) })

  // Acceptance of RC-G03: 0 secrets. The redaction finds nothing left to hide in any of them.
  it.each(files)('%s holds no secret', (name) => {
    const report = parseRecording(read(name))
    const redactor = new NetworkRedactor()
    for (const entry of report.entries) {
      expect(redactor.url(entry.url || 'https://x.example/').replaceAll('%20', ' ')).toBe(entry.url || 'https://x.example/')
      for (const headers of [entry.requestHeaders, entry.responseHeaders]) expect(redactor.headers(headers)).toEqual(headers ?? {})
      for (const body of [entry.requestBody, entry.responseBody]) expect(redactor.value(body)).toEqual(body)
      if (entry.error) expect(redactor.text(entry.error)).toBe(entry.error)
    }
  })

  it('the scan finds a secret (counter-proof)', () => {
    const redactor = new NetworkRedactor()
    expect(redactor.headers({ cookie: 'a=b' })).not.toEqual({ cookie: 'a=b' })
    expect(redactor.value({ user: { email: 'x' } })).not.toEqual({ user: { email: 'x' } })
  })
})

describe('T-G03-02 — replay', () => {
  it('two replays of the same file give the same answers, in the order of the recording', async () => {
    const run = async () => {
      const recorded = replay(load('betional'))
      const answers = [await recorded.fetchJson('/api/wallet/balance'), await recorded.fetchJson('/api/orders?ids=offer-3'), await recorded.fetchJson('/api/wallet/balance'), await recorded.fetchJson('/api/orders?ids=offer-4')]
      return { answers, unused: recorded.unused() }
    }
    const first = await run()
    expect(first.answers).toEqual([
      { ok: true, status: 200, data: { amount: 120.5, currency: 'USD' } }, { ok: false, status: 401, data: { error: 'UNAUTHORIZED' } },
      { ok: true, status: 200, data: { amount: 118.5, currency: 'USD' } }, { ok: false, error: 'net::ERR_TIMED_OUT' }
    ])
    expect(first.unused).toEqual(['GET https://betional.com/api/positions'])
    expect(await run()).toEqual(first)
  })

  it('what was not recorded is an error: another address, method or body, once more than recorded, an answer left out', async () => {
    const ex96 = replay(load('ex96'))
    await expect(ex96.fetchJson('/customer/api/other')).rejects.toThrow('Not in the recording')
    await expect(ex96.fetchJson('/customer/api/currency', { method: 'POST' })).rejects.toThrow('Not in the recording')
    await expect(ex96.fetchJson('/customer/api/cancelBets', { method: 'POST', body: { '1.9': [{ offerId: 8 }] } })).rejects.toThrow('Not in the recording')
    expect((await ex96.fetchJson('/customer/api/cancelBets', { method: 'POST', body: { '1.9': [{ offerId: 7 }] } })).status).toBe(429)
    await ex96.fetchJson('/customer/api/currency')
    await expect(ex96.fetchJson('/customer/api/currency')).rejects.toThrow('Not in the recording')
    await expect(replay(load('betfair')).fetchJson('https://identitysso.betfair.bet.br/api/login', { method: 'POST' })).rejects.toThrow('not recorded (omitted)')
  })

  it('masked parts and the order of the parameters do not matter', async () => {
    const answer = await replay(load('betfair')).fetchJson('https://ero.betfair.bet.br/www/sports/exchange/readonly/v1/bymarket?types=EX_BEST_OFFERS&marketIds=1.234&_ak=anything')
    expect(answer.status).toBe(200)
  })

  it('the frames of a WebSocket, in order', () => {
    const frames = replay(load('ex96')).frames('/multiple-market-prices/')
    expect(frames.map((item) => item.frame)).toEqual(['open', 'received', 'sent', 'received', 'received', 'closed'])
    const [message] = JSON.parse(String(frames[4].data).slice(1)) as string[]
    expect(JSON.parse(message).rc[0].bdatb).toEqual([{ index: 0, odds: 2.1, amount: 10 }])
  })

  it('a file that is not a recording, or of another version, is refused', () => {
    expect(() => parseRecording('{}')).toThrow('Not a network recording')
    expect(() => parseRecording('null')).toThrow('Not a network recording')
    const report = load('ex96') as DiagnosticSessionReport & { version: number }
    expect(() => parseRecording(JSON.stringify({ ...report, version: 2 }))).toThrow('Version 2')
    expect(() => parseRecording(JSON.stringify({ ...report, entries: undefined }))).toThrow('without entries')
  })

  it('the code of the providers reads the recorded answers, without network', async () => {
    const network = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network'))
    house.replay = replay(load('betional'))
    const betional = new BetionalProvider()
    expect(await betional.getBalance()).toBe(120.5)
    expect(await betional.readSettledProfit('offer-1')).toBe(1.91)
    house.replay = replay(load('ex96'))
    const ex96 = new Ex96Provider({ sleep: async () => {} })
    expect(await ex96.getBalance()).toBe(42.25)
    expect(network).not.toHaveBeenCalled()
    network.mockRestore()
  })
})
