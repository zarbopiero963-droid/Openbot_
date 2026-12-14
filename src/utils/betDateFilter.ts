export type DateRangePreset = 'today' | '7d' | '30d' | '90d' | 'all' | 'custom'

export interface BetDateFilter {
  fromDate?: string
  toDate?: string
}

export const DATE_RANGE_PRESET_LABELS: Record<DateRangePreset, string> = {
  today: 'Hoje',
  '7d': 'Últimos 7 dias',
  '30d': 'Últimos 30 dias',
  '90d': 'Últimos 90 dias',
  all: 'Desde o início',
  custom: 'Período personalizado'
}

function startOfLocalDay(date: Date): Date {
  const copy = new Date(date)
  copy.setHours(0, 0, 0, 0)
  return copy
}

function endOfLocalDay(date: Date): Date {
  const copy = new Date(date)
  copy.setHours(23, 59, 59, 999)
  return copy
}

function parseDateInput(value: string): Date {
  return new Date(`${value}T12:00:00`)
}

export function resolveBetDateFilter(
  preset: DateRangePreset,
  customFrom?: string,
  customTo?: string
): BetDateFilter {
  if (preset === 'all') {
    return {}
  }

  const now = new Date()

  if (preset === 'custom') {
    const result: BetDateFilter = {}
    if (customFrom) {
      result.fromDate = startOfLocalDay(parseDateInput(customFrom)).toISOString()
    }
    if (customTo) {
      result.toDate = endOfLocalDay(parseDateInput(customTo)).toISOString()
    }
    return result
  }

  const end = endOfLocalDay(now)
  const start = startOfLocalDay(now)

  switch (preset) {
    case 'today':
      break
    case '7d':
      start.setDate(start.getDate() - 6)
      break
    case '30d':
      start.setDate(start.getDate() - 29)
      break
    case '90d':
      start.setDate(start.getDate() - 89)
      break
    default:
      return {}
  }

  return {
    fromDate: start.toISOString(),
    toDate: end.toISOString()
  }
}
