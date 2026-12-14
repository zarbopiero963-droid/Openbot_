import type { Tip } from '@bolt-types/index'

export function normalizeTipProvider(value?: string | null): string {
  return (value ?? '').trim().toLowerCase()
}

export function parseTipProviders(value?: string | null): string[] {
  if (!value) return []
  const seen = new Set<string>()
  const providers: string[] = []
  for (const part of value.split(',')) {
    const name = part.trim()
    const key = name.toLowerCase()
    if (!name || seen.has(key)) continue
    seen.add(key)
    providers.push(name)
  }
  return providers
}

export function toggleTipProviderList(current: string | null | undefined, provider: string): string {
  const name = provider.trim()
  if (!name) return (current ?? '').trim()
  const list = parseTipProviders(current)
  const key = name.toLowerCase()
  const exists = list.some((item) => item.toLowerCase() === key)
  const next = exists ? list.filter((item) => item.toLowerCase() !== key) : [...list, name]
  return next.join(', ')
}

export function findEnabledTipForGame(
  tips: Tip[],
  eventId: string,
  provider?: string | null
): Tip | undefined {
  return findEnabledTipsForGame(tips, eventId, provider)[0]
}

export function findEnabledTipsForGame(
  tips: Tip[],
  eventId: string,
  provider?: string | null
): Tip[] {
  const required = new Set(parseTipProviders(provider).map((item) => item.toLowerCase()))
  if (required.size === 0) return []
  const id = String(eventId)
  return tips.filter(
    (tip) =>
      tip.enabled !== false &&
      String(tip.eventId) === id &&
      required.has(normalizeTipProvider(tip.provider))
  )
}

export function listTipProviders(tips: Tip[]): string[] {
  return Array.from(
    new Set(tips.map((tip) => tip.provider.trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b))
}
