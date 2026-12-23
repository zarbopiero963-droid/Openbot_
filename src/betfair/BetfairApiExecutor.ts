import { session as electronSession, type WebContents } from 'electron'
import { browserManager, BETFAIR_PARTITION } from '@browser/BrowserManager'
import { isBetfairExchangeUrl } from '@browser/sessionDetection'
import { isBetfairSiteUrl, buildBetfairRequestHeaders, DEFAULT_BETFAIR_EXCHANGE_URL } from './betfairSite'
import {
  BETFAIR_BR_ETX_JSON_RPC_URL,
  BETFAIR_BR_MARKET_POSITION_URL,
  BETFAIR_BR_PLACE_ORDERS_URL,
  BETFAIR_BR_SEARCH_ORDERS_URL,
  BETFAIR_GLOBAL_PLACE_ORDERS_URL,
  alignBetfairApiUrl,
  buildBetfairApiUrl,
  buildWalletServiceUrl,
  isBetfairBrSite
} from './betfairApiEndpoints'
import { schemaGuard } from '../schema/SchemaGuard'
import { formatEventLogPrefix, logger } from '@logging/index'
import type { PlaceBetRequest, PlaceBetResult } from '@bolt-types/index'
import { snapToOddsLadder } from './betfairOddsLadder'
import { notSentRejection } from '@execution/notSent'
import { killSwitch } from '@execution/killSwitch'
import { realGate } from '@execution/realGate'
import { externalChromeSession } from '@browser/externalChrome'
import {
  parseBalanceFromResponse,
  parseLatestOrderFromMarketPosition,
  parseLocaleMoney,
  parsePlaceBetResponse,
  parseOrderSnapshotFromMarketPosition,
  parseOrderSnapshotFromSearchOrders,
  parseSettlementFromSearchOrders,
  parseSettledProfitFromMarketPosition,
  type ParsedBetOrderSnapshot,
  type ParsedBetSettlement
} from './responseParser'

const PARTITION_FETCH_HEADERS: Record<string, string> = {
  Accept: 'application/json, text/plain, */*',
  'Content-Type': 'application/json'
}

interface BetfairFetchResult {
  ok: boolean
  status?: number
  data?: unknown
  error?: string
  /** RC-G04: the house answered, in a format that the code does not know. */
  formatChanged?: boolean
}

export type { BetfairFetchResult }

export type BetfairMutationTransport = 'chrome' | 'page' | 'partition'
interface BetfairPlacementAttempt {
  url: string
  body: unknown
  label: string
  /** Only 'json-rpc' attempts may be proven not executed by a JSON-RPC protocol error. */
  protocol: 'json-rpc' | 'rest'
}

export interface BetfairMutationResult extends BetfairFetchResult {
  transport: BetfairMutationTransport
}

/** Betfair customerRef: up to 32 characters. Derived from the stable client reference (I-05). */
export function betfairCustomerRef(clientReference: string | undefined): string | undefined {
  const value = (clientReference ?? '').trim()
  return /^[A-Za-z0-9_-]{1,32}$/.test(value) ? value : undefined
}

/** JSON-RPC 2.0 error codes that by specification mean the call was not executed. */
const JSON_RPC_NOT_EXECUTED = new Set([-32700, -32600, -32601])

function jsonRpcErrorCodes(data: unknown): number[] {
  const items = Array.isArray(data) ? data : [data]
  const codes: number[] = []
  for (const item of items) {
    if (!item || typeof item !== 'object') return []
    const error = (item as Record<string, unknown>).error
    if (!error || typeof error !== 'object') return []
    const code = (error as Record<string, unknown>).code
    if (typeof code !== 'number') return []
    codes.push(code)
  }
  return codes
}

/**
 * True only when Betfair answered (HTTP status received) with a JSON-RPC 2.0 protocol error for
 * every call in the response: parse error, invalid request or method not found. Never derived
 * from message text, HTTP status alone, or a transport error.
 */
