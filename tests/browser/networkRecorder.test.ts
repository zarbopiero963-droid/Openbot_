import { EventEmitter } from 'events'
import type { Page } from 'puppeteer-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_RECORDING_MS, NetworkRecorder } from '../../src/browser/NetworkRecorder'
import type { RecordableHouse } from '../../src/types/index'
import { MASK } from '../../src/secrets/redact'

// RC-G03: the recorder with a page whose DevTools session is a stub. No browser and no network (level 1).
// Short on purpose: the shape alone does not give them away.
const CANARY = {
  cookie: 'k7Qx-cookie-91', setCookie: 'k7Qx-setck-92', bearer: 'k7Qx.bearer.93', apiKey: 'k7Qx-apikey-94', csrf: 'k7Qx-csrf-95',
  password: 'canaryPassword', user: 'canary.user97', email: 'canary98@example.com', cpf: '123.456.789-09', account: '900112233', ip: '203.0.113.77', query: 'k7Qx-query-99'
}

class Session extends EventEmitter {
  sent: string[] = []
  bodies: Record<string, { body?: string; base64Encoded?: boolean } | Error> = {}
  detached = 0
  fail = false
  async send(method: string, params?: { requestId: string }) {
    this.sent.push(method)
    if (this.fail) throw new Error('Target closed')
    if (method !== 'Network.getResponseBody') return {}
    const body = this.bodies[params!.requestId]
    if (!body || body instanceof Error) throw body ?? new Error('No resource with given identifier found')
    return body
  }
  async detach() { this.detached++ }
}
class FakePage extends EventEmitter {
  session = new Session()
  chrome = new EventEmitter()
  browser() { return this.chrome }
  async createCDPSession() { return this.session }
}

let page: FakePage
let recorder: NetworkRecorder
const flush = () => new Promise<void>((resolve) => { setImmediate(resolve) })
const start = (house: RecordableHouse = 'betional', label?: string) => recorder.start(house, page as unknown as Page, label)
const emit = (event: string, params: object) => page.session.emit(`Network.${event}`, params)

interface Exchange { method?: string; headers?: object; postData?: string; status?: number; answer?: unknown; type?: string; responseHeaders?: object }
async function http(id: string, url: string, x: Exchange = {}) {
  emit('requestWillBeSent', { requestId: id, request: { url, method: x.method ?? 'GET', headers: x.headers ?? {}, postData: x.postData } })
  emit('responseReceived', { requestId: id, response: { status: x.status ?? 200, mimeType: x.type ?? 'application/json', headers: x.responseHeaders ?? {} } })
  page.session.bodies[id] = { body: typeof x.answer === 'string' ? x.answer : JSON.stringify(x.answer ?? {}) }
  emit('loadingFinished', { requestId: id })
  await flush()
}

beforeEach(() => { page = new FakePage(); recorder = new NetworkRecorder() })
afterEach(async () => { await recorder.stop(); vi.useRealTimers() })

