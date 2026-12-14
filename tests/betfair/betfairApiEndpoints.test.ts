import { describe, expect, it } from 'vitest'
import {
  BETFAIR_BR_APP_KEY,
  BETFAIR_COM_APP_KEY,
  alignBetfairApiUrl,
  buildBetfairApiUrl,
  buildWalletServiceUrl,
  isBetfairBrSite
} from '../../src/betfair/betfairApiEndpoints'

describe('betfairApiEndpoints', () => {
  it('monta URL com _ak e alt=json', () => {
    const url = buildBetfairApiUrl('https://ero.betfair.bet.br/www/sports/exchange/readonly/v1/bymarket')
    expect(url).toContain(`_ak=${BETFAIR_BR_APP_KEY}`)
    expect(url).toContain('alt=json')
  })

  it('monta URL do wallet-service BR', () => {
    const url = buildWalletServiceUrl()
    expect(url).toContain('was.betfair.bet.br/wallet-service')
    expect(url).toContain('walletNames=')
    expect(url).toContain('MAIN')
    expect(url).toContain('EXCHANGE_BONUS_CASH')
  })

  it('detecta site BR', () => {
    expect(isBetfairBrSite('https://www.betfair.bet.br/exchange/plus/')).toBe(true)
    expect(isBetfairBrSite('https://www.betfair.com/exchange/plus/')).toBe(false)
  })

  it('mantém hosts BR quando o site é betfair.bet.br', () => {
    const url = buildBetfairApiUrl('https://ero.betfair.bet.br/www/sports/exchange/readonly/v1/bymarket')
    const aligned = alignBetfairApiUrl(url, 'https://www.betfair.bet.br/exchange/plus/')
    expect(aligned).toContain('ero.betfair.bet.br')
    expect(aligned).toContain(BETFAIR_BR_APP_KEY)
  })

  it('troca hosts e app key para betfair.com', () => {
    const url = buildBetfairApiUrl('https://etx.betfair.bet.br/www/sports/exchange/transactional/v1.0/placeOrders')
    const aligned = alignBetfairApiUrl(url, 'https://www.betfair.com/exchange/plus/')
    expect(aligned).toContain('https://ero.betfair.com/')
    expect(aligned).not.toContain('betfair.bet.br')
    expect(aligned).toContain(`_ak=${BETFAIR_COM_APP_KEY}`)
  })
})
