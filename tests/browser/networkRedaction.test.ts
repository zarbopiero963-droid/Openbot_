import { describe, expect, it } from 'vitest'
import { NetworkRedactor } from '../../src/browser/networkRedaction'
import { isRecordableHouse, isRecordableUrl, operationOf } from '../../src/browser/networkHouses'
import { MASK } from '../../src/secrets/redact'

describe('what is recorded of a house (RC-G03)', () => {
  it('addresses', () => {
    expect(isRecordableUrl('betfair', 'https://ero.betfair.com/www/sports/exchange/placeOrders/v1')).toBe(true)
    expect(isRecordableUrl('betfair', 'https://identitysso.betfair.bet.br/api/login')).toBe(true)
    expect(isRecordableUrl('ex96', 'wss://ex.96ex.one/customer/ws/x')).toBe(true)
    for (const url of ['https://www.betfair.bet.br/static/app.js', 'https://www.betfair.bet.br/logo.png', 'https://x.example/?u=betfair.com', 'https://notbetfair.com/', 'http://www.betfair.com/', 'nothing'])
      expect(isRecordableUrl('betfair', url)).toBe(false)
  })

  it('houses', () => {
    expect(['betfair', 'betional', 'ex96'].every(isRecordableHouse)).toBe(true)
    expect(['betdex', 'golazo', 'toString', '', null, undefined].some(isRecordableHouse)).toBe(false)
  })

  it.each([
    ['betfair', 'https://identitysso.betfair.bet.br/view/login', 'GET', undefined, 'login'],
    ['betfair', 'https://ero.betfair.com/www/sports/exchange/placeOrders/v1', 'POST', '{"instructions":[]}', 'placeBet'],
    ['betfair', 'https://ero.betfair.com/www/ExchangeAccountBFF/wallets/v2', 'GET', undefined, 'balance'],
    ['betional', 'https://betional.com/api/wallet/balance', 'GET', undefined, 'balance'],
    ['betional', 'https://betional.com/api/orders', 'POST', '{}', 'placeBet'],
    ['betional', 'https://betional.com/api/orders?limit=100', 'GET', undefined, 'openBets'],
    ['betional', 'https://betional.com/api/orders/1', 'DELETE', undefined, 'cancelBet'],
    ['betional', 'https://betional.com/api/x', 'POST', '{"email":"a","password":"b"}', 'login'],
    ['betional', 'https://betional.com/api/auth/login', 'POST', '{"u":"a","k":"b"}', 'login'],
    ['ex96', 'https://ex.96ex.one/customer/api/placeBets', 'POST', '{}', 'placeBet'],
    ['ex96', 'https://ex.96ex.one/customer/api/cancelBets', 'POST', '{}', 'cancelBet'],
    ['ex96', 'https://ex.96ex.one/customer/api/myBets?page=0', 'GET', undefined, 'openBets'],
    ['ex96', 'https://ex.96ex.one/customer/api/event/details/1', 'GET', undefined, 'markets'],
    ['ex96', 'https://ex.96ex.one/customer/api/account/login/status', 'GET', undefined, 'other']
  ] as const)('%s %s %s → %s', (house, url, method, body, operation) => {
    expect(operationOf(house, url, method, body)).toBe(operation)
  })
})