describe('recording', () => {
  it('records nothing until the user asks, and only listens', async () => {
    expect(recorder.getStatus()).toMatchObject({ recording: false, entryCount: 0 })
    expect(() => recorder.addMarker('x')).toThrow('Nenhuma gravação')
    expect(() => recorder.report()).toThrow('Nenhuma gravação')
    await start()
    await http('1', 'https://betional.com/api/orders?limit=100', { answer: { orders: [{ id: 'a1', odds: 2.02 }] } })
    expect([...new Set(page.session.sent)]).toEqual(['Network.enable', 'Network.getResponseBody'])
    expect(recorder.getEntries()).toMatchObject([{ seq: 0, kind: 'http', method: 'GET', url: 'https://betional.com/api/orders?limit=100', statusCode: 200, operationType: 'openBets', responseBody: { orders: [{ id: 'a1', odds: 2.02 }] } }])
  })

  it('one recording at a time; after the stop nothing more is received', async () => {
    const first = start()
    await expect(start()).rejects.toThrow('andamento')
    await first
    await expect(start()).rejects.toThrow('andamento')
    await recorder.stop()
    expect(page.session.detached).toBe(1)
    await http('1', 'https://betional.com/api/orders')
    expect(recorder.getStatus()).toMatchObject({ recording: false, entryCount: 0 })
    expect(page.listenerCount('close') + page.chrome.listenerCount('disconnected')).toBe(0)
  })

  it('an answer that arrives after the stop is not added', async () => {
    await start()
    emit('requestWillBeSent', { requestId: '1', request: { url: 'https://betional.com/api/a', method: 'GET' } })
    page.session.bodies['1'] = { body: '{}' }
    emit('loadingFinished', { requestId: '1' })
    const stopped = recorder.stop()
    await flush(); await stopped
    expect(recorder.getEntries()).toEqual([])
  })

  it('a start that fails leaves nothing behind', async () => {
    page.session.fail = true
    await expect(start()).rejects.toThrow('Target closed')
    expect(recorder.isRecording()).toBe(false)
    expect(page.session.detached).toBe(1)
    page.session.fail = false
    await start()
    expect(recorder.isRecording()).toBe(true)
  })

  it('Chrome closed while the recording was starting: not started, nothing left open', async () => {
    const enable = page.session.send.bind(page.session)
    page.session.send = async (method: string, params?: { requestId: string }) => { page.emit('close'); return enable(method, params) }
    await expect(start()).rejects.toThrow('Gravação não iniciada: o Chrome da casa foi fechado')
    expect(page.session.detached).toBe(1)
    expect(recorder.getStatus()).toMatchObject({ recording: false, entryCount: 0 })
  })

  it('only the domains of the house, https or wss, without the static files', async () => {
    await start()
    for (const [id, url] of ['https://ads.example/api', 'https://betional.com.evil.example/api', 'http://betional.com/api', 'https://betional.com/app.js', 'https://ex.96ex.one/customer/api/x', 'data:text/plain,x'].entries())
      await http(String(id), url)
    expect(recorder.getEntries()).toEqual([])
    await http('ok', 'https://api.betional.com/v1')
    expect(recorder.getEntries()).toHaveLength(1)
  })

  it('Chrome closed: ends by itself and what was recorded stays', async () => {
    for (const close of [() => page.emit('close'), () => page.chrome.emit('disconnected')]) {
      await start()
      await http('1', 'https://betional.com/api/a')
      close()
      expect(recorder.getStatus()).toMatchObject({ recording: false, entryCount: 1, stoppedBecause: 'o Chrome da casa foi fechado' })
      await flush()
    }
  })

  it('a forgotten recording ends after two hours', async () => {
    vi.useFakeTimers()
    await start()
    await vi.advanceTimersByTimeAsync(MAX_RECORDING_MS - 1)
    expect(recorder.isRecording()).toBe(true)
    await vi.advanceTimersByTimeAsync(1)
    expect(recorder.getStatus()).toMatchObject({ recording: false, stoppedBecause: 'limite de 2 horas' })
  })

  it('keeps the newest entries and says how many it dropped', async () => {
    await start()
    for (let i = 0; i < 1005; i++) recorder.addMarker(`m${i}`)
    expect(recorder.getStatus()).toMatchObject({ entryCount: 1000, dropped: 5 })
    expect(recorder.getEntries()[0].markerLabel).toBe('m5')
  })

  it('is limited in size too', async () => {
    await start()
    const answer = { list: Array.from({ length: 900 }, (_, i) => `row ${i} ${'x'.repeat(100)}`) }
    for (let i = 0; i < 300; i++) await http(String(i), 'https://betional.com/api/list', { answer })
    const { entryCount, dropped } = recorder.getStatus()
    expect(dropped).toBeGreaterThan(0)
    expect(entryCount + dropped).toBe(300)
    expect(JSON.stringify(recorder.report()).length).toBeLessThan(20_100_000)
  }, 60_000)

  it('clear: a recording in progress goes on from nothing; an ended one is forgotten', async () => {
    await start()
    recorder.addMarker('a'); recorder.clear()
    expect(recorder.getStatus()).toMatchObject({ recording: true, entryCount: 0 })
    recorder.addMarker('b'); await recorder.stop(); recorder.clear()
    expect(recorder.getStatus()).toMatchObject({ recording: false, entryCount: 0 })
    expect(recorder.getStatus().house).toBeUndefined()
  })

  it('discard: stops and forgets, for the change of house', async () => {
    await start(); recorder.addMarker('a'); await recorder.discard()
    expect(recorder.getStatus()).toMatchObject({ recording: false, entryCount: 0 })
  })

  it.each(['stop', 'discard'] as const)('%s while starting: the recording does not start', async (how) => {
    const enable = page.session.send.bind(page.session)
    let enabled = () => {}
    page.session.send = async (method, params) => { await new Promise<void>((resolve) => { enabled = resolve }); return enable(method, params) }
    const starting = expect(start()).rejects.toThrow('Gravação não iniciada: parada antes de começar')
    await flush()
    await recorder[how]()
    enabled(); await starting
    expect(page.session.detached).toBe(1)
    expect(recorder.getStatus()).toMatchObject({ recording: false, entryCount: 0 })
    page.session.send = enable
    await start()
    expect(recorder.isRecording()).toBe(true)
  })

  it('discard takes effect at once, before the browser answers', async () => {
    await start()
    page.session.detach = () => new Promise(() => {})
    void recorder.discard()
    expect(recorder.getStatus()).toMatchObject({ recording: false, entryCount: 0 })
    expect(recorder.getStatus().house).toBeUndefined()
  })

  it('reading does not hold the application, with the most entries and cookies that change at every answer', async () => {
    await start()
    const answer = { rows: Array.from({ length: 200 }, (_, i) => ({ id: i, name: `runner ${i} of the market`, price: 2.02, note: 'open for all' })) }
    for (let i = 0; i < 1000; i++) await http(String(i), 'https://betional.com/api/list', { answer, responseHeaders: { 'Set-Cookie': `a=cookieA${i}x${i * 7919}q\nb=cookieB${i}x${i * 104729}q` } })
    expect(recorder.getStatus().entryCount).toBe(1000)
    const from = performance.now()
    expect(JSON.stringify(recorder.report()).length).toBeGreaterThan(14_000_000)
    expect(performance.now() - from).toBeLessThan(3000)
    expect(recorder.shownEntries()).toHaveLength(80)
    expect(recorder.shownEntries().at(-1)!.seq).toBe(999)
  }, 60_000)

  it('too many different secrets: the recording ends, and none is forgotten', async () => {
    await start()
    const secret = (i: number) => `s${i}ecret${i}`
    for (let i = 0; i < 18; i++) await http(String(i), 'https://betional.com/api/a', { method: 'POST', postData: JSON.stringify({ tokens: Array.from({ length: 3000 }, (_, k) => secret(i * 3000 + k)) }), answer: { echo: secret(0) } })
    expect(recorder.getStatus()).toMatchObject({ recording: false, stoppedBecause: 'limite de valores sensíveis' })
    expect(JSON.stringify(recorder.report())).not.toContain(secret(0))
  })

  it('a marker and an error are redacted by their shape too', async () => {
    await start()
    recorder.addMarker('of someone@example.com')
    emit('requestWillBeSent', { requestId: 'e', request: { url: 'https://betional.com/api/a', method: 'GET' } })
    emit('loadingFailed', { requestId: 'e', errorText: 'failed someone@example.com' })
    expect(recorder.getEntries()).toMatchObject([{ markerLabel: `of ${MASK}` }, { error: `failed ${MASK}` }])
  })

  it('nothing is learnt from the other sites called by the page', async () => {
    await start()
    emit('requestWillBeSent', { requestId: 'ads', request: { url: 'https://ads.example/x', method: 'GET' } })
    emit('responseReceivedExtraInfo', { requestId: 'ads', headers: { 'set-cookie': 'a=ordinary-text-9' } })
    emit('loadingFinished', { requestId: 'ads' })
    emit('webSocketHandshakeResponseReceived', { requestId: 'chat', response: { status: 101, headers: { 'Set-Cookie': 'a=ordinary-text-9' } } })
    await http('1', 'https://betional.com/api/a', { answer: { note: 'ordinary-text-9' } })
    expect(recorder.getEntries()).toMatchObject([{ responseBody: { note: 'ordinary-text-9' } }])
    // Another site that sends back to the house, with the same id.
    emit('requestWillBeSent', { requestId: 'back', request: { url: 'https://pay.example/x', method: 'GET' } })
    emit('requestWillBeSent', { requestId: 'back', request: { url: 'https://betional.com/api/back', method: 'GET' }, redirectResponse: { status: 302 } })
    emit('loadingFinished', { requestId: 'back' }); await flush()
    expect(recorder.getEntries()[1]).toMatchObject({ url: 'https://betional.com/api/back' })
  })

  it('an unexpected event does not stop the recording', async () => {
    await start()
    emit('requestWillBeSent', { requestId: '1' })
    await http('2', 'https://betional.com/api/a')
    expect(recorder.getStatus()).toMatchObject({ recording: true, entryCount: 1, dropped: 1 })
  })
})

