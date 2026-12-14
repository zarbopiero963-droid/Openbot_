import type { BetSide } from '@bolt-types/index'

export interface ParsedTipRow {
  provider: string
  marketType: string
  selectionName: string
  eventId: string
  price: number
  side?: BetSide
}

const HEADER_ALIASES: Record<string, keyof ParsedTipRow | 'price'> = {
  provider: 'provider',
  markettype: 'marketType',
  market: 'marketType',
  selectionname: 'selectionName',
  selection: 'selectionName',
  eventid: 'eventId',
  event: 'eventId',
  price: 'price',
  odd: 'price',
  odds: 'price',
  side: 'side',
  betside: 'side',
  bettype: 'side',
  tipo: 'side',
  direcao: 'side',
  direção: 'side'
}

function normalizeHeader(value: string): string {
  return value.replace(/^\uFEFF/, '').trim().toLowerCase().replace(/[\s_-]+/g, '')
}

export function parseCsv(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field.trim())
      field = ''
    } else if (ch === '\n') {
      row.push(field.trim())
      if (row.some((cell) => cell !== '')) rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field.trim())
    if (row.some((cell) => cell !== '')) rows.push(row)
  }

  return rows
}

function parseSide(raw: string): BetSide | undefined {
  const value = raw.trim().toLowerCase()
  if (!value) return undefined
  if (/^(lay|contra)$/.test(value)) return 'LAY'
  if (/^(back|a\s*favor)$/.test(value)) return 'BACK'
  return undefined
}

function parsePrice(raw: string): number | null {
  const normalized = raw.replace(',', '.').replace(/[^\d.-]/g, '')
  const value = Number(normalized)
  return Number.isFinite(value) && value > 1 ? value : null
}

export function parseValuebetCsv(text: string): ParsedTipRow[] {
  const trimmed = text.trim()
  if (!trimmed) return []
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    throw new Error('A URL devolveu JSON, não CSV')
  }

  const rows = parseCsv(trimmed)
  if (rows.length === 0) return []

  const header = rows[0].map(normalizeHeader)
  const index: Partial<Record<keyof ParsedTipRow, number>> = {}

  header.forEach((name, i) => {
    const key = HEADER_ALIASES[name]
    if (key) index[key] = i
  })

  if (
    index.provider === undefined ||
    index.marketType === undefined ||
    index.selectionName === undefined ||
    index.eventId === undefined
  ) {
    throw new Error('CSV sem colunas obrigatórias: Provider, MarketType, SelectionName, EventId')
  }

  const tips = new Map<string, ParsedTipRow>()
  for (const row of rows.slice(1)) {
    const provider = row[index.provider] ?? ''
    const marketType = row[index.marketType] ?? ''
    const selectionName = row[index.selectionName] ?? ''
    const eventId = row[index.eventId] ?? ''
    const price =
      index.price === undefined ? 0 : (parsePrice(row[index.price] ?? '') ?? 0)
    const side = index.side === undefined ? undefined : parseSide(row[index.side] ?? '')
    if (!provider || !marketType || !selectionName || !eventId) continue
    const parsed = { provider, marketType, selectionName, eventId, price, side }
    tips.set(tipIdentity(parsed), parsed)
  }

  return [...tips.values()]
}

export function tipIdentity(tip: Pick<ParsedTipRow, 'provider' | 'eventId' | 'marketType' | 'selectionName'>): string {
  return `${tip.provider}:${tip.eventId}:${tip.marketType}:${tip.selectionName}`
}

export function redactTipUrl(url: string): string {
  try {
    const parsed = new URL(url)
    return parsed.search ? `${parsed.origin}${parsed.pathname}?…` : `${parsed.origin}${parsed.pathname}`
  } catch {
    return 'csv'
  }
}
