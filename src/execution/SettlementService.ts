import type { BetRecord, BetStatus, Bookmaker, Game } from '@bolt-types/index'
import { logger } from '@logging/index'
import { betfairBrowser } from '@browser/index'
import { betfairApiExecutor } from '@betfair/BetfairApiExecutor'
import type { ParsedBetOrderSnapshot } from '@betfair/responseParser'
import type { OrderFill, SettlementChange, StorageManager } from '@storage/index'
import { getActiveBookmaker } from '@api/activeProvider'
import { killSwitch } from './killSwitch'
import { orderAudit } from './orderAudit'
import { realGate } from './realGate'
import { magicApi, magicMarketsProvider } from '@magicmarkets/index'
import { describeMagicCloseReason, mapMagicOrderStatus } from '@magicmarkets/magicOrderStatus'
import { betdexProvider } from '@betdex/index'
import { fourcastersProviders, FOURCASTERS_BRANDS, type FourcastersBrandId } from '@fourcasters/index'
import { isFourcastersFamily } from '@bolt-types/houses'
import { betionalProvider } from '../betional/BetionalProvider'
import { betionalSession } from '../betional/BetionalSession'
import { betionalQuantities, betStatusFromBetional } from '../betional/betionalOrders'
import { ex96Provider } from '../ex96/Ex96Provider'
import { ex96Session } from '../ex96/Ex96Session'
import { ex96Quantities, mapOfferState } from '../ex96/ex96Parser'
import { clampOrderDurationSeconds } from '@strategies/orderExecutionOptions'
import {
  magicEventIdFromMarketId,
  outcomeFromWinlossGrid,
  parseMagicMarketId,
  profitFromWinlossCell
} from '@magicmarkets/magicSettlement'
import {
  calculateSettledProfit,
  calculateNetProfitFromGross,
  commissionRateFor,
  isGameFinishedStatus,
  resolveMatchOddsOutcome,
  resolveOverUnderOutcome,
  resolveOverUnderOutcomeAtFullTime,
  settledPosition,
  type SettlementOutcome
} from './betSettlementMath'

export const UNMATCHED_REFRESH_MS = 30 * 60 * 1000
export const MAGIC_UNMATCHED_REFRESH_MS = 10 * 1000

function mapOrderSnapshotToStatus(snapshot: ParsedBetOrderSnapshot): BetStatus {
  switch (snapshot.lifecycle) {
    case 'UNMATCHED':
      return 'UNMATCHED'
    case 'MATCHED':
      return 'ACCEPTED'
    case 'SETTLED':
      return 'SETTLED'
    // FU-B04-D: only the rest was closed, the matched part is a position until it is settled.
    case 'CANCELLED':
    case 'LAPSED':
      if (!((snapshot.matchedStake ?? 0) > 0)) return snapshot.lifecycle
      return snapshot.profit === undefined ? 'ACCEPTED' : 'SETTLED'
    case 'VOIDED':
      return 'VOIDED'
    default:
      return 'UNKNOWN'
  }
}

/** Nothing new to store: a row that did not change must not take the order lock at every check. */
function sameOdds(bet: BetRecord, odds: number | undefined): boolean {
  return !odds || Math.abs(odds - bet.odds) <= 0.0001
}
/** RC-C02: true when the provider gives quantities that are not the ones of the row. */
function fillChanged(bet: BetRecord, fill: OrderFill): boolean {
  if (fill.matchedStake === undefined) return false
  // "Matched for zero" contradicts itself: the storage does not use it, so it would differ at every check.
  if (fill.matchedStake === 0 && bet.status === 'ACCEPTED') return false
  const differs = (ours?: number, theirs?: number): boolean => ours !== theirs && !(Math.abs((ours ?? NaN) - (theirs ?? NaN)) <= 0.0001)
  return differs(bet.matchedStake, fill.matchedStake) || differs(bet.remainingStake, fill.remainingStake) ||
    (fill.matchedStake > 0 && (fill.matchedOdds ?? 0) > 1 && differs(bet.matchedOdds, fill.matchedOdds))
}

/**
 * RC-C02: a matched part already read cannot become "nothing matched" (only a void takes it away). The two answers
 * contradict each other: the row, and its exposure, stay as they are. `neverLess`: nor become a smaller part, for a
 * bookmaker that has no partial void.
 */
function erasesMatched(bet: BetRecord, next: BetStatus | null, fill: OrderFill, neverLess = false): boolean {
  const before = bet.matchedStake ?? 0
  const now = fill.matchedStake ?? 0
  if (!(before > 0) || next === 'VOIDED' || next === 'SETTLED') return false
  if (now > 0 ? !(neverLess && before - now > 0.0001) : next === 'ACCEPTED') return false
  warnOnce(contradictionsLogged, bet, `a casa informa ${next} com ${now} correspondido, mas ${before} já constava como correspondido; nada foi alterado. Confira em Minhas apostas.`)
  return true
}
/** One warning of each kind for each row: the check is repeated until the bookmaker settles it. */
const contradictionsLogged = new Set<string>()
const unprovenLogged = new Set<string>()
const overdueLogged = new Set<string>()
function warnOnce(logged: Set<string>, bet: BetRecord, text: string): void {
  if (logged.has(bet.id)) return
  logged.add(bet.id)
  logger.warning(`Aposta ${bet.id}: ${text}`, 'SettlementService')
}

/** A final result, with the quantities read together with it. */
interface Settled {
  profit: number
  fill?: OrderFill
}
const settledFor = (profit: number | null): Settled | null => (profit === null ? null : { profit })

const CLOSED_UNMATCHED: ReadonlySet<BetStatus> = new Set(['LAPSED', 'CANCELLED', 'REJECTED'])

