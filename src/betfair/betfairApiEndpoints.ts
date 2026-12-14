import { resolveBetfairExchangeUrl } from './betfairSite'

/** Application key público da Exchange web BR (diagnóstico). */
export const BETFAIR_BR_APP_KEY = 'gBMF1zhAoNgJIbxw'

/** Application key público da Exchange web internacional (betfair.com). */
export const BETFAIR_COM_APP_KEY = 'nzIFcwyWhrlwYMrh'

export const BETFAIR_BR_WALLET_URL =
  'https://was.betfair.bet.br/wallet-service/v3.0/wallets'

export const BETFAIR_BR_FACET_SEARCH_URL =
  'https://scan-inbf.betfair.bet.br/www/sports/navigation/facet/v1/search'

export const BETFAIR_BR_MARKET_BOOK_URL =
  'https://ero.betfair.bet.br/www/sports/exchange/readonly/v1/bymarket'

export const BETFAIR_BR_IMPLY_URL =
  'https://etx.betfair.bet.br/www/sports/exchange/transactional/v1.0/imply'

export const BETFAIR_BR_PLACE_ORDERS_URL =
  'https://etx.betfair.bet.br/www/sports/exchange/transactional/v1.0/placeOrders'

export const BETFAIR_BR_ETX_JSON_RPC_URL = 'https://etx.betfair.bet.br/www/etx-json-rpc'

export const BETFAIR_BR_SEARCH_ORDERS_URL =
  'https://lbr.betfair.bet.br/www/sports/exchange/reporting/live/v1.0/searchOrders'

export const BETFAIR_BR_MARKET_POSITION_URL =
  'https://lbr.betfair.bet.br/www/sports/exchange/reporting/live/v1.0/getMarketPositionViews'

export const BETFAIR_DCC_CONSENT_URL = 'https://dcc.betfair.com/consent'

/** Fallback internacional */
export const BETFAIR_GLOBAL_PLACE_ORDERS_URL =
  'https://ero.betfair.com/www/sports/exchange/placeOrders/v1'

export function buildBetfairApiUrl(
  baseUrl: string,
  query?: Record<string, string>
): string {
  const parsed = new URL(baseUrl)
  parsed.searchParams.set('_ak', BETFAIR_BR_APP_KEY)
  parsed.searchParams.set('alt', 'json')

  if (query) {
    for (const [key, value] of Object.entries(query)) {
      parsed.searchParams.set(key, value)
    }
  }

  return parsed.toString()
}

export function buildWalletServiceUrl(): string {
  const parsed = new URL(BETFAIR_BR_WALLET_URL)
  parsed.searchParams.set('walletNames', '[MAIN,EXCHANGE_BONUS_CASH]')
  parsed.searchParams.set('alt', 'json')
  return parsed.toString()
}

export function isBetfairBrSite(siteUrl?: string): boolean {
  try {
    const host = new URL(resolveBetfairExchangeUrl(siteUrl)).hostname.toLowerCase()
    return host.includes('betfair.bet.br')
  } catch {
    return true
  }
}

/** Hosts da Exchange BR → hosts equivalentes em betfair.com. */
const BETFAIR_COM_HOST_BY_BR: Record<string, string> = {
  'www.betfair.bet.br': 'www.betfair.com',
  'identitysso.betfair.bet.br': 'identitysso.betfair.com',
  'ero.betfair.bet.br': 'ero.betfair.com',
  'etx.betfair.bet.br': 'ero.betfair.com',
  'was.betfair.bet.br': 'ero.betfair.com',
  'lbr.betfair.bet.br': 'ero.betfair.com',
  'scan-inbf.betfair.bet.br': 'www.betfair.com',
  'ips.betfair.bet.br': 'ips.betfair.com'
}

/**
 * No site internacional, troca hosts *.betfair.bet.br pelos equivalentes .com
 * e a app key da Exchange web BR pela da Exchange .com.
 */
export function alignBetfairApiUrl(url: string, siteUrl?: string): string {
  if (isBetfairBrSite(siteUrl)) return url

  try {
    const parsed = new URL(url)
    const host = parsed.hostname.toLowerCase()
    const mapped = BETFAIR_COM_HOST_BY_BR[host]
    if (mapped) {
      parsed.hostname = mapped
    } else if (host.endsWith('betfair.bet.br')) {
      parsed.hostname = host.replace(/betfair\.bet\.br$/, 'betfair.com')
    }
    if (parsed.searchParams.get('_ak') === BETFAIR_BR_APP_KEY) {
      parsed.searchParams.set('_ak', BETFAIR_COM_APP_KEY)
    }
    return parsed.toString()
  } catch {
    return url
  }
}
