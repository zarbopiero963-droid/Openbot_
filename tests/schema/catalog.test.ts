// RC-G04, evidence level 1: synthetic recordings, no network.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { DiagnosticNetworkEntry, DiagnosticSessionReport, RecordableHouse } from '../../src/types/index'
import { catalogOf, textsToReview } from '../../src/schema/catalog'
import { NetworkRedactor } from '../../src/browser/networkRedaction'
import { parseRecording } from '../helpers/networkReplay'

const FIXTURES = join(__dirname, '../fixtures/network')
const REVIEWED = join(__dirname, '../fixtures/network-reviewed.json')
const fixture = (house: string): DiagnosticSessionReport => parseRecording(readFileSync(join(FIXTURES, `${house}-synthetic.json`), 'utf8'))
let seq = 0
const entry = (over: Partial<DiagnosticNetworkEntry>): DiagnosticNetworkEntry => ({
  id: String(seq), requestId: String(seq), seq: seq++, kind: 'http', timestamp: '', method: 'GET', url: 'https://ex.96ex.one/x', operationType: 'other', statusCode: 200, ...over
}) as DiagnosticNetworkEntry
const recording = (house: RecordableHouse, entries: Array<Partial<DiagnosticNetworkEntry>>, over: Partial<DiagnosticSessionReport> = {}): DiagnosticSessionReport =>
  ({ ...fixture(house), label: '', ...over, entries: entries.map(entry) })

describe('T-G04-02 — discovery on recorded fixtures', () => {
  it.each(['betfair', 'ex96', 'betional'])('%s: same catalogue whatever the order of the entries, and nothing that was not observed', (house) => {
    const report = fixture(house)
    const catalog = catalogOf(report)
    expect(catalog.endpoints.length).toBeGreaterThan(0)
    expect(JSON.stringify(catalogOf(report))).toBe(JSON.stringify(catalog))
    expect(JSON.stringify(catalogOf({ ...report, entries: [...report.entries].reverse() }))).toBe(JSON.stringify(catalog))
    for (const endpoint of catalog.endpoints) {
      const pattern = new RegExp(`^${endpoint.path.split('{}').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^/]+')}$`)
      const observed = report.entries.filter((item) => item.kind !== 'marker' && item.method === endpoint.method && new URL(item.url).hostname === endpoint.host && pattern.test(new URL(item.url).pathname))
      expect(observed.length, endpoint.path).toBeGreaterThan(0)
      expect(endpoint.seen).toBeGreaterThan(0)
      expect(endpoint.changed).toEqual([])
    }
    // Every recorded request is in it, once.
    const http = report.entries.filter((item) => item.kind === 'http').length
    expect(catalog.endpoints.filter((item) => item.channel === 'HTTP').reduce((sum, item) => sum + item.seen, 0)).toBe(http)
    // What the code uses and the recording does not show is listed apart, never as an address found.
    expect(catalog.endpoints.map((item) => item.known).filter((name) => name && catalog.notSeen.includes(name))).toEqual([])
  })

  it('an empty recording gives an empty catalogue', () => {
    expect(catalogOf(recording('ex96', []))).toMatchObject({ endpoints: [], toReview: 0 })
  })

  it('identifiers become {}: one address, not one for each market', () => {
    const { endpoints } = catalogOf(recording('ex96', [
      { url: 'https://ex.96ex.one/customer/api/event/details/111', responseBody: { marketCatalogues: [] } },
      { url: 'https://ex.96ex.one/customer/api/event/details/222', responseBody: { marketCatalogues: [] } },
      { url: 'https://ex.96ex.one/v1/new/ab12cd' }, { url: 'https://ex.96ex.one/v1/new/99' }, { url: 'https://ex.96ex.one/v1/new/***MASKED***' }
    ]))
    expect(endpoints.map(({ path, seen, known }) => ({ path, seen, known }))).toEqual([
      { path: '/customer/api/event/details/{}', seen: 2, known: 'event' }, { path: '/v1/new/{}', seen: 3, known: null }
    ])
  })

  it('the parts that the code knows as variable are {} also without a digit', () => {
    expect(catalogOf(recording('betional', [{ url: 'https://exchange-api.betional.com/api/events/abcdef' }])).endpoints[0]).toMatchObject({ path: '/api/events/{}', known: 'event' })
  })

  it('no value of the recording is in the catalogue', () => {
    const secretish = { url: 'https://ex.96ex.one/a?user=Maria', method: 'POST', requestBody: { name: 'Maria Rossi', stake: 98765 }, responseBody: { 'Maria Rossi': { note: 'saldo de Maria', total: 43210 }, m12: 1 } }
    const text = JSON.stringify(catalogOf(recording('ex96', [secretish, { ...secretish, statusCode: 400, responseBody: { code: 'Maria', error: 'conta de Maria', status: 'NOT_ALLOWED' } }], { label: 'conta de Maria' })))
    expect(text).not.toMatch(/Maria|98765|43210|saldo de/)
    expect(text).toContain('NOT_ALLOWED')
  })

  it('an altered answer is seen offline too', () => {
    const { endpoints } = catalogOf(recording('ex96', [{ url: 'https://ex.96ex.one/customer/api/account/balance', responseBody: { saldo: 1 } }]))
    expect(endpoints[0]).toMatchObject({ known: 'balance', changed: ['avBalance|balance'] })
  })
})