export class SettlementService {
  /**
   * RC-C03: the only write of this service. It waits for the order lock and changes the row only if it still is the
   * one the decision was made on; otherwise nothing changes and the next check decides again. A REAL order is closed
   * as "nothing matched" only when the bookmaker says so: an amount it does not give is not zero.
   */
  private async write(storage: StorageManager, bet: BetRecord, change: SettlementChange): Promise<boolean> {
    if (bet.mode === 'REAL' && CLOSED_UNMATCHED.has(change.status) && change.fill?.matchedStake !== 0) {
      warnOnce(unprovenLogged, bet, `a casa informa ${change.status} sem dizer quanto foi correspondido; nada foi alterado. Confira em Minhas apostas.`)
      return false
    }
    const stored = await storage.applySettlement(bet, change)
    if (!stored) {
      logger.info(`Aposta ${bet.id} mudou durante a consulta à casa: ${change.status} não aplicado, nova verificação no próximo ciclo`, 'SettlementService')
      return false
    }
    // What follows in the same check is decided on the row as it is now.
    Object.assign(bet, { limitOdds: undefined, matchedStake: undefined, matchedOdds: undefined, remainingStake: undefined }, stored)
    return true
  }

  async refreshUnmatchedBets(storage: StorageManager): Promise<number> {
    if (getActiveBookmaker() === 'magicmarkets') {
      return this.refreshMagicOrders(storage)
    }
    if (getActiveBookmaker() === 'betdex') {
      return this.refreshBetdexOrders(storage)
    }
    const activeHouse = getActiveBookmaker()
    if (isFourcastersFamily(activeHouse)) {
      return this.refreshFourcastersOrders(activeHouse, storage)
    }
    if (activeHouse === 'betional') {
      return this.refreshBetionalOrders(storage)
    }
    if (activeHouse === 'ex96') {
      return this.refreshEx96Orders(storage)
    }
    if (!betfairBrowser.isConnected()) return 0

    const openBets = await storage.getOpenRealBets()
    if (openBets.length === 0) return 0

    let updatedCount = 0

    for (const bet of openBets) {
      try {
        const snapshot = await betfairApiExecutor.resolveBetOrder(betfairBrowser.getWebContents(), {
          marketId: bet.marketId,
          selectionId: bet.selectionId,
          betId: bet.externalBetId
        })
        if (!snapshot || snapshot.lifecycle === 'UNKNOWN') continue

        let nextStatus = mapOrderSnapshotToStatus(snapshot)
        if (nextStatus === 'UNKNOWN' || erasesMatched(bet, nextStatus, snapshot)) continue
        if (nextStatus === 'SETTLED' && snapshot.profit === undefined) {
          nextStatus = 'ACCEPTED'
        }
        const nextOdds = snapshot.matchedOdds
        const nextResult =
          nextStatus === 'SETTLED'
            ? snapshot.profit !== undefined
              ? Math.round(snapshot.profit * 100) / 100
              : undefined
            : nextStatus === 'VOIDED'
              ? 0
              : undefined

        const statusChanged = nextStatus !== bet.status
        const settledNow = nextStatus === 'SETTLED' && bet.result === undefined && nextResult !== undefined
        const idChanged = snapshot.betId !== undefined && snapshot.betId !== bet.externalBetId
        if (!statusChanged && !settledNow && !idChanged && sameOdds(bet, nextOdds) && !fillChanged(bet, snapshot)) continue

        if (!(await this.write(storage, bet, {
          status: nextStatus, result: nextResult, externalBetId: snapshot.betId ?? bet.externalBetId, odds: nextOdds, fill: snapshot
        }))) continue
        updatedCount += 1

        const label =
          nextStatus === 'UNMATCHED'
            ? 'unmatched, aguardando corresponder'
            : nextStatus === 'ACCEPTED'
              ? 'correspondida'
              : `status ${snapshot.betfairStatus ?? nextStatus}`
        logger.info(
          `Status Betfair atualizado: ${bet.eventName} — ${bet.selectionName} → ${label}`,
          'SettlementService',
          { strategyId: bet.strategyId }
        )
      } catch (err) {
        logger.warning(
          `Falha ao atualizar status da aposta ${bet.id}: ${err instanceof Error ? err.message : String(err)}`,
          'SettlementService'
        )
      }
    }

    return updatedCount
  }

  private async refreshBetionalOrders(storage: StorageManager): Promise<number> {
    if (!betionalSession.isConnected()) return 0
    const openBets = await storage.getOpenRealBets()
    if (openBets.length === 0) return 0
    let updatedCount = 0
    for (const bet of openBets) {
      if (!bet.externalBetId) continue
      try {
        const state = await betionalProvider.readOrderState(bet.externalBetId)
        if (!state) continue
        const nextStatus = betStatusFromBetional(state)
        const fill = { ...betionalQuantities(state), matchedOdds: state.odds }
        if (nextStatus === bet.status && sameOdds(bet, state.odds) && !fillChanged(bet, fill)) continue
        if (nextStatus === 'UNKNOWN' || erasesMatched(bet, nextStatus, fill, true)) continue
        const result = nextStatus === 'CANCELLED' || nextStatus === 'LAPSED' ? 0 : undefined
        if (await this.write(storage, bet, { status: nextStatus, result, odds: state.odds, fill })) updatedCount += 1
      } catch (err) {
        logger.warning(
          `Falha ao atualizar ordem Betional ${bet.id}: ${err instanceof Error ? err.message : String(err)}`,
          'SettlementService'
        )
      }
    }
    return updatedCount
  }

