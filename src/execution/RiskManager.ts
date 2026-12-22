import type { AppSettings, OperationMode, RiskCheckResult, Signal } from '@bolt-types/index'
import { logger } from '@logging/index'
import { buildBetScopeKey } from './betScope'

export interface RiskContext {
  balance: number
  /** Soma do risco das apostas abertas (stake a favor, responsabilidade contra). */
  openExposure: number
  betsToday: number
  openBetsCount: number
  betsByScope: Record<string, number>
  mode?: OperationMode
  /** Rótulo da moeda da casa nas mensagens (R$, USDT, USDC). */
  currency?: string
}

/** Quanto a aposta pode perder: a stake a favor; stake × (odd − 1) contra. */
export function betLiability(side: Signal['side'], stake: number, odds: number): number {
  if (side !== 'LAY') return stake
  return Math.round(stake * Math.max(0, odds - 1) * 100) / 100
}

/** Fail closed: anything that is not a comparable number exceeds the limit. */
export function exceedsLimit(value: number, limit: number): boolean {
  return !(value <= limit + 1e-6)
}

/** Read from the database while owning the order lock: one bookmaker, one mode. */
export interface RiskSnapshot {
  openExposure: number
  betsToday: number
  openBetsCount: number
  betsOnScope: number
  /** Net result of the orders settled today (UTC); negative = loss. */
  resultToday: number
}

const LIMIT_KEYS = ['maxStake', 'maxExposure', 'maxDailyLoss', 'dailyLimit', 'maxBetsPerGame', 'maxSimultaneousBets'] as const
const validNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

function money(currency: string, value: number): string {
  return `${currency} ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export class RiskManager {
  /**
   * RC-B04: authoritative limits, applied by ExecutionEngine to every order (SIM included). Invalid or
   * missing data refuses the order. `maxLiability` is what the adapter may still risk on this order.
   */
  checkLimits(signal: Signal, settings: AppSettings, snapshot: RiskSnapshot, currency = 'R$'): RiskCheckResult & { maxLiability: number } {
    const refuse = (reason: string) => ({ approved: false, reason: `Ordem rejeitada: ${reason}`, maxLiability: 0 })
    const invalid = LIMIT_KEYS.find((key) => !validNumber(settings[key]) || settings[key] < 0)
    if (invalid) return refuse(`limite operacional ausente ou inválido (${invalid})`)
    if (!Object.values(snapshot).every(validNumber) || snapshot.openExposure < 0) return refuse('exposição atual não calculável')
    if (!validNumber(signal.stake) || signal.stake <= 0) return refuse('stake inválida')
    if (!validNumber(signal.orderOdds) || signal.orderOdds <= 1) return refuse('odd inválida')
    if (signal.side !== 'BACK' && signal.side !== 'LAY') return refuse('lado inválido')

    const liability = betLiability(signal.side, signal.stake, signal.orderOdds)
    const lossToday = Math.max(0, -snapshot.resultToday)
    if (exceedsLimit(signal.stake, settings.maxStake)) {
      return refuse(`stake ${money(currency, signal.stake)} excede limite de ${money(currency, settings.maxStake)}`)
    }
    if (exceedsLimit(snapshot.openExposure + liability, settings.maxExposure)) {
      return refuse(`exposição máxima de ${money(currency, settings.maxExposure)} seria excedida (aberta ${money(currency, snapshot.openExposure)}, risco ${money(currency, liability)})`)
    }
    if (exceedsLimit(lossToday + snapshot.openExposure + liability, settings.maxDailyLoss)) {
      return refuse(`perda diária máxima de ${money(currency, settings.maxDailyLoss)} poderia ser excedida (perda ${money(currency, lossToday)}, aberta ${money(currency, snapshot.openExposure)}, risco ${money(currency, liability)})`)
    }
    if (snapshot.betsToday >= settings.dailyLimit) return refuse(`limite diário de ${settings.dailyLimit} apostas atingido`)
    if (snapshot.betsOnScope >= settings.maxBetsPerGame) {
      return refuse(`máximo de ${settings.maxBetsPerGame} apostas nesta estratégia/jogo/mercado`)
    }
    if (snapshot.openBetsCount >= settings.maxSimultaneousBets) {
      return refuse(`máximo de ${settings.maxSimultaneousBets} apostas simultâneas nesta estratégia`)
    }
    const maxLiability = Math.min(settings.maxExposure, settings.maxDailyLoss - lossToday) - snapshot.openExposure
    return { approved: true, maxLiability }
  }

  /** Early filter of the bot cycle (adds the balance, which only the caller has). ExecutionEngine decides. */
  check(signal: Signal, settings: AppSettings, context: RiskContext): RiskCheckResult {
    const currency = context.currency ?? 'R$'
    const liability = betLiability(signal.side, signal.stake, signal.orderOdds ?? signal.odds)
    const liabilityNote =
      signal.side === 'LAY' ? ` (responsabilidade ${money(currency, liability)} na aposta contra)` : ''

    if (signal.stake <= 0) {
      return { approved: false, reason: 'Stake inválida (zero ou negativa)' }
    }

    if (signal.stake > settings.maxStake) {
      return {
        approved: false,
        reason: `Ordem rejeitada: stake ${money(currency, signal.stake)} excede limite de ${money(currency, settings.maxStake)}`
      }
    }

    if (context.openExposure + liability > settings.maxExposure) {
      return {
        approved: false,
        reason: `Ordem rejeitada: exposição máxima de ${money(currency, settings.maxExposure)} seria excedida${liabilityNote}`
      }
    }

    if (context.betsToday >= settings.dailyLimit) {
      return {
        approved: false,
        reason: `Ordem rejeitada: limite diário de ${settings.dailyLimit} apostas atingido`
      }
    }

    const scopeKey = buildBetScopeKey(signal.strategyId, signal.eventId, signal.marketId)
    const betsOnScope = context.betsByScope[scopeKey] ?? 0
    if (betsOnScope >= settings.maxBetsPerGame) {
      return {
        approved: false,
        reason: `Ordem rejeitada: máximo de ${settings.maxBetsPerGame} apostas nesta estratégia/jogo/mercado`
      }
    }

    if (context.openBetsCount >= settings.maxSimultaneousBets) {
      return {
        approved: false,
        reason: `Ordem rejeitada: máximo de ${settings.maxSimultaneousBets} apostas simultâneas nesta estratégia`
      }
    }

    if (context.mode !== 'SIMULATION' && liability > context.balance) {
      return {
        approved: false,
        reason:
          signal.side === 'LAY'
            ? `Ordem rejeitada: responsabilidade ${money(currency, liability)} da aposta contra excede o saldo disponível (${money(currency, context.balance)})`
            : `Ordem rejeitada: stake excede saldo disponível (${money(currency, context.balance)})`
      }
    }

    logger.debug(`Risk Manager: aprovado — ${signal.strategyName}`, 'RiskManager')
    return { approved: true }
  }
}

export const riskManager = new RiskManager()
