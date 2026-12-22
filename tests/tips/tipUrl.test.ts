import { describe, expect, it } from 'vitest'
import { redactTipUrl, splitUserInfo } from '../../src/tips/tipUrl'

const shown = (part: string): string => redactTipUrl(`https://csv.invalid/${part}`).slice('https://csv.invalid/'.length)

describe('RC-C04 — keys in the path of an address', () => {
  it.each([
    'valuebets-football-2026.csv', 'valuebet-automation-csv.csv', 'valuebets-under35-football-live.csv', '2026-12-22-valuebets-football.csv',
    'pub', 'spreadsheets', 'v1', 'odds-1x2-football-tomorrow.csv', 'functions', '20261222120000',
    'previsões-futebol.csv', '12ªrodada-campeonato-brasileiro.csv', 'valuebets football 2026.csv', 'dicas%20do%20m%C3%AAs%202026%20futebol.csv', '100%-valuebets-football.csv'
  ])('%s is a name', (part) => { expect(shown(part)).toBe(new URL(`https://csv.invalid/${part}`).pathname.slice(1)) })

  it.each([
    '2PACX-1vTsyntheticsynthetic', '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d', 'a3f9c1d2e4b5f6a7', 'abcDEFghiJKLmnoPQRstuVWX',
    '9b1d-3b7d-4bad-9bdd-2b0d', 'user:9b1deb4d3b7d,4bad@9bdd;2b0d', 'feed-9b1deb4d3b7d.csv', 'syntheticsyntheticsynthetic12', '9b1deb4d%2D3b7d%2D4bad'
  ])('%s holds a key', (part) => { expect(shown(part)).toBe('…') })
})

it('user and password go in the header, decoded; any other address stays as it is', () => {
  expect(splitUserInfo('https://us%40er:p%C3%A9%3A1@csv.invalid/a.csv?x=1')).toEqual({
    url: 'https://csv.invalid/a.csv?x=1', authorization: `Basic ${Buffer.from('us@er:pé:1').toString('base64')}`
  })
  expect(splitUserInfo('https://csv.invalid/a%20b.csv')).toEqual({ url: 'https://csv.invalid/a%20b.csv' })
  // Not valid as an escape: used as it is written.
  expect(splitUserInfo('https://a%zz:b@csv.invalid/').authorization).toBe(`Basic ${Buffer.from('a%zz:b').toString('base64')}`)
})