  private async refreshEx96Orders(storage: StorageManager): Promise<number> {
    if (!ex96Session.isConnected()) return 0
    const openBets = await storage.getOpenRealBets()
    if (openBets.length === 0) return 0
    let updatedCount = 0
    for (const bet of openBets) {
      if (!bet.externalBetId) continue
      try {
        const offer = await ex96Provider.readOfferState(bet.externalBetId)
        if (!offer) continue
        const nextStatus = mapOfferState(offer)
        const odds = offer.averagePrice || offer.price || undefined
        const fill = { ...ex96Quantities(offer), matchedOdds: offer.averagePrice || undefined }
        if (nextStatus === bet.status && sameOdds(bet, odds) && !fillChanged(bet, fill)) continue
        if (nextStatus === 'UNKNOWN' || erasesMatched(bet, nextStatus, fill)) continue
        const result = nextStatus === 'CANCELLED' || nextStatus === 'LAPSED' ? 0 : undefined
        if (await this.write(storage, bet, { status: nextStatus, result, odds: odds, fill })) updatedCount += 1
      } catch (err) {
        logger.warning(
          `Falha ao atualizar ordem 96EX ${bet.id}: ${err instanceof Error ? err.message : String(err)}`,
          'SettlementService'
        )
      }
    }
    return updatedCount
  }

  async settleOpenBets(storage: StorageManager, liveGames: Game[]): Promise<number> {
    const openBets = await storage.getUnsettedBets()
    if (openBets.length === 0) {
      logger.info('Liquidação: nenhuma aposta ACCEPTED/PENDING pendente', 'SettlementService')
      return 0
    }

    logger.info(`Liquidação: ${openBets.length} aposta(s) a verificar`, 'SettlementService')

    const gamesById = new Map(liveGames.map((game) => [String(game.id), game]))

    for (const bet of openBets) {
      if (gamesById.has(String(bet.eventId))) continue
      const stored = await this.loadStoredGame(storage, bet.eventId)
      if (stored) gamesById.set(String(bet.eventId), stored)
    }

    let settledCount = 0
    const house = getActiveBookmaker() ?? storage.getBookmaker()

    for (const bet of openBets) {
      if (bet.mode === 'SIMULATION' && bet.status !== 'ACCEPTED') {
        logger.info(`Liquidação SIM ignorada sem fill confermato: ${bet.id} (${bet.status})`, 'SettlementService')
        continue
      }
      try {
        const game = gamesById.get(String(bet.eventId))
        const settled = await this.resolveProfit(bet, game, storage, house)
        if (settled === null) {
          if (storage.isOverdue(bet)) {
            warnOnce(overdueLogged, bet, 'continua aberta depois do prazo normal e a casa não informa um resultado utilizável; ela conta na exposição até ser resolvida em Ordens a verificar')
          }
          logger.info(
            `Liquidação pendente: ${bet.eventName} — ${bet.selectionName} (status ${bet.status}, betId ${bet.externalBetId ?? '—'}, jogo ${game ? `${game.homeScore ?? '?'}x${game.awayScore ?? '?'} ${game.status}` : 'ausente'})`,
            'SettlementService',
            { strategyId: bet.strategyId }
          )
          continue
        }

        const { profit, fill } = settled
        if (!(await this.write(storage, bet, { status: 'SETTLED', result: profit, fill }))) continue
        settledCount += 1

        const label = profit >= 0 ? `lucro ${profit.toFixed(2)}` : `prejuízo ${profit.toFixed(2)}`
        logger.info(
          `Aposta liquidada: ${bet.eventName} — ${bet.selectionName} → ${label}`,
          'SettlementService',
          { strategyId: bet.strategyId }
        )
      } catch (err) {
        logger.warning(
          `Falha ao liquidar aposta ${bet.id}: ${err instanceof Error ? err.message : String(err)}`,
          'SettlementService'
        )
      }
    }

    return settledCount
  }

  private async resolveProfit(
    bet: BetRecord,
    liveGame: Game | undefined,
    storage: StorageManager,
    house: string | null = getActiveBookmaker()
  ): Promise<Settled | null> {
    let magicSnapshot: Awaited<ReturnType<typeof magicMarketsProvider.readOrderProfit>> = null

    if (bet.mode === 'REAL') {
      if (house === 'betional') {
        return this.resolveFromBetional(bet)
      }
      if (house === 'ex96') {
        return this.resolveFromEx96(bet, storage)
      }
      if (house === 'betdex') {
        // Na BetDEX só vale o resultado da própria API (status da ordem + P/L dos trades).
        return this.resolveFromBetdex(bet, storage)
      }
      if (house === 'fourcasters' || house === 'golazo') {
        // Na 4casters (e na Golazo) só vale o `result` das apostas liquidadas (já com a comissão).
        return this.resolveFromFourcasters(house, bet, storage)
      }
      if (house === 'magicmarkets') {
        const fromMagic = await this.resolveFromMagic(bet, storage)
        if (fromMagic.action === 'SKIP') return null
        if (fromMagic.action === 'SETTLED') return { profit: fromMagic.profit, fill: fromMagic.fill }
        magicSnapshot = fromMagic.snapshot
      } else {
        const fromBetfair = await this.resolveFromBetfair(bet, storage)
        if (fromBetfair === 'SKIP') return null
        if (fromBetfair !== null) return fromBetfair
      }
    }

    const game =
      liveGame ??
      (await this.loadStoredGame(storage, bet.eventId)) ??
      (await this.findStoredGameByName(storage, bet.eventName))
    if (!game) return null

    // Com placar Futodds + bet_type Magic: usa winloss_grid (forma correta da API)
    const betType = magicSnapshot?.betType ?? parseMagicMarketIdSafe(bet.marketId)?.betType
    const sport = magicSnapshot?.sport ?? parseMagicMarketIdSafe(bet.marketId)?.sport ?? 'fb'
    if (
      house === 'magicmarkets' &&
      betType &&
      (game.homeScore !== undefined || game.awayScore !== undefined) &&
      (isGameFinishedStatus(game.status) || looksLikeFinishedGame(bet, game))
    ) {
      const home = game.homeScore ?? 0
      const away = game.awayScore ?? 0
      const grid =
        magicSnapshot?.winlossGrid ?? (await magicApi.getBetTypeWinlossGrid(sport, betType))
      const cell = outcomeFromWinlossGrid(grid, home, away)
      if (cell) {
        const position = this.magicPosition(bet, magicSnapshot)
        if (!position) return null
        const fromGrid = profitFromWinlossCell(cell, bet.side, position.odds, position.stake)
        if (fromGrid !== undefined) {
          logger.info(
            `Liquidação via winloss_grid Magic: ${bet.eventName} ${home}x${away} → ${cell} → ${fromGrid.toFixed(2)} USDT`,
            'SettlementService',
            { strategyId: bet.strategyId }
          )
          if (bet.mode !== 'SIMULATION') return { profit: fromGrid }
          return settledFor(await this.simulatedNet(fromGrid, bet, house, storage))
        }
      }
    }

    const position = house === 'magicmarkets' ? this.magicPosition(bet, magicSnapshot) : settledPosition(bet)
    // A part of a REAL order was still open: the provider will say how much was matched in the end.
    if (!position) return null
    const gross = this.resolveFromGameScore({ ...bet, ...position }, game)
    if (gross === null || bet.mode !== 'SIMULATION') return settledFor(gross)
    return settledFor(await this.simulatedNet(gross, bet, house, storage))
  }

