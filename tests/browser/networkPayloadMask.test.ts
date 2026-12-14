import { describe, expect, it } from 'vitest'
import {
  inferBetfairOperationType,
  isBetfairRelevantUrl,
  maskNetworkPayload
} from '../../src/browser/networkPayloadMask'

describe('isBetfairRelevantUrl', () => {
  it('aceita endpoints Betfair API', () => {
    expect(
      isBetfairRelevantUrl('https://ero.betfair.com/www/sports/exchange/placeOrders/v1')
    ).toBe(true)
    expect(isBetfairRelevantUrl('https://identitysso.betfair.bet.br/api/login')).toBe(true)
  })

  it('rejeita assets estáticos', () => {
    expect(isBetfairRelevantUrl('https://www.betfair.bet.br/static/app.js')).toBe(false)
    expect(isBetfairRelevantUrl('https://www.betfair.bet.br/logo.png')).toBe(false)
  })
})

describe('inferBetfairOperationType', () => {
  it('identifica login SSO', () => {
    expect(
      inferBetfairOperationType('https://identitysso.betfair.bet.br/view/login', 'GET')
    ).toBe('login')
  })

  it('identifica placeOrders', () => {
    expect(
      inferBetfairOperationType(
        'https://ero.betfair.com/www/sports/exchange/placeOrders/v1',
        'POST',
        '{"instructions":[]}'
      )
    ).toBe('placeBet')
  })

  it('identifica saldo', () => {
    expect(
      inferBetfairOperationType(
        'https://ero.betfair.com/www/ExchangeAccountBFF/wallets/v2',
        'GET'
      )
    ).toBe('balance')
  })
})

describe('maskNetworkPayload', () => {
  it('mascara campos sensíveis em objetos', () => {
    const masked = maskNetworkPayload({
      username: 'user@test.com',
      password: 'secret123',
      marketId: '1.234'
    }) as Record<string, unknown>

    expect(masked.username).toBe('***MASKED***')
    expect(masked.password).toBe('***MASKED***')
    expect(masked.marketId).toBe('1.234')
  })
})
