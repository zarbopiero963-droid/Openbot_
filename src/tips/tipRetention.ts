export const TIP_RETENTION_AFTER_KICKOFF_MS = 5 * 60 * 60 * 1000

export interface TipEventRetention {
  kickoffAt?: string | null
}

function parseTime(value?: string | null): number | null {
  if (!value) return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? time : null
}

/** A dica vence 5 horas após o horário da partida. Sem kickoff, não apaga. */
export function isTipPastRetention(event: TipEventRetention, now = Date.now()): boolean {
  const kickoff = parseTime(event.kickoffAt)
  if (kickoff == null) return false
  return now >= kickoff + TIP_RETENTION_AFTER_KICKOFF_MS
}