  /** RC-D05: with the rate of the account in use when the paper order was made. null = rate not known. */
  private async simulatedNet(gross: number, bet: BetRecord, house: string | null, storage: StorageManager): Promise<number | null> {
    const settings = await storage.getSettings()
    const byAccount = Object.keys(settings.commissionRatesByAccount?.[house as Bookmaker] ?? {}).length > 0
    const [order] = byAccount && bet.clientReference ? await storage.findSimulatedProviderOrdersByReference(bet.clientReference) : []
    return calculateNetProfitFromGross(gross, commissionRateFor(settings, house, order?.execution?.bookSnapshot.account))
  }

  private async resolveFromBetional(bet: BetRecord): Promise<Settled | null> {
    if (!bet.externalBetId || !betionalSession.isConnected()) return null
    if (bet.status === 'UNMATCHED') {
      const state = await betionalProvider.readOrderState(bet.externalBetId)
      if (state && (state.status === 'cancelled' || (state.status === 'open' && state.matchedRatio === 0))) {
        return null
      }
    }
    const profit = await betionalProvider.readSettledProfit(bet.externalBetId)
    if (profit === null || bet.remainingStake === 0) return settledFor(profit)
    // The settled position does not say how much was matched: the order does.
    const state = await betionalProvider.readOrderState(bet.externalBetId)
    return { profit, fill: state ? { matchedStake: betionalQuantities(state).matchedStake, matchedOdds: state.odds } : undefined }
  }

  private async resolveFromEx96(bet: BetRecord, storage: StorageManager): Promise<Settled | null> {
    if (!bet.externalBetId || !ex96Session.isConnected()) return null
    if (bet.status === 'UNMATCHED' || bet.remainingStake !== 0) {
      const offer = await ex96Provider.readOfferState(bet.externalBetId)
      if (offer && ((offer.sizeMatched <= 0 && /CANCEL|LAPSE/i.test(offer.offerState)) || ['UNMATCHED', 'PENDING'].includes(mapOfferState(offer)))) {
        return null
      }
    }
    const settled = await ex96Provider.readSettledOffer(bet.externalBetId)
    // Several parts can add up to more than was asked: then they are not one order, or not read right.
    if (settled?.matchedStake !== undefined && settled.matchedStake > bet.stake + 0.01) return null
    if (settled?.closedUnmatched) {
      const fill = { matchedStake: 0, remainingStake: 0 }
      if (!erasesMatched(bet, settled.closedUnmatched, fill)) await this.write(storage, bet, { status: settled.closedUnmatched, result: 0, fill })
      return null
    }
    return settled?.profit === undefined ? null : { profit: settled.profit, fill: settled }
  }

  private async findStoredGameByName(
    storage: StorageManager,
    eventName: string
  ): Promise<Game | null> {
    const parts = eventName.split(/\s*x\s*/i).map((part) => part.trim()).filter(Boolean)
    if (parts.length < 2) return null
    const home = parts[0]
    const away = parts[1]
    const names = await storage.getEventNameMap()
    for (const [id, label] of names) {
      if (normalizeTeamLabel(label) === normalizeTeamLabel(`${home} x ${away}`)) {
        return this.loadStoredGame(storage, id)
      }
      if (
        normalizeTeamLabel(label).includes(normalizeTeamLabel(home)) &&
        normalizeTeamLabel(label).includes(normalizeTeamLabel(away))
      ) {
        return this.loadStoredGame(storage, id)
      }
    }
    return null
  }

