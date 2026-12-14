import { describe, expect, it } from 'vitest'
import {
  isBetfairExchangeUrl,
  isBetfairLoginUrl,
  isPageLoginForm,
  isPageSessionExpired,
  isSessionCookieName
} from '../../src/browser/sessionDetection'
import {
  DISMISS_EXPIRED_SESSION_SCRIPT,
  PAGE_SESSION_CHECK_SCRIPT
} from '../../src/browser/pageSessionCheck'

describe('isSessionCookieName', () => {
  it('identifica cookies de sessão Betfair', () => {
    expect(isSessionCookieName('ssoid')).toBe(true)
    expect(isSessionCookieName('betexPtk')).toBe(true)
    expect(isSessionCookieName('random')).toBe(false)
    expect(isSessionCookieName('analytics_session')).toBe(false)
  })
})

describe('isBetfairLoginUrl', () => {
  it('identifica URLs de login', () => {
    expect(isBetfairLoginUrl('https://identitysso.betfair.com/view/login')).toBe(true)
    expect(isBetfairLoginUrl('https://www.betfair.com/login')).toBe(true)
  })

  it('não marca exchange como login', () => {
    expect(isBetfairLoginUrl('https://www.betfair.com/exchange/plus/')).toBe(false)
  })
})

describe('isBetfairExchangeUrl', () => {
  it('identifica URLs da exchange', () => {
    expect(isBetfairExchangeUrl('https://www.betfair.com/exchange/plus/')).toBe(true)
  })

  it('rejeita URLs de login', () => {
    expect(isBetfairExchangeUrl('https://identitysso.betfair.com/view/login')).toBe(false)
  })
})

describe('sessão expirada na página', () => {
  it('distingue modal expirado de formulário de login', () => {
    expect(isPageSessionExpired('session_expired')).toBe(true)
    expect(isPageSessionExpired('login_form')).toBe(false)
    expect(isPageLoginForm('session_expired')).toBe(false)
    expect(isPageLoginForm('login_form')).toBe(true)
  })

  it('inclui detecção e dismiss do modal da Betfair', () => {
    expect(PAGE_SESSION_CHECK_SCRIPT).toContain("return 'session_expired'")
    expect(PAGE_SESSION_CHECK_SCRIPT).toContain('a sessão expirou')
    expect(PAGE_SESSION_CHECK_SCRIPT).toContain('você foi desconectado')
    expect(DISMISS_EXPIRED_SESSION_SCRIPT).toContain("label === 'ok'")
  })
})
