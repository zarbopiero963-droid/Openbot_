# 02 — Inventario del repository (main 4a9feba)

Commit: `4a9feba0132a75b7cdb4944f1a154abd995429b7` (main). File tracciati: **251**. Generato da `git ls-files` + SHA-256 del contenuto.

## Riepilogo per tipo

| Tipo | File | Righe |
|---|---|---|
| config | 8 | 339 |
| doc | 12 | 1325 |
| lockfile (generato) | 1 | 2657 |
| schema | 1 | 96 |
| source | 148 | 32369 |
| style | 12 | 3096 |
| test | 67 | 7311 |
| workflow | 2 | 328 |
| **Totale** | **251** | **47521** |

## Riepilogo per area

| Area | File | Righe |
|---|---|---|
| ci | 2 | 328 |
| docs | 9 | 999 |
| root | 12 | 3322 |
| src/api | 4 | 1527 |
| src/auth | 3 | 308 |
| src/betdex | 8 | 1619 |
| src/betfair | 12 | 3516 |
| src/betional | 7 | 1583 |
| src/browser | 13 | 3766 |
| src/config | 1 | 165 |
| src/ex96 | 8 | 2017 |
| src/execution | 12 | 2122 |
| src/fourcasters | 11 | 1795 |
| src/futodds | 6 | 980 |
| src/logging | 1 | 125 |
| src/magicmarkets | 9 | 1618 |
| src/main | 4 | 365 |
| src/preload | 1 | 146 |
| src/storage | 4 | 2493 |
| src/strategies | 8 | 1241 |
| src/telegram | 5 | 284 |
| src/tips | 9 | 790 |
| src/types | 2 | 611 |
| src/ui | 31 | 8398 |
| src/utils | 2 | 92 |
| tests/api | 2 | 541 |
| tests/betdex | 5 | 445 |
| tests/betfair | 8 | 954 |
| tests/betional | 1 | 250 |
| tests/browser | 3 | 150 |
| tests/config | 1 | 19 |
| tests/ex96 | 1 | 190 |
| tests/execution | 17 | 2769 |
| tests/fourcasters | 6 | 597 |
| tests/futodds | 1 | 243 |
| tests/helpers | 5 | 238 |
| tests/magicmarkets | 4 | 281 |
| tests/main | 1 | 53 |
| tests/strategies | 4 | 157 |
| tests/telegram | 1 | 66 |
| tests/tips | 5 | 273 |
| tests/utils | 2 | 85 |

## Elenco file