  private async refreshMagicOrders(storage: StorageManager): Promise<number> {
    const openBets = await storage.getRealBetsToReconcile()
    if (openBets.length === 0) return 0
    let updatedCount = 0
    for (const bet of openBets) {
      try {
        if (!bet.externalBetId) continue
        const snapshot = await magicMarketsProvider.readOrderProfit(bet.externalBetId, {
          fallbackMagicEventId: magicEventIdFromMarketId(bet.marketId),
          marketId: bet.marketId
        })
        // Not read, or not found: neither says what became of the order (RC-C03).
        if (!snapshot) continue
        const next = snapshot.classified ?? mapMagicOrderStatus(snapshot.status, snapshot.closeReason, snapshot.closed)
        const raw = snapshot.status.toLowerCase()

        const settledProfit = this.resolveMagicSettledProfit(bet, snapshot)
        if (settledProfit !== null) {
          if (bet.status !== 'SETTLED' || bet.result === undefined) {
            if (!(await this.write(storage, bet, { status: 'SETTLED', result: settledProfit, odds: snapshot.matchedOdds, message: '', fill: snapshot }))) continue
            updatedCount += 1
            logger.info(
              `Status Magic Markets atualizado: ${bet.eventName} — ${bet.selectionName} → SETTLED (${settledProfit.toFixed(2)} USDT)`,
              'SettlementService',
              { strategyId: bet.strategyId }
            )
          }
          continue
        }

        if (!next || next === 'UNKNOWN' || (next === bet.status && !fillChanged(bet, snapshot))) continue
        if (raw === 'reconciled' || erasesMatched(bet, next, snapshot)) continue
        if (
          (bet.status === 'LAPSED' || bet.status === 'CANCELLED' || bet.status === 'REJECTED') &&
          next !== 'ACCEPTED' &&
          next !== 'SETTLED' &&
          next !== 'UNMATCHED'
        ) {
          continue
        }
        const closedWithoutFill =
          !snapshot.hasFill &&
          (next === 'LAPSED' || next === 'CANCELLED' || next === 'VOIDED' || next === 'REJECTED')
        if (!(await this.write(storage, bet, {
          status: next,
          result: next === 'SETTLED' ? snapshot.profit : closedWithoutFill ? 0 : undefined,
          odds: snapshot.matchedOdds,
          message: closedWithoutFill ? describeMagicCloseReason(snapshot.closeReason) : next === 'ACCEPTED' ? '' : undefined,
          fill: snapshot
        }))) continue
        updatedCount += 1
        logger.info(
          `Status Magic Markets atualizado: ${bet.eventName} — ${bet.selectionName} → ${next}${
            snapshot.closeReason ? ` (${snapshot.closeReason})` : ''
          }`,
          'SettlementService',
          { strategyId: bet.strategyId }
        )
      } catch (err) {
        logger.warning(
          `Falha ao atualizar status da aposta ${bet.id}: ${err instanceof Error ? err.message : String(err)}`,
          'SettlementService'
        )
      }
    }
    return updatedCount
  }

  /**
   * The amounts of the order just read, also when it does not give them; the ones of the row only without an answer.
   * RC-D01: a real LAY was sent by an earlier version with the price and the stake of the `against` bet, which are not
   * the ones of a LAY. Its result is only the one given by the provider; until then the row stays open (FU-D01-A).
   */
  private magicPosition(bet: BetRecord, snapshot: OrderFill | null): { stake: number; odds: number } | null {
    if (bet.mode === 'REAL' && bet.side === 'LAY') return null
    if (bet.mode !== 'REAL' || !snapshot) return settledPosition(bet)
    const { matchedStake, matchedOdds, remainingStake } = snapshot
    return settledPosition({ ...bet, limitOdds: bet.limitOdds ?? bet.odds, matchedStake, matchedOdds, remainingStake })
  }

  private resolveMagicSettledProfit(
    bet: BetRecord,
    snapshot: NonNullable<Awaited<ReturnType<typeof magicMarketsProvider.readOrderProfit>>>
  ): number | null {
    if (!snapshot.hasFill) return null

    // 1) P/L da API após reconcile / pós-evento (docs)
    if (snapshot.profit !== undefined) {
      return Math.round(snapshot.profit * 100) / 100
    }

    // 2) winloss_grid oficial da Magic + placar FT
    if (snapshot.finalScore && snapshot.winlossGrid) {
      const cell = outcomeFromWinlossGrid(
        snapshot.winlossGrid,
        snapshot.finalScore[0],
        snapshot.finalScore[1]
      )
      if (cell) {
        const position = this.magicPosition(bet, snapshot)
        if (!position) return null
        const fromGrid = profitFromWinlossCell(cell, bet.side, position.odds, position.stake)
        if (fromGrid !== undefined) return fromGrid
      }
    }

    // 3) placar FT no event_info → matemática local
    if (snapshot.finalScore) {
      const gameFromMagic: Game = {
        id: bet.eventId,
        homeTeam: snapshot.homeTeam || bet.eventName.split(/\s*x\s*/i)[0] || 'Home',
        awayTeam: snapshot.awayTeam || bet.eventName.split(/\s*x\s*/i)[1] || 'Away',
        homeScore: snapshot.finalScore[0],
        awayScore: snapshot.finalScore[1],
        status: 'FINISHED',
        minute: 90
      }
      const position = this.magicPosition(bet, snapshot)
      return position && this.resolveFromGameScore({ ...bet, ...position }, gameFromMagic)
    }

    return null
  }

  private async resolveFromMagic(
    bet: BetRecord,
    storage: StorageManager
  ): Promise<
    | { action: 'SETTLED'; profit: number; fill: OrderFill }
    | { action: 'SKIP' }
    | {
        action: 'PENDING'
        snapshot: NonNullable<Awaited<ReturnType<typeof magicMarketsProvider.readOrderProfit>>> | null
      }
  > {
    if (!bet.externalBetId) return { action: 'PENDING', snapshot: null }
    const snapshot = await magicMarketsProvider.readOrderProfit(bet.externalBetId, {
      fallbackMagicEventId: magicEventIdFromMarketId(bet.marketId),
      marketId: bet.marketId
    })
    if (!snapshot) {
      logger.info(
        `Magic ordem ${bet.externalBetId}: sem resposta da API`,
        'SettlementService',
        { strategyId: bet.strategyId }
      )
      return { action: 'PENDING', snapshot: null }
    }
    const status = snapshot.classified ?? mapMagicOrderStatus(snapshot.status, snapshot.closeReason, snapshot.closed)
    const raw = snapshot.status.toLowerCase()

    logger.info(
      `Magic ordem ${bet.externalBetId}: status=${snapshot.status || '?'} closed=${Boolean(snapshot.closed)} fill=${snapshot.hasFill} finished=${snapshot.eventFinished} pnl=${snapshot.profit ?? 'null'} score=${snapshot.finalScore ? `${snapshot.finalScore[0]}x${snapshot.finalScore[1]}` : 'null'} betType=${snapshot.betType ?? '?'} classified=${status ?? '?'}`,
      'SettlementService',
      { strategyId: bet.strategyId }
    )

    const settled = this.resolveMagicSettledProfit(bet, snapshot)
    if (settled !== null) {
      return { action: 'SETTLED', profit: settled, fill: snapshot }
    }

    if (snapshot.hasFill && (status === 'ACCEPTED' || status === 'SETTLED' || raw === 'done')) {
      if (bet.status !== 'ACCEPTED' || fillChanged(bet, snapshot)) {
        await this.write(storage, bet, { status: 'ACCEPTED', odds: snapshot.matchedOdds, message: '', fill: snapshot })
      }
      return { action: 'PENDING', snapshot }
    }

    if (status === 'UNMATCHED' || status === 'LAPSED' || status === 'CANCELLED' || status === 'VOIDED' || status === 'REJECTED') {
      if (status !== bet.status && !erasesMatched(bet, status, snapshot)) {
        await this.write(storage, bet, {
          status,
          result: status === 'UNMATCHED' ? undefined : 0,
          odds: snapshot.matchedOdds,
          message: status === 'UNMATCHED' ? undefined : describeMagicCloseReason(snapshot.closeReason),
          fill: snapshot
        })
      }
      return { action: 'SKIP' }
    }

    return { action: 'PENDING', snapshot }
  }