describe('HTTP', () => {
  it('order of departure, errors, redirect, missing answer, form, text', async () => {
    await start()
    const send = (id: string, path: string, more: object = {}, over: object = {}) => emit('requestWillBeSent', { requestId: id, request: { url: `https://betional.com${path}`, method: 'GET', ...more }, ...over })
    send('slow', '/api/slow')
    await http('fast', 'https://betional.com/api/fast')
    emit('loadingFailed', { requestId: 'slow', errorText: 'net::ERR_TIMED_OUT' })
    expect(recorder.getEntries().map(({ seq, url, error }) => [seq, url, error])).toEqual([[1, 'https://betional.com/api/fast', undefined], [0, 'https://betional.com/api/slow', 'net::ERR_TIMED_OUT']])
    send('r', '/api/old')
    send('r', '/api/new', {}, { redirectResponse: { status: 302, headers: { Location: 'https://betional.com/api/new?token=x' } } })
    emit('loadingFinished', { requestId: 'r' })
    await flush()
    expect(recorder.getEntries().slice(2)).toMatchObject([
      { url: 'https://betional.com/api/old', statusCode: 302, responseHeaders: { location: MASK }, responseBodyNote: 'empty' },
      { url: 'https://betional.com/api/new', responseBodyNote: 'unavailable' }
    ])
    await http('form', 'https://betional.com/api/f', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, postData: 'market=1.23&token=abc&q=a+b', answer: '<html>any text</html>', type: 'text/html' })
    expect(recorder.getEntries().at(-1)).toMatchObject({ requestBody: `market=1.23&token=${MASK}&q=a%20b`, responseBodyNote: 'omitted' })
    expect(recorder.getEntries().at(-1)!.responseBody).toBeUndefined()
    send('big', '/api/upload', { method: 'POST', hasPostData: true })
    page.session.bodies.big = { body: Buffer.from('{"é":1}').toString('base64'), base64Encoded: true }
    emit('loadingFinished', { requestId: 'big' }); await flush()
    expect(recorder.getEntries().at(-1)).toMatchObject({ requestBodyNote: 'unavailable', responseBody: { é: 1 } })
  })

  it('a long list is shortened and still valid; an enormous answer is not read', async () => {
    await start()
    await http('1', 'https://betional.com/api/list', { answer: { rows: Array.from({ length: 9000 }, (_, id) => ({ id, name: 'x y z' })) } })
    const [entry] = recorder.getEntries()
    expect(entry.responseBodyNote).toBe('shortened')
    expect((entry.responseBody as { rows: unknown[] }).rows).toHaveLength(50)
    await http('2', 'https://betional.com/api/list', { answer: { rows: Array.from({ length: 300_000 }, () => 'a word or two more') } })
    expect(recorder.getEntries()[1].responseBodyNote).toBe('omitted')
  })
})

