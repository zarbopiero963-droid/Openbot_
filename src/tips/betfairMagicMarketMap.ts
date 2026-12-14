import { findMarketDefinition, listMarketOptionsForUi } from '@betfair/betfairMarketCatalog'
import {
  findMagicMarketDefinition,
  listMagicMarketOptionsForUi
} from '@magicmarkets/magicMarketCatalog'

/** Mapa: chave oficial Betfair → chave oficial Magic Markets. */
export type BetfairToMagicMarketMap = Record<string, string>

export function sanitizeBetfairToMagicMarketMap(
  map?: BetfairToMagicMarketMap | null
): BetfairToMagicMarketMap {
  if (!map || typeof map !== 'object') return {}
  const out: BetfairToMagicMarketMap = {}
  for (const [rawKey, rawValue] of Object.entries(map)) {
    const betfairKey = String(rawKey ?? '').trim()
    const magicKey = String(rawValue ?? '').trim()
    if (!betfairKey || !magicKey) continue
    if (!findMarketDefinition(betfairKey)) continue
    if (!findMagicMarketDefinition(magicKey)) continue
    out[betfairKey] = magicKey
  }
  return out
}

/**
 * Resolve o mercado Magic a partir do mercado Betfair (dicas CSV / catálogo).
 * 1) mapeamento explícito em Configurações
 * 2) mesma chave, se existir no catálogo Magic
 */
export function resolveMagicMarketFromBetfair(
  betfairMarketKey: string,
  map?: BetfairToMagicMarketMap | null
): string | undefined {
  const key = betfairMarketKey.trim()
  if (!key) return undefined

  const explicit = map?.[key]?.trim()
  if (explicit) {
    return findMagicMarketDefinition(explicit) ? explicit : undefined
  }

  if (findMagicMarketDefinition(key)) return key
  return undefined
}

export function listBetfairMarketsForMapping(): Array<{ value: string; label: string }> {
  return listMarketOptionsForUi()
}

export function listMagicMarketsForMapping(): Array<{ value: string; label: string }> {
  return listMagicMarketOptionsForUi()
}

/** Valor inicial do select: mapa salvo, senão mesma chave se a Magic tiver. */
export function defaultMagicMappingValue(
  betfairKey: string,
  map?: BetfairToMagicMarketMap | null
): string {
  const saved = map?.[betfairKey]?.trim()
  if (saved && findMagicMarketDefinition(saved)) return saved
  if (findMagicMarketDefinition(betfairKey)) return betfairKey
  return ''
}
