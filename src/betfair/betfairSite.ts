export const BETFAIR_BR_EXCHANGE_URL = 'https://www.betfair.bet.br/exchange/plus/'

/** Login SSO BR — igual ao bot_betfair (Selenium). */
export const BETFAIR_BR_LOGIN_URL = 'https://identitysso.betfair.bet.br/view/login'

/** Chrome externo (login Selenium-style). */
export const BETFAIR_DESKTOP_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

/** BrowserView embutido — layout mobile da Exchange. */
export const BETFAIR_MOBILE_USER_AGENT =
  'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'

/** @deprecated use BETFAIR_DESKTOP_USER_AGENT */
export const BETFAIR_EMBEDDED_USER_AGENT = BETFAIR_DESKTOP_USER_AGENT

export const BETFAIR_BR_API_LOGIN_URL = 'https://identitysso.betfair.bet.br/api/login'

export const BETFAIR_GLOBAL_LOGIN_URL = 'https://identitysso.betfair.com/view/login'

export const BETFAIR_GLOBAL_API_LOGIN_URL = 'https://identitysso.betfair.com/api/login'

export function isBetfairSsoLoginPage(url: string): boolean {
  const lower = url.toLowerCase()
  return lower.includes('identitysso') && lower.includes('/view/login')
}

/** @deprecated use isBetfairSsoLoginPage */
export function isBetfairMobileLoginUrl(url: string): boolean {
  return isBetfairSsoLoginPage(url)
}

export function resolveBetfairLoginUrl(siteUrl?: string): string {
  try {
    const host = new URL(resolveBetfairExchangeUrl(siteUrl)).hostname.toLowerCase()
    if (host.includes('betfair.bet.br')) return BETFAIR_BR_LOGIN_URL
    return BETFAIR_GLOBAL_LOGIN_URL
  } catch {
    return BETFAIR_BR_LOGIN_URL
  }
}

export function resolveBetfairApiLoginUrl(siteUrl?: string): string {
  try {
    const host = new URL(resolveBetfairExchangeUrl(siteUrl)).hostname.toLowerCase()
    if (host.includes('betfair.bet.br')) return BETFAIR_BR_API_LOGIN_URL
    return BETFAIR_GLOBAL_API_LOGIN_URL
  } catch {
    return BETFAIR_BR_API_LOGIN_URL
  }
}
export const BETFAIR_GLOBAL_EXCHANGE_URL = 'https://www.betfair.com/exchange/plus/'

export const DEFAULT_BETFAIR_EXCHANGE_URL = BETFAIR_BR_EXCHANGE_URL

export type BetfairSiteId = 'br' | 'com'

export function exchangeUrlForBetfairSite(site: BetfairSiteId): string {
  return site === 'com' ? BETFAIR_GLOBAL_EXCHANGE_URL : BETFAIR_BR_EXCHANGE_URL
}

export function betfairSiteFromUrl(url?: string): BetfairSiteId {
  if (!url) return 'br'
  const lower = url.toLowerCase()
  if (lower.includes('betfair.bet.br')) return 'br'
  if (lower.includes('betfair.com')) return 'com'
  return 'br'
}

export function buildBetfairFootballEventUrl(eventId: string, siteUrl?: string): string {
  const id = String(eventId).trim()
  try {
    const origin = new URL(resolveBetfairExchangeUrl(siteUrl)).origin
    return `${origin}/exchange/plus/football/event/${id}`
  } catch {
    return `https://www.betfair.com/exchange/plus/football/event/${id}`
  }
}

export function resolveBetfairExchangeUrl(input?: string): string {
  if (input && input.startsWith('http')) return input
  return DEFAULT_BETFAIR_EXCHANGE_URL
}

/** Exact domain or a subdomain of it: `betfair.com.example.org` is not Betfair (RC-B05). */
export function isBetfairHost(hostname: string): boolean {
  const host = hostname.toLowerCase()
  return ['betfair.com', 'betfair.bet.br'].some((domain) => host === domain || host.endsWith(`.${domain}`))
}

export function isBetfairSiteUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' && isBetfairHost(parsed.hostname)
  } catch {
    return false
  }
}

/** Origin + Referer alinhados ao site (BR: betfair.bet.br) */
export function buildBetfairRequestHeaders(siteUrl: string): Record<string, string> {
  const resolved = resolveBetfairExchangeUrl(siteUrl)
  const parsed = new URL(resolved)
  const origin = parsed.origin
  const referer = `${parsed.origin}${parsed.pathname}`.replace(/\/?$/, '/')

  return {
    Accept: 'application/json, text/plain, */*',
    'Content-Type': 'application/json',
    Origin: origin,
    Referer: referer
  }
}

export function pickBetfairSiteUrl(
  pageUrl?: string | null,
  configuredUrl?: string
): string {
  if (pageUrl && isBetfairSiteUrl(pageUrl)) {
    try {
      const parsed = new URL(pageUrl)
      return `${parsed.origin}${parsed.pathname}`
    } catch {
      // fallback
    }
  }

  return resolveBetfairExchangeUrl(configuredUrl)
}