describe('WebSocket', () => {
  const url = `wss://ex.96ex.one/customer/ws/multiple-market-prices/017/0d5b8a36-1111-4222-8333-444455556666/websocket?token=${CANARY.query}`
  const frame = (event: 'Sent' | 'Received', payloadData: string, opcode = 1, requestId = 'w') => emit(`webSocketFrame${event}`, { requestId, response: { opcode, payloadData } })

  it('connection, subscription, messages, heartbeat, error, close and reconnection', async () => {
    await start('ex96')
    emit('webSocketCreated', { requestId: 'other', url: 'wss://chat.example/ws' })
    frame('Received', '{"a":1}', 1, 'other')
    emit('webSocketCreated', { requestId: 'w', url })
    emit('webSocketHandshakeResponseReceived', { requestId: 'w', response: { status: 101, headers: { Upgrade: 'websocket', 'Set-Cookie': `s=${CANARY.setCookie}` }, requestHeaders: { Cookie: `s=${CANARY.cookie}` } } })
    frame('Received', 'o')
    frame('Sent', JSON.stringify([JSON.stringify([{ marketId: '1.5', eventId: '3', accessToken: CANARY.bearer }])]))
    frame('Received', 'h')
    frame('Received', `a${JSON.stringify([JSON.stringify({ id: '1.5', echo: CANARY.cookie, rc: [{ bdatb: [[0, 2.02, 50]] }] })])}`)
    frame('Received', '{"a":1}', 2)
    frame('Received', 'some words')
    emit('webSocketFrameError', { requestId: 'w', errorMessage: 'failed token=never-seen' })
    emit('webSocketClosed', { requestId: 'w' })
    frame('Received', 'h')
    emit('webSocketCreated', { requestId: 'w2', url })
    emit('webSocketClosed', { requestId: 'w2' })
    const entries = recorder.getEntries()
    expect(entries.map(({ requestId, frame: kind }) => `${requestId} ${kind}`)).toEqual(['w open', 'w received', 'w sent', 'w received', 'w received', 'w received', 'w received', 'w error', 'w closed', 'w2 closed'])
    expect(entries[2].requestBody).toEqual([JSON.stringify([{ marketId: '1.5', eventId: '3', accessToken: MASK }])])
    expect(entries[4].responseBody).toBe(`a${JSON.stringify([JSON.stringify({ id: '1.5', echo: MASK, rc: [{ bdatb: [[0, 2.02, 50]] }] })])}`)
    expect(entries.slice(5, 7).map((entry) => entry.responseBodyNote)).toEqual(['omitted', 'omitted'])
    const text = JSON.stringify(entries)
    for (const secret of ['never-seen', ...Object.values(CANARY), '0d5b8a36']) expect(text).not.toContain(secret)
  })

  it('no more than 300 frames of a connection, and the end is always there', async () => {
    await start('ex96')
    emit('webSocketCreated', { requestId: 'w', url })
    for (let i = 0; i < 310; i++) frame('Received', 'h')
    emit('webSocketClosed', { requestId: 'w' })
    expect(recorder.getStatus()).toMatchObject({ entryCount: 301, dropped: 10 })
  })
})

