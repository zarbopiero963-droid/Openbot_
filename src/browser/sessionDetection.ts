import type { Cookie, Session, WebContents } from 'electron'
import {
  isPageLoggedIn,
  isPageLoginForm,
  isPageSessionExpired,
  PAGE_SESSION_CHECK_SCRIPT,
  type PageSessionState
} from './pageSessionCheck'

export {
  isPageLoggedIn,
  isPageLoginForm,
  isPageSessionExpired,
  type PageSessionState
} from './pageSessionCheck'

/** Cookies comuns em sessões autenticadas Betfair Exchange */
const SESSION_COOKIE_NAMES = new Set([
  'ssoid',
  'lbcv2',
  'bfss',
  'lbcus',
  'session',
  'PSE',
  'BETEX_PSE',
  'betexPtk',
  'betexportal',
  'ckn',
  'fs_portal'
])

const LOGIN_URL_PATTERNS = [
  'identitysso.betfair.com',
  'identitysso.betfair.bet.br',
  '/login',
  '/signin',
  '/view/login',
  'sso/login'
]

function isBetfairHost(hostname: string): boolean {
  const lower = hostname.toLowerCase()
  return lower.includes('betfair.com') || lower.includes('betfair.bet.br')
}

export function isSessionCookieName(name: string): boolean {
  const lower = name.toLowerCase()
  if (SESSION_COOKIE_NAMES.has(name) || SESSION_COOKIE_NAMES.has(lower)) return true
  // Só cookies de autenticação conhecidos — evita marcar sessão por cookies genéricos
  if (lower === 'ssoid' || lower === 'ssoids' || lower.startsWith('pse') || lower === 'wsid') {
    return true
  }
  return false
}

export function isBetfairLoginUrl(url: string): boolean {
  const lower = url.toLowerCase()
  return LOGIN_URL_PATTERNS.some((pattern) => lower.includes(pattern))
}

export function isBetfairExchangeUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    if (!isBetfairHost(parsed.hostname)) return false
    return !isBetfairLoginUrl(url)
  } catch {
    const lower = url.toLowerCase()
    return lower.includes('betfair') && !isBetfairLoginUrl(lower)
  }
}

function cookieMatchesSession(cookie: Cookie): boolean {
  if (!cookie.value || cookie.value.length === 0) return false
  const domain = cookie.domain ?? ''
  if (!domain || !isBetfairHost(domain.replace(/^\./, ''))) return false
  return isSessionCookieName(cookie.name)
}

export async function hasBetfairSessionCookies(
  sessionPartition: Session,
  pageUrl?: string
): Promise<boolean> {
  if (pageUrl && pageUrl.startsWith('http')) {
    try {
      const urlCookies = await sessionPartition.cookies.get({ url: pageUrl })
      for (const cookie of urlCookies) {
        if (cookieMatchesSession(cookie)) return true
      }
    } catch {
      // fallback abaixo
    }
  }

  const allCookies = await sessionPartition.cookies.get({})
  for (const cookie of allCookies) {
    if (cookieMatchesSession(cookie)) return true
  }

  return false
}

export async function checkPageSessionState(webContents: WebContents): Promise<PageSessionState> {
  if (webContents.isLoading()) return 'unknown'

  try {
    const state = await webContents.executeJavaScript(PAGE_SESSION_CHECK_SCRIPT, true)
    if (
      state === 'logged_in' ||
      state === 'login_form' ||
      state === 'session_expired' ||
      state === 'unknown'
    ) {
      return state
    }
    return 'unknown'
  } catch {
    return 'unknown'
  }
}

export type DetectedSessionState = 'connected' | 'expired' | 'disconnected'

export async function detectSessionState(
  sessionPartition: Session,
  currentUrl?: string,
  webContents?: WebContents | null
): Promise<DetectedSessionState> {
  if (currentUrl && isBetfairLoginUrl(currentUrl)) {
    const hasCookies = await hasBetfairSessionCookies(sessionPartition, currentUrl)
    return hasCookies ? 'expired' : 'disconnected'
  }

  // Com a página aberta, a DOM manda — cookies sozinhos não bastam para "connected"
  if (webContents && currentUrl && isBetfairExchangeUrl(currentUrl)) {
    const pageState = await checkPageSessionState(webContents)
    if (isPageSessionExpired(pageState)) return 'expired'
    if (isPageLoginForm(pageState)) return 'disconnected'
    if (isPageLoggedIn(pageState)) return 'connected'

    const hasCookies = await hasBetfairSessionCookies(sessionPartition, currentUrl)
    // Página Exchange sem sinal claro de login: cookies antigos ≠ sessão ativa
    return hasCookies ? 'expired' : 'disconnected'
  }

  const hasCookies = await hasBetfairSessionCookies(sessionPartition, currentUrl)
  if (hasCookies && !webContents) {
    return 'expired'
  }

  return 'disconnected'
}
