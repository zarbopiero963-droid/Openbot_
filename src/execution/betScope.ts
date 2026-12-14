export function buildBetScopeKey(
  strategyId: string,
  eventId: string,
  marketId: string
): string {
  return `${strategyId}:${eventId}:${marketId}`
}

export function buildEventScopeKey(strategyId: string, eventId: string): string {
  return `${strategyId}:${eventId}`
}
