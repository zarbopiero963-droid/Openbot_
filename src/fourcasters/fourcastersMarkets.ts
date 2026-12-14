import type { BetSide } from '@bolt-types/index'
import { resolveBetdexTarget, type BetdexTarget } from '@betdex/betdexMarkets'
import type { MarketResolveContext } from '@betfair/betfairTeamNames'
import { americanToDecimal } from './fourcastersOdds'
import type { FcBookByLine, FcBookOrder, FcGame, FcMarketType, FcParticipant, FcSingleOrderbook } from './types'

/** Mercado + seleção do OpenBot (chave Betfair) → o que procurar. A tradução é a mesma da BetDEX. */
export type FourcastersTarget = BetdexTarget

export function resolveFourcastersTarget(
  marketKey: string,
  selectionTemplate: string,
  teams?: MarketResolveContext
): FourcastersTarget | null {
  return resolveBetdexTarget(marketKey, selectionTemplate, teams)
}

/**
 * A ordem que vai para a 4casters. Não existe "contra": LAY no 1x2 vira `no` no mesmo
 * resultado; LAY em gols/handicap/ambos marcam vira a favor do lado oposto.
 */
export interface FourcastersLeg {
  gameID: string
  type: FcMarketType
  side: string
  market?: string
  number?: number
  /** Ofertas que esta ordem toma, da melhor odd para a pior. */
  levels: FourcastersLevel[]
}

export interface FourcastersLevel {
  /** Odd americana de quem toma. */
  odds: number
  /** Quanto dá para arriscar nesta oferta. */
  risk: number
}

export type FourcastersGameRole = 'main' | 'firstHalf' | 'btts' | 'teamTotalHome' | 'teamTotalAway'

const same = (a: number, b: number) => Math.abs(a - b) < 1e-9

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

const NAME_NOISE = new Set(['fc', 'cf', 'sc', 'ac', 'ud', 'cd', 'sd', 'afc', 'club', 'de', 'the', 'san', 'sebastian'])

function nameTokens(name: string): Set<string> {
  return new Set(
    normalize(name)
      .split(' ')
      .filter((token) => token.length > 2 && !NAME_NOISE.has(token))
  )
}

/** 0–1: quanto dois nomes de time se parecem (palavras em comum). */
export function teamNameSimilarity(a: string, b: string): number {
  const left = nameTokens(a)
  const right = nameTokens(b)
  if (left.size === 0 || right.size === 0) return 0
  let common = 0
  for (const token of left) {
    if (right.has(token) || [...right].some((other) => other.startsWith(token) || token.startsWith(other))) {
      common += 1
    }
  }
  return common / Math.min(left.size, right.size)
}

export function participantsOf(game: FcGame): { home?: FcParticipant; away?: FcParticipant } {
  const list = game.participants ?? []
  return {
    home: list.find((item) => item.homeAway === 'home'),
    away: list.find((item) => item.homeAway === 'away')
  }
}

/**
 * true quando a 4casters lista os times invertidos em relação ao Futodds
 * (casa da 4casters parece o visitante do Futodds e vice-versa).
 */
export function isHomeAwaySwapped(game: FcGame, teams?: MarketResolveContext): boolean {
  if (!teams?.homeTeam || !teams.awayTeam) return false
  const { home, away } = participantsOf(game)
  if (!home?.longName || !away?.longName) return false
  const straight = teamNameSimilarity(home.longName, teams.homeTeam) + teamNameSimilarity(away.longName, teams.awayTeam)
  const swapped = teamNameSimilarity(home.longName, teams.awayTeam) + teamNameSimilarity(away.longName, teams.homeTeam)
  return swapped > straight
}

function isOpen(game: FcGame | undefined): game is FcGame {
  return Boolean(game && game.isMarketOpen !== false && !game.ended)
}

/** Jogo ao vivo é um filho com liga `*-LIVE` e período Full Time. */
function liveChild(book: FcSingleOrderbook): FcGame | undefined {
  return (book.childGames ?? []).find(
    (game) => /-LIVE$/i.test(game.league ?? '') && (game.periodName ?? 'Full Time') === 'Full Time'
  )
}

function firstHalfChild(book: FcSingleOrderbook): FcGame | undefined {
  return (book.childGames ?? []).find(
    (game) => game.periodName === '1H' && !/-LIVE$/i.test(game.league ?? '')
  )
}

