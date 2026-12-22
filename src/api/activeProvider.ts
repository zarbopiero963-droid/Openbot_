import type { BettingProvider, Bookmaker } from '@bolt-types/index'
import type { OrderEvidenceSource } from '@execution/orderEvidence'
import { betfairProvider } from '@betfair/index'
import { magicMarketsProvider } from '@magicmarkets/index'
import { betdexProvider } from '@betdex/index'
import { fourcastersProviders } from '@fourcasters/index'
import { betionalProvider } from '../betional/index'
import { ex96Provider } from '../ex96/index'

let activeProvider: BettingProvider = betfairProvider
let activeBookmaker: Bookmaker | null = null

export const PROVIDERS: Record<Bookmaker, BettingProvider & OrderEvidenceSource & { getCachedBalance(): number }> = {
  betfair: betfairProvider,
  magicmarkets: magicMarketsProvider,
  betdex: betdexProvider,
  fourcasters: fourcastersProviders.fourcasters,
  golazo: fourcastersProviders.golazo,
  betional: betionalProvider,
  ex96: ex96Provider
}

export function setActiveBookmaker(bookmaker: Bookmaker | null): void {
  activeBookmaker = bookmaker
  activeProvider = bookmaker ? PROVIDERS[bookmaker] : betfairProvider
}

export function getActiveBookmaker(): Bookmaker | null {
  return activeBookmaker
}

export function getActiveProvider(): BettingProvider {
  return activeProvider
}
