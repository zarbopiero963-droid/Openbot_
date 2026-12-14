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

function money(currency: string, value: number): string {
  return `${currency} ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export class RiskManager {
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
