import type { AppSettings, BetRecord, BetSide, Bookmaker } from '@bolt-types/index'

/**
 * RC-C02: stake and price the result of an order is computed on: what was matched. The requested ones are used only
 * for a REAL row older than RC-C02 (no sent price stored) without quantities. null = quantity or price not known,
 * or a part still open when last read: only the provider can give the result.
 */
export function settledPosition(bet: Pick<BetRecord, 'mode' | 'stake' | 'odds' | 'matchedStake' | 'matchedOdds' | 'remainingStake' | 'limitOdds'>): { stake: number; odds: number } | null {
  if (bet.mode !== 'REAL' || (bet.matchedStake === undefined && bet.limitOdds === undefined)) return { stake: bet.stake, odds: bet.odds }
  if (!bet.matchedStake || !bet.matchedOdds) return null
  // Less than a cent is only rounding.
  if ((bet.remainingStake ?? bet.stake - bet.matchedStake) >= 0.01) return null
  return { stake: bet.matchedStake, odds: bet.matchedOdds }
}

/** Lucro líquido da aposta (positivo = lucro, negativo = prejuízo). */
export function calculateSettledProfit(
  side: BetSide,
  odds: number,
  stake: number,
  won: boolean
): number {
  if (stake <= 0 || odds <= 1) return 0

  if (side === 'BACK') {
    return won ? roundMoney(stake * (odds - 1)) : roundMoney(-stake)
  }

  // LAY: ganha o stake se a seleção perde; perde stake*(odds-1) se a seleção ganha
  return won ? roundMoney(-stake * (odds - 1)) : roundMoney(stake)
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100
}


/**
 * Calculates exchange commission only on positive gross winnings. The rate must
 * come from an explicitly verified provider/account configuration; no default fee
 * is assumed because exchange fee schedules differ.
 */
export function calculateNetSettledProfit(
  side: BetSide,
  odds: number,
  stake: number,
  won: boolean,
  commissionRate: number
): { grossProfit: number; commission: number; netProfit: number } {
  if (!Number.isFinite(commissionRate) || commissionRate < 0 || commissionRate > 1) {
    throw new Error('Commission rate must be a finite value between 0 and 1')
  }
  const grossProfit = calculateSettledProfit(side, odds, stake, won)
  const commission = grossProfit > 0 ? roundMoney(grossProfit * commissionRate) : 0
  return { grossProfit, commission, netProfit: roundMoney(grossProfit - commission) }
}

/** Rate of the account the order was made with; without one, the rate of the bookmaker. undefined = not known. */
export function commissionRateFor(
  settings: Pick<AppSettings, 'commissionRatesByBookmaker'> & Partial<Pick<AppSettings, 'commissionRatesByAccount'>>,
  house: string | null,
  account?: string
): number | undefined {
  if (!house) return undefined
  const rates = settings.commissionRatesByAccount?.[house as Bookmaker]
  if (account && rates && Object.hasOwn(rates, account)) return rates[account]
  return settings.commissionRatesByBookmaker?.[house as Bookmaker]
}

/** Returns null when the provider/account commission is unknown; never labels gross as net. */
export function calculateNetProfitFromGross(
  grossProfit: number,
  commissionRate: number | undefined
): number | null {
  // Losses and zero-profit outcomes are determinable without an account fee.
  if (grossProfit <= 0) return Math.round(grossProfit * 100) / 100
  if (commissionRate === undefined) return null
  if (!Number.isFinite(commissionRate) || commissionRate < 0 || commissionRate > 1) {
    throw new Error('Commission rate must be a finite value between 0 and 1')
  }
  const commission = grossProfit > 0 ? Math.round(grossProfit * commissionRate * 100) / 100 : 0
  return Math.round((grossProfit - commission) * 100) / 100
}

export type SettlementOutcome = 'WON' | 'LOST' | 'PENDING'

/** Extrai linha Over/Under de nomes como "Mais de 0,5 gols" / "Menos de 2.5". */
export function parseOverUnderLine(selectionName: string): {
  direction: 'OVER' | 'UNDER'
  line: number
} | null {
  const normalized = selectionName
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()

  const over = normalized.match(/mais\s*(de\s*)?(\d+[.,]\d+|\d+)/)
  if (over) {
    return { direction: 'OVER', line: Number(over[2].replace(',', '.')) }
  }

  const under = normalized.match(/menos\s*(de\s*)?(\d+[.,]\d+|\d+)/)
  if (under) {
    return { direction: 'UNDER', line: Number(under[2].replace(',', '.')) }
  }

  return null
}

export function resolveOverUnderOutcome(
  selectionName: string,
  totalGoals: number
): SettlementOutcome {
  const parsed = parseOverUnderLine(selectionName)
  if (!parsed) return 'PENDING'

  if (parsed.direction === 'OVER') {
    if (totalGoals > parsed.line) return 'WON'
    // linhas .5: se total já não pode passar, ou jogo ainda aberto com total <= line → PENDING até FT
    // se total <= line e sabemos que acabou, LOST — caller decide finished
    return 'PENDING'
  }

  if (totalGoals > parsed.line) return 'LOST'
  return 'PENDING'
}

export function resolveOverUnderOutcomeAtFullTime(
  selectionName: string,
  totalGoals: number
): SettlementOutcome {
  const parsed = parseOverUnderLine(selectionName)
  if (!parsed) return 'PENDING'

  if (parsed.direction === 'OVER') {
    return totalGoals > parsed.line ? 'WON' : 'LOST'
  }
  return totalGoals < parsed.line ? 'WON' : 'LOST'
}

export function isGameFinishedStatus(status: string | undefined): boolean {
  if (!status) return false
  return /^(ft|finished|ended|final|aet|pen|after.?pen|completo|encerrado)$/i.test(
    status.trim()
  )
}

export function resolveMatchOddsOutcome(
  selectionName: string,
  homeTeam: string,
  awayTeam: string,
  homeScore: number,
  awayScore: number
): SettlementOutcome {
  const name = selectionName.trim().toLowerCase()
  const home = homeTeam.trim().toLowerCase()
  const away = awayTeam.trim().toLowerCase()

  const isDraw = /empate|draw|the draw/i.test(selectionName)
  if (isDraw) {
    return homeScore === awayScore ? 'WON' : 'LOST'
  }

  if (name === home || home.includes(name) || name.includes(home)) {
    return homeScore > awayScore ? 'WON' : 'LOST'
  }
  if (name === away || away.includes(name) || name.includes(away)) {
    return awayScore > homeScore ? 'WON' : 'LOST'
  }

  // placeholders já expandidos no save; fallback por tokens
  if (/time da casa|team.?a|home/i.test(selectionName)) {
    return homeScore > awayScore ? 'WON' : 'LOST'
  }
  if (/time visitante|team.?b|away/i.test(selectionName)) {
    return awayScore > homeScore ? 'WON' : 'LOST'
  }

  return 'PENDING'
}
