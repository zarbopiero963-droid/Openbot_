import type { Session } from 'electron'
import { logger } from '@logging/index'

/**
 * RC-B01 (D-GEO-1) — decisione del proprietario del 20/12/2026:
 * nessuna geolocalizzazione artificiale. OpenBot non imposta coordinate,
 * non concede automaticamente il permesso `geolocation` e non ritenta
 * automaticamente la pagina "geolocation-required". Si usa solo la
 * localizzazione autentica e i normali controlli del provider; se Betfair
 * richiede la posizione, la capability resta BLOCKED e l'utente viene informato.
 */

/** Hostname esatti del sito Betfair internazionale (.com). */
export const BETFAIR_INTERNATIONAL_HOSTS: readonly string[] = Object.freeze([
  'www.betfair.com',
  'identitysso.betfair.com'
])

/** Hostname esatti del sito Betfair Brasile (.bet.br). */
export const BETFAIR_BRAZIL_HOSTS: readonly string[] = Object.freeze([
  'www.betfair.bet.br',
  'identitysso.betfair.bet.br'
])

/**
 * Betfair Italia (betfair.it) NON è implementata (RC-H14): è una configurazione
 * distinta e non condivide implicitamente l'allowlist dei siti .com/.bet.br.
 */
export const BETFAIR_SUPPORTED_HOSTS: readonly string[] = Object.freeze([
  ...BETFAIR_INTERNATIONAL_HOSTS,
  ...BETFAIR_BRAZIL_HOSTS
])

function hostnameOf(url: string | undefined | null): string | null {
  if (!url) return null
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:') return null
    return parsed.hostname.toLowerCase()
  } catch {
    return null
  }
}

/** Confronto esatto dell'hostname (niente `includes('betfair')`). */
export function isAllowlistedBetfairOrigin(url: string | undefined | null): boolean {
  const host = hostnameOf(url)
  return host !== null && BETFAIR_SUPPORTED_HOSTS.includes(host)
}

/**
 * Decisione sui permessi della partizione Betfair: fail-closed.
 * Nessun permesso viene concesso automaticamente, `geolocation` compresa,
 * qualunque sia l'origin (anche quelle in allowlist).
 */
export function decideBetfairPermission(
  permission: string,
  requestingUrl: string | undefined | null,
  logRequest = true
): boolean {
  if (logRequest && permission === 'geolocation' && isAllowlistedBetfairOrigin(requestingUrl)) {
    logger.warning(
      'Betfair ha richiesto la geolocalizzazione: permesso non concesso automaticamente (solo localizzazione autentica; capability BLOCKED)',
      'BetfairGeolocation'
    )
  }
  return false
}

export function setupBetfairSessionPermissions(session: Session): void {
  session.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const origin = details?.requestingUrl ?? webContents?.getURL()
    callback(decideBetfairPermission(permission, origin))
  })

  session.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
    // Il check handler può essere invocato spesso (es. navigator.permissions.query):
    // stessa decisione fail-closed, ma si registra solo dal request handler.
    return decideBetfairPermission(permission, requestingOrigin, false)
  })
}

export function isGeolocationRequiredUrl(url: string | undefined | null): boolean {
  return (url ?? '').toLowerCase().includes('geolocation-required')
}

export const GEOLOCATION_BLOCKED_MESSAGE =
  'Betfair richiede la localizzazione: OpenBot non la simula né la concede automaticamente. ' +
  'Capability BLOCKED finché il sito non accetta la localizzazione autentica dell’utente.'

/**
 * Rileva la pagina "geolocation-required" senza ricaricare né ritentare.
 * Restituisce `false` (BLOCKED) se la pagina è presente.
 */
export function checkGeolocationGate(url: string | undefined | null, source: string): boolean {
  if (!isGeolocationRequiredUrl(url)) return true
  logger.warning(`${GEOLOCATION_BLOCKED_MESSAGE} Nessun nuovo tentativo automatico.`, source)
  return false
}