describe('T-G04-03 — analyzer: authentication, pagination, idempotency, errors', () => {
  const only = (over: Partial<DiagnosticNetworkEntry>) => catalogOf(recording('betfair', [over])).endpoints[0]
  const MASKED = '***MASKED***'

  it.each<[string, Partial<DiagnosticNetworkEntry>, string[]]>([
    ['session cookie', { requestHeaders: { cookie: MASKED } }, ['SESSION_COOKIE']],
    ['API key in a header', { requestHeaders: { 'X-Application': MASKED } }, ['API_KEY']],
    ['API key in the address', { url: 'https://ero.betfair.bet.br/a?_ak=***MASKED***' }, ['API_KEY']],
    ['cookie and key', { url: 'https://ero.betfair.bet.br/a?_ak=***MASKED***', requestHeaders: { Cookie: MASKED } }, ['API_KEY', 'SESSION_COOKIE']],
    ['cookie and CSRF', { requestHeaders: { cookie: MASKED, 'x-csrf-token': MASKED } }, ['CSRF_TOKEN', 'SESSION_COOKIE']],
    // As the recorder writes them.
    ['bearer token', { requestHeaders: new NetworkRedactor().headers({ Authorization: 'Bearer abcdefgh12345' }) }, ['BEARER_TOKEN']],
    ['basic', { requestHeaders: new NetworkRedactor().headers({ Authorization: 'Basic dXNlcjpwYXNz' }) }, ['BASIC']],
    ['a scheme that is not known', { requestHeaders: new NetworkRedactor().headers({ Authorization: 'dXNlcjpwYXNz more' }) }, ['AUTHORIZATION']],
    ['session token', { requestHeaders: new NetworkRedactor().headers({ 'X-Authentication': 'abcdefgh12345' }) }, ['SESSION_TOKEN']],
    ['nothing recognised', { requestHeaders: { accept: 'application/json' } }, []]
  ])('authentication: %s', (_name, over, expected) => { expect(only(over).auth).toEqual(expected) })

  it('of the authorization only a known scheme is written', () => {
    expect(new NetworkRedactor().headers({ Authorization: 'dXNlcjpwYXNz more', 'Proxy-Authorization': 'Basic dXNlcjpwYXNz' })).toEqual({ authorization: MASKED, 'proxy-authorization': `Basic ${MASKED}` })
  })

  it.each<[string, Partial<DiagnosticNetworkEntry>, string[]]>([
    ['page and size', { url: 'https://x.betfair.bet.br/a?page=0&size=20', responseBody: { content: [{ last: 1 }], last: true, totalElements: 1 } }, ['<last', '<totalElements', '?page', '?size']],
    ['cursor', { url: 'https://x.betfair.bet.br/a?cursor=1', responseBody: { nextCursor: 'b' } }, ['<nextCursor', '?cursor']],
    ['from the body', { method: 'POST', requestBody: { params: { fromRecord: 0, recordCount: 50 } }, responseBody: { moreAvailable: false } }, ['<moreAvailable', '>params.fromRecord', '>params.recordCount']],
    ['the stake of an order and a screen of the site are not', { url: 'https://x.betfair.bet.br/a?size=5&page=home', method: 'POST', requestBody: { '1.9': [{ size: 5 }], page: 'multi-market', size: 5, limitOrder: { size: 5 } }, responseBody: { last: 2.5, size: 3 } }, []],
    ['a numbered page alone', { url: 'https://x.betfair.bet.br/a?page=3' }, ['?page']],
    ['none', { url: 'https://x.betfair.bet.br/a?id=1', responseBody: { rows: [{ size: 5, page: 2 }] } }, []]
  ])('pagination: %s', (_name, over, expected) => { expect(only(over).pagination).toEqual(expected) })

  it.each<[string, Partial<DiagnosticNetworkEntry>, string]>([
    ['a read', {}, 'READ'],
    ['a write with a reference', { method: 'POST', requestBody: { params: { customerRef: 'x' } } }, 'REFERENCE'],
    ['a write with the header', { method: 'POST', requestHeaders: { 'Idempotency-Key': 'x' } }, 'REFERENCE'],
    ['a write without', { method: 'POST', requestBody: { stake: 1 } }, 'NOT_SHOWN'],
    ['a socket', { kind: 'websocket', method: 'WS', url: 'wss://x.betfair.bet.br/a' }, 'STREAM']
  ])('idempotency: %s', (_name, over, expected) => { expect(only(over).idempotency).toBe(expected) })

  it.each<[string, Partial<DiagnosticNetworkEntry>, string[]]>([
    ['Betfair with 200', { responseBody: { result: { status: 'FAILURE', errorCode: 'BET_ACTION_ERROR', instructionReports: [{ status: 'FAILURE', errorCode: 'INVALID_ODDS' }] } } }, ['BET_ACTION_ERROR', 'INVALID_ODDS']],
    ['JSON-RPC with 200', { responseBody: [{ jsonrpc: '2.0', error: { code: -32601, message: 'x' } }] }, ['-32601']],
    ['constants with a number, and words', { statusCode: 400, responseBody: { code: 'ERR_1001', error: 'MarketSuspended', status: 'MariaRossi' } }, ['ERR_1001', 'MarketSuspended']],
    ['a good answer has none', { responseBody: { status: 'OPEN', code: 7, errorCode: 'SUCCESS', error: 'conta de Maria' } }, []]
  ])('errors: %s', (_name, over, expected) => { expect(only(over).errorCodes).toEqual(expected) })

  it('fixtures: Betfair with key and cookie, 96EX with cookie', () => {
    const auth = (house: string) => Object.fromEntries(catalogOf(fixture(house)).endpoints.map((item) => [item.known ?? item.path, item.auth]))
    expect(auth('betfair')).toEqual({ marketBook: ['API_KEY', 'SESSION_COOKIE'], '/api/login': ['SESSION_COOKIE'] })
    expect(auth('ex96')).toEqual({ balance: ['SESSION_COOKIE'], currency: ['SESSION_COOKIE'], cancel: ['CSRF_TOKEN', 'SESSION_COOKIE'], prices: [] })
  })
})

