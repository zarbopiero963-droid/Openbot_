import { execFileSync } from 'child_process'
import { readFileSync } from 'fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const openExternal = vi.fn(async (_url: string) => {})
vi.mock('electron', () => ({ shell: { openExternal: (url: string) => openExternal(url) } }))
vi.mock('@logging/index', () => ({ logger: { warning: vi.fn(), info: vi.fn(), debug: vi.fn(), error: vi.fn() } }))

const { openOfficialLink, openOfficialLinkFromPage, officialUrl } = await import('../../src/browser/officialLinks')
const { isBetfairSiteUrl } = await import('../../src/betfair/betfairSite')
const { isBetfairExchangeUrl } = await import('../../src/browser/sessionDetection')

beforeEach(() => {
  openExternal.mockReset().mockResolvedValue(undefined)
})

describe('T-B05-05 — links opened outside OpenBot', () => {
  it.each([
    'http://www.betfair.com/', 'https://betfair.com.evil.example/', 'https://notbetfair.com/', 'https://evil.example/?u=https://betfair.com',
    'https://betfair.com@evil.example/', 'https://user:pw@betfair.com/', 'https://betfair.com:8443/', 'file:///etc/passwd',
    'javascript:alert(1)', 'ms-settings:privacy', 'mailto:a@betfair.com', 'betfair.com', ''
  ])('%s → refused', async (url) => {
    expect(await openOfficialLink(url)).toBe(false)
    expect(openExternal).not.toHaveBeenCalled()
  })

  it.each([
    'https://www.betfair.bet.br/exchange/plus/', 'https://betional.com/sport', 'https://96ex.one/pt/', 'https://magicmarkets.com/v2',
    'https://www.betdex.com/events/football', 'https://4casters.io/exchange-single/1', 'https://golazo44.com/'
  ])('%s → opened as it is', async (url) => {
    expect(await openOfficialLink(url)).toBe(true)
    expect(openExternal).toHaveBeenCalledExactlyOnceWith(url)
  })

  it('only the domain asked for: a link of another house is refused', async () => {
    expect(await openOfficialLink('https://4casters.io/x', ['golazo44.com'])).toBe(false)
  })

  it('a failure of the system browser reaches the caller, and is only logged for a page link', async () => {
    openExternal.mockRejectedValue(new Error('no browser'))
    await expect(openOfficialLink('https://96ex.one/')).rejects.toThrow('no browser')
    openOfficialLinkFromPage('https://96ex.one/')
    await new Promise((resolve) => setImmediate(resolve))
  })
})

describe('T-B05-06 — official links without affiliation (I-14)', () => {
  it('affiliate parameters are removed, the others stay', () => {
    expect(officialUrl('https://www.betdex.com/e?id=7&Ref=abc&btag=1&aff_id=2#top')).toBe('https://www.betdex.com/e?id=7#top')
    expect(officialUrl('https://www.betdex.com/e?via=a&referral_code=b&ref_code=c&refCode=d&affiliate-id=e&partner_id=f&x=1')).toBe('https://www.betdex.com/e?x=1')
    // The address that was checked is the one that is opened, not the original text.
    expect(officialUrl('HTTPS://WWW.Betdex.com\\e')).toBe('https://www.betdex.com/e')
    expect(officialUrl('https://www.betdex.com/e?refresh=1')).toBe('https://www.betdex.com/e?refresh=1')
  })

  it('no affiliate link or code in the files of the application', () => {
    const files = execFileSync('git', ['ls-files', '--', 'src', 'build', 'package.json', 'README.md'], { encoding: 'utf8' }).split('\n').filter((file) => /\.(tsx?|html|css|json|md|ya?ml)$/.test(file))
    expect(files.length).toBeGreaterThan(100)
    const found = files.filter((file) => /record\.96\.partners|\.partners\b|[?&](ref|aff|affiliate|btag)=/i.test(readFileSync(file, 'utf8')))
    expect(found).toEqual([])
  })
})

describe('Betfair pages are recognised by their exact domain', () => {
  it.each(['https://betfair.com.evil.example/exchange', 'https://evil.example/betfair', 'http://www.betfair.com/', 'betfair'])('%s is not Betfair', (url) => {
    expect(isBetfairSiteUrl(url)).toBe(false)
  })
  it('session detection: a lookalike host is not the exchange', () => {
    expect(isBetfairExchangeUrl('https://betfair.com.evil.example/exchange')).toBe(false)
    expect(isBetfairExchangeUrl('betfair')).toBe(false)
    expect(isBetfairExchangeUrl('https://www.betfair.bet.br/exchange/plus/')).toBe(true)
    expect(isBetfairSiteUrl('https://www.betfair.bet.br/exchange/plus/')).toBe(true)
  })
})
