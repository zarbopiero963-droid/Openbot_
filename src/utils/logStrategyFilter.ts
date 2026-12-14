import type { LogEntry, Strategy } from '@bolt-types/index'

export function matchesStrategyLogFilter(
  entry: LogEntry,
  strategyId: string,
  strategies: Strategy[]
): boolean {
  if (entry.strategyId === strategyId) return true

  const strategy = strategies.find((item) => item.id === strategyId)
  if (!strategy) return false

  return entry.message.includes(`"${strategy.name}"`)
}
