export { MagicMarketsProvider, magicMarketsProvider } from './MagicMarketsProvider'
export { magicApi, parseUsdt } from './MagicApi'
export { magicApiKeyStore } from './MagicApiKeyStore'
export { mapMagicOrderStatus, describeMagicCloseReason, classifyMagicOrder, magicOrderHasFill } from './magicOrderStatus'
export {
  extractTrustedSettledProfit,
  extractFinalScore,
  isMagicEventFinished,
  outcomeFromWinlossGrid,
  profitFromWinlossCell
} from './magicSettlement'
export {
  describeMagicStrategyMarket,
  findMagicMarketDefinition,
  listMagicMarketOptionsForUi,
  listMagicSelectionOptionsForUi
} from './magicMarketCatalog'
