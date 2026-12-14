export { FutoddsClient, futoddsClient, type FutoddsPollResult } from './FutoddsClient'
export { FutoddsApi, futoddsApi, buildFutoddsUrl } from './FutoddsApi'
export { normalizeMatch, normalizeMatches, resolveMatchEventId } from './FutoddsNormalizer'
export {
  extractHouseLinksByFixture,
  extractMagicLinksByFixture,
  parseBetdexLink,
  parseFourcastersLink,
  parseMagicMarketsLink,
  parseBetionalLink
} from './matchesLinks'
