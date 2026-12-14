import { maskSensitiveData } from '@logging/index'

export type DiagnosticOperationType =
  | 'login'
  | 'cookies'
  | 'balance'
  | 'markets'
  | 'marketBook'
  | 'placeBet'
  | 'cancelBet'
  | 'openBets'
  | 'navigation'
  | 'marker'
  | 'other'

const BETFAIR_API_PATTERNS = [
  'betfair.com',
  'betfair.bet.br',
  'bfapi',
  'ero.betfair',
  'identitysso',
  'exchange',
  'placeorders',
  'placeorder',
  'listmarket',
  'marketbook',
  'catalogue',
  'accounts',
  'wallets',
  'facet',
  'onetrust',
  'cookie'
]

const SENSITIVE_JSON_KEYS = [
  'password',
  'username',
  'token',
  'cookie',
  'authorization',
  'ssoid',
  'session',
  'x-authentication',
  'x-application',
  'credential',
  'secret'
]

const STATIC_ASSET_PATTERN = /\.(js|css|png|jpg|jpeg|gif|svg|woff2?|ico|map)(\?|$)/i

export function isBetfairRelevantUrl(url: string): boolean {
  const lower = url.toLowerCase()
  if (STATIC_ASSET_PATTERN.test(lower)) return false

  if (!lower.includes('betfair') && !lower.includes('onetrust')) return false

  return BETFAIR_API_PATTERNS.some((pattern) => lower.includes(pattern))
}

export function parseMaybeJson(raw: string): unknown {
  const trimmed = raw.trim()
  if (!trimmed) return raw

  try {
    return JSON.parse(trimmed)
  } catch {
    return maskSensitiveData(trimmed)
  }
}

export function maskNetworkPayload(data: unknown): unknown {
  if (data === null || data === undefined) return data

  if (typeof data === 'string') {
    return maskSensitiveData(data)
  }

  if (Array.isArray(data)) {
    return data.map((item) => maskNetworkPayload(item))
  }

  if (typeof data === 'object') {
    const result: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      const lowerKey = key.toLowerCase()
      if (SENSITIVE_JSON_KEYS.some((sensitive) => lowerKey.includes(sensitive))) {
        result[key] = '***MASKED***'
      } else {
        result[key] = maskNetworkPayload(value)
      }
    }
    return result
  }

  return data
}

export function inferBetfairOperationType(
  url: string,
  method: string,
  requestBody?: string
): DiagnosticOperationType {
  const lower = url.toLowerCase()
  const bodyLower = (requestBody ?? '').toLowerCase()

  if (lower.includes('identitysso') || lower.includes('/view/login') || lower.includes('/api/login')) {
    return 'login'
  }

  if (lower.includes('onetrust') || lower.includes('cookie') || lower.includes('dcc.betfair')) {
    return 'cookies'
  }

  if (
    lower.includes('placeorders') ||
    lower.includes('placeorder') ||
    lower.includes('/transactional/') ||
    bodyLower.includes('placeorders') ||
    bodyLower.includes('exchangetransactional/v1.0/place') ||
    bodyLower.includes('"instructions"')
  ) {
    return 'placeBet'
  }

  if (
    lower.includes('cancelorders') ||
    lower.includes('cancelorder') ||
    bodyLower.includes('cancelorders')
  ) {
    return 'cancelBet'
  }

  if (
    lower.includes('currentorders') ||
    lower.includes('openorders') ||
    lower.includes('listcurrentorders') ||
    lower.includes('searchorders') ||
    lower.includes('getmarketpositionviews') ||
    bodyLower.includes('exchangetransactional/v1.0/update')
  ) {
    return 'openBets'
  }

  if (
    lower.includes('wallets') ||
    lower.includes('wallet-service') ||
    lower.includes('accounts') ||
    lower.includes('balance') ||
    lower.includes('exchangeaccountbff')
  ) {
    return 'balance'
  }

  if (
    lower.includes('marketbook') ||
    lower.includes('bymarket') ||
    lower.includes('runner_exchange')
  ) {
    return 'marketBook'
  }

  if (
    lower.includes('facet') ||
    lower.includes('catalogue') ||
    lower.includes('/search') ||
    lower.includes('scan-inbf') ||
    lower.includes('navigation')
  ) {
    return 'markets'
  }

  if (method === 'GET' && (lower.includes('/exchange/') || lower.includes('betfair.bet.br'))) {
    return 'navigation'
  }

  return 'other'
}

export const OPERATION_LABELS: Record<DiagnosticOperationType, string> = {
  login: 'Login / SSO',
  cookies: 'Cookies / consentimento',
  balance: 'Saldo / conta',
  markets: 'Mercados / catálogo',
  marketBook: 'Odds / market book',
  placeBet: 'Aposta (placeOrders)',
  cancelBet: 'Cancelar ordem',
  openBets: 'Apostas abertas',
  navigation: 'Navegação',
  marker: 'Marcação manual',
  other: 'Outro'
}
