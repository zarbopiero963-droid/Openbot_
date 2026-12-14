import { describe, expect, it } from 'vitest'
import { resolveMarketDisplayName } from '../../src/betfair/betfairMarketCatalog'

describe('resolveMarketDisplayName', () => {
  it('usa nome do catálogo para MATCH_ODDS', () => {
    expect(resolveMarketDisplayName('MATCH_ODDS')).toBe('Resultado da partida')
  })

  it('remove prefixo do evento retornado pela API', () => {
    expect(
      resolveMarketDisplayName(
        'CUSTOM',
        undefined,
        'Los Angeles FC x Portland Timbers — Resultado da partida'
      )
    ).toBe('Resultado da partida')
  })
})
