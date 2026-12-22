import { describe, expect, it } from 'vitest'
import { parseTypedAmount } from '../../src/ui/utils/parseTypedAmount'

describe('parseTypedAmount (pt-BR)', () => {
  it.each([['1.000', 1000], ['1.234.567,89', 1234567.89], ['-1.000,5', -1000.5], ['1,5', 1.5], ['1.5', 1.5], ['-10', -10], [' 12,34 ', 12.34], ['0', 0]])('%s → %d', (typed, value) => {
    expect(parseTypedAmount(typed)).toBe(value)
  })
  it.each(['', 'abc', '1,2,3', '1.00.000', '0x10', '1e3', 'Infinity'])('%j is not an amount', (typed) => {
    expect(parseTypedAmount(typed)).toBeNaN()
  })
})
