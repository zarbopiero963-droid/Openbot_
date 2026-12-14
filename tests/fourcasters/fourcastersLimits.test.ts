import { describe, expect, it } from 'vitest'
import {
  fourcastersBookCounterpart,
  fourcastersMinStakeForBook
} from '../../src/fourcasters/fourcastersLimits'

describe('mínimo para deixar ordem no livro', () => {
  it('a favor: o outro lado arrisca stake × (odd − 1)', () => {
    expect(fourcastersBookCounterpart(5, 1.5, 'BACK')).toBeCloseTo(2.5)
    expect(fourcastersBookCounterpart(5, 3, 'BACK')).toBeCloseTo(10)
  })

  it('contra: o outro lado arrisca a stake a favor', () => {
    expect(fourcastersBookCounterpart(7, 4, 'LAY')).toBe(7)
  })

  it('stake mínima por odd', () => {
    expect(fourcastersMinStakeForBook(1.5, 'BACK')).toBe(20)
    expect(fourcastersMinStakeForBook(1.8, 'BACK')).toBe(13)
    expect(fourcastersMinStakeForBook(2, 'BACK')).toBe(10)
    expect(fourcastersMinStakeForBook(3, 'BACK')).toBe(5)
    expect(fourcastersMinStakeForBook(6, 'BACK')).toBe(2)
    expect(fourcastersMinStakeForBook(1.5, 'LAY')).toBe(10)
    expect(fourcastersMinStakeForBook(1, 'BACK')).toBeUndefined()
  })
})
