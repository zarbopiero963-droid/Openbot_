import { describe, expect, it } from 'vitest'
import { isTipPastRetention } from '../../src/tips/tipRetention'

describe('isTipPastRetention', () => {
  const now = Date.parse('2026-09-01T12:00:00.000Z')

  it('não apaga sem horário da partida', () => {
    expect(isTipPastRetention({}, now)).toBe(false)
  })

  it('apaga só depois de 5 horas do kickoff', () => {
    expect(isTipPastRetention({ kickoffAt: '2026-09-01T07:00:00.000Z' }, now)).toBe(true)
    expect(isTipPastRetention({ kickoffAt: '2026-09-01T07:00:01.000Z' }, now)).toBe(false)
    expect(isTipPastRetention({ kickoffAt: '2026-09-01T11:59:00.000Z' }, now)).toBe(false)
  })
})
