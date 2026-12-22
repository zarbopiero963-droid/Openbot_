import { shell } from 'electron'
import { logger } from '@logging/index'
import { HOUSE_SITE_HOST } from '../types/houses'

export const BETFAIR_DOMAINS: readonly string[] = ['betfair.com', 'betfair.bet.br']
export const BETIONAL_DOMAINS: readonly string[] = ['betional.com']
export const EX96_DOMAINS: readonly string[] = ['96ex.one']

/** Official domains of the supported houses: the only ones OpenBot opens in the system browser. */
export const OFFICIAL_DOMAINS: readonly string[] = [
  ...BETFAIR_DOMAINS,
  ...BETIONAL_DOMAINS,
  ...EX96_DOMAINS,
  ...Object.values(HOUSE_SITE_HOST)
]

/** Query parameters that attribute a visit to an affiliate (I-14: official direct links only). */
const AFFILIATE_PARAMS = /^(ref|refid|referral|referrer|aff|affid|aff_id|affiliate|affiliate_id|affiliateid|btag|partner|partnerid)$/i

/** True for an https page of one of the domains or of their subdomains. */
export function isOfficialUrl(url: string, domains: readonly string[] = OFFICIAL_DOMAINS): boolean {
  return officialUrl(url, domains) !== null
}

/** The official direct link, without affiliate parameters; null when the address must not be opened. */
export function officialUrl(url: string, domains: readonly string[] = OFFICIAL_DOMAINS): string | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return null
  if (!domains.some((domain) => parsed.hostname === domain || parsed.hostname.endsWith(`.${domain}`))) return null
  const affiliate = [...parsed.searchParams.keys()].filter((key) => AFFILIATE_PARAMS.test(key))
  if (affiliate.length === 0) return url
  for (const key of affiliate) parsed.searchParams.delete(key)
  return parsed.toString()
}

/** The only way OpenBot opens the system browser. Returns false when the address is refused; the system's own error is thrown. */
export async function openOfficialLink(url: string, domains: readonly string[] = OFFICIAL_DOMAINS): Promise<boolean> {
  const allowed = officialUrl(url, domains)
  if (!allowed) {
    logger.warning('Link externo recusado: só https de domínios oficiais das casas', 'OfficialLinks')
    return false
  }
  await shell.openExternal(allowed)
  return true
}

/** For links opened by a page (`window.open`): nobody waits for the outcome, which is only logged. */
export function openOfficialLinkFromPage(url: string): void {
  openOfficialLink(url).catch((err) => {
    logger.warning(`Falha ao abrir o link externo: ${err instanceof Error ? err.message : String(err)}`, 'OfficialLinks')
  })
}
