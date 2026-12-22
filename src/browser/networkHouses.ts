import type { DiagnosticOperationType, RecordableHouse } from '@bolt-types/index'
import { BETFAIR_DOMAINS, BETIONAL_DOMAINS, EX96_DOMAINS } from './officialLinks'

/** RC-G03: what is recorded of every house used through a browser. Only its own domains: never the other sites its pages call. */
const DOMAINS: Record<RecordableHouse, readonly string[]> = {
  betfair: [...BETFAIR_DOMAINS, 'onetrust.com'],
  betional: BETIONAL_DOMAINS,
  ex96: EX96_DOMAINS
}

const STATIC_ASSET = /\.(m?js|css|png|jpe?g|gif|svg|webp|avif|woff2?|ttf|otf|ico|map|mp3|mp4|webm|wasm)$/i

export function isRecordableHouse(house: string | null | undefined): house is RecordableHouse {
  return house !== null && house !== undefined && Object.hasOwn(DOMAINS, house)
}

export function isRecordableUrl(house: RecordableHouse, url: string): boolean {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return false
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'wss:') return false
  if (STATIC_ASSET.test(parsed.pathname)) return false
  return DOMAINS[house].some((domain) => parsed.hostname === domain || parsed.hostname.endsWith(`.${domain}`))
}

/** The kind of operation, from the addresses OpenBot already uses. Only a label for who reads: nothing is decided on it. */
export function operationOf(house: RecordableHouse, url: string, method: string, body?: string): DiagnosticOperationType {
  if (sendsPassword(url, method, body)) return 'login'
  if (house === 'betfair') return betfairOperation(url, method, body)
  const path = url.replace(/[?#].*$/, '').toLowerCase()
  const write = method !== 'GET'
  if (/balance|wallet/.test(path)) return 'balance'
  if (/cancel/.test(path) || (method === 'DELETE' && /order|bet/.test(path))) return 'cancelBet'
  if (/placebet|\/orders?$/.test(path) && write) return 'placeBet'
  if (/mybets|\/orders?(\/|$)|positions/.test(path)) return 'openBets'
  if (/odds|prices|book/.test(path)) return 'marketBook'
  if (/event|market|sport|currency/.test(path)) return 'markets'
  return 'other'
}

/** A request that carries the credentials of the user: neither it nor its answer is recorded, only that it happened. */
function sendsPassword(url: string, method: string, body = ''): boolean {
  if (method === 'GET') return false
  return /\/(login|signin|sign-in|authenticate|register|signup|password|callback)(\/|\?|$)/i.test(url) || /passw|senha|["'&]pwd|^pwd/i.test(body)
}

function betfairOperation(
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
