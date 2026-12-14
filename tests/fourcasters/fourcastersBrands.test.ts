import { describe, expect, it } from 'vitest'
import { FOURCASTERS_BRANDS, fourcastersGameUrl, isFourcastersBrand } from '../../src/fourcasters/brands'
import { parseFourcastersLink } from '../../src/futodds/matchesLinks'
import { HOUSE_SITE_HOST, houseGameLink, isApiExchange, isFourcastersFamily } from '../../src/types/houses'

const GAME_ID = '6acbed38b29da91e8f807019'

describe('marcas da plataforma 4casters', () => {
  it('Golazo é uma casa da família 4casters, com site e credenciais próprios', () => {
    expect(isFourcastersBrand('golazo')).toBe(true)
    expect(isFourcastersBrand('betdex')).toBe(false)
    expect(isFourcastersFamily('golazo')).toBe(true)
    expect(isFourcastersFamily('fourcasters')).toBe(true)
    expect(isFourcastersFamily('betfair')).toBe(false)
    expect(isApiExchange('golazo')).toBe(true)
    expect(FOURCASTERS_BRANDS.golazo.credentialFile).not.toBe(FOURCASTERS_BRANDS.fourcasters.credentialFile)
    expect(HOUSE_SITE_HOST.golazo).toBe('golazo44.com')
  })

  it('o link do jogo usa o site da marca com o mesmo id', () => {
    expect(fourcastersGameUrl('golazo', GAME_ID)).toBe(`https://golazo44.com/exchange-single/${GAME_ID}`)
    const game = { fourcastersGameId: GAME_ID, fourcastersGameUrl: `https://4casters.io/exchange-single/${GAME_ID}` }
    expect(houseGameLink(game, 'golazo')).toEqual({
      id: GAME_ID,
      url: `https://golazo44.com/exchange-single/${GAME_ID}`
    })
    expect(houseGameLink(game, 'fourcasters').url).toBe(`https://4casters.io/exchange-single/${GAME_ID}`)
  })

  it('aceita link da Futodds com domínio da Golazo e guarda a url da 4casters', () => {
    expect(parseFourcastersLink(`https://golazo44.com/exchange-single/${GAME_ID}`)).toEqual({
      eventId: GAME_ID,
      url: `https://4casters.io/exchange-single/${GAME_ID}`
    })
    expect(parseFourcastersLink(`https://golazo.com/exchange-single/${GAME_ID}`)).toBeUndefined()
  })
})
