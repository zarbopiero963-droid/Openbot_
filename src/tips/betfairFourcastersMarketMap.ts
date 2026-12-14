import { findMarketDefinition } from '@betfair/betfairMarketCatalog'
import { findFourcastersMarketDefinition } from '@fourcasters/fourcastersMarketCatalog'

/** Mapa: chave oficial Betfair → chave do catálogo 4casters. */
export type BetfairToFourcastersMarketMap = Record<string, string>

export function sanitizeBetfairToFourcastersMarketMap(
  map?: BetfairToFourcastersMarketMap | null
): BetfairToFourcastersMarketMap {
  if (!map || typeof map !== 'object') return {}
  const out: BetfairToFourcastersMarketMap = {}
  for (const [rawKey, rawValue] of Object.entries(map)) {
    const betfairKey = String(rawKey ?? '').trim()
    const fourcastersKey = String(rawValue ?? '').trim()
    if (!betfairKey || !fourcastersKey) continue
    if (!findMarketDefinition(betfairKey)) continue
    if (!findFourcastersMarketDefinition(fourcastersKey)) continue
    out[betfairKey] = fourcastersKey
  }
  return out
}

/**
 * Mercado 4casters a partir do mercado Betfair da dica:
 * 1) mapeamento explícito em Configurações
 * 2) mesma chave, se existir no catálogo 4casters
 */
export function resolveFourcastersMarketFromBetfair(
  betfairMarketKey: string,
  map?: BetfairToFourcastersMarketMap | null
): string | undefined {
  const key = betfairMarketKey.trim()
  if (!key) return undefined
  const explicit = map?.[key]?.trim()
  if (explicit) return findFourcastersMarketDefinition(explicit) ? explicit : undefined
  return findFourcastersMarketDefinition(key) ? key : undefined
}
