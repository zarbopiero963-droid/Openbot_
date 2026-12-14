import { describe, expect, it } from 'vitest'
import {
  buildBetfairRequestHeaders,
  exchangeUrlForBetfairSite,
  pickBetfairSiteUrl,
  resolveBetfairExchangeUrl,
  resolveBetfairLoginUrl,
  isBetfairSsoLoginPage,
  isBetfairMobileLoginUrl
} from '../../src/betfair/betfairSite'

describe('betfairSite', () => {
  it('usa betfair.bet.br como padrão BR', () => {
    expect(resolveBetfairExchangeUrl()).toContain('betfair.bet.br')
  })

  it('monta Origin/Referer para BR', () => {
    const headers = buildBetfairRequestHeaders('https://www.betfair.bet.br/exchange/plus/')
    expect(headers.Origin).toBe('https://www.betfair.bet.br')
    expect(headers.Referer).toBe('https://www.betfair.bet.br/exchange/plus/')
  })

  it('abre a Exchange .com quando o site escolhido é com', () => {
    expect(exchangeUrlForBetfairSite('com')).toBe('https://www.betfair.com/exchange/plus/')
    expect(resolveBetfairLoginUrl(exchangeUrlForBetfairSite('com'))).toBe(
      'https://identitysso.betfair.com/view/login'
    )
  })

  it('usa login SSO BR (igual bot_betfair)', () => {
    const loginUrl = resolveBetfairLoginUrl('https://www.betfair.bet.br/exchange/plus/')
    expect(loginUrl).toBe('https://identitysso.betfair.bet.br/view/login')
  })

  it('identifica página SSO de login', () => {
    expect(isBetfairSsoLoginPage('https://identitysso.betfair.bet.br/view/login')).toBe(true)
    expect(
      isBetfairSsoLoginPage(
        'https://identitysso.betfair.bet.br/view/login?product=mobileexchangesite'
      )
    ).toBe(true)
  })

  it('prioriza URL da página aberta', () => {
    const site = pickBetfairSiteUrl(
      'https://www.betfair.bet.br/exchange/plus/en/football',
      'https://www.betfair.com/exchange/plus/'
    )
    expect(site).toContain('betfair.bet.br')
  })
})