describe('NetworkRedactor', () => {
  it('names of secrets and of personal data, in any spelling', () => {
    const redactor = new NetworkRedactor()
    for (const name of ['password', 'accessToken', 'X-CSRF', 'xsrf', 'sid', 'pin', 'otp', '_ak', 'appKey', 'ssoid', 'username', 'userName', 'firstName', 'first_name', 'EMAIL', 'phone', 'cpf', 'clientIp', 'client-ip', 'customerId', 'accountNumber', 'birthDate', 'zipCode', 'nome'])
      expect([name, redactor.value({ [name]: 'ab' })]).toEqual([name, { [name]: MASK }])
  })

  it('what describes markets and orders stays readable', () => {
    const value = {
      marketId: '1.234567890', selectionId: 47972, shippingInfo: 'x', runnerName: 'Atlético 2 - 1', eventName: 'A v B', price: 2.02, size: 10, status: 'OPEN', customerStrategyRef: 'openbot-1', customerRef: 'openbot-2',
      betId: '0d5b8a36-1111-4222-8333-444455556666', errorCode: 'INSUFFICIENT_FUNDS', slug: 'flamengo-palmeiras-2026-12-22-brasileirao-serie-a', startTime: '2026-12-22T20:00:00.000Z', active: true, none: null
    }
    expect(new NetworkRedactor().value(value)).toEqual(value)
  })

  it('inside the data of an account only amounts and state are readable', () => {
    expect(new NetworkRedactor().value({ account: { balance: 10.5, available: '7,50', currency: 'USD', status: 'ACTIVE', id: 991234, label: 'My name', prefs: { theme: 'dark', flag: true } } })).toEqual({
      account: { balance: 10.5, available: '7,50', currency: 'USD', status: 'ACTIVE', id: MASK, label: MASK, prefs: { theme: MASK, flag: true } }
    })
  })

  it('names given beside the value', () => {
    const redactor = new NetworkRedactor()
    expect(redactor.value([['authorization', 'ab'], { name: 'cookie', value: 'cd' }, { key: 'email', value: 'ef' }, { value: 'gh', header: 'x-api-key' }])).toEqual([
      ['authorization', MASK], { name: 'cookie', value: MASK }, { key: 'email', value: MASK }, { value: MASK, header: 'x-api-key' }
    ])
    expect(redactor.value({ accountBalance: 10, accountStatus: 'OPEN', accountId: 5 })).toEqual({ accountBalance: 10, accountStatus: 'OPEN', accountId: MASK })
    expect(redactor.url('https://a.example/x?code=ab&errorCode=E1')).toBe(`https://a.example/x?code=${MASK}&errorCode=E1`)
  })

  it('shapes: long opaque values, uuid, e-mail, CPF, address of the network', () => {
    const text = (value: string) => new NetworkRedactor().text(value)
    for (const secret of ['Zx81kQ9mVb27LpT4nRw6YcHs3JdFgA5e', '0123456789abcdef0123456789abcdef', 'cm4xk29qz0001abcd2ef', '0d5b8a36-1111-4222-8333-444455556666', 'someone@example.com', '123.456.789-09', '203.0.113.77'])
      expect(text(`before ${secret} after`)).toBe(`before ${MASK} after`)
    expect(text('x'.repeat(20_001))).toBe(MASK)
  })

  it('a secret met later is removed from what was already recorded, digits only as a whole number', () => {
    const redactor = new NetworkRedactor()
    const entry = { a: 'x abcd1234efgh y', b: 991234, c: '1.9912345', d: [{ 'k abcd1234efgh': 'plain' }], e: 'acct 991234' }
    redactor.value({ token: 'abcd1234efgh', accountId: 991234 })
    expect(redactor.again(entry)).toEqual({ a: `x ${MASK} y`, b: MASK, c: '1.9912345', d: [{ [`k ${MASK}`]: 'plain' }], e: `acct ${MASK}` })
  })

  it('the secret of a header is recognised elsewhere, without its scheme', () => {
    const redactor = new NetworkRedactor()
    redactor.headers({ Authorization: 'Bearer ab12.cd34.ef', Cookie: 'sid=gh56.ij78' })
    expect(redactor.text('ab12.cd34.ef gh56.ij78 other')).toBe(`${MASK} ${MASK} other`)
  })

  it('an ordinary word is not taken for a secret, except a password', () => {
    const redactor = new NetworkRedactor()
    redactor.value({ session: 'authenticated' })
    expect(redactor.text('authenticated')).toBe('authenticated')
    redactor.value({ password: 'horsebattery' })
    expect(redactor.text('the horsebattery')).toBe(`the ${MASK}`)
  })

  it('redacting twice changes nothing', () => {
    const once = new NetworkRedactor().value({ token: 'a', user: { name: 'b', id: 5 }, url: 'https://x.example/?token=abc', list: ['cookie', 'x'] })
    expect(new NetworkRedactor().value(once)).toEqual(once)
  })

  it('broken addresses, broken encodings, texts alone and very deep values', () => {
    const redactor = new NetworkRedactor()
    expect(redactor.url('::')).toBe('[endereço inválido]')
    expect(redactor.url('https://a.example/%E0%A4%A/x?a=%E0%A4%A&flag')).toContain('https://a.example/')
    expect(redactor.body('"eyJhbGciOi"')).toEqual({ note: 'omitted' })
    expect(redactor.body('  ')).toEqual({ note: 'empty' })
    let deep: unknown = 'secret text'
    for (let i = 0; i < 60; i++) deep = { a: deep }
    expect(JSON.stringify(redactor.value(deep))).toContain(MASK)
  })

  it('large answers do not hold the application', () => {
    const start = performance.now()
    const raw = JSON.stringify({ rows: Array.from({ length: 60_000 }, (_, id) => ({ id, name: `row ${id}`, token: `t${id}abcdefgh` })) })
    expect(new NetworkRedactor().body(raw).note).toBe('shortened')
    expect(new NetworkRedactor().body(JSON.stringify({ text: 'a '.repeat(60_000) }))).toEqual({ note: 'omitted' })
    expect(performance.now() - start).toBeLessThan(3000)
  })
})
