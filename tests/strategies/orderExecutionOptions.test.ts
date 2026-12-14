import { describe, expect, it } from 'vitest'
import {
  clampOrderDurationSeconds,
  DEFAULT_ORDER_DURATION_SECONDS,
  describeExchangeMode,
  normalizeExchangeMode,
  quotedMeetsLimit
} from '../../src/strategies/orderExecutionOptions'

describe('orderExecutionOptions', () => {
  it('normaliza modo desconhecido para make_and_take', () => {
    expect(normalizeExchangeMode(undefined)).toBe('make_and_take')
    expect(normalizeExchangeMode('take_only')).toBe('take_only')
    expect(normalizeExchangeMode('dark')).toBe('dark')
  })

  it('limita duração entre 5 e 300 segundos', () => {
    expect(clampOrderDurationSeconds(undefined)).toBe(DEFAULT_ORDER_DURATION_SECONDS)
    expect(clampOrderDurationSeconds(1)).toBe(5)
    expect(clampOrderDurationSeconds(15)).toBe(15)
    expect(clampOrderDurationSeconds(999)).toBe(300)
  })

  it('só toma se a cotação atender o limite', () => {
    expect(quotedMeetsLimit('BACK', 1.13, 1.13)).toBe(true)
    expect(quotedMeetsLimit('BACK', 1.13, 1.4)).toBe(true)
    expect(quotedMeetsLimit('BACK', 1.13, 1.05)).toBe(false)
    expect(quotedMeetsLimit('LAY', 1.5, 1.4)).toBe(true)
    expect(quotedMeetsLimit('LAY', 1.5, 1.7)).toBe(false)
  })
})