describe('T-G04-FU-01 — what a recording does not hold', () => {
  it('is said by the catalogue; an older file does not say it', () => {
    expect(catalogOf(recording('ex96', [], { notRecorded: ['workers', 'other tabs'], dropped: 4 }))).toMatchObject({ notRecorded: ['workers', 'other tabs'], dropped: 4 })
    expect(catalogOf({ ...recording('ex96', []), notRecorded: undefined }).notRecorded).toBeNull()
  })
})

describe('T-G04-FU-02 — free texts are read by a person before a recording becomes a fixture', () => {
  it('every sentence, wherever it is, and single words where the house writes messages', () => {
    const report = recording('ex96', [
      { kind: 'marker', url: '', markerLabel: 'minha senha' },
      { url: 'https://ex.96ex.one/a?q=two%20words', requestBody: { note: 'hunter' }, responseBody: { list: [{ message: 'codigo abc' }], 'chave estranha': 1, status: 'MATCHED', message: 'INVALID_STAKE', side: 'BACK' } },
      { error: 'falhou para Maria' }, { error: 'net::ERR_TIMED_OUT' }, { responseBody: '***MASKED***' }, { responseBody: 'texto solto aqui' }
    ], { label: 'teste' })
    expect(textsToReview(report).map(({ where, text }) => `${where}=${text}`)).toEqual([
      'label=teste', 'markerLabel=minha senha', 'url?q=two words', 'requestBody.note=hunter', 'responseBody.list[].message=codigo abc',
      'responseBody (nome)=chave estranha', 'error=falhou para Maria', 'responseBody=texto solto aqui'
    ])
    expect(catalogOf(report).toReview).toBe(8)
  })

  it('texts inside the frames of a socket too', () => {
    const report = recording('ex96', [{ kind: 'websocket', method: 'WS', frame: 'received', url: 'wss://ex.96ex.one/s', responseBody: `a${JSON.stringify([JSON.stringify({ info: 'para Maria Rossi' })])}` }])
    expect(textsToReview(report).map((item) => item.text)).toEqual(['para Maria Rossi'])
  })

  it('what the recorder leaves readable outside the fields: a frame, a part or a name of an address, a text alone', () => {
    const redactor = new NetworkRedactor()
    const report = recording('ex96', [
      { kind: 'websocket', method: 'WS', url: 'wss://ex.96ex.one/s', responseBody: redactor.frame('a["codigo zebra girafa"]').value },
      { kind: 'websocket', method: 'WS', url: 'wss://ex.96ex.one/s', responseBody: redactor.frame('c[3000,"Go away"]').value },
      { url: redactor.url('https://ex.96ex.one/busca/zebra%20girafa/x?zebra%20leao=1') },
      { requestBody: 'girafa', responseBody: { data: JSON.stringify({ note: 'leao' }) } }
    ])
    expect(textsToReview(report).map(({ where, text }) => `${where}=${text}`)).toEqual([
      'responseBody=codigo zebra girafa', 'responseBody=c[3000,"Go away"]', 'url=zebra girafa', 'url? (nome)=zebra leao', 'requestBody=girafa', 'responseBody.data.note=leao'
    ])
    expect(JSON.stringify(catalogOf(report))).not.toMatch(/zebra|girafa|leao/)
  })

  // To add a fixture: node scripts/discovery/catalog.mjs <file> --texts, read every text, then write them here by hand.
  it('every free text of the fixtures is in tests/fixtures/network-reviewed.json', () => {
    const reviewed = JSON.parse(readFileSync(REVIEWED, 'utf8')) as Record<string, string[]>
    const files = readdirSync(FIXTURES).sort()
    expect(Object.keys(reviewed).sort()).toEqual(files)
    for (const file of files) {
      const texts = textsToReview(parseRecording(readFileSync(join(FIXTURES, file), 'utf8'))).map((item) => item.text)
      expect([...new Set(texts)].sort(), file).toEqual([...reviewed[file]].sort())
    }
  })
})

describe('scripts/discovery/catalog.mjs', () => {
  const script = join(__dirname, '../../scripts/discovery/catalog.mjs')
  const run = (...args: string[]) => execFileSync(process.execPath, [script, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

  it('prints the catalogue, and the texts apart', () => {
    const file = join(FIXTURES, 'ex96-synthetic.json')
    expect(JSON.parse(run(file))).toEqual(JSON.parse(JSON.stringify(catalogOf(fixture('ex96')))))
    expect(JSON.parse(run(file, '--texts'))).toEqual(textsToReview(fixture('ex96')))
  })

  it('refuses another file and an unknown option', () => {
    const dir = mkdtempSync(join(tmpdir(), 'openbot-catalog-'))
    try {
      const file = join(dir, 'other.json')
      writeFileSync(file, '{"entries":[]}')
      expect(() => run(file)).toThrow(/não é uma gravação/)
      expect(() => run(file, '--all')).toThrow(/Uso/)
      expect(() => run()).toThrow(/Uso/)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})