describe('T-G03-01 — no secret in any output', () => {
  it('in every place where one may be, 100%', async () => {
    // What the interface is told: only that something was added.
    const live: unknown[] = []
    recorder.subscribe((...told: unknown[]) => live.push(told))
    await start('betional', `label ${CANARY.apiKey}`)
    // Repeated before it is known to be a secret.
    await http('early', 'https://betional.com/api/echo', { answer: { note: `x ${CANARY.cookie} y`, n: Number(CANARY.account) } })
    emit('requestWillBeSentExtraInfo', { requestId: '1', headers: { Cookie: `a=1; sid=${CANARY.cookie}`, 'X-Other': CANARY.csrf } })
    emit('responseReceivedExtraInfo', { requestId: '1', headers: { 'set-cookie': `sid=${CANARY.setCookie}; Path=/\nb=2` } })
    await http('1', `https://user:${CANARY.password}@betional.com/u/${CANARY.email}/x?access_token=${CANARY.query}&email=${encodeURIComponent(CANARY.email)}&page=2&code=${CANARY.query}#id_token=${CANARY.query}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${CANARY.bearer}`, 'X-Api-Key': CANARY.apiKey, 'X-CSRF': CANARY.csrf, 'Content-Type': 'application/json' },
      postData: JSON.stringify({ stake: 2, csrfToken: CANARY.csrf, user: { name: CANARY.user, id: Number(CANARY.account) }, nested: JSON.stringify({ apiKey: CANARY.apiKey }), headers: [{ name: 'authorization', value: CANARY.bearer }, ['cookie', CANARY.cookie]] }),
      responseHeaders: { 'X-Session': CANARY.setCookie, 'Content-Type': 'application/json', 'X-RateLimit-Remaining': '9' },
      answer: { accountId: CANARY.account, username: CANARY.user, clientIp: CANARY.ip, balance: 12.5, free: `cpf ${CANARY.cpf} from ${CANARY.ip}, ${CANARY.email}, ${CANARY.setCookie}`, n: Number(CANARY.account), [CANARY.email]: 1 }
    })
    await http('login', 'https://betional.com/api/auth/login', { method: 'POST', postData: JSON.stringify({ u: CANARY.user, password: CANARY.password }), answer: { hello: CANARY.user } })
    await http('after', 'https://betional.com/api/echo', { answer: { note: `your password is ${CANARY.password}`, plain: CANARY.bearer } })
    emit('requestWillBeSent', { requestId: 'f', request: { url: 'https://betional.com/api/x', method: 'GET' } })
    emit('loadingFailed', { requestId: 'f', errorText: `failed ${CANARY.apiKey}` })
    recorder.addMarker(`mine ${CANARY.cookie}`)
    const report = recorder.report()
    const outputs = [JSON.stringify(report), JSON.stringify(recorder.getEntries()), JSON.stringify(recorder.shownEntries()), JSON.stringify(recorder.getStatus()), JSON.stringify(live)]
    for (const output of outputs) for (const secret of Object.values(CANARY)) expect(output).not.toContain(secret)
    // T-G04-FU-01: the file says what it does not hold.
    expect(report.notRecorded).toEqual(['workers', 'frames of other sites', 'other tabs'])
    // What describes the interface of the house is still there.
    expect(report.entries[1]).toMatchObject({
      url: `https://betional.com/u/${MASK}/x?access_token=${MASK}&email=${MASK}&page=2&code=${MASK}`, method: 'POST', operationType: 'other',
      requestHeaders: { authorization: `Bearer ${MASK}`, 'x-api-key': MASK, cookie: MASK, 'content-type': 'application/json' }, requestBody: { stake: 2 },
      responseHeaders: { 'x-ratelimit-remaining': '9', 'set-cookie': MASK }, responseBody: { balance: 12.5 }
    })
    expect(report.entries[2]).toMatchObject({ operationType: 'login', requestBodyNote: 'omitted', responseBodyNote: 'omitted', statusCode: 200 })
    expect(report).toMatchObject({ format: 'openbot-network-recording', version: 1, house: 'betional', label: `label ${MASK}` })
  })
})
