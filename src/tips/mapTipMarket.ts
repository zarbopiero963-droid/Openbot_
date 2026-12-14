import type { AppSettings, BetSide, Bookmaker, Tip } from '@bolt-types/index'
import { findMarketDefinition } from '@betfair/betfairMarketCatalog'
import {
  resolveMagicMarketFromBetfair,
  type BetfairToMagicMarketMap
} from './betfairMagicMarketMap'
import {
  resolveBetdexMarketFromBetfair,
  type BetfairToBetdexMarketMap
} from './betfairBetdexMarketMap'
import { resolveFourcastersMarketFromBetfair } from './betfairFourcastersMarketMap'

export interface TipOrderTarget {
  market: string
  selection: string
  side: BetSide
}

function compactMarketType(value: string): string {
  return value.trim().toUpperCase().replace(/[\s-]+/g, '_')
}

export function mapCsvMarketType(marketType: string, selectionName = ''): string | undefined {
  const raw = marketType.trim()
  if (findMarketDefinition(raw)) return raw

  const compact = compactMarketType(raw)
  if (findMarketDefinition(compact)) return compact

  const half = /(?:_1ST_HALF|_HT)$/.test(compact)
  const digits = compact.match(/^OVER_UNDER_(\d)[_]?(\d)(?:_GOALS)?(?:_1ST_HALF|_HT)?$/)
  if (digits) {
    const key = `OVER_UNDER_${digits[1]}.${digits[2]}_GOALS${half ? '_1ST_HALF' : ''}`
    if (findMarketDefinition(key)) return key
  }

  const dotted = compact.match(/^OVER_UNDER_(\d+[.,]\d)(?:_GOALS)?(?:_1ST_HALF|_HT)?$/)
  if (dotted) {
    const key = `OVER_UNDER_${dotted[1].replace(',', '.')}_GOALS${half ? '_1ST_HALF' : ''}`
    if (findMarketDefinition(key)) return key
  }

  const fromSelection = selectionName.toLowerCase().match(/(?:menos|mais)\s+de\s+(\d+[,.]\d)\s+gols/)
  if (fromSelection) {
    const key = `OVER_UNDER_${fromSelection[1].replace(',', '.')}_GOALS`
    if (findMarketDefinition(key)) return key
  }

  return undefined
}

export function resolveTipOrder(tip: Pick<Tip, 'marketType' | 'selectionName' | 'side'>): TipOrderTarget | null {
  const market = mapCsvMarketType(tip.marketType, tip.selectionName)
  if (!market) return null
  return {
    market,
    selection: tip.selectionName,
    side: tip.side === 'LAY' ? 'LAY' : 'BACK'
  }
}

/** Mapa Betfair → casa ativa salvo em Configurações (Betfair não usa mapa). */
export function tipMarketMapFor(
  settings: Pick<
    AppSettings,
    | 'betfairToMagicMarketMap'
    | 'betfairToBetdexMarketMap'
    | 'betfairToFourcastersMarketMap'
    | 'betfairToGolazoMarketMap'
  >,
  bookmaker: Bookmaker | null | undefined
): Record<string, string> | undefined {
  if (bookmaker === 'magicmarkets') return settings.betfairToMagicMarketMap
  if (bookmaker === 'betdex') return settings.betfairToBetdexMarketMap
  if (bookmaker === 'fourcasters') return settings.betfairToFourcastersMarketMap
  if (bookmaker === 'golazo') return settings.betfairToGolazoMarketMap
  return undefined
}

/** Dica CSV (Betfair) → alvo na casa ativa. As exchanges por API aplicam o mapa de Configurações. */
export function resolveTipOrderForBookmaker(
  tip: Pick<Tip, 'marketType' | 'selectionName' | 'side'>,
  bookmaker: Bookmaker | null | undefined,
  marketMap?: BetfairToMagicMarketMap | BetfairToBetdexMarketMap | Record<string, string> | null
): TipOrderTarget | null {
  const base = resolveTipOrder(tip)
  if (!base) return null

  let market: string | undefined
  switch (bookmaker) {
    case 'magicmarkets':
      market = resolveMagicMarketFromBetfair(base.market, marketMap)
      break
    case 'betdex':
      market = resolveBetdexMarketFromBetfair(base.market, marketMap)
      break
    case 'fourcasters':
    case 'golazo':
      market = resolveFourcastersMarketFromBetfair(base.market, marketMap)
      break
    default:
      return base
  }
  if (!market) return null
  return { ...base, market }
}