| # | Percorso | Tipo | Righe | SHA-256 (12) | Export / canali IPC / n. test |
|---|---|---|---|---|---|
| 1 | `.env.example` | config | 18 | `2b4e489d66bf` |  |
| 2 | `.github/workflows/linux-packages.yml` | workflow | 142 | `a6d40336c7a2` |  |
| 3 | `.github/workflows/windows-packages.yml` | workflow | 186 | `0c2092bcbe6b` |  |
| 4 | `.gitignore` | config | 11 | `d86729af2d6b` |  |
| 5 | `AGENTS.md` | doc | 143 | `ed7c63e6d953` |  |
| 6 | `LICENSE` | doc | 21 | `5003feda9e3d` |  |
| 7 | `README.md` | doc | 162 | `304b12fd4acd` |  |
| 8 | `docs/ARCHITECTURE.md` | doc | 106 | `2ba5b6e3abf2` |  |
| 9 | `docs/BETDEX-INTEGRATION.md` | doc | 109 | `3664c162f008` |  |
| 10 | `docs/BETFAIR-INTEGRATION.md` | doc | 81 | `51407ed1686a` |  |
| 11 | `docs/BETIONAL-INTEGRATION.md` | doc | 58 | `d276e48dceea` |  |
| 12 | `docs/FOURCASTERS-INTEGRATION.md` | doc | 183 | `100b1f42f832` |  |
| 13 | `docs/GUIA.md` | doc | 253 | `8b2a66dd9ead` |  |
| 14 | `docs/MAGIC-MARKETS-INTEGRATION.md` | doc | 136 | `f81f7c6f659d` |  |
| 15 | `docs/linux-packages.md` | doc | 38 | `71dae59db513` |  |
| 16 | `docs/security/npm-audit-remediation-2026-12-15.md` | doc | 35 | `497f4b171582` |  |
| 17 | `electron.vite.config.ts` | config | 58 | `b1ec4e2ba95d` |  |
| 18 | `package-lock.json` | lockfile (generato) | 2657 | `90efb4627d4f` |  |
| 19 | `package.json` | config | 111 | `9e9350a4678a` |  |
| 20 | `src/api/AppOrchestrator.ts` | source | 1203 | `72c6f71d12d7` | AppOrchestrator, appOrchestrator |
| 21 | `src/api/BotEngine.ts` | source | 289 | `7b776e15d21c` | BotEngine, botEngine |
| 22 | `src/api/activeProvider.ts` | source | 33 | `226ff585edfa` | PROVIDERS, getActiveBookmaker, getActiveProvider, setActiveBookmaker |
| 23 | `src/api/index.ts` | source | 2 | `d5cdae59e12e` |  |
| 24 | `src/auth/AuthManager.ts` | source | 221 | `491c39b86d8e` | AuthManager, authManager |
| 25 | `src/auth/SecureTokenStore.ts` | source | 85 | `2f44db42c127` | SecureTokenStore, secureTokenStore |
| 26 | `src/auth/index.ts` | source | 2 | `c190db29b8fa` |  |
| 27 | `src/betdex/BetdexApi.ts` | source | 283 | `54674a3c3166` | BETDEX_ORDERS_PAGE_LIMIT, BetdexApi, betdexApi |
| 28 | `src/betdex/BetdexCredentialStore.ts` | source | 81 | `5ffd461a3fb0` | BetdexCredentialStore, betdexAppIdFromWalletId, betdexCredentialStore, validateBetdexWalletId |
| 29 | `src/betdex/BetdexProvider.ts` | source | 534 | `91fc1fbc4a4d` | BetdexOrderSnapshot, BetdexProvider, betdexProvider, buildBetdexMarketId, parseBetdexMarketId |
| 30 | `src/betdex/betdexMarketCatalog.ts` | source | 120 | `a8aa5f43a1a6` | BETDEX_MARKET_DEFINITIONS, describeBetdexStrategyMarket, findBetdexMarketDefinition, listBetdexMarketOptionsForUi, listBetdexSelectionOptionsForUi |
| 31 | `src/betdex/betdexMarkets.ts` | source | 304 | `37555849566a` | BETDEX_MARKET_TYPES, BetdexPriceLevel, BetdexSelection, BetdexTarget, bestTakeablePrice, betdexMarketType, findBetdexSelection, isBetdexMarketTradable, resolveBetdexTarget, snapBetdexPrice, takeableLevels, takeablePriceForStake |
| 32 | `src/betdex/betdexOrderStatus.ts` | source | 141 | `b15079f93091` | betdexAveragePrice, betdexMatchedStake, betdexRecoveryStatus, betdexSettledProfit, classifyBetdexOrder, describeBetdexCancellation, isBetdexOrderOpen, isBetdexOrderSettled, tradesOfOrder |
| 33 | `src/betdex/index.ts` | source | 19 | `2be7a5b505e1` |  |
| 34 | `src/betdex/types.ts` | source | 137 | `e4f4781bbd76` | BETDEX_API_BASE, BETDEX_COMMISSION_RATE, BETDEX_CURRENCY, BdxBalance, BdxCreateOrder, BdxDocRef, BdxEvent, BdxMarket, BdxMarketPrices, BdxMarketStatus, BdxOrder, BdxOrderDoc … |
| 35 | `src/betfair/BetfairApiExecutor.ts` | source | 625 | `dc5c53cd46dc` | BetfairApiExecutor, betfairApiExecutor |
| 36 | `src/betfair/BetfairProvider.ts` | source | 355 | `f7ce89281716` | BetfairProvider, betfairProvider |
| 37 | `src/betfair/betfairApiEndpoints.ts` | source | 106 | `f79721870fe6` | BETFAIR_BR_APP_KEY, BETFAIR_BR_ETX_JSON_RPC_URL, BETFAIR_BR_FACET_SEARCH_URL, BETFAIR_BR_IMPLY_URL, BETFAIR_BR_MARKET_BOOK_URL, BETFAIR_BR_MARKET_POSITION_URL, BETFAIR_BR_PLACE_ORDERS_URL, BETFAIR_BR_SEARCH_ORDERS_URL, BETFAIR_BR_WALLET_URL, BETFAIR_COM_APP_KEY, BETFAIR_DCC_CONSENT_URL, BETFAIR_GLOBAL_PLACE_ORDERS_URL … |
| 38 | `src/betfair/betfairConstants.ts` | source | 3 | `65651157234e` | BETFAIR_MATCH_ODDS_DRAW_NAME, BETFAIR_MATCH_ODDS_DRAW_SELECTION_ID |
| 39 | `src/betfair/betfairMarketCatalog.ts` | source | 561 | `158d21d8f2e2` | BETFAIR_MARKET_DEFINITIONS, BETFAIR_MARKET_TYPE_LABELS, BetfairMarketDefinition, BetfairSelectionOption, STRATEGY_MARKET_DEFINITIONS, findMarketDefinition, findRunnerByDefinition, findRunnerByTemplate, findStrategyMarketDefinition, getBetfairDisplayName, listMarketOptionsForUi, listSelectionOptionsForUi … |
| 40 | `src/betfair/betfairOddsLadder.ts` | source | 114 | `a2feb2d1d061` | applyDisadvantageTicks, describeDisadvantageOdds, moveOddsByTicks, nextTickDown, nextTickUp, snapToOddsLadder |
| 41 | `src/betfair/betfairSite.ts` | source | 123 | `51a38b55fde4` | BETFAIR_BR_API_LOGIN_URL, BETFAIR_BR_EXCHANGE_URL, BETFAIR_BR_LOGIN_URL, BETFAIR_DESKTOP_USER_AGENT, BETFAIR_EMBEDDED_USER_AGENT, BETFAIR_GLOBAL_API_LOGIN_URL, BETFAIR_GLOBAL_EXCHANGE_URL, BETFAIR_GLOBAL_LOGIN_URL, BETFAIR_MOBILE_USER_AGENT, BetfairSiteId, DEFAULT_BETFAIR_EXCHANGE_URL, betfairSiteFromUrl … |
| 42 | `src/betfair/betfairTeamNames.ts` | source | 173 | `b0039999a00b` | MarketResolveContext, TeamContext, buildDynamicMarketLabel, expandTeamTokens, getMarketUILabel, getSelectionUILabel, marketNameMatchesTemplate, namesMatch, normalizeTeamName, resolveStrategyMarketType, resolveTeamFromApiToken, runnerNameMatchesTemplate … |
| 43 | `src/betfair/dynamicScoreMarket.ts` | source | 175 | `d8c578c96105` | DYNAMIC_SCORE_MARKET_DEFINITIONS, DYNAMIC_SCORE_MARKET_KEYS, DynamicScoreMarketDefinition, DynamicScoreMarketKey, ResolvedDynamicScoreMarket, getDynamicScoreMarketDefinition, isDynamicScoreMarket, resolveDynamicScoreMarket |
| 44 | `src/betfair/index.ts` | source | 14 | `219c972f1779` |  |
| 45 | `src/betfair/marketMapper.ts` | source | 189 | `50e25d4d2dc6` | MarketMatchReason, MarketMatchResult, SelectionMatchReason, SelectionMatchResult, describeMarketMatchReason, describeSelectionMatchReason, findMarketForType, findSelectionForMarket |
| 46 | `src/betfair/responseParser.ts` | source | 1078 | `9c2240f66cd4` | BetfairOrderLifecycle, ParsedBetOrderSnapshot, ParsedBetSettlement, classifyBetfairOrder, mergeMarketCatalogueWithBook, normalizeBetfairBetId, parseBalanceFromResponse, parseBetIdFromMarketPosition, parseLatestOrderFromMarketPosition, parseLocaleMoney, parseMarketsFromEventDetails, parseMarketsFromResponse … |
| 47 | `src/betional/BetionalProvider.ts` | source | 373 | `5661afcdd31d` | BetionalProvider, betionalProvider |
| 48 | `src/betional/BetionalSession.ts` | source | 447 | `8a368f23193c` | BETIONAL_EVENT_PATH, BETIONAL_HOME_URL, BetionalSession, betionalSession, buildBetionalEventUrl, getBetionalProfileDir |
| 49 | `src/betional/betionalMarketCatalog.ts` | source | 141 | `59d5043852cc` | BETIONAL_COMMISSION, BETIONAL_MARKET_DEFINITIONS, BETIONAL_MIN_STAKE_USD, describeBetionalStrategyMarket, findBetionalMarketDefinition, listBetionalMarketOptionsForUi, listBetionalSelectionOptionsForUi |
| 50 | `src/betional/betionalMarkets.ts` | source | 372 | `867e37ba907d` | BetionalEvent, BetionalMarket, BetionalPriceLevel, BetionalResolvedSelection, BetionalRunner, bestBetionalOdds, listBetionalMarkets, listBetionalRunners, mapBetionalEventMarkets, parseHandicapSelection, resolveBetionalMarketSelection |
| 51 | `src/betional/betionalOdds.ts` | source | 75 | `e12785f82f2e` | applyBetionalDisadvantageTicks, betionalTickStep, describeBetionalDisadvantageOdds, nextBetionalTickDown, nextBetionalTickUp, snapToBetionalLadder |
| 52 | `src/betional/betionalOrders.ts` | source | 161 | `647c42dd2011` | BetionalOffer, BetionalOrderBody, BetionalOrderState, betStatusFromBetional, betionalStakeError, buildBetionalOrderBody, classifyBetionalOrder, keepInPlayFromPersistence, orderFromPlaceRequest, parseBetionalMarketRef, readBetionalOffers |
| 53 | `src/betional/index.ts` | source | 14 | `823651cd8d08` |  |
| 54 | `src/browser/BetfairBrowser.ts` | source | 161 | `68d1ae9ea6e9` | BetfairBrowser, betfairBrowser |
| 55 | `src/browser/BetfairLoginService.ts` | source | 138 | `9265f19fc6ac` | BetfairLoginResult, BetfairLoginService, betfairLoginService |
| 56 | `src/browser/BetfairNetworkRecorder.ts` | source | 432 | `2548299c5adf` | BetfairNetworkRecorder, DiagnosticNetworkEntry, DiagnosticRecorderStatus, DiagnosticSessionReport, betfairNetworkRecorder |
| 57 | `src/browser/BrowserManager.ts` | source | 705 | `5e0f836db0c4` | BETFAIR_PARTITION, BrowserBounds, BrowserManager, BrowserSessionStatus, BrowserStatus, browserManager |
| 58 | `src/browser/NetworkMonitor.ts` | source | 167 | `94207dfc682c` | NetworkLogEntry, NetworkMonitor, networkMonitor |
| 59 | `src/browser/betfairBrowserPassword.ts` | source | 10 | `35093d88f248` | installBrowserPasswordSave |
| 60 | `src/browser/betfairDomAutomation.ts` | source | 750 | `f3f6d4250fb3` | ACCEPT_COOKIES_SCRIPT, CHECK_LOGIN_FILLED_SCRIPT, CLICK_BROWSER_LOGIN_SCRIPT, DCC_CONSENT_SCRIPT, EXTRACT_LOGIN_CREDENTIALS_SCRIPT, FILL_AND_SUBMIT_LOGIN_SCRIPT, INSTALL_BROWSER_PASSWORD_SAVE_SCRIPT, INSTALL_LOGIN_CAPTURE_SCRIPT, READ_LOGIN_CREDS_SCRIPT, START_LOGIN_FIELD_WATCHER_SCRIPT, SUBMIT_FILLED_LOGIN_SCRIPT, WAIT_SSO_LOGIN_FORM_SCRIPT … |
| 61 | `src/browser/betfairGeolocation.ts` | source | 70 | `e281c6dbf81a` | applyGeolocationOverride, handleGeolocationRequiredPage, setupBetfairSessionPermissions |
| 62 | `src/browser/externalChrome.ts` | source | 749 | `a2bf43a05a3a` | ExternalChromeSession, externalChromeSession, findChromeExecutable, getChromeProfileDir, isBetfairLoginErrorUrl |
| 63 | `src/browser/index.ts` | source | 27 | `09ff1162df96` |  |
| 64 | `src/browser/networkPayloadMask.ts` | source | 191 | `e829d22a55f3` | DiagnosticOperationType, OPERATION_LABELS, inferBetfairOperationType, isBetfairRelevantUrl, maskNetworkPayload, parseMaybeJson |
| 65 | `src/browser/pageSessionCheck.ts` | source | 215 | `7665eda354f9` | DISMISS_EXPIRED_SESSION_SCRIPT, PAGE_SESSION_CHECK_SCRIPT, PageSessionState, isPageLoggedIn, isPageLoginForm, isPageSessionExpired |
| 66 | `src/browser/sessionDetection.ts` | source | 151 | `ab8dcdfe5bca` | DetectedSessionState, checkPageSessionState, detectSessionState, hasBetfairSessionCookies, isBetfairExchangeUrl, isBetfairLoginUrl, isSessionCookieName |
| 67 | `src/config/index.ts` | source | 165 | `477c6fd9c2f3` | AppConfig, CONFIG_KEYS, FUTODDS_DEFAULT_LINKS_ENDPOINT, FUTODDS_DEFAULT_UPCOMING_ENDPOINT, FUTODDS_UPCOMING_POLL_MS, deriveLinksEndpoint, deriveUpcomingEndpoint, getDefaultSettings, loadConfig, mergeSettingsWithDefaults |
| 68 | `src/ex96/Ex96Provider.ts` | source | 665 | `fcb25f2e649b` | Ex96Provider, ex96Provider |
| 69 | `src/ex96/Ex96Session.ts` | source | 481 | `6f992b8e8fef` | Ex96Session, ex96Session, getEx96ProfileDir |
| 70 | `src/ex96/ex96AuthGate.ts` | source | 30 | `c7881e23a1b1` | ExchangeFramePresence, authStatusDecision, isLoginStatusShell, loginGatewayKeepsSession |
| 71 | `src/ex96/ex96Constants.ts` | source | 10 | `14a29e06212e` | EX96_DEFAULT_CURRENCY, EX96_DEFAULT_MIN_BET, EX96_EXCHANGE_URL, EX96_HOME_URL, EX96_HOST, EX96_ORIGIN, buildEx96EventUrl |
| 72 | `src/ex96/ex96OrderConfirm.ts` | source | 99 | `24fde71a05e0` | EX96_BET_DELAY_LEAD_MS, EX96_CANCEL_MAX_ATTEMPTS, EX96_CANCEL_RETRY_MS, EX96_REST_REMAINDER_USD, EX96_UNMATCHED_POLL_MS, PlaceTimeoutLocal, ex96BetDelaySleepMs, ex96UnmatchedWaitMs, ex96WaitDeadlineMs, isPlaceEvaluateTimeout, matchPlaceTimeoutOffer, placeTimeoutLocalFromRequest … |
| 73 | `src/ex96/ex96Parser.ts` | source | 476 | `4ce4359bbef2` | Ex96CurrentBet, Ex96MarketCatalogue, Ex96MarketPrices, Ex96PlaceBetInput, Ex96PlaceBetResponse, Ex96RunnerPrice, Ex96SettledBet, buildCancelBetsBody, buildMarkets, buildPlaceBetsBody, decodeSockJsFrame, ex96RawLevels … |
| 74 | `src/ex96/ex96Stream.ts` | source | 229 | `ac19e4d50b35` | STREAM_CONNECT_GRACE_MS, STREAM_RECONNECT_MIN_MS, STREAM_SILENT_MS, marketIdFromPriceItem, needsStreamReconnect, shouldReconnectOpenStaleBooks, streamScript |
| 75 | `src/ex96/index.ts` | source | 27 | `a493a46d6bf0` |  |
| 76 | `src/execution/ExecutionEngine.ts` | source | 331 | `f1f340ce8b61` | ExecutionEngine, executionEngine |
| 77 | `src/execution/OrderReconciliationService.ts` | source | 189 | `bd37e24bd962` | OrderReconciliationService, OrderReferenceLookup, ProviderOrderMatch, ReconciliationOptions, ReconciliationReport, ReconciliationStorage, orderReconciliationService |
| 78 | `src/execution/RiskManager.ts` | source | 90 | `5902da315ad0` | RiskContext, RiskManager, betLiability, riskManager |
| 79 | `src/execution/SettlementService.ts` | source | 931 | `b42a0de595a5` | MAGIC_UNMATCHED_REFRESH_MS, SettlementService, UNMATCHED_REFRESH_MS, settlementService |
| 80 | `src/execution/SimulationMatchingEngine.ts` | source | 110 | `c971e2113855` | SimulationBookLevel, SimulationBookSnapshot, SimulationFill, SimulationLimitOrder, SimulationMatchResult, matchSimulationLimitOrder |
| 81 | `src/execution/SimulationOrderAdapter.ts` | source | 204 | `65fbb62c9cb4` | SimulationExecutionAdapter, StorageBackedSimulationProvider |
| 82 | `src/execution/SimulationReconciliationScheduler.ts` | source | 54 | `937d3f156ac9` | ReconciliationTimer, SimulationReconciliationScheduler |
| 83 | `src/execution/betScope.ts` | source | 11 | `05ec37bb9a02` | buildBetScopeKey, buildEventScopeKey |
| 84 | `src/execution/betSettlementMath.ts` | source | 155 | `e9b972a69a22` | SettlementOutcome, calculateNetProfitFromGross, calculateNetSettledProfit, calculateSettledProfit, isGameFinishedStatus, parseOverUnderLine, resolveMatchOddsOutcome, resolveOverUnderOutcome, resolveOverUnderOutcomeAtFullTime |
| 85 | `src/execution/index.ts` | source | 20 | `b806c959029e` |  |
| 86 | `src/execution/orderLifecycle.ts` | source | 21 | `952a6d5c08f4` | OrderIdentity, buildLegacyOrderIdempotencyKey, buildOrderIdempotencyKey, persistedOrderStatus |
| 87 | `src/execution/simulationReconciliation.ts` | source | 6 | `b64817cd4233` | shouldRunSimulationReconciliation |
| 88 | `src/fourcasters/FourcastersApi.ts` | source | 296 | `b74495e2d0c2` | FourcastersApi, FourcastersApiOptions, fourcastersApi, fourcastersApis |
| 89 | `src/fourcasters/FourcastersCredentialStore.ts` | source | 104 | `9b7c1d1fa5de` | FourcastersCredentialStore, extractFourcastersKeyId, fourcastersCredentialStore, fourcastersCredentialStores |
| 90 | `src/fourcasters/FourcastersProvider.ts` | source | 561 | `e98aa8be141c` | FourcastersProvider, buildFourcastersBetId, fourcastersProvider, fourcastersProviders, parseFourcastersBetId |
| 91 | `src/fourcasters/brands.ts` | source | 41 | `b89687c49b86` | FOURCASTERS_BRANDS, FOURCASTERS_BRAND_IDS, FourcastersBrand, FourcastersBrandId, fourcastersGameUrl, isFourcastersBrand |
| 92 | `src/fourcasters/fourcastersLimits.ts` | source | 23 | `789b13ca68ad` | FOURCASTERS_MIN_BOOK_COUNTERPART, FOURCASTERS_TAKER_COMMISSION, fourcastersBookCounterpart, fourcastersMinStakeForBook |
| 93 | `src/fourcasters/fourcastersMarketCatalog.ts` | source | 114 | `022614941726` | FOURCASTERS_MARKET_DEFINITIONS, describeFourcastersStrategyMarket, findFourcastersMarketDefinition, listFourcastersMarketOptionsForUi, listFourcastersSelectionOptionsForUi |
| 94 | `src/fourcasters/fourcastersMarkets.ts` | source | 338 | `410742d2db90` | FourcastersGameRole, FourcastersLeg, FourcastersLevel, FourcastersOrderFields, FourcastersTarget, bestLevelOdds, buildFourcastersLeg, buildFourcastersMarketId, buildFourcastersSelectionId, gameRoleFor, isFourcastersGameTradable, isHomeAwaySwapped … |
| 95 | `src/fourcasters/fourcastersOdds.ts` | source | 26 | `da166373e78b` | americanToDecimal, decimalToAmerican, oppositeDecimal, round2 |
| 96 | `src/fourcasters/fourcastersOrderStatus.ts` | source | 118 | `d43e494b3c4d` | FourcastersOrderSnapshot, availableBalance, classifyFourcastersBets, describeFourcastersPlaceError, openBotOdds, openBotStake, summarizePlaceFills |
| 97 | `src/fourcasters/index.ts` | source | 29 | `d6526daa675d` |  |
| 98 | `src/fourcasters/types.ts` | source | 145 | `bc54be3b1c6b` | FOURCASTERS_API_BASE, FOURCASTERS_CURRENCY, FcBetRow, FcBetsByReference, FcBookByLine, FcBookOrder, FcGame, FcMarketType, FcMatchedFill, FcOrderType, FcParticipant, FcPlaceOrder … |
| 99 | `src/futodds/FutoddsApi.ts` | source | 101 | `e8ea3535fec1` | FutoddsApi, FutoddsFetchResult, buildFutoddsUrl, futoddsApi |
| 100 | `src/futodds/FutoddsClient.ts` | source | 368 | `fbcdd897a56e` | FutoddsClient, FutoddsPollResult, futoddsClient |
| 101 | `src/futodds/FutoddsNormalizer.ts` | source | 223 | `89cbb7914623` | normalizeMatch, normalizeMatches, resolveMatchEventId |
| 102 | `src/futodds/index.ts` | source | 11 | `04f02cbfef4b` |  |
| 103 | `src/futodds/matchesLinks.ts` | source | 143 | `eaa3811f5159` | FixtureHouseLinks, HouseEventLink, MagicEventLink, extractHouseLinksByFixture, extractMagicLinksByFixture, parseBetdexLink, parseBetionalLink, parseFourcastersLink, parseMagicMarketsLink |
| 104 | `src/futodds/types.ts` | source | 134 | `0b129faa0f7b` | FutoddsApiResponse, FutoddsErrorResponse, FutoddsLastEvents, FutoddsMatch, FutoddsMeta, FutoddsPeriodStats, FutoddsPressureIndices, FutoddsSuccessResponse, FutoddsTeamStats |
| 105 | `src/logging/index.ts` | source | 125 | `a4068b148e9f` | LogOptions, Logger, formatEventLogPrefix, logger, maskSensitiveData |
| 106 | `src/magicmarkets/MagicApi.ts` | source | 317 | `648c100843a4` | MagicApi, bestOfferPrice, bestOfferPriceForStake, magicApi, parseUsdt |
| 107 | `src/magicmarkets/MagicApiKeyStore.ts` | source | 57 | `9e963583510f` | MagicApiKeyStore, magicApiKeyStore |
| 108 | `src/magicmarkets/MagicBetType.ts` | source | 283 | `544ba755b02e` | resolveMagicBetType |
| 109 | `src/magicmarkets/MagicMarketsProvider.ts` | source | 433 | `4fd7866399e7` | MagicMarketsProvider, magicMarketsProvider |
| 110 | `src/magicmarkets/index.ts` | source | 17 | `16435ba84ae8` |  |
| 111 | `src/magicmarkets/magicMarketCatalog.ts` | source | 185 | `41b520e5e824` | MAGIC_MARKET_DEFINITIONS, describeMagicStrategyMarket, findMagicMarketDefinition, listMagicMarketOptionsForUi, listMagicSelectionOptionsForUi |
| 112 | `src/magicmarkets/magicOrderStatus.ts` | source | 110 | `db4efbfef202` | classifyMagicOrder, describeMagicCloseReason, magicOrderHasFill, mapMagicOrderStatus, matchedPriceFromOrder |
| 113 | `src/magicmarkets/magicSettlement.ts` | source | 137 | `5d05203b5eb4` | MagicFinalScore, MagicWinLossCell, extractFinalScore, extractTrustedSettledProfit, isMagicEventFinished, magicEventIdFromMarketId, outcomeFromWinlossGrid, parseMagicMarketId, profitFromWinlossCell |
| 114 | `src/magicmarkets/types.ts` | source | 79 | `d53e25e00d90` | MAGIC_API_BASE, MagicBetslip, MagicEnvelope, MagicOffer, MagicOrder, MagicResolvedSelection, MagicStakeTuple |
| 115 | `src/main/index.ts` | source | 87 | `bd14bb5f5176` |  |
| 116 | `src/main/ipc.ts` | source | 199 | `79484b57f3aa` | registerIpcHandlers — IPC: 74 canali |
| 117 | `src/main/singleInstance.ts` | source | 30 | `863c69ba7f78` | acquireSingleInstanceGuard |
| 118 | `src/main/window.ts` | source | 49 | `07433b0bf644` | createMainWindow, getMainWindow |
| 119 | `src/preload/index.ts` | source | 146 | `d9f9d65e6203` |  |
| 120 | `src/storage/database.ts` | source | 433 | `956eaace934b` | backupBeforeMigration, closeDatabase, getDatabase, initDatabase, queryAll, queryGet, reloadDatabase, runSql, runTransaction |
| 121 | `src/storage/index.ts` | source | 1478 | `3c702e9a479c` | DatabaseStatus, StorageManager, storageManager |
| 122 | `src/storage/migrations.ts` | source | 486 | `0695b4c1fb96` | MIGRATION_001, MIGRATION_002, MIGRATION_003, MIGRATION_004, MIGRATION_005, MIGRATION_006, MIGRATION_007, MIGRATION_008, MIGRATION_009, MIGRATION_010, MIGRATION_011, MIGRATION_012 … |
| 123 | `src/storage/migrations/001_initial.sql` | schema | 96 | `6c8d6fb02c88` |  |
| 124 | `src/strategies/StrategyEngine.ts` | source | 419 | `ad1db922904d` | MarketResolver, StrategyEngine, strategyEngine |
| 125 | `src/strategies/conditionEvaluator.ts` | source | 316 | `54cebec3dc62` | ConditionCheckResult, describeConditionValue, describeOddRangeFailure, evaluateCondition, evaluateConditionResults, evaluateOddCondition, evaluateOddRangeCheck, findFailedCondition, formatConditionCheckLine, formatOddRangeExpected, getFieldValue, hasOddRange … |
| 126 | `src/strategies/index.ts` | source | 17 | `e4389bc23067` |  |
| 127 | `src/strategies/orderExecutionOptions.ts` | source | 36 | `5a6da7769699` | DEFAULT_ORDER_DURATION_SECONDS, MAX_ORDER_DURATION_SECONDS, MIN_ORDER_DURATION_SECONDS, clampOrderDurationSeconds, describeExchangeMode, normalizeExchangeMode, quotedMeetsLimit |
| 128 | `src/strategies/resolveEntryOdds.ts` | source | 17 | `52de1ff35464` | pickEntryOdds, shouldUseTipPrice |
| 129 | `src/strategies/stakeCalculator.ts` | source | 27 | `9b14f833b24e` | calculateStake, normalizeFixedStake |
| 130 | `src/strategies/strategyEvaluationReport.ts` | source | 207 | `e91d1403b141` | MarketResolver, StrategyEvaluationContext, buildStrategyEvaluationLines |
| 131 | `src/strategies/strategyFieldCatalog.ts` | source | 202 | `5b2ae8707418` | CONDITION_OPERATORS, STRATEGY_FIELD_DEFINITIONS, STRATEGY_FIELD_GROUPS, StrategyFieldDefinition, StrategyFieldGroup, findFieldDefinition, getFieldLabel, getFieldsForGroup |
| 132 | `src/telegram/TelegramApi.ts` | source | 55 | `e93d7c0aa4f9` | TelegramSendResult, sendTelegramMessage |
| 133 | `src/telegram/TelegramCredentialStore.ts` | source | 60 | `78664d33d7da` | TelegramCredentialStore, telegramCredentialStore |
| 134 | `src/telegram/TelegramNotifier.ts` | source | 84 | `c0b2f02ece18` | TelegramNotifier, telegramNotifier |
| 135 | `src/telegram/index.ts` | source | 9 | `5b701e8a06d4` |  |
| 136 | `src/telegram/telegramTemplate.ts` | source | 76 | `c3cbdfdf9c83` | DEFAULT_TELEGRAM_MESSAGE_TEMPLATE, TELEGRAM_TEMPLATE_PLACEHOLDERS, TelegramTemplateVars, buildTelegramTemplateVars, renderTelegramTemplate |
| 137 | `src/tips/TipsService.ts` | source | 293 | `d68843547085` | DEFAULT_TIP_POLL_SECONDS, MAX_TIP_POLL_SECONDS, MIN_TIP_POLL_SECONDS, TipSourceInput, TipsService, tipsService |
| 138 | `src/tips/betfairBetdexMarketMap.ts` | source | 37 | `8c715b22c4af` | BetfairToBetdexMarketMap, resolveBetdexMarketFromBetfair, sanitizeBetfairToBetdexMarketMap |
| 139 | `src/tips/betfairFourcastersMarketMap.ts` | source | 37 | `ccc0d054231d` | BetfairToFourcastersMarketMap, resolveFourcastersMarketFromBetfair, sanitizeBetfairToFourcastersMarketMap |
| 140 | `src/tips/betfairMagicMarketMap.ts` | source | 64 | `a73851237756` | BetfairToMagicMarketMap, defaultMagicMappingValue, listBetfairMarketsForMapping, listMagicMarketsForMapping, resolveMagicMarketFromBetfair, sanitizeBetfairToMagicMarketMap |
| 141 | `src/tips/findEnabledTip.ts` | source | 59 | `e79a43b3bfb9` | findEnabledTipForGame, findEnabledTipsForGame, listTipProviders, normalizeTipProvider, parseTipProviders, toggleTipProviderList |
| 142 | `src/tips/index.ts` | source | 29 | `f129ffd68917` |  |
| 143 | `src/tips/mapTipMarket.ts` | source | 106 | `54ec074d9e02` | TipOrderTarget, mapCsvMarketType, resolveTipOrder, resolveTipOrderForBookmaker, tipMarketMapFor |
| 144 | `src/tips/parseValuebetCsv.ts` | source | 147 | `05bd71d7ddec` | ParsedTipRow, parseCsv, parseValuebetCsv, redactTipUrl, tipIdentity |
| 145 | `src/tips/tipRetention.ts` | source | 18 | `8a4fc2ae9c4a` | TIP_RETENTION_AFTER_KICKOFF_MS, TipEventRetention, isTipPastRetention |
| 146 | `src/types/houses.ts` | source | 121 | `8dd0616bb4b2` | ApiExchange, BOOKMAKERS, BOOKMAKER_CURRENCY, BOOKMAKER_LABELS, HOUSE_SITE_HOST, bookmakerLabel, currencyLabel, formatHouseMoney, houseGameLink, isApiExchange, isBookmaker, isBrowserHouse … |
| 147 | `src/types/index.ts` | source | 490 | `2ccb8472c35a` | AppSettings, AuthValidationResult, BetRecord, BetSide, BetStatus, BetfairBrowserStatus, BetfairLoginResult, BetfairSite, BettingProvider, Bookmaker, BrowserBounds, ConditionOperator … |
| 148 | `src/ui/App.tsx` | source | 130 | `746872e17c35` | App |
| 149 | `src/ui/components/BetfairDiagnosticPanel.tsx` | source | 314 | `56d2958a9034` | BetfairDiagnosticPanel |
| 150 | `src/ui/components/BetfairSessionPanel.css` | style | 81 | `c18a3d6142b1` |  |
| 151 | `src/ui/components/BetfairSessionPanel.tsx` | source | 194 | `cfac94fce2d5` | BetfairSessionPanel |
| 152 | `src/ui/components/BetionalSessionPanel.tsx` | source | 149 | `addbbdb02392` | BetionalSessionPanel |
| 153 | `src/ui/components/Ex96SessionPanel.tsx` | source | 144 | `642013f209c4` | Ex96SessionPanel |
| 154 | `src/ui/components/Layout.css` | style | 187 | `6818327ae7ec` |  |
| 155 | `src/ui/components/Layout.tsx` | source | 97 | `0bd0bca43e7e` | Layout, NavPage |
| 156 | `src/ui/components/NumberField.tsx` | source | 121 | `5765a50a8093` | NumberField |
| 157 | `src/ui/global.d.ts` | source | 145 | `3f69b3325f02` | BoltAPI, NetworkLogEntry |
| 158 | `src/ui/index.html` | source | 16 | `81afb8d1bbed` |  |
| 159 | `src/ui/main.tsx` | source | 10 | `23610b403f2c` |  |
| 160 | `src/ui/pages/BetfairPage.css` | style | 567 | `7c66b33cf2f1` |  |
| 161 | `src/ui/pages/DashboardPage.css` | style | 348 | `cf2fad782be3` |  |
| 162 | `src/ui/pages/DashboardPage.tsx` | source | 460 | `a58ad2bc37d4` | DashboardPage |
| 163 | `src/ui/pages/HistoryPage.css` | style | 250 | `88a3a5b3855c` |  |
| 164 | `src/ui/pages/HistoryPage.tsx` | source | 441 | `e130b9013132` | HistoryPage |
| 165 | `src/ui/pages/HousePicker.css` | style | 80 | `57f66f9059fa` |  |
| 166 | `src/ui/pages/HousePicker.tsx` | source | 110 | `4b8e988716b2` | HousePicker |
| 167 | `src/ui/pages/LogsPage.css` | style | 94 | `3a88de42ecf6` |  |
| 168 | `src/ui/pages/LogsPage.tsx` | source | 84 | `82f9a0d6ceb1` | LogsPage |
| 169 | `src/ui/pages/PlaceholderPage.css` | style | 30 | `a3855dc15f62` |  |
| 170 | `src/ui/pages/PlaceholderPage.tsx` | source | 17 | `8ff24700b61e` | PlaceholderPage |
| 171 | `src/ui/pages/SettingsPage.css` | style | 314 | `dd3313d6e6f3` |  |
| 172 | `src/ui/pages/SettingsPage.tsx` | source | 1308 | `1b067e377f68` | SettingsPage |
| 173 | `src/ui/pages/StrategiesPage.css` | style | 638 | `9171aa8193f8` |  |
| 174 | `src/ui/pages/StrategiesPage.tsx` | source | 1035 | `25ab623874f5` | StrategiesPage |
| 175 | `src/ui/pages/TipsPage.css` | style | 428 | `3402338ddfed` |  |
| 176 | `src/ui/pages/TipsPage.tsx` | source | 491 | `58c3673bd1ca` | TipsPage |
| 177 | `src/ui/styles/global.css` | style | 79 | `4407245533e0` |  |
| 178 | `src/ui/utils/countryName.ts` | source | 36 | `d8442ded19ef` | countryNameFromCode |
| 179 | `src/utils/betDateFilter.ts` | source | 78 | `a73e1f6e3ed1` | BetDateFilter, DATE_RANGE_PRESET_LABELS, DateRangePreset, resolveBetDateFilter |
| 180 | `src/utils/logStrategyFilter.ts` | source | 14 | `ef573a9ce462` | matchesStrategyLogFilter |
| 181 | `tests/api/AppOrchestratorRecoveredOrderReadOnly.test.ts` | test | 470 | `8a57377f5086` |  — 2 test |
| 182 | `tests/api/AppOrchestratorSimulationReconciliation.test.ts` | test | 71 | `c4e873a7561d` |  — 2 test |
| 183 | `tests/betdex/BetdexApiReference.test.ts` | test | 23 | `04eea71d3b18` |  — 1 test |
| 184 | `tests/betdex/betdexMarkets.test.ts` | test | 139 | `2549f8ab09f2` |  — 9 test |
| 185 | `tests/betdex/betdexOrderStatus.test.ts` | test | 74 | `50267f971619` |  — 8 test |
| 186 | `tests/betdex/betdexRecoveryRegression.test.ts` | test | 138 | `675f9dc3db5d` |  — 5 test |
| 187 | `tests/betdex/orderReference.test.ts` | test | 71 | `604eedcd255b` |  — 5 test |
| 188 | `tests/betfair/betfairApiEndpoints.test.ts` | test | 45 | `4ddf5bffb141` |  — 5 test |
| 189 | `tests/betfair/betfairMarketCatalog.test.ts` | test | 98 | `cc0afb02a264` |  — 8 test |
| 190 | `tests/betfair/betfairOddsLadder.test.ts` | test | 45 | `52cb406f9b02` |  — 8 test |
| 191 | `tests/betfair/betfairSite.test.ts` | test | 51 | `8d4ee4385b6b` |  — 6 test |
| 192 | `tests/betfair/dynamicScoreMarket.test.ts` | test | 62 | `cc1105e8278d` |  — 6 test |
| 193 | `tests/betfair/marketMapper.test.ts` | test | 239 | `41038d46e9d0` |  — 14 test |
| 194 | `tests/betfair/resolveMarketDisplayName.test.ts` | test | 18 | `6e4a50369ec3` |  — 2 test |
| 195 | `tests/betfair/responseParser.test.ts` | test | 396 | `1b779f286778` |  — 22 test |
| 196 | `tests/betional/betional.test.ts` | test | 250 | `9e3f0c5ea0f6` |  — 11 test |
| 197 | `tests/browser/chromeExecutable.test.ts` | test | 31 | `29715387df53` |  — 2 test |
| 198 | `tests/browser/networkPayloadMask.test.ts` | test | 61 | `4d2729f847b9` |  — 6 test |
| 199 | `tests/browser/sessionDetection.test.ts` | test | 58 | `8d94c8a93ffd` |  — 7 test |
| 200 | `tests/config/commissionSettings.test.ts` | test | 19 | `dd825c4e8e7e` |  — 2 test |
| 201 | `tests/ex96/ex96.test.ts` | test | 190 | `8087347501a8` |  — 10 test |
| 202 | `tests/execution/OrderExecutionReconciliation.e2e.test.ts` | test | 363 | `9202c1e1672b` |  — 7 test |
| 203 | `tests/execution/OrderReconciliationLegacyDatabase.test.ts` | test | 122 | `96841964c54b` |  — 2 test |
| 204 | `tests/execution/OrderReconciliationService.test.ts` | test | 166 | `f7b525de0ecf` |  — 8 test |
| 205 | `tests/execution/OrderReconciliationStorage.test.ts` | test | 305 | `bd84e275a19a` |  — 11 test |
| 206 | `tests/execution/RealBetdexRecoveryPersistence.test.ts` | test | 168 | `d4f39ebaa8a7` |  — 3 test |
| 207 | `tests/execution/RealBetdexRecoveryReadOnly.test.ts` | test | 358 | `bc51c187c061` |  — 7 test |
| 208 | `tests/execution/RealOrderReconciliation.test.ts` | test | 73 | `cfad2f223451` |  — 2 test |
| 209 | `tests/execution/RecoveryMarkerMigration.test.ts` | test | 173 | `6af6423a145f` |  — 5 test |
| 210 | `tests/execution/RiskManager.test.ts` | test | 150 | `f42a71c4b548` |  — 10 test |
| 211 | `tests/execution/SettlementRecoveredOrderGuard.test.ts` | test | 53 | `35a8aacabcc9` |  — 1 test |
| 212 | `tests/execution/SettlementService.test.ts` | test | 70 | `f7ef87331370` |  — 4 test |
| 213 | `tests/execution/SimulationMatchingEngine.test.ts` | test | 93 | `43938837f53c` |  — 12 test |
| 214 | `tests/execution/SimulationOrderAdapter.test.ts` | test | 346 | `98cba2eb34c2` |  — 17 test |
| 215 | `tests/execution/SimulationReconciliationScheduler.integration.test.ts` | test | 103 | `f179c748fd11` |  — 5 test |
| 216 | `tests/execution/betSettlement.test.ts` | test | 183 | `faf9eac659af` |  — 16 test |
| 217 | `tests/execution/orderLifecycle.test.ts` | test | 30 | `890f29ca10a7` |  — 7 test |
| 218 | `tests/execution/simulationReconciliationMode.test.ts` | test | 13 | `00c77fb3d204` |  — 2 test |
| 219 | `tests/fourcasters/fourcastersApiKey.test.ts` | test | 204 | `b66b774a17a6` |  — 12 test |
| 220 | `tests/fourcasters/fourcastersBrands.test.ts` | test | 37 | `4e25e88b4b6d` |  — 3 test |
| 221 | `tests/fourcasters/fourcastersLimits.test.ts` | test | 26 | `2b1e1112fd3e` |  — 3 test |
| 222 | `tests/fourcasters/fourcastersMarkets.test.ts` | test | 170 | `0c16f5d8e7bf` |  — 14 test |
| 223 | `tests/fourcasters/fourcastersOrderStatus.test.ts` | test | 115 | `789e5adcd58a` |  — 14 test |
| 224 | `tests/fourcasters/orderReference.test.ts` | test | 45 | `4f0a3c732a0c` |  — 2 test |
| 225 | `tests/futodds/FutoddsNormalizer.test.ts` | test | 243 | `2a5b71f7a3bd` |  — 16 test |
| 226 | `tests/helpers/crash-during-simulated-order-child.ts` | test | 45 | `d930a5837907` |  |
| 227 | `tests/helpers/execute-simulated-order-child.test.ts` | test | 62 | `ed5e8ab66c99` |  |
| 228 | `tests/helpers/reconcile-simulation-child.ts` | test | 18 | `95498328a013` |  |
| 229 | `tests/helpers/run-typescript-child.mjs` | test | 25 | `a0cbd7f72c7d` |  |
| 230 | `tests/helpers/single-instance-smoke.mjs` | test | 88 | `9851604613df` |  |
| 231 | `tests/magicmarkets/MagicBetType.test.ts` | test | 74 | `eb735a124b86` |  — 11 test |
| 232 | `tests/magicmarkets/bestOfferPrice.test.ts` | test | 26 | `00424f91f97b` |  — 2 test |
| 233 | `tests/magicmarkets/magicOrderStatus.test.ts` | test | 59 | `28eaa2492f78` |  — 5 test |
| 234 | `tests/magicmarkets/magicSettlement.test.ts` | test | 122 | `390d17ec0cd4` |  — 10 test |
| 235 | `tests/main/singleInstance.test.ts` | test | 53 | `18ce21ffb9c5` |  — 3 test |
| 236 | `tests/strategies/conditionEvaluationReport.test.ts` | test | 48 | `24dda9d9c6f7` |  — 3 test |
| 237 | `tests/strategies/conditionEvaluator.test.ts` | test | 54 | `e73b2c19b0bb` |  — 5 test |
| 238 | `tests/strategies/orderExecutionOptions.test.ts` | test | 31 | `7582ed11e701` |  — 3 test |
| 239 | `tests/strategies/stakeCalculator.test.ts` | test | 24 | `c891b7e8ebf0` |  — 3 test |
| 240 | `tests/telegram/telegramTemplate.test.ts` | test | 66 | `2b8379738f2a` |  — 4 test |
| 241 | `tests/tips/betfairMagicMarketMap.test.ts` | test | 87 | `88c5ac512c5f` |  — 7 test |
| 242 | `tests/tips/findEnabledTip.test.ts` | test | 76 | `41b6659b45f6` |  — 7 test |
| 243 | `tests/tips/mapTipMarket.test.ts` | test | 33 | `7a56c675c6c2` |  — 4 test |
| 244 | `tests/tips/parseValuebetCsv.test.ts` | test | 61 | `681a32581e48` |  — 6 test |
| 245 | `tests/tips/tipRetention.test.ts` | test | 16 | `b5f99722eff0` |  — 2 test |
| 246 | `tests/utils/betDateFilter.test.ts` | test | 41 | `e09d7f80bbd2` |  — 3 test |
| 247 | `tests/utils/logStrategyFilter.test.ts` | test | 44 | `bcae02bb249f` |  — 2 test |
| 248 | `tsconfig.json` | config | 7 | `7d31dbb684d8` |  |
| 249 | `tsconfig.node.json` | config | 57 | `0a98aadfd01e` |  |
| 250 | `tsconfig.web.json` | config | 48 | `f7b9b5c4ac72` |  |
| 251 | `vitest.config.ts` | config | 29 | `750b993a8b8c` |  |