  private async refreshBetdexOrders(storage: StorageManager): Promise<number> {
    if (!betdexProvider.isConnected()) return 0
    const bets = (await storage.getRealBetsToReconcile()).filter(
      (bet) => bet.status === 'UNMATCHED' || bet.status === 'PENDING' || bet.status === 'ACCEPTED'
    )
    let updatedCount = 0
    for (const bet of bets) {
      try {
        if (await this.applyBetdexSnapshot(bet, storage)) updatedCount += 1
      } catch (err) {
        logger.warning(
          `Falha ao atualizar ordem BetDEX da aposta ${bet.id}: ${err instanceof Error ? err.message : String(err)}`,
          'SettlementService'
        )
      }
    }
    return updatedCount
  }

  /** Atualiza a aposta com o estado da ordem na BetDEX. Devolve true se algo mudou. */
  private async applyBetdexSnapshot(bet: BetRecord, storage: StorageManager): Promise<boolean> {
    if (!bet.externalBetId) return false
    const snapshot = await betdexProvider.readOrder(bet.externalBetId, bet.side)
    if (!snapshot) return false

    if (snapshot.open) {
      await this.cancelExpiredBetdexOrder(bet, storage)
    }

    const next = snapshot.status
    if (next === 'SETTLED') {
      if (snapshot.profit === undefined) return false
      if (bet.status === 'SETTLED' && bet.result !== undefined) return false
      if (!(await this.write(storage, bet, { status: 'SETTLED', result: snapshot.profit, odds: snapshot.matchedOdds, message: '', fill: snapshot }))) return false
      logger.info(
        `Status BetDEX atualizado: ${bet.eventName} — ${bet.selectionName} → SETTLED (${snapshot.profit.toFixed(2)} USDC)`,
        'SettlementService',
        { strategyId: bet.strategyId }
      )
      return true
    }

    if (next === 'PENDING' || next === 'UNKNOWN' || erasesMatched(bet, next, snapshot)) return false
    const closedWithoutFill = next === 'LAPSED' || next === 'VOIDED' || next === 'REJECTED'
    const oddsChanged =
      next === 'ACCEPTED' &&
      snapshot.matchedOdds !== undefined &&
      Math.abs(snapshot.matchedOdds - bet.odds) > 0.0001
    if (next === bet.status && !oddsChanged && !fillChanged(bet, snapshot)) return false

    const message = closedWithoutFill ? snapshot.reason : next === 'ACCEPTED' ? '' : undefined
    if (!(await this.write(storage, bet, { status: next, result: closedWithoutFill ? 0 : undefined, odds: snapshot.matchedOdds, message, fill: snapshot }))) return false
    logger.info(
      `Status BetDEX atualizado: ${bet.eventName} — ${bet.selectionName} → ${next}${
        closedWithoutFill && snapshot.reason ? ` (${snapshot.reason})` : ''
      }`,
      'SettlementService',
      { strategyId: bet.strategyId }
    )
    return true
  }

  /** Garante a duração da ordem mesmo se o app reiniciou e perdeu o timer do provider. */
  private async cancelExpiredBetdexOrder(bet: BetRecord, storage: StorageManager): Promise<void> {
    const { externalBetId } = bet
    if (!externalBetId) return
    // E03 R1: an order restored by the read-only recovery, or still uncertain, is never
    // cancelled automatically; only reads and accounting updates are allowed for it.
    if (!this.mayAutoMutateOrder(bet, storage, true)) return
    const strategy = bet.strategyId ? await storage.getStrategy(bet.strategyId) : null
    const duration = clampOrderDurationSeconds(strategy?.orderDurationSeconds)
    const ageMs = Date.now() - new Date(bet.placedAt).getTime()
    if (!Number.isFinite(ageMs) || ageMs < (duration + 5) * 1000) return
    await orderAudit.forOrder(bet.id, 'SETTLEMENT', storage, () => betdexProvider.cancelIfOpen(externalBetId, 'tempo da ordem esgotado'))
  }

