import { describe, expect, it } from 'vitest'
import { NetworkRedactor } from '../../src/browser/networkRedaction'
import { isRecordableHouse, isRecordableUrl, operationOf } from '../../src/browser/networkHouses'
import { MASK } from '../../src/secrets/redact'

describe('what is recorded of a house (RC-G03)', () => {
  it('addresses', () => {
    expect(isRecordableUrl('betfair', 'https://ero.betfair.com/www/sports/exchange/placeOrders/v1')).toBe(true)
    expect(isRecordableUrl('betfair', 'https://identitysso.betfair.bet.br/api/login')).toBe(true)
    expect(isRecordableUrl('ex96', 'wss://ex.96ex.one/customer/ws/x')).toBe(true)
    for (const url of ['https://www.betfair.bet.br/static/app.js', 'https://www.betfair.bet.br/logo.png', 'https://x.example/?u=betfair.com', 'https://notbetfair.com/', 'https://geolocation.onetrust.com/x', 'http://www.betfair.com/', 'nothing'])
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
    ['betional', 'https://betional.com/api/auth/verify-otp', 'POST', '{"code":"1"}', 'login'],
    ['betional', 'https://betional.com/api/auth/verify', 'POST', '{"code":"1"}', 'login'],
    ['betional', 'https://betional.com/api/auth/2fa/verify', 'POST', '{"code":"1"}', 'login'],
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

  it.each([
    'usuario', 'cliente', 'cliente_id', 'idCliente', 'conta', 'numeroConta', 'titular', 'apelido', 'agencia', 'rua', 'bairro', 'cidade', 'endereço', 'uid', 'userid', 'playerId', 'ownerId', 'owner', 'holder', 'screenName', 'city',
    'codigoVerificacao', 'códigoVerificação', 'codigo_seguranca', 'segredo', 'chave', 'contraseña', 'twoFactorCode', 'verificationCode', 'mfaCode', 'totp', '2fa', 'securityCode', 'passcode', 'passphrase'
  ])('field %s', (name) => {
    expect(new NetworkRedactor().value({ [name]: 'joao' })).toEqual({ [name]: MASK })
    expect(new NetworkRedactor().body(`${name.normalize('NFD').replace(/\p{M}/gu, '')}=joao&page=2`).value).toBe(`${name.normalize('NFD').replace(/\p{M}/gu, '')}=${encodeURIComponent(MASK)}&page=2`.replace(encodeURIComponent(MASK), MASK))
  })

  it('the code of a login, not the code of an error', () => {
    const redactor = new NetworkRedactor()
    for (const code of ['482913', 482913, 'aB3dE5fG', '4/0AX4XfWh']) expect(redactor.value({ code })).toEqual({ code: MASK })
    for (const code of [0, 200, 1001, '404', 'BRL', 'football', 'horse-racing', 'INSUFFICIENT_FUNDS', 'ERR_1001', 'TW-4003']) expect(new NetworkRedactor().value({ code })).toEqual({ code })
    expect(new NetworkRedactor().value({ errorCode: 'E482913', codigoErro: 'E1', codigoMercado: 'M1', chaveMercado: 'M2' })).toEqual({ errorCode: 'E482913', codigoErro: 'E1', codigoMercado: 'M1', chaveMercado: 'M2' })
    expect(redactor.url('https://a.example/x?Code=zz&code[]=zz')).toBe(`https://a.example/x?Code=${MASK}&code%5B%5D=${MASK}`)
  })

  it.each([
    ['/api/users/9912345/orders', '/api/users/*/orders'], ['/api/account/joaosilva/wallet', '/api/account/*/wallet'], ['/api/accounts/9912345', '/api/accounts/*'],
    ['/api/clientes/77', '/api/clientes/*'], ['/user-991234/x', '/*/x'],
    ['/api/users/by-id/9912345', '/api/users/by-id/*'], ['/api/users/by-name/joao', '/api/users/by-name/*'], ['/api/account/details/9912345', '/api/account/details/*'], ['/api/user/info/9912345', '/api/user/info/*'], ['/api/account/v2/9912345', '/api/account/v2/*'],
    ['/api/account/wallet/9912345', '/api/account/wallet/*'], ['/customer/api/ab12cd34', '/customer/api/*'], ['/customer/api/something/9912345', '/customer/api/something/9912345'], ['/api/users/id/9912345', '/api/users/id/*'], ['/customer/inplay', '/customer/inplay'],
    ['/api/account/orders/5512345', '/api/account/orders/5512345'], ['/other/v2/9912345', '/other/v2/9912345'], ['/api/users/7/photo', '/api/users/*/photo'], ['/reset/token/abc', '/reset/token/*'],
    ['/customer/api/placeBets', '/customer/api/placeBets'], ['/api/account/balance', '/api/account/balance'], ['/api/users/me/orders/55', '/api/users/me/orders/55'], ['/api/markets/1.234567890/book', '/api/markets/1.234567890/book']
  ])('address %s', (path, expected) => {
    expect(new NetworkRedactor().url(`https://betional.com${path}`)).toBe(`https://betional.com${expected.replace('*', encodeURIComponent(MASK))}`)
  })

  it('every address OpenBot uses is recorded as it is, and none of its identifiers is taken for a person', () => {
    const redactor = new NetworkRedactor()
    const event = '34567890', market = '1.234567890', order = '365123456789'
    for (const path of [
      // 96EX
      '/customer/api/account/login/status', '/customer/api/account/balance', '/customer/api/currency', '/customer/api/placeBets', '/customer/api/cancelBets', '/customer/api/myBets?page=0&size=50&betsType=unmatched&betsType=matched',
      `/customer/api/event/details/${event}`, `/customer/api/multi-market/tabs/${event}`, '/customer/ws/multiple-market-prices/017/abcd1234/websocket',
      // Betional
      '/api/auth/session', '/api/auth/logout', '/api/orders?limit=100', `/api/orders?ids=${order}`, '/api/positions', '/api/wallet/balance', '/client/api/clients/balance',
      // Betfair
      '/www/sports/exchange/readonly/v1/bymarket', '/www/sports/exchange/readonly/v1/bymarket?marketIds=1.234567890', '/www/ExchangeAccountBFF/accounts/v1?alt=json', '/www/ExchangeAccountBFF/wallets/v2?alt=json', '/www/sports/exchange/placeOrders/v1', '/www/etx-json-rpc',
      '/www/sports/exchange/transactional/v1.0/placeOrders', '/api/login', '/inplayservice/v1/eventDetails', '/www/sports/exchange/reporting/live/v1.0/getMarketPositionViews', '/www/sports/navigation/facet/v1/search', '/wallet-service/v3.0/wallets', `/exchange/plus/football/event/${event}`, `/exchange/plus/football/market/${market}`
    ]) expect(redactor.url(`https://x.example${path}`)).toBe(`https://x.example${path}`)
    const later = { eventId: Number(event), marketId: market, betId: order }
    expect(redactor.value(later)).toEqual(later)
    expect(redactor.again(later)).toEqual(later)
  })

  it('the account of an address is recognised elsewhere; a list of persons too', () => {
    const redactor = new NetworkRedactor()
    redactor.url('https://betional.com/api/users/9912345/orders')
    expect(redactor.text('of 9912345')).toBe(`of ${MASK}`)
    expect(redactor.text('of 79912345 and 99123457')).toBe('of 79912345 and 99123457')
    redactor.url('https://betional.com/user-884422/x')
    expect(redactor.text('of 884422')).toBe(`of ${MASK}`)
    expect(redactor.value({ users: [{ id: 7, balance: 5 }] })).toEqual({ users: [{ id: MASK, balance: 5 }] })
  })

  it.each([
    ['42["login","joaosilva","hunter2"]', `42["login","${MASK}","${MASK}"]`],
    ['42["authenticate","abc123"]', `42["authenticate","${MASK}"]`],
    ['42["prices",{"id":"1.5","odds":2.02}]', '42["prices",{"id":"1.5","odds":2.02}]'],
    ['{"op":"auth","args":["abc123key"]}', { op: 'auth', args: MASK }],
    ['{"op":"login","user":"j","x":"hunter2","id":7}', { op: 'login', user: MASK, x: MASK, id: 7 }],
    ['{"event":"AUTH","key":"zz"}', { event: 'AUTH', key: MASK }],
    ['{"t":"auth","d":"abc"}', { t: 'auth', d: MASK }],
    ['{"name":"City","value":2.5}', { name: 'City', value: 2.5 }],
    ['{"type":"card","value":2.5}', { type: 'card', value: 2.5 }],
    ['{"name":"city","value":"Lisboa"}', { name: 'city', value: MASK }],
    ['["City","Arsenal"]', ['City', 'Arsenal']],
    ['{"key":"document","value":12345678909}', { key: 'document', value: MASK }],
    ['{"name":"account","value":9912345}', { name: 'account', value: MASK }],
    ['{"type":"card","value":5111111111111111}', { type: 'card', value: MASK }],
    ['["account",9912345]', ['account', MASK]],
    ['["document","12345678"]', ['document', MASK]],
    ['["card",41111111]', ['card', MASK]],
    ['["client","joao"]', ['client', MASK]],
    ['{"op":"login","id":"joaosilva"}', { op: 'login', id: MASK }],
    ['{"type":"login","result":"k7Qx91ab"}', { type: 'login', result: MASK }],
    ['{"type":"login","result":{"t":"k7"}}', { type: 'login', result: MASK }],
    ['{"type":"login","result":["joao"]}', { type: 'login', result: MASK }],
    ['{"type":"login","result":"success","status":1}', { type: 'login', result: 'success', status: 1 }],
    ['{"method":"login","params":["joao","hunter2"]}', { method: 'login', params: MASK }],
    ['{"type":"token","data":"abc123"}', { type: 'token', data: MASK }],
    ['{"field":"password","val":"hunter2"}', { field: 'password', val: MASK }],
    ['{"type":"account","data":{"id":5,"balance":7}}', { type: 'account', data: { id: MASK, balance: 7 } }],
    ['{"name":"Red Card","value":2.5}', { name: 'Red Card', value: 2.5 }],
    ['{"op":"subscribe","args":["market.1.5"]}', { op: 'subscribe', args: ['market.1.5'] }]
  ])('message %s', (raw, expected) => {
    expect(new NetworkRedactor().frame(raw)).toEqual({ value: expected })
  })

  it('names, pairs in the middle of a list and numbers already seen, at the time of writing', () => {
    const redactor = new NetworkRedactor()
    expect(redactor.value({ 'someone@example.com': 1, list: ['x', 'authorization', 'zz', 'y'] })).toEqual({ [MASK]: 1, list: ['x', 'authorization', MASK, 'y'] })
    redactor.value({ accountId: 991234 })
    expect(redactor.value({ n: 991234 })).toEqual({ n: MASK })
  })

  it('what a login message sends is recognised elsewhere', () => {
    const redactor = new NetworkRedactor()
    redactor.frame('42["login","joaosilva77","hunter2"]')
    expect(redactor.text('hello joaosilva77 hunter2')).toBe(`hello ${MASK} ${MASK}`)
  })

  it('the code of a login and what a login message holds deeper are recognised elsewhere', () => {
    const redactor = new NetworkRedactor()
    redactor.value({ code: 482913 })
    redactor.frame('{"op":"auth","args":{"list":["abc123key"]}}')
    expect(redactor.text('of 482913 abc123key')).toBe(`of ${MASK} ${MASK}`)
  })

  it('an ordinary word beside a login or in a code is not hidden elsewhere', () => {
    const redactor = new NetworkRedactor()
    redactor.frame('{"type":"auth","data":{"result":"success","scope":"market"}}')
    redactor.value({ sports: [{ code: 'football' }, { code: 'greyhoundRacing' }] })
    const plain = { marketId: '1.5', result: 'success', sport: 'football', other: 'greyhoundRacing', url: '/api/football/market/1.5' }
    expect(redactor.value(plain)).toEqual(plain)
    expect(redactor.again(plain)).toEqual(plain)
  })

  it('more shapes: telephone, CPF without dots, card, IPv6; what only looks like them stays', () => {
    const text = (value: string, name?: string) => new NetworkRedactor().text(value, name)
    for (const personal of ['+5511999998888', '+55 (11) 99999-8888', '12345678909', '4111111111111111', '4111 1111 1111 1111', '2001:db8::ff00:42:8329', '2001:0db8:0000:0000:0000:ff00:0042:8329'])
      expect(text(`before ${personal} after`)).toBe(`before ${MASK} after`)
    for (const plain of ['+1.5', '+2', '12345678901', '4111111111111112', '20:00:00', '1766437200000', '2026-12-22T20:00:00.000Z']) expect(text(`before ${plain} after`)).toBe(`before ${plain} after`)
    expect(text('12345678909', 'betId')).toBe('12345678909')
    expect(new NetworkRedactor().value({ key: 'cm4xk29qz0001abcd2ef' })).toEqual({ key: MASK })
    expect(new NetworkRedactor().body('482913')).toEqual({ note: 'omitted' })
  })

  it('secrets that overlap, that touch or that begin alike', () => {
    const redactor = new NetworkRedactor()
    for (const secret of ['abcd1234efgh', 'efgh5678ijkl', 'abcd1234efghLONG9']) redactor.learn(secret)
    expect(redactor.text('.abcd1234efgh.')).toBe(`.${MASK}.`)
    expect(redactor.text('.abcd1234efgh5678ijkl.')).toBe(`.${MASK}.`)
    expect(redactor.text('.abcd1234efghLONG9.')).toBe(`.${MASK}.`)
    expect(redactor.again('abcd1234efghabcd1234efgh')).toBe(MASK + MASK)
    expect(redactor.text('.abcd1234efg.')).toBe('.abcd1234efg.')
    const longFirst = new NetworkRedactor()
    for (const secret of ['abcd1234efghLONG9', 'abcd1234efgh']) longFirst.learn(secret)
    expect(longFirst.text('.abcd1234efghLONG9.')).toBe(`.${MASK}.`)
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
