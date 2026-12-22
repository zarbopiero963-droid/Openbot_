import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { maskNetworkPayload } from '../../src/browser/networkPayloadMask'
import { Logger } from '../../src/logging'
import { redact, registerSecret } from '../../src/secrets/redact'

const S = 'SYNTHETICvalue42'
const JWT = 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJ0ZXN0In0.c2lnbmF0dXJl'
const TELEGRAM = `123456789:${'A'.repeat(35)}`

describe('T-B06-01 — redaction', () => {
  it.each([
    `https://h.invalid/x?api_token=${S}&page=2`,
    `api_token=${S}`,
    `apiKey: ${S}`,
    `X-Api-Key: ${S}`,
    `api-key="${S}"`,
    `{"access_token":"${S}","page":1}`,
    `{\\"password\\":\\"${S}\\"}`,
    `{"password":"two words ${S}"}`,
    `senha=${S}`,
    `client_secret=${S}`,
    `Authorization: Bearer ${S}`,
    `Authorization: Basic ${S}==`,
    `Authorization: ${S}`,
    `{"authorization":"Bearer ${S}"}`,
    `sent Bearer ${S}`,
    `Cookie: a=1; sid=${S}; b=2`,
    `Set-Cookie: sid=${S}; Path=/`,
    `ssoid=${S}`,
    `https://user:${S}@h.invalid/x`,
    `session_id=${S}`
  ])('form %#', (text) => {
    expect(redact(text)).not.toContain(S)
    expect(redact(text)).toContain('***MASKED***')
    expect(redact(redact(text))).not.toContain(S)
  })

  it('shapes of a secret, without a name next to them', () => {
    expect(redact(`got ${JWT} here`)).toBe('got ***MASKED*** here')
    expect(redact(`https://api.telegram.org/bot${TELEGRAM}/sendMessage`)).toBe('https://api.telegram.org/bot***MASKED***/sendMessage')
    expect(redact(`key 4ck_TESTKEY1_${'S'.repeat(43)}`)).toBe('key 4ck_TESTKEY1_***MASKED***')
  })

  it('known values anywhere, also encoded; short ones are left alone', () => {
    registerSecret('  known/value+42 ')
    registerSecret('quote"inside-it')
    registerSecret('short')
    registerSecret(null)
    expect(() => registerSecret('broken-\ud800-value')).not.toThrow()
    expect(redact('a known/value+42 b known%2Fvalue%2B42 c')).toBe('a ***MASKED*** b ***MASKED*** c')
    expect(redact(JSON.stringify({ note: 'quote"inside-it' }))).toBe('{"note":"***MASKED***"}')
    expect(redact('a short text')).toBe('a short text')
  })

  it('a known value that contains another one is replaced whole', () => {
    registerSecret('overlapping')
    registerSecret('overlapping-longer')
    expect(redact('x overlapping-longer y')).toBe('x ***MASKED*** y')
  })

  it('keeps the rest of the text, so that a log stays useful', () => {
    for (const text of [
      'Token Futodds válido — 12 jogos ao vivo',
      'Casa ativa: Betfair',
      'Revalidação Futodds agendada a cada 300s',
      'evento 35012345 — BACK 2.04 stake 10',
      'Falha ao ler a credencial: Magic Markets',
      'referência 0f9e2d3c-1111-4222-8333-444455556666',
      '2026-12-22T10:20:30.000Z https://www.betfair.bet.br/exchange/plus/football/market/1.23456789'
    ]) expect(redact(text)).toBe(text)
    expect(redact(`GET https://h.invalid/x?api_token=${S}&page=2 [401]`)).toBe('GET https://h.invalid/x?api_token=***MASKED***&page=2 [401]')
  })

  it('stays fast on long hostile text', () => {
    const start = performance.now()
    for (const part of ['token', 'cookie=', 'eyJ', 'a-', '"', '\\', '://', '4ck_', 'password="\\'])
      redact(part.repeat(Math.ceil(200_000 / part.length)))
    expect(performance.now() - start).toBeLessThan(3000)
  })

  it('network payloads: sensitive fields and text', () => {
    const masked = JSON.stringify(maskNetworkPayload({ apiKey: S, senha: S, Username: 'me', nested: [{ jwt: S, note: `token=${S}`, odds: 2 }] }))
    expect(masked).not.toContain(S)
    expect(masked).toContain('"odds":2')
    expect(masked).toContain('"Username":"***MASKED***"')
  })
})

describe('T-B06-01 — logger', () => {
  const lines: string[] = []
  beforeEach(() => {
    lines.length = 0
    for (const name of ['log', 'warn', 'error'] as const) vi.spyOn(console, name).mockImplementation((line) => { lines.push(String(line)) })
  })
  afterEach(() => { vi.restoreAllMocks() })

  it('console, history, listeners and returned entry never hold the secret, whatever the level', () => {
    const logger = new Logger()
    const heard: unknown[] = []
    logger.subscribe((entry) => heard.push(entry))
    const entries = (['debug', 'info', 'warning', 'error'] as const).map((level) => logger[level](`${level} api_token=${S}`, 'Test'))
    expect(JSON.stringify([lines, logger.getHistory(), heard, entries])).not.toContain(S)
    expect(lines).toHaveLength(3)
    expect(heard).toHaveLength(3)
    expect(entries.map((entry) => entry.message)).toEqual(['debug', 'info', 'warning', 'error'].map((level) => `${level} api_token=***MASKED***`))
  })
})
