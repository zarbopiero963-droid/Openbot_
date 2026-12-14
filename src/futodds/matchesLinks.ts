import { FOURCASTERS_BRANDS, FOURCASTERS_BRAND_IDS, fourcastersGameUrl } from '../fourcasters/brands'

const MAGIC_EVENT_ID = /(\d{4}-\d{2}-\d{2},\d+,\d+)/

export interface MagicEventLink {
  url: string
  eventId: string
}

/** Link de evento de uma casa (Magic Markets, BetDEX) devolvido pelo matches-links. */
export type HouseEventLink = MagicEventLink

export interface FixtureHouseLinks {
  magicmarkets?: HouseEventLink
  betdex?: HouseEventLink
  fourcasters?: HouseEventLink
  betional?: HouseEventLink
}

export function parseMagicMarketsLink(value: unknown): MagicEventLink | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined
  try {
    const url = new URL(trimmed)
    if (!url.hostname.toLowerCase().includes('magicmarkets.com')) return undefined
    const match = url.pathname.match(MAGIC_EVENT_ID)
    if (!match) return undefined
    return { url: url.toString(), eventId: match[1] }
  } catch {
    return undefined
  }
}

/** Ex.: https://www.betdex.com/events/football/ucl/67422 → eventId 67422. */
export function parseBetdexLink(value: unknown): HouseEventLink | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined
  try {
    const url = new URL(trimmed)
    const host = url.hostname.toLowerCase()
    if (host !== 'betdex.com' && !host.endsWith('.betdex.com')) return undefined
    const segments = url.pathname.split('/').filter(Boolean)
    if (segments[0] !== 'events') return undefined
    const eventId = segments[segments.length - 1]
    if (!eventId || !/^\d+$/.test(eventId)) return undefined
    return { url: url.toString(), eventId }
  } catch {
    return undefined
  }
}

const FOURCASTERS_HOSTS = FOURCASTERS_BRAND_IDS.map((brand) => FOURCASTERS_BRANDS[brand].siteHost)

/**
 * Ex.: https://4casters.io/exchange-single/6acbc7bab29da91e8f7fe3f8 → id do jogo (ObjectID).
 * Links da Golazo (white-label) têm o mesmo id; a url guardada é sempre a da 4casters.
 */
export function parseFourcastersLink(value: unknown): HouseEventLink | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined
  try {
    const url = new URL(trimmed)
    const host = url.hostname.toLowerCase()
    if (!FOURCASTERS_HOSTS.some((site) => host === site || host.endsWith(`.${site}`))) return undefined
    const segments = url.pathname.split('/').filter(Boolean)
    const eventId = segments[segments.length - 1]?.toLowerCase()
    if (!eventId || !/^[0-9a-f]{24}$/.test(eventId)) return undefined
    const isFourcasters = host === '4casters.io' || host.endsWith('.4casters.io')
    return { url: isFourcasters ? url.toString() : fourcastersGameUrl('fourcasters', eventId), eventId }
  } catch {
    return undefined
  }
}

/** Ex.: https://betional.com/sport/football/event/vzfmb → eventId vzfmb. */
export function parseBetionalLink(value: unknown): HouseEventLink | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined
  try {
    const url = new URL(trimmed)
    const host = url.hostname.toLowerCase()
    if (host !== 'betional.com' && !host.endsWith('.betional.com')) return undefined
    const match = url.pathname.match(/\/sport\/football\/event\/([^/]+)\/?$/i)
    const eventId = match?.[1]?.trim()
    if (!eventId) return undefined
    return { url: url.toString(), eventId }
  } catch {
    return undefined
  }
}

/** A chave do link da 4casters não é fixa (`fourcasters`, `4casters`, `golazo`…): procura pelo domínio. */
function findFourcastersLink(byHouse: Record<string, unknown>): HouseEventLink | undefined {
  for (const key of ['fourcasters', '4casters', 'four_casters', 'golazo']) {
    const parsed = parseFourcastersLink(byHouse[key])
    if (parsed) return parsed
  }
  for (const value of Object.values(byHouse)) {
    const parsed = parseFourcastersLink(value)
    if (parsed) return parsed
  }
  return undefined
}

export function extractHouseLinksByFixture(payload: unknown): Map<string, FixtureHouseLinks> {
  const result = new Map<string, FixtureHouseLinks>()
  if (!payload || typeof payload !== 'object') return result
  const rows = (payload as { data?: unknown }).data
  if (!Array.isArray(rows)) return result

  for (const row of rows) {
    if (!row || typeof row !== 'object') continue
    const raw = row as Record<string, unknown>
    const fixtureId = String(raw.fixture_id ?? raw.fixtureId ?? '').trim()
    if (!fixtureId) continue
    const links = raw.links
    if (!links || typeof links !== 'object' || Array.isArray(links)) continue
    const byHouse = links as Record<string, unknown>
    const magicmarkets = parseMagicMarketsLink(
      byHouse.magicmarkets ?? byHouse.magic_markets ?? byHouse.magicMarkets
    )
    const betdex = parseBetdexLink(byHouse.betdex)
    const fourcasters = findFourcastersLink(byHouse)
    const betional = parseBetionalLink(byHouse.betional)
    if (magicmarkets || betdex || fourcasters || betional) {
      result.set(fixtureId, { magicmarkets, betdex, fourcasters, betional })
    }
  }

  return result
}

export function extractMagicLinksByFixture(payload: unknown): Map<string, MagicEventLink> {
  const result = new Map<string, MagicEventLink>()
  for (const [fixtureId, links] of extractHouseLinksByFixture(payload)) {
    if (links.magicmarkets) result.set(fixtureId, links.magicmarkets)
  }
  return result
}