function propGame(book: FcSingleOrderbook, role: 'btts' | 'teamTotalHome' | 'teamTotalAway'): FcGame | undefined {
  const props = book.propGames ?? []
  if (role === 'btts') {
    return props.find(
      (game) => /BOTH_TEAMS_TO_SCORE/i.test(game.cheapDataUID ?? '') || /BOTH TEAMS TO SCORE/i.test(game.eventName ?? '')
    )
  }
  const wanted = role === 'teamTotalHome' ? /TT-HOME/i : /TT-AWAY/i
  return props.find((game) => wanted.test(game.cheapDataUID ?? ''))
}

export function gameRoleFor(target: FourcastersTarget, swapped = false): FourcastersGameRole {
  switch (target.kind) {
    case 'btts':
      return 'btts'
    case 'total':
      if (target.team) {
        const home = (target.team === 'h') !== swapped
        return home ? 'teamTotalHome' : 'teamTotalAway'
      }
      return target.period === 'HT' ? 'firstHalf' : 'main'
    case 'result':
    case 'handicap':
      return target.period === 'HT' ? 'firstHalf' : 'main'
    default:
      return 'main'
  }
}

/**
 * Qual jogo da 4casters tem o mercado agora. O mercado principal fecha no apito inicial
 * e o ao vivo segue num jogo filho próprio.
 */
export function pickGameForRole(
  book: FcSingleOrderbook,
  role: FourcastersGameRole
): { game?: FcGame; live: boolean } {
  switch (role) {
    case 'firstHalf':
      return { game: firstHalfChild(book), live: false }
    case 'btts':
    case 'teamTotalHome':
    case 'teamTotalAway':
      return { game: propGame(book, role), live: false }
    default: {
      if (isOpen(book.game)) return { game: book.game, live: false }
      const live = liveChild(book)
      return live ? { game: live, live: true } : { game: book.game, live: false }
    }
  }
}

export function isFourcastersGameTradable(game: FcGame | undefined): game is FcGame {
  return isOpen(game)
}

function decimalOf(order: FcBookOrder): number {
  return americanToDecimal(Number(order.odds))
}

function toLevels(orders: FcBookOrder[] | undefined): FourcastersLevel[] {
  return (orders ?? [])
    .map((order) => ({ odds: Math.round(Number(order.odds)), risk: Number(order.sumUntaken ?? 0), decimal: decimalOf(order) }))
    .filter((level) => level.risk > 0 && level.decimal > 1)
    .sort((a, b) => b.decimal - a.decimal)
    .map(({ odds, risk }) => ({ odds, risk }))
}

function byLine(book: FcBookByLine | undefined, line: number): FcBookOrder[] | undefined {
  if (!book) return undefined
  const key = Object.keys(book).find((item) => same(Number(item), line))
  return key === undefined ? undefined : book[key]
}

export type FourcastersOrderFields = Pick<FourcastersLeg, 'gameID' | 'type' | 'side' | 'market' | 'number'>

/** Ofertas do livro que uma ordem com estes campos toma. undefined se o jogo não tem o mercado. */
export function levelsForOrder(game: FcGame, order: FourcastersOrderFields): FourcastersLevel[] | undefined {
  const { home, away } = participantsOf(game)
  switch (order.type) {
    case 'moneyline1x2': {
      const no = order.side === 'no'
      if (order.market === 'draw') return toLevels(no ? game.draw1x2?.drawNo : game.draw1x2?.drawYes)
      if (home && order.market === home.id) {
        return toLevels(no ? game.homeMoneylines1x2?.homeNo : game.homeMoneylines1x2?.homeYes)
      }
      if (away && order.market === away.id) {
        return toLevels(no ? game.awayMoneylines1x2?.awayNo : game.awayMoneylines1x2?.awayYes)
      }
      return undefined
    }
    case 'total': {
      if (order.number === undefined) return undefined
      const orders = byLine(order.side === 'over' ? game.over : game.under, order.number)
      return orders ? toLevels(orders) : []
    }
    case 'spread': {
      if (order.number === undefined) return undefined
      const book = home && order.side === home.id ? game.homeSpreads : away && order.side === away.id ? game.awaySpreads : undefined
      if (!book) return undefined
      const orders = byLine(book, order.number)
      return orders ? toLevels(orders) : []
    }
    case 'moneyline': {
      const participant = (game.participants ?? []).find((item) => item.id === order.side)
      if (!participant) return undefined
      return toLevels(participant.homeAway === 'home' ? game.homeMoneylines : game.awayMoneylines)
    }
    default:
      return undefined
  }
}

