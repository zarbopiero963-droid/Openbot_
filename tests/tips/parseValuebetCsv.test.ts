import { describe, expect, it } from 'vitest'
import { parseCsv, parseValuebetCsv, tipIdentity } from '../../src/tips/parseValuebetCsv'

const SAMPLE = `"Provider","MarketType","SelectionName","EventId","Price"
"vb_under35","OVER_UNDER_35","Menos de 3,5 gols","36004311","1.97"
"vb_under3","OVER_UNDER_25","Menos de 2,5 gols","36016343","1.90"
`

describe('parseValuebetCsv', () => {
  it('lê o formato Futodds / BF Bot Manager com vírgula no nome da seleção', () => {
    const tips = parseValuebetCsv(SAMPLE)
    expect(tips).toHaveLength(2)
    expect(tips[0]).toEqual({
      provider: 'vb_under35',
      marketType: 'OVER_UNDER_35',
      selectionName: 'Menos de 3,5 gols',
      eventId: '36004311',
      price: 1.97
    })
    expect(tips[1].provider).toBe('vb_under3')
  })

  it('parseCsv preserva campos entre aspas', () => {
    const rows = parseCsv(SAMPLE)
    expect(rows[0]).toEqual(['Provider', 'MarketType', 'SelectionName', 'EventId', 'Price'])
    expect(rows[1][2]).toBe('Menos de 3,5 gols')
  })

  it('rejeita JSON no lugar de CSV', () => {
    expect(() => parseValuebetCsv('{"error":"nope"}')).toThrow(/JSON/)
  })

  it('identifica a dica pelo provider, sem a fonte', () => {
    expect(
      tipIdentity({
        provider: 'vb_under35',
        eventId: '36004311',
        marketType: 'OVER_UNDER_35',
        selectionName: 'Menos de 3,5 gols'
      })
    ).toBe('vb_under35:36004311:OVER_UNDER_35:Menos de 3,5 gols')
  })

  it('deduplica a mesma dica no CSV e fica com a última odd', () => {
    const tips = parseValuebetCsv(`${SAMPLE}"vb_under35","OVER_UNDER_35","Menos de 3,5 gols","36004311","2.05"
`)
    expect(tips).toHaveLength(2)
    expect(tips[0].price).toBe(2.05)
  })

  it('aceita CSV sem a coluna Price', () => {
    const tips = parseValuebetCsv(
      `"Provider","MarketType","SelectionName","EventId"
"vb_btts","BOTH_TEAMS_TO_SCORE","Sim","35991163"
`
    )
    expect(tips).toHaveLength(1)
    expect(tips[0].price).toBe(0)
    expect(tips[0].provider).toBe('vb_btts')
  })
})
