import { describe, expect, it } from 'vitest'
import { resolveBetDateFilter } from '../../src/utils/betDateFilter'

describe('resolveBetDateFilter', () => {
  it('não filtra quando preset é desde o início', () => {
    expect(resolveBetDateFilter('all')).toEqual({})
  })

  it('filtra hoje com início e fim do dia local', () => {
    const now = new Date()
    const filter = resolveBetDateFilter('today')
    const start = new Date(filter.fromDate!)
    const end = new Date(filter.toDate!)

    expect(start.getFullYear()).toBe(now.getFullYear())
    expect(start.getMonth()).toBe(now.getMonth())
    expect(start.getDate()).toBe(now.getDate())
    expect(start.getHours()).toBe(0)

    expect(end.getFullYear()).toBe(now.getFullYear())
    expect(end.getMonth()).toBe(now.getMonth())
    expect(end.getDate()).toBe(now.getDate())
    expect(end.getHours()).toBe(23)
  })

  it('filtra período personalizado', () => {
    const filter = resolveBetDateFilter('custom', '2026-08-01', '2026-08-10')
    const start = new Date(filter.fromDate!)
    const end = new Date(filter.toDate!)

    expect(start.getFullYear()).toBe(2026)
    expect(start.getMonth()).toBe(7)
    expect(start.getDate()).toBe(1)
    expect(start.getHours()).toBe(0)

    expect(end.getFullYear()).toBe(2026)
    expect(end.getMonth()).toBe(7)
    expect(end.getDate()).toBe(10)
    expect(end.getHours()).toBe(23)
  })
})