export function provesBetfairRequestNotExecuted(result: BetfairFetchResult): boolean {
  if (typeof result.status !== 'number' || result.status <= 0) return false
  const codes = jsonRpcErrorCodes(result.data)
  return codes.length > 0 && codes.every((code) => JSON_RPC_NOT_EXECUTED.has(code))
}

export class BetfairApiExecutor {
  private configuredSiteUrl?: string

  setSiteUrl(url: string): void {
    this.configuredSiteUrl = url
  }

  private getBetfairSession() {
    return electronSession.fromPartition(BETFAIR_PARTITION)
  }

  private resolveWebContents(webContents?: WebContents | null): WebContents | null {
    return webContents ?? browserManager.getWebContents() ?? null
  }

  private async fetchWithPartition(
    url: string,
    options?: { method?: string; body?: unknown }
  ): Promise<BetfairFetchResult> {
    const method = options?.method ?? (options?.body !== undefined ? 'POST' : 'GET')
    const siteHeaders = buildBetfairRequestHeaders(
      this.configuredSiteUrl ?? DEFAULT_BETFAIR_EXCHANGE_URL
    )
    // session.fetch do Electron cancela com "invalid referrer" se mandar Referer de outro host
    const { Referer: _referer, ...partitionHeaders } = siteHeaders
    const init: RequestInit = {
      method,
      headers: { ...PARTITION_FETCH_HEADERS, ...partitionHeaders },
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined
    }

    try {
      const response = await this.getBetfairSession().fetch(url, init)
      const text = await response.text()
      let data: unknown = text

      try {
        data = JSON.parse(text)
      } catch {
        // resposta não-JSON
      }

      return { ok: response.ok, status: response.status, data }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err)
      }
    }
  }

  private async fetchFromPage(
    webContents: WebContents | null,
    url: string,
    options?: { method?: string; body?: unknown }
  ): Promise<BetfairFetchResult> {
    if (!webContents) {
      return { ok: false, error: 'NO_WEBCONTENTS' }
    }
    const method = options?.method ?? (options?.body !== undefined ? 'POST' : 'GET')
    const serializedBody =
      options?.body !== undefined ? JSON.stringify(options.body) : undefined
    const pageUrl = webContents.getURL()
    const siteUrl = isBetfairSiteUrl(pageUrl)
      ? pageUrl
      : this.configuredSiteUrl ?? DEFAULT_BETFAIR_EXCHANGE_URL
    const siteHeaders = buildBetfairRequestHeaders(siteUrl)
    const referer = isBetfairSiteUrl(pageUrl) ? pageUrl : siteHeaders.Referer

    const script = `
      (async () => {
        try {
          const response = await fetch(${JSON.stringify(url)}, {
            method: ${JSON.stringify(method)},
            credentials: 'include',
            headers: {
              'Accept': 'application/json',
              'Content-Type': 'application/json',
              'Origin': ${JSON.stringify(siteHeaders.Origin)},
              'Referer': ${JSON.stringify(referer)}
            },
            body: ${serializedBody !== undefined ? JSON.stringify(serializedBody) : 'undefined'}
          });
          const text = await response.text();
          try {
            return { ok: response.ok, status: response.status, data: JSON.parse(text) };
          } catch {
            return { ok: response.ok, status: response.status, data: text };
          }
        } catch (err) {
          return { ok: false, error: String(err) };
        }
      })()
    `

    try {
      return (await webContents.executeJavaScript(script, true)) as BetfairFetchResult
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err)
      }
    }
  }

  async fetchWithSession(
    url: string,
    options?: { method?: string; body?: unknown; webContents?: WebContents | null }
  ): Promise<BetfairFetchResult> {
    const targetUrl = alignBetfairApiUrl(url, this.configuredSiteUrl)
    if (externalChromeSession.hasOpenPage()) {
      const fromChrome = await externalChromeSession.fetchJson(targetUrl, options)
      if (fromChrome.ok) return fromChrome
    }

    const wc = this.resolveWebContents(options?.webContents)
    const pageUrl = wc?.getURL() ?? ''
    const canUsePage =
      Boolean(wc) &&
      isBetfairExchangeUrl(pageUrl) &&
      !pageUrl.toLowerCase().includes('geolocation-required')

    if (canUsePage && wc) {
      const fromPage = await this.fetchFromPage(wc, targetUrl, options)
      if (fromPage.ok) return fromPage
    }

    return this.fetchWithPartition(targetUrl, options)
  }

  /** Reads whose answer the code interprets: a change of format is noticed here. */
  private async checked(endpoint: string, reading: Promise<BetfairFetchResult>): Promise<BetfairFetchResult> {
    const result = await reading
    return result.ok && !schemaGuard.observe('betfair', endpoint, result.data) ? { ...result, formatChanged: true } : result
  }

  private marketLocale(): { currencyCode: string; locale: string; language: string } {
    if (isBetfairBrSite(this.configuredSiteUrl)) {
      return { currencyCode: 'BRL', locale: 'pt_BR', language: 'pt' }
    }
    return { currencyCode: 'GBP', locale: 'en_GB', language: 'en' }
  }

  async getBalance(webContents?: WebContents | null): Promise<number> {
    const wc = this.resolveWebContents(webContents)

    if (wc && isBetfairExchangeUrl(wc.getURL())) {
      const pageBalance = await this.getBalanceFromPage(wc)
      if (pageBalance !== null) {
        // The addresses below are not asked again while the page shows it.
        schemaGuard.obtained('betfair', 'wallets')
        return pageBalance
      }
    }

    const attempts: Array<{ url: string; method: string; body?: unknown }> = [
      { url: buildWalletServiceUrl(), method: 'GET' }
    ]

    attempts.push(
      {
        url: 'https://ero.betfair.com/www/ExchangeAccountBFF/accounts/v1?alt=json',
        method: 'POST',
        body: {}
      },
      {
        url: 'https://ero.betfair.com/www/ExchangeAccountBFF/wallets/v2?alt=json',
        method: 'GET'
      }
    )

    const unread: unknown[] = []
    for (const attempt of attempts) {
      const result = await this.fetchWithSession(attempt.url, {
        method: attempt.method,
        body: attempt.body,
        webContents: wc
      })

      if (result.ok) {
        const balance = parseBalanceFromResponse(result.data)
        if (balance !== null) {
          logger.debug(
            `Saldo Betfair via API ${attempt.method} ${attempt.url}`,
            'BetfairApiExecutor'
          )
          // Any of the addresses that gives the balance is enough.
          schemaGuard.observe('betfair', 'wallets', result.data)
          return balance
        }
        unread.push(result.data)
      }
    }

    if (wc) {
      const pageBalance = await this.getBalanceFromPage(wc)
      if (pageBalance !== null) {
        schemaGuard.obtained('betfair', 'wallets')
        return pageBalance
      }
    }

    for (const data of unread) schemaGuard.observe('betfair', 'wallets', data)
    logger.warning('Falha ao obter saldo Betfair', 'BetfairApiExecutor')
    return 0
  }

  async canAccessWallet(webContents?: WebContents | null): Promise<boolean> {
    const wc = this.resolveWebContents(webContents)

    const result = await this.fetchWithSession(buildWalletServiceUrl(), {
      method: 'GET',
      webContents: wc
    })
    if (result.ok && parseBalanceFromResponse(result.data) !== null) {
      return true
    }

    const fallback = await this.fetchWithSession(
      'https://ero.betfair.com/www/ExchangeAccountBFF/wallets/v2?alt=json',
      { method: 'GET', webContents: wc }
    )
    return fallback.ok && parseBalanceFromResponse(fallback.data) !== null
  }

  private async getBalanceFromPage(webContents: WebContents | null): Promise<number | null> {
    if (!webContents) return null
    try {
      const value = await webContents.executeJavaScript(
        `(function() {
          const text = document.body?.innerText || '';
          const principal = text.match(/principal\\s*r\\$\\s*([\\d.,]+)/i);
          if (principal) return principal[1];

          const nodes = document.querySelectorAll(
            '[class*="wallet"], [class*="balance"], [data-testid*="wallet"], [data-testid*="balance"]'
          );
          for (const node of nodes) {
            const match = (node.textContent || '').match(/r\\$\\s*([\\d.,]+)/i);
            if (match) return match[1];
          }
          return null;
        })()`,
        true
      )

      if (typeof value !== 'string' || !value) return null
      return parseLocaleMoney(value)
    } catch {
      return null
    }
  }

  async getMarketsForEvent(webContents: WebContents | null, eventId: string): Promise<BetfairFetchResult> {
    const numericEventId = Number.parseInt(eventId, 10)

    const locale = this.marketLocale()
    const filter = {
      marketBettingTypes: [
        'ASIAN_HANDICAP_SINGLE_LINE',
        'ASIAN_HANDICAP_DOUBLE_LINE',
        'ODDS',
        'LINE'
      ],
      maxResults: 50,
      productTypes: ['EXCHANGE'],
      contentGroup: { language: locale.language },
      eventIds: [numericEventId],
      attachments: ['MARKET'],
      selectBy: 'RANK'
    }

    const body = {
      filter,
      currencyCode: locale.currencyCode,
      locale: locale.locale
    }

    const url = buildBetfairApiUrl(
      'https://scan-inbf.betfair.bet.br/www/sports/navigation/facet/v1/search'
    )

    return this.checked('catalogue', this.fetchWithSession(url, {
      method: 'POST',
      body,
      webContents
    }))
  }

  async getInplayEventDetails(webContents: WebContents | null, eventId: string): Promise<BetfairFetchResult> {
    const locale = this.marketLocale()
    const url = buildBetfairApiUrl('https://ips.betfair.bet.br/inplayservice/v1/eventDetails', {
      eventIds: eventId,
      locale: locale.locale,
      productType: 'EXCHANGE',
      regionCode: 'UK'
    })

    return this.fetchWithSession(url, { webContents })
  }

  async getMarketBook(webContents: WebContents | null, marketIds: string[]): Promise<BetfairFetchResult> {
    const locale = this.marketLocale()
    const params = {
      currencyCode: locale.currencyCode,
      locale: locale.locale,
      marketIds: marketIds.join(','),
      rollupLimit: '5',
      rollupModel: 'STAKE',
      types: 'MARKET_STATE,RUNNER_STATE,RUNNER_EXCHANGE_PRICES_BEST'
    }

    const url = buildBetfairApiUrl(
      'https://ero.betfair.bet.br/www/sports/exchange/readonly/v1/bymarket',
      params
    )

    return this.checked('marketBook', this.fetchWithSession(url, { webContents }))
  }

  private buildPlaceOrdersPayload(request: PlaceBetRequest): Record<string, unknown> {
    return {
      marketId: request.marketId,
      ...(request.clientReference ? { customerRef: request.clientReference } : {}),
      instructions: [
        {
          selectionId: Number.parseInt(request.selectionId, 10),
          handicap: 0,
          side: request.side,
          orderType: request.orderType,
          limitOrder: {
            size: request.stake,
            price: snapToOddsLadder(request.odds),
            persistenceType: request.persistenceType === 'PERSIST' ? 'PERSIST' : 'LAPSE'
          }
        }
      ]
    }
  }

  private buildPlaceRpcParams(request: PlaceBetRequest): Record<string, unknown> {
    const { marketId, instructions } = this.buildPlaceOrdersPayload(request)
    return {
      marketId,
      instructions,
      ...(request.clientReference ? { customerRef: request.clientReference } : {})
    }
  }

  private buildEtxJsonRpcBatch(
    method: string,
    params: Record<string, unknown>,
    id: string
  ): unknown[] {
    return [{ jsonrpc: '2.0', method, params, id }]
  }

  private async implyMarket(
    webContents: WebContents | null,
    marketId: string
  ): Promise<BetfairFetchResult> {
    const url = buildBetfairApiUrl(
      'https://etx.betfair.bet.br/www/sports/exchange/transactional/v1.0/imply'
    )
    return this.fetchWithSession(url, {
      method: 'POST',
      body: { marketId },
      webContents
    })
  }

  private async resolvePlacedOrderFromMarket(
    webContents: WebContents | null,
    marketId: string,
    selectionId?: string
  ): Promise<{
    betId?: string
    matchedOdds?: number
    matchedStake?: number
    remainingStake?: number
    matched?: boolean
    snapshot?: ParsedBetOrderSnapshot
  }> {
    const url = buildBetfairApiUrl(BETFAIR_BR_MARKET_POSITION_URL, {
      marketIds: marketId,
      matchProjection: 'AVG_PRICE',
      includeSettledProfit: 'false',
      includeSourceId: 'true'
    })

    const result = await this.checked('positions', this.fetchWithSession(url, { webContents }))
    if (!result.ok) return {}

    const placed = parseLatestOrderFromMarketPosition(result.data, marketId, selectionId)
    if (placed.betId) {
      logger.info(`BetId resolvido via getMarketPositionViews: ${placed.betId}`, 'BetfairApiExecutor')
    }
    return {
      ...placed,
      matched:
        placed.snapshot?.lifecycle === 'MATCHED' || placed.snapshot?.lifecycle === 'SETTLED'
    }
  }

  /**
   * RC-H01: transport for a MUTATIVE request. Exactly one transport is chosen before sending and
   * the request is sent once: there is no fallback to another transport after the request may
   * have reached Betfair (reads keep the fetchWithSession fallback).
   */
  private selectMutationTransport(
    webContents: WebContents | null
  ): { transport: BetfairMutationTransport; wc: WebContents | null } {
    if (externalChromeSession.hasOpenPage()) return { transport: 'chrome', wc: null }
    const wc = this.resolveWebContents(webContents)
    const pageUrl = wc?.getURL() ?? ''
    if (wc && isBetfairExchangeUrl(pageUrl) && !pageUrl.toLowerCase().includes('geolocation-required')) {
      return { transport: 'page', wc }
    }
    return { transport: 'partition', wc: null }
  }

  async sendMutationOnce(
    url: string,
    body: unknown,
    webContents: WebContents | null
  ): Promise<BetfairMutationResult> {
    const targetUrl = alignBetfairApiUrl(url, this.configuredSiteUrl)
    const { transport, wc } = this.selectMutationTransport(webContents)
    const options = { method: 'POST', body }
    let result: BetfairFetchResult
    try {
      if (transport === 'chrome') result = await externalChromeSession.fetchJson(targetUrl, options)
      else if (transport === 'page') result = await this.fetchFromPage(wc, targetUrl, options)
      else result = await this.fetchWithPartition(targetUrl, options)
    } catch (err) {
      result = { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
    return { ...result, transport }
  }

  async placeBet(webContents: WebContents | null, request: PlaceBetRequest): Promise<PlaceBetResult> {
    const eventPrefix = formatEventLogPrefix(request.eventName, request.eventId)
    // I-05: one stable customerRef, derived from the client reference, for every attempt.
    const customerRef = betfairCustomerRef(request.clientReference)
    if (!customerRef) {
      return notSentRejection('CLIENT_REFERENCE_INVALID', 'Referência do cliente Betfair ausente ou inválida')
    }
    const payload = this.buildPlaceOrdersPayload({ ...request, clientReference: customerRef })
    const rpcParams = this.buildPlaceRpcParams({ ...request, clientReference: customerRef })
    const rpcId = request.marketId

    await this.implyMarket(webContents, request.marketId)

    const attempts = this.placementAttempts(payload, rpcParams, rpcId)
    let lastError = 'Falha ao enviar ordem — endpoints BR/internacional rejeitados'

    for (const attempt of attempts) {
      // Nothing was executed so far (see below), so stopping here is a certain "not sent".
      const changed = schemaGuard.refuseOrder('betfair')
      if (changed) return changed
      const blocked = realGate.blockMutation(`Betfair ${attempt.label}`)
      if (blocked) return notSentRejection(blocked.reason, blocked.message)
      const result = await this.sendMutationOnce(attempt.url, attempt.body, webContents)
      killSwitch.tripOnAuthFailure('Betfair', result.status)
      if (result.ok) schemaGuard.observe('betfair', 'place', result.data)
      const parsed = parsePlaceBetResponse(result.data)

      if (parsed.success) {
        return this.acceptedPlacement(webContents, request, parsed, attempt.label, eventPrefix)
      }

      // Without a response body the transport error is the meaningful diagnostic.
      lastError = (result.data === undefined ? result.error : undefined) ?? parsed.error ?? result.error ?? lastError
      if (attempt.protocol === 'json-rpc' && provesBetfairRequestNotExecuted(result)) {
        // JSON-RPC 2.0 protocol error (parse error / invalid request / method not found) on a
        // JSON-RPC request: the call was not executed, so the next endpoint may be tried with the
        // same customerRef. Never applied to REST endpoints, where JSON-RPC semantics do not hold.
        logger.warning(
          `${eventPrefix}PlaceBet ${attempt.label} (${result.transport}): não executado (${lastError}); tentando o próximo endpoint`,
          'BetfairApiExecutor'
        )
        continue
      }

      // Any other outcome may follow a server-side acceptance: stop, never send again.
      logger.warning(
        `${eventPrefix}PlaceBet ${attempt.label} (${result.transport}): resultado incerto (${lastError}); sem novo envio, customerRef ${customerRef} para reconciliação`,
        'BetfairApiExecutor'
      )
      return {
        success: false,
        status: 'UNKNOWN',
        error: `Resultado incerto da Betfair (${lastError}). Confira em Minhas apostas; o bot não repete esta entrada.`
      }
    }

    // Reached only if every attempt was a JSON-RPC call proven not executed (today the REST
    // global endpoint is always last, so a REST answer always ends the loop above).
    return notSentRejection('ENDPOINT_NOT_EXECUTED', lastError)
  }

  private placementAttempts(
    payload: Record<string, unknown>,
    rpcParams: Record<string, unknown>,
    rpcId: string
  ): BetfairPlacementAttempt[] {
    const attempts: BetfairPlacementAttempt[] = []
    if (isBetfairBrSite(this.configuredSiteUrl)) {
      const rpcUrl = buildBetfairApiUrl(BETFAIR_BR_ETX_JSON_RPC_URL)
      attempts.push(
        {
          url: rpcUrl,
          body: this.buildEtxJsonRpcBatch('ExchangeTransactional/v1.0/place', rpcParams, rpcId),
          label: 'etx-json-rpc-place',
          protocol: 'json-rpc'
        },
        {
          url: rpcUrl,
          body: this.buildEtxJsonRpcBatch('ExchangeTransactional/v1.0/placeOrders', rpcParams, rpcId),
          label: 'etx-json-rpc-placeOrders',
          protocol: 'json-rpc'
        },
        {
          url: buildBetfairApiUrl(BETFAIR_BR_PLACE_ORDERS_URL),
          body: payload,
          label: 'etx-placeOrders-rest',
          protocol: 'rest'
        },
        {
          url: rpcUrl,
          body: { jsonrpc: '2.0', method: 'SportsAPING/v1.0/placeOrders', params: payload, id: 1 },
          label: 'etx-json-rpc-aping',
          protocol: 'json-rpc'
        }
      )
    }
    attempts.push({ url: BETFAIR_GLOBAL_PLACE_ORDERS_URL, body: payload, label: 'ero-global-placeOrders', protocol: 'rest' })
    return attempts
  }

  /** D-AMB-6: an acceptance without betId is never ACCEPTED/UNMATCHED. */
  private async acceptedPlacement(
    webContents: WebContents | null,
    request: PlaceBetRequest,
    parsed: ReturnType<typeof parsePlaceBetResponse>,
    label: string,
    eventPrefix: string
  ): Promise<PlaceBetResult> {
    const betId = parsed.betId
    if (!betId) {
      logger.warning(
        `${eventPrefix}Aposta enviada via ${label} sem betId — PENDING até a reconciliação`,
        'BetfairApiExecutor'
      )
      return {
        success: false,
        status: 'PENDING',
        error: 'Betfair confirmou o envio sem betId; ordem pendente de reconciliação (sem novo envio)'
      }
    }

    let matchedOdds = parsed.matchedOdds
    let { matchedStake, remainingStake } = parsed
    let matched = parsed.matched
    if (matchedOdds === undefined || matched === undefined) {
      const placed = await this.resolvePlacedOrderFromMarket(webContents, request.marketId, request.selectionId)
      // Only data of this very bet is used: never another order of the same market/selection.
      if (placed.betId === betId) {
        matchedOdds = matchedOdds ?? placed.matchedOdds
        // Both quantities of the same answer: they are never mixed.
        if (matchedStake === undefined) ({ matchedStake, remainingStake } = placed)
        matched = matched ?? placed.matched
      }
    }

    const unmatched = matched !== true
    logger.info(
      unmatched
        ? `${eventPrefix}Aposta enviada via ${label} — unmatched, aguardando corresponder`
        : `${eventPrefix}Aposta enviada via ${label}`,
      'BetfairApiExecutor'
    )
    return {
      success: true,
      status: unmatched ? 'UNMATCHED' : 'ACCEPTED',
      betId,
      matchedOdds,
      matchedStake,
      remainingStake,
      matched: !unmatched,
      message: unmatched ? 'Ordem no livro — aguardando corresponder' : 'Ordem enviada à Betfair'
    }
  }

  async searchOrders(webContents: WebContents | null, betId: string): Promise<BetfairFetchResult> {
    const url = buildBetfairApiUrl(BETFAIR_BR_SEARCH_ORDERS_URL, {
      betIds: betId,
      fromRecord: '0',
      includeSourceId: 'true'
    })

    return this.checked('searchOrders', this.fetchWithSession(url, { webContents }))
  }

  async getMarketPositionViews(
    webContents: WebContents | null,
    marketIds: string[],
    options?: { includeSettledProfit?: boolean }
  ): Promise<BetfairFetchResult> {
    const url = buildBetfairApiUrl(BETFAIR_BR_MARKET_POSITION_URL, {
      marketIds: marketIds.join(','),
      matchProjection: 'AVG_PRICE',
      includeSettledProfit: options?.includeSettledProfit === false ? 'false' : 'true',
      includeSourceId: 'true'
    })

    return this.checked('positions', this.fetchWithSession(url, { webContents }))
  }

  async resolveBetSettlement(
    webContents: WebContents | null,
    params: { marketId: string; selectionId?: string; betId?: string }
  ): Promise<ParsedBetSettlement | null> {
    if (params.betId) {
      const search = await this.searchOrders(webContents, params.betId)
      if (search.ok) {
        const fromOrders = parseSettlementFromSearchOrders(search.data, params.betId)
        if (fromOrders?.settled) return fromOrders
      }
    }

    const position = await this.getMarketPositionViews(webContents, [params.marketId], {
      includeSettledProfit: true
    })
    if (!position.ok) return null

    return parseSettledProfitFromMarketPosition(
      position.data,
      params.marketId,
      params.selectionId,
      params.betId
    )
  }

  async resolveBetOrder(
    webContents: WebContents | null,
    params: { marketId: string; selectionId?: string; betId?: string }
  ): Promise<ParsedBetOrderSnapshot | null> {
    if (params.betId) {
      const search = await this.searchOrders(webContents, params.betId)
      if (search.ok) {
        const fromOrders = parseOrderSnapshotFromSearchOrders(search.data, params.betId)
        if (fromOrders && fromOrders.lifecycle !== 'UNKNOWN') return fromOrders
      }
    }

    const position = await this.getMarketPositionViews(webContents, [params.marketId], {
      includeSettledProfit: true
    })
    if (!position.ok) return null

    return parseOrderSnapshotFromMarketPosition(
      position.data,
      params.marketId,
      params.selectionId,
      params.betId
    )
  }
}

export const betfairApiExecutor = new BetfairApiExecutor()