  /**
   * Fresh, fail-closed check made immediately before an automatic mutative provider call.
   * Recovered orders (persistent `recovered_at` marker) are always excluded; with
   * `blockUncertain`, rows still PENDING/UNKNOWN are left to the read-only recovery too.
   */
  private mayAutoMutateOrder(bet: BetRecord, storage: StorageManager, blockUncertain: boolean): boolean {
    if (killSwitch.isActive()) {
      logger.debug(`Kill switch ativo: cancelamento automático não executado para a aposta ${bet.id}`, 'SettlementService')
      return false
    }
    // RC-B03: no provider mutation in SIMULATION, with LIVE off or before REAL is confirmed.
    const closed = realGate.closedBecause()
    if (closed) {
      logger.debug(`${closed}: cancelamento automático não executado para a aposta ${bet.id}`, 'SettlementService')
      return false
    }
    const guard = storage.getAutoMutationGuard(bet.id)
    const blocked = !guard.exists || guard.recovered || (blockUncertain && guard.uncertain)
    if (blocked) {
      logger.debug(
        `Cancelamento automático não executado para a aposta ${bet.id}: ${
          !guard.exists ? 'registro não encontrado' : guard.recovered ? 'ordem recuperada (somente leitura)' : 'estado incerto'
        }`,
        'SettlementService'
      )
    }
    return !blocked
  }

  private async resolveFromBetdex(bet: BetRecord, storage: StorageManager): Promise<Settled | null> {
    if (!bet.externalBetId || !betdexProvider.isConnected()) return null
    const snapshot = await betdexProvider.readOrder(bet.externalBetId, bet.side)
    if (!snapshot) return null
    if (snapshot.status === 'SETTLED' && snapshot.profit !== undefined) {
      return { profit: snapshot.profit, fill: snapshot }
    }
    await this.applyBetdexSnapshot(bet, storage)
    return null
  }

  private async refreshFourcastersOrders(brand: FourcastersBrandId, storage: StorageManager): Promise<number> {
    if (!fourcastersProviders[brand].isConnected()) return 0
    const bets = (await storage.getRealBetsToReconcile()).filter(
      (bet) =>
        bet.status === 'UNMATCHED' ||
        bet.status === 'PENDING' ||
        bet.status === 'ACCEPTED' ||
        // Resposta perdida no envio: a ordem pode ter entrado.
        (bet.status === 'REJECTED' && Date.now() - new Date(bet.placedAt).getTime() < 24 * 60 * 60 * 1000)
    )
    let updatedCount = 0
    for (const bet of bets) {
      try {
        if (await this.applyFourcastersSnapshot(brand, bet, storage)) updatedCount += 1
      } catch (err) {
        logger.warning(
          `Falha ao atualizar ordem ${FOURCASTERS_BRANDS[brand].label} da aposta ${bet.id}: ${err instanceof Error ? err.message : String(err)}`,
          'SettlementService'
        )
      }
    }
    return updatedCount
  }

  /** Atualiza a aposta com o que a 4casters tem para o userReference. Devolve true se algo mudou. */
  private async applyFourcastersSnapshot(
    brand: FourcastersBrandId,
    bet: BetRecord,
    storage: StorageManager
  ): Promise<boolean> {
    const provider = fourcastersProviders[brand]
    const label = FOURCASTERS_BRANDS[brand].label
    const { externalBetId } = bet
    if (!externalBetId) return false
    const snapshot = await provider.readOrder(externalBetId, bet.side)
    if (!snapshot) return false

    if (snapshot.open) {
      const strategy = bet.strategyId ? await storage.getStrategy(bet.strategyId) : null
      const duration = clampOrderDurationSeconds(strategy?.orderDurationSeconds)
      const ageMs = Date.now() - new Date(bet.placedAt).getTime()
      if (Number.isFinite(ageMs) && ageMs >= (duration + 5) * 1000 && this.mayAutoMutateOrder(bet, storage, false)) {
        await orderAudit.forOrder(bet.id, 'SETTLEMENT', storage, () => provider.cancelIfOpen(externalBetId, 'tempo da ordem esgotado'))
      }
    }

    // Nothing left: 4casters says it, the whole stake is matched, or it was already so for this same quantity.
    const { matchedStake } = snapshot
    const nothingLeft = matchedStake !== undefined && !snapshot.open &&
      (bet.stake - matchedStake < 0.01 || (bet.remainingStake === 0 && Math.abs((bet.matchedStake ?? NaN) - matchedStake) < 0.01))
    const fill = { ...snapshot, remainingStake: nothingLeft ? 0 : snapshot.remainingStake }
    const next = snapshot.status
    if (next === 'SETTLED') {
      if (snapshot.profit === undefined) return false
      if (bet.status === 'SETTLED' && bet.result !== undefined) return false
      if (!(await this.write(storage, bet, { status: 'SETTLED', result: snapshot.profit, odds: snapshot.matchedOdds, message: '', fill }))) return false
      logger.info(
        `Status ${label} atualizado: ${bet.eventName} — ${bet.selectionName} → SETTLED (${snapshot.profit.toFixed(2)} USD)`,
        'SettlementService',
        { strategyId: bet.strategyId }
      )
      return true
    }

    if (next === 'UNKNOWN') return false
    if (bet.status === 'REJECTED' && next !== 'ACCEPTED' && next !== 'UNMATCHED' && next !== 'VOIDED') return false
    const ageMs = Date.now() - new Date(bet.placedAt).getTime()
    // Logo após o envio a consulta pode ainda não mostrar a ordem.
    if (next === 'LAPSED' && (!Number.isFinite(ageMs) || ageMs < 60000)) return false
    if (erasesMatched(bet, next, fill)) return false

    const closedWithoutFill = next === 'LAPSED' || next === 'VOIDED'
    const oddsChanged =
      next === 'ACCEPTED' &&
      snapshot.matchedOdds !== undefined &&
      Math.abs(snapshot.matchedOdds - bet.odds) > 0.0001
    if (next === bet.status && !oddsChanged && !fillChanged(bet, fill)) return false

    const message = closedWithoutFill ? snapshot.reason : next === 'ACCEPTED' ? '' : undefined
    if (!(await this.write(storage, bet, { status: next, result: closedWithoutFill ? 0 : undefined, odds: snapshot.matchedOdds, message, fill: fill }))) return false
    logger.info(
      `Status ${label} atualizado: ${bet.eventName} — ${bet.selectionName} → ${next}${
        closedWithoutFill && snapshot.reason ? ` (${snapshot.reason})` : ''
      }`,
      'SettlementService',
      { strategyId: bet.strategyId }
    )
    return true
  }

