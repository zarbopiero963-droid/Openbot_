import type { BetRecord, Bookmaker } from '@bolt-types/index'
import { bookmakerLabel, currencyLabel } from '@bolt-types/houses'

export const DEFAULT_TELEGRAM_MESSAGE_TEMPLATE = `[{{modo}}] {{casa}}
{{evento}}
{{mercado}} · {{selecao}} ({{lado}})
Odd {{odd}} · Stake {{stake}} {{moeda}}
Estratégia: {{estrategia}}
Status: {{status}}
{{horario}}`

export const TELEGRAM_TEMPLATE_PLACEHOLDERS = [
  'modo',
  'casa',
  'evento',
  'mercado',
  'selecao',
  'lado',
  'odd',
  'stake',
  'moeda',
  'estrategia',
  'status',
  'horario',
  'betId'
] as const

export type TelegramTemplateVars = Record<(typeof TELEGRAM_TEMPLATE_PLACEHOLDERS)[number], string>

export function buildTelegramTemplateVars(
  bet: Pick<
    BetRecord,
    | 'id'
    | 'eventName'
    | 'marketName'
    | 'selectionName'
    | 'side'
    | 'odds'
    | 'stake'
    | 'strategyName'
    | 'status'
    | 'mode'
    | 'placedAt'
  >,
  bookmaker: Bookmaker | null | undefined
): TelegramTemplateVars {
  const placed = Date.parse(bet.placedAt)
  const horario = Number.isFinite(placed)
    ? new Date(placed).toLocaleString('pt-BR', { hour12: false })
    : bet.placedAt

  return {
    modo: bet.mode === 'REAL' ? 'REAL' : 'SIMULAÇÃO',
    casa: bookmakerLabel(bookmaker),
    evento: bet.eventName,
    mercado: bet.marketName,
    selecao: bet.selectionName,
    lado: bet.side === 'LAY' ? 'contra' : 'a favor',
    odd: formatNumber(bet.odds),
    stake: formatNumber(bet.stake),
    moeda: currencyLabel(bookmaker),
    estrategia: bet.strategyName,
    status: bet.status,
    horario,
    betId: bet.id
  }
}

export function renderTelegramTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) => vars[key] ?? '')
}

function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return String(value)
  return Number.isInteger(value) ? String(value) : value.toFixed(2)
}