/** Campos da ordem para o alvo no lado pedido. null se o jogo não tem este mercado. */
export function orderFieldsFor(
  target: FourcastersTarget,
  side: BetSide,
  game: FcGame,
  swapped = false
): FourcastersOrderFields | null {
  const lay = side === 'LAY'
  const { home, away } = participantsOf(game)
  const flipTeam = (team: 'h' | 'a'): 'h' | 'a' => (swapped ? (team === 'h' ? 'a' : 'h') : team)

  switch (target.kind) {
    case 'result': {
      const outcome = target.outcome === 'd' ? 'd' : flipTeam(target.outcome)
      const answer = lay ? 'no' : 'yes'
      if (outcome === 'd') return { gameID: game.id, type: 'moneyline1x2', side: answer, market: 'draw' }
      const participant = outcome === 'h' ? home : away
      if (!participant) return null
      return { gameID: game.id, type: 'moneyline1x2', side: answer, market: participant.id }
    }
    case 'total': {
      const over = target.over !== lay
      return { gameID: game.id, type: 'total', side: over ? 'over' : 'under', number: target.line }
    }
    case 'handicap': {
      const team = flipTeam(target.team)
      // LAY Casa −0,5 = a favor do Visitante +0,5.
      const backTeam = lay ? (team === 'h' ? 'a' : 'h') : team
      const participant = backTeam === 'h' ? home : away
      if (!participant) return null
      return { gameID: game.id, type: 'spread', side: participant.id, number: lay ? -target.line : target.line }
    }
    case 'btts': {
      const yes = target.yes !== lay
      const participant = (game.participants ?? []).find(
        (item) => normalize(item.longName ?? '') === (yes ? 'yes' : 'no')
      )
      if (!participant) return null
      return { gameID: game.id, type: 'moneyline', side: participant.id }
    }
    default:
      return null
  }
}

export function buildFourcastersLeg(
  target: FourcastersTarget,
  side: BetSide,
  game: FcGame,
  swapped = false
): FourcastersLeg | null {
  const fields = orderFieldsFor(target, side, game, swapped)
  if (!fields) return null
  const levels = levelsForOrder(game, fields)
  return levels ? { ...fields, levels } : null
}

export function bestLevelOdds(levels: FourcastersLevel[]): number | undefined {
  return levels[0]?.odds
}

/** Pior odd americana necessária para arriscar `risk` inteiro; undefined se não há liquidez suficiente. */
export function levelOddsForRisk(levels: FourcastersLevel[], risk: number): number | undefined {
  let filled = 0
  for (const level of levels) {
    filled += level.risk
    if (filled + 1e-9 >= risk) return level.odds
  }
  return undefined
}

/**
 * Mercado estável (`4c|<jogo principal>|<mercado>`), igual antes e depois do apito e
 * para a favor/contra — é a chave do controle de entradas duplicadas.
 */
export function buildFourcastersMarketId(rootGameID: string, target: FourcastersTarget): string {
  let scope: string
  switch (target.kind) {
    case 'result':
      scope = `result:${target.period}`
      break
    case 'total':
      scope = target.team ? `teamtotal:${target.team}:${target.line}` : `total:${target.period}:${target.line}`
      break
    case 'handicap':
      scope = `spread:${target.period}`
      break
    default:
      scope = target.kind
  }
  return `4c|${rootGameID}|${scope}`
}

export function parseFourcastersMarketId(value: string): { rootGameID: string; scope: string } | undefined {
  const [prefix, rootGameID, ...scope] = value.split('|')
  if (prefix !== '4c' || !rootGameID || scope.length === 0) return undefined
  return { rootGameID, scope: scope.join('|') }
}

/** `<gameID>|<type>|<side>|<market>|<number>` — os campos da ordem na 4casters. */
export function buildFourcastersSelectionId(leg: FourcastersOrderFields): string {
  return [leg.gameID, leg.type, leg.side, leg.market ?? '', leg.number ?? ''].join('|')
}

export function parseFourcastersSelectionId(value: string): FourcastersOrderFields | undefined {
  const [gameID, type, side, market, number] = value.split('|')
  if (!gameID || !/^[0-9a-f]{24}$/i.test(gameID) || !type || !side) return undefined
  if (!['moneyline', 'spread', 'total', 'moneyline1x2'].includes(type)) return undefined
  const parsedNumber = number === undefined || number === '' ? undefined : Number(number)
  if (parsedNumber !== undefined && !Number.isFinite(parsedNumber)) return undefined
  return { gameID, type: type as FcMarketType, side, market: market || undefined, number: parsedNumber }
}