  private async resolveFromFourcasters(
    brand: FourcastersBrandId,
    bet: BetRecord,
    storage: StorageManager
  ): Promise<Settled | null> {
    const provider = fourcastersProviders[brand]
    if (!bet.externalBetId || !provider.isConnected()) return null
    const snapshot = await provider.readOrder(bet.externalBetId, bet.side)
    if (!snapshot) return null
    if (snapshot.status === 'SETTLED' && snapshot.profit !== undefined) {
      return { profit: snapshot.profit, fill: snapshot }
    }
    await this.applyFourcastersSnapshot(brand, bet, storage)
    return null
  }

  private async resolveFromBetfair(
    bet: BetRecord,
    storage: StorageManager
  ): Promise<Settled | 'SKIP' | null> {
    if (!betfairBrowser.isConnected()) return null

    const snapshot = await betfairApiExecutor.resolveBetOrder(betfairBrowser.getWebContents(), {
      marketId: bet.marketId,
      selectionId: bet.selectionId,
      betId: bet.externalBetId
    })

    if (snapshot) {
      const status = mapOrderSnapshotToStatus(snapshot)
      if (
        status === 'UNMATCHED' ||
        status === 'LAPSED' ||
        status === 'CANCELLED' ||
        status === 'VOIDED'
      ) {
        if (status !== bet.status && !erasesMatched(bet, status, snapshot)) {
          await this.write(storage, bet, {
            status, result: status === 'VOIDED' ? 0 : undefined, externalBetId: snapshot.betId ?? bet.externalBetId, odds: snapshot.matchedOdds, fill: snapshot
          })
        }
        return 'SKIP'
      }

      if (status === 'SETTLED' && snapshot.profit !== undefined) {
        return { profit: Math.round(snapshot.profit * 100) / 100, fill: snapshot }
      }
      if ((status === 'ACCEPTED' || status === 'SETTLED') && fillChanged(bet, snapshot)) {
        // The result is computed on the stored quantities: from the next check.
        await this.write(storage, bet, { status: 'ACCEPTED', externalBetId: snapshot.betId ?? bet.externalBetId, odds: snapshot.matchedOdds, fill: snapshot })
        return 'SKIP'
      }
      // Betfair answered, and says that a part is open or does not say how much was matched: no result is computed here.
      if ((snapshot.remainingStake ?? 0) >= 0.01 || (!snapshot.matchedStake && bet.matchedStake === undefined)) return 'SKIP'
    }

    return null
  }

  private async loadStoredGame(
    storage: StorageManager,
    eventId: string
  ): Promise<Game | null> {
    const event = await storage.getEvent(eventId)
    if (!event) return null
    return {
      id: event.id,
      homeTeam: event.homeTeam,
      awayTeam: event.awayTeam,
      homeScore: event.homeScore,
      awayScore: event.awayScore,
      status: event.status,
      competition: event.competition,
      minute: event.minute
    }
  }

  private resolveFromGameScore(bet: BetRecord, game: Game): number | null {
    const homeScore = game.homeScore ?? 0
    const awayScore = game.awayScore ?? 0
    const totalGoals = homeScore + awayScore
    const finished =
      isGameFinishedStatus(game.status) || looksLikeFinishedGame(bet, game)

    let outcome: SettlementOutcome = 'PENDING'

    const overUnderLive = resolveOverUnderOutcome(bet.selectionName, totalGoals)
    if (overUnderLive === 'WON' || overUnderLive === 'LOST') {
      outcome = overUnderLive
    } else if (finished && parseOverUnderHint(bet.selectionName)) {
      outcome = resolveOverUnderOutcomeAtFullTime(bet.selectionName, totalGoals)
    } else if (finished) {
      outcome = resolveMatchOddsOutcome(
        bet.selectionName,
        game.homeTeam,
        game.awayTeam,
        homeScore,
        awayScore
      )
    }

    // Over já decidido ao vivo (ex.: Mais de 0,5 com 1+ gols)
    if (outcome === 'PENDING' && overUnderLive === 'WON') {
      outcome = 'WON'
    }

    if (outcome === 'PENDING') return null

    return calculateSettledProfit(bet.side, bet.odds, bet.stake, outcome === 'WON')
  }
}

/** Jogo sumiu do live / status não veio FT — trata como encerrado para liquidar. */
function looksLikeFinishedGame(bet: BetRecord, game: Game): boolean {
  if (isBetOldEnoughForSettlement(bet)) return true

  if (game.kickoffAt) {
    const kickoff = Date.parse(game.kickoffAt)
    if (Number.isFinite(kickoff) && Date.now() - kickoff >= 2.5 * 60 * 60 * 1000) return true
  }

  const placedAt = Date.parse(bet.placedAt)
  const ageMs = Number.isFinite(placedAt) ? Date.now() - placedAt : 0
  if ((game.minute ?? 0) >= 90 && ageMs >= 45 * 60 * 1000) return true
  return false
}

function isBetOldEnoughForSettlement(bet: BetRecord): boolean {
  const placedAt = Date.parse(bet.placedAt)
  if (!Number.isFinite(placedAt)) return false
  return Date.now() - placedAt >= 2 * 60 * 60 * 1000
}

function parseOverUnderHint(selectionName: string): boolean {
  return /mais|menos/i.test(selectionName)
}

function normalizeTeamLabel(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function parseMagicMarketIdSafe(marketId: string) {
  return parseMagicMarketId(marketId)
}

export const settlementService = new SettlementService()
