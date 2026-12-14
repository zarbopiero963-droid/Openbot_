import type { Bookmaker, Game } from './index'
import { fourcastersGameUrl } from '../fourcasters/brands'

export const BOOKMAKERS: Bookmaker[] = [
  'betfair',
  'magicmarkets',
  'betdex',
  'fourcasters',
  'golazo',
  'betional',
  'ex96'
]

export const BOOKMAKER_LABELS: Record<Bookmaker, string> = {
  betfair: 'Betfair',
  magicmarkets: 'Magic Markets',
  betdex: 'BetDEX',
  fourcasters: '4casters',
  golazo: 'Golazo',
  betional: 'Betional',
  ex96: '96EX'
}

export const BOOKMAKER_CURRENCY: Record<Bookmaker, 'BRL' | 'USDT' | 'USDC' | 'USD'> = {
  betfair: 'BRL',
  magicmarkets: 'USDT',
  betdex: 'USDC',
  fourcasters: 'USD',
  golazo: 'USD',
  betional: 'USD',
  ex96: 'USD'
}

export type ApiExchange = Exclude<Bookmaker, 'betfair' | 'betional' | 'ex96'>

export function isBookmaker(value: unknown): value is Bookmaker {
  return BOOKMAKERS.includes(value as Bookmaker)
}

export function bookmakerLabel(bookmaker: Bookmaker | null | undefined): string {
  return bookmaker ? BOOKMAKER_LABELS[bookmaker] : 'Betfair'
}

/** Exchanges operadas por API (stake em dólar ou stablecoin). */
export function isApiExchange(bookmaker: Bookmaker | null | undefined): bookmaker is ApiExchange {
  return bookmaker === 'magicmarkets' || bookmaker === 'betdex' || isFourcastersFamily(bookmaker)
}

/** Casas operadas pela sessão do Chrome, sem chave de API. */
export function isBrowserHouse(
  bookmaker: Bookmaker | null | undefined
): bookmaker is 'betfair' | 'betional' | 'ex96' {
  return bookmaker === 'betfair' || bookmaker === 'betional' || bookmaker === 'ex96'
}

/** Jogos destas casas só entram se o matches-links da Futodds trouxer o id. */
export function usesHouseLinks(bookmaker: Bookmaker | null | undefined): boolean {
  return isApiExchange(bookmaker) || bookmaker === 'betional'
}

/** Casas da plataforma 4casters (a Golazo é white-label: mesma API, mesmo id de jogo). */
export function isFourcastersFamily(
  bookmaker: Bookmaker | null | undefined
): bookmaker is 'fourcasters' | 'golazo' {
  return bookmaker === 'fourcasters' || bookmaker === 'golazo'
}

/** Id e página do jogo na casa, vindos do link do Futodds. */
export function houseGameLink(
  game: Pick<
    Game,
    | 'magicEventId'
    | 'magicEventUrl'
    | 'betdexEventId'
    | 'betdexEventUrl'
    | 'fourcastersGameId'
    | 'fourcastersGameUrl'
    | 'betionalEventId'
    | 'betionalEventUrl'
  >,
  bookmaker: Bookmaker | null | undefined
): { id?: string; url?: string } {
  switch (bookmaker) {
    case 'magicmarkets':
      return { id: game.magicEventId, url: game.magicEventUrl }
    case 'betdex':
      return { id: game.betdexEventId, url: game.betdexEventUrl }
    case 'fourcasters':
      return { id: game.fourcastersGameId, url: game.fourcastersGameUrl }
    case 'golazo':
      return {
        id: game.fourcastersGameId,
        url: game.fourcastersGameId ? fourcastersGameUrl('golazo', game.fourcastersGameId) : undefined
      }
    case 'betional':
      return { id: game.betionalEventId, url: game.betionalEventUrl }
    default:
      return {}
  }
}

/** Domínio aceito para abrir a página do jogo de cada exchange por API. */
export const HOUSE_SITE_HOST: Record<ApiExchange, string> = {
  magicmarkets: 'magicmarkets.com',
  betdex: 'betdex.com',
  fourcasters: '4casters.io',
  golazo: 'golazo44.com'
}

export function currencyLabel(bookmaker: Bookmaker | null | undefined): string {
  const currency = BOOKMAKER_CURRENCY[bookmaker ?? 'betfair']
  return currency === 'BRL' ? 'R$' : currency
}

export function formatHouseMoney(value: number, bookmaker: Bookmaker | null | undefined): string {
  const currency = BOOKMAKER_CURRENCY[bookmaker ?? 'betfair']
  if (currency === 'BRL') {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value)
  }
  return `${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`
}
