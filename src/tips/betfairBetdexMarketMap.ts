import { findMarketDefinition } from '@betfair/betfairMarketCatalog'
import { findBetdexMarketDefinition } from '@betdex/betdexMarketCatalog'

/** Mapa: chave oficial Betfair → chave do catálogo BetDEX. */
export type BetfairToBetdexMarketMap = Record<string, string>

export function sanitizeBetfairToBetdexMarketMap(
  map?: BetfairToBetdexMarketMap | null
): BetfairToBetdexMarketMap {
  if (!map || typeof map !== 'object') return {}
  const out: BetfairToBetdexMarketMap = {}
  for (const [rawKey, rawValue] of Object.entries(map)) {
    const betfairKey = String(rawKey ?? '').trim()
    const betdexKey = String(rawValue ?? '').trim()
    if (!betfairKey || !betdexKey) continue
    if (!findMarketDefinition(betfairKey)) continue
    if (!findBetdexMarketDefinition(betdexKey)) continue
    out[betfairKey] = betdexKey
  }
  return out
}

/**
 * Mercado BetDEX a partir do mercado Betfair da dica:
 * 1) mapeamento explícito em Configurações
 * 2) mesma chave, se existir no catálogo BetDEX
 */
export function resolveBetdexMarketFromBetfair(
  betfairMarketKey: string,
  map?: BetfairToBetdexMarketMap | null
): string | undefined {
  const key = betfairMarketKey.trim()
  if (!key) return undefined
  const explicit = map?.[key]?.trim()
  if (explicit) return findBetdexMarketDefinition(explicit) ? explicit : undefined
  return findBetdexMarketDefinition(key) ? key : undefined
}
