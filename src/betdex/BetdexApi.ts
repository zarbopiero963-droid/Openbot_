import { killSwitch } from '@execution/killSwitch'
import { realGate, type MutationKind } from '@execution/realGate'
import { logger } from '@logging/index'
import { betdexAppIdFromWalletId, betdexCredentialStore } from './BetdexCredentialStore'
import {
  BETDEX_API_BASE,
  type BdxBalance,
  type BdxCreateOrder,
  type BdxEvent,
  type BdxMarket,
  type BdxMarketPrices,
  type BdxOrderDoc,
  type BdxOutcome,
  type BdxResult,
  type BetdexCredentials
} from './types'

/** Limite de ids por chamada usado pelo bot em produção (query string). */
const MAX_IDS_PER_CALL = 40
const REQUEST_TIMEOUT_MS = 20000
/** A CloudFront da BetDEX recusa requisições sem User-Agent (FAQ). */
const USER_AGENT = 'OpenBot/1.0 (BetDEX API client)'

type Query = Record<string, string | number | boolean | string[] | undefined>

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

/**
 * GET /orders page size limit documented by the official BetDEX OpenAPI (getOrders:
 * "Page size limit 500"). A full page means the lookup may be truncated, never "not found".
 */
export const BETDEX_ORDERS_PAGE_LIMIT = 500

function toOrderDoc(json: unknown): BdxOrderDoc {
  const j = (json ?? {}) as Partial<BdxOrderDoc>
  return { orders: j.orders ?? [], trades: j.trades ?? [], markets: j.markets ?? [] }
}

/** Cliente REST da BetDEX (https://developers.betdex.com). Sessão renovada automaticamente. */
export class BetdexApi {
  private session?: { key: string; accessToken: string; accessUntil: number }
  private sessionPromise?: Promise<void>

  constructor(
    private readonly credentials: () => BetdexCredentials | null = () => betdexCredentialStore.retrieve(),
    private readonly baseUrl = BETDEX_API_BASE
  ) {}

  get walletId(): string {
    return this.credentials()?.walletId ?? ''
  }

  resetSession(): void {
    this.session = undefined
  }

  private async ensureSession(force = false): Promise<void> {
    const creds = this.credentials()
    if (!creds) throw new Error('Informe o Wallet ID e a API Key da BetDEX em Configurações.')
    const key = `${creds.walletId}|${creds.apiKey}`
    const now = Date.now()
    if (!force && this.session?.key === key && now < this.session.accessUntil - 60000) return
    if (this.sessionPromise) return this.sessionPromise

    this.sessionPromise = (async () => {
      try {
        const res = await fetch(`${this.baseUrl}/sessions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': USER_AGENT },
          body: JSON.stringify({
            appId: betdexAppIdFromWalletId(creds.walletId),
            walletId: creds.walletId,
            apiKey: creds.apiKey
          }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
        })
        const json = (await res.json().catch(() => ({}))) as {
          title?: string
          details?: string[]
          sessions?: Array<{ accessToken?: string; accessExpiresAt?: string }>
        }
        if (!res.ok) {
          const details = (json.details ?? []).join('; ')
          if (res.status === 404 && /APIKey entity/i.test(details)) {
            throw new Error(
              'API Key não encontrada para este Wallet ID. Confira se colou a API Key (não o App ID) e se ela não foi substituída por outra ao clicar em Generate de novo.'
            )
          }
          throw new Error(
            `BetDEX recusou a sessão (${res.status}): ${(json.details ?? []).join('; ') || json.title || 'sem detalhes'}`
          )
        }
        const session = json.sessions?.[0]
        if (!session?.accessToken) throw new Error('BetDEX não devolveu token de acesso')
        this.session = {
          key,
          accessToken: session.accessToken,
          accessUntil: Date.parse(session.accessExpiresAt ?? '') || now + 25 * 60000
        }
      } finally {
        this.sessionPromise = undefined
      }
    })()
    return this.sessionPromise
  }

  private async request<T>(
    method: 'GET' | 'POST',
    path: string,
    /** RC-B02 `mutation`: creates or cancels an order; the kill switch is checked before every attempt. */
    opts: { query?: Query; body?: unknown; retries?: number; mutation?: MutationKind } = {}
  ): Promise<BdxResult<T>> {
    const url = new URL(`${this.baseUrl}/${path.replace(/^\//, '')}`)
    for (const [k, v] of Object.entries(opts.query ?? {})) {
      if (v === undefined) continue
      url.searchParams.set(k, Array.isArray(v) ? v.join(',') : String(v))
    }
    const retries = opts.retries ?? 3
    let last: BdxResult<T> = { ok: false, status: 0, error: 'sem resposta' }

    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        await this.ensureSession()
        // After the session refresh and with no await before fetch. On a retry the previous attempt may
        // have reached BetDEX, so only a first attempt is reported as blocked before sending.
        const blocked = opts.mutation ? realGate.blockMutation(`BetDEX ${method} ${path}`, opts.mutation) : null
        if (blocked) return attempt === 0 ? { ok: false, status: 0, error: blocked.message, blockedReason: blocked.reason } : last
        const res = await fetch(url, {
          method,
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'User-Agent': USER_AGENT,
            authorization: `Bearer ${this.session!.accessToken}`
          },
          body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
        })
        const text = await res.text()
        let json: { title?: string; details?: string[] } & Record<string, unknown>
        try {
          json = text ? JSON.parse(text) : {}
        } catch {
          json = { title: text.slice(0, 200) }
        }
        if (res.ok) return { ok: true, data: json as T }

        const error = [json.title, ...(json.details ?? [])].filter(Boolean).join(': ') || `HTTP ${res.status}`
        last = { ok: false, status: res.status, error }
        if (res.status === 401 && attempt < retries) {
          await this.ensureSession(true)
          continue
        }
        if ((res.status === 429 || res.status >= 500) && attempt < retries) {
          const wait = Number(res.headers.get('retry-after')) * 1000 || 1000 * 2 ** attempt
          await delay(Math.min(wait, 15000))
          continue
        }
        if (opts.mutation) killSwitch.tripOnAuthFailure('BetDEX', res.status)
        return last
      } catch (err) {
        last = { ok: false, status: 0, error: errorMessage(err) }
        if (attempt < retries) await delay(1000 * 2 ** attempt)
      }
    }
    return last
  }

  private async getOrThrow<T>(path: string, query?: Query, retries?: number): Promise<T> {
    const result = await this.request<T>('GET', path, { query, retries })
    if (!result.ok) throw new Error(`BetDEX ${path}: ${result.error}`)
    return result.data
  }

  async checkSession(): Promise<BdxResult<true>> {
    try {
      await this.ensureSession(true)
      const result = await this.request('GET', `/wallets/${encodeURIComponent(this.walletId)}`)
      return result.ok ? { ok: true, data: true } : result
    } catch (err) {
      return { ok: false, status: 0, error: errorMessage(err) }
    }
  }

  async balances(): Promise<BdxBalance[]> {
    const json = await this.getOrThrow<{ wallets?: Array<{ balances?: BdxBalance[] }> }>(
      `/wallets/${encodeURIComponent(this.walletId)}`
    )
    return json.wallets?.[0]?.balances ?? []
  }

  async events(ids: string[]): Promise<BdxEvent[]> {
    const out: BdxEvent[] = []
    for (let i = 0; i < ids.length; i += MAX_IDS_PER_CALL) {
      const json = await this.getOrThrow<{ events?: BdxEvent[] }>('/events', {
        ids: ids.slice(i, i + MAX_IDS_PER_CALL)
      })
      out.push(...(json.events ?? []))
    }
    return out
  }

  async markets(eventIds: string[]): Promise<{ markets: BdxMarket[]; outcomes: BdxOutcome[] }> {
    const out = { markets: [] as BdxMarket[], outcomes: [] as BdxOutcome[] }
    for (let i = 0; i < eventIds.length; i += MAX_IDS_PER_CALL) {
      const ids = eventIds.slice(i, i + MAX_IDS_PER_CALL)
      for (let page = 0; page < 20; page++) {
        const json = await this.getOrThrow<{
          markets?: BdxMarket[]
          marketOutcomes?: BdxOutcome[]
          _meta?: { _page?: { _totalPages?: number } }
        }>('/markets', { eventIds: ids, published: true, page, size: 1000 })
        out.markets.push(...(json.markets ?? []))
        out.outcomes.push(...(json.marketOutcomes ?? []))
        const total = json._meta?._page?._totalPages
        if (total === undefined || page + 1 >= total) break
      }
    }
    return out
  }

  /** One market as it is now (never from a cache); undefined when the API does not list it. */
  async market(marketId: string, retries?: number): Promise<BdxMarket | undefined> {
    const json = await this.getOrThrow<{ markets?: BdxMarket[] }>('/markets', { ids: [marketId] }, retries)
    return (json.markets ?? []).find((item) => item.id === marketId)
  }

  async prices(marketIds: string[], retries?: number): Promise<BdxMarketPrices[]> {
    const out: BdxMarketPrices[] = []
    for (let i = 0; i < marketIds.length; i += MAX_IDS_PER_CALL) {
      const json = await this.getOrThrow<{ prices?: BdxMarketPrices[] }>('/market-prices', {
        marketIds: marketIds.slice(i, i + MAX_IDS_PER_CALL)
      }, retries)
      out.push(...(json.prices ?? []))
    }
    return out
  }

  async createOrder(body: BdxCreateOrder): Promise<BdxResult<BdxOrderDoc>> {
    const result = await this.request<unknown>('POST', '/orders', { body, retries: 0, mutation: 'create' })
    if (!result.ok) {
      logger.warning(`BetDEX POST /orders recusado (${result.status}): ${result.error}`, 'BetdexApi')
      return result
    }
    return { ok: true, data: toOrderDoc(result.data) }
  }

  /** Busca por reference entre as últimas BETDEX_ORDERS_PAGE_LIMIT ordens da carteira; undefined também indica resultado potencialmente truncado. */
  async findOrderByReference(reference: string): Promise<BdxOrderDoc | null | undefined> {
    const result = await this.request<unknown>('GET', '/orders', {
      query: { walletIds: [this.walletId], size: BETDEX_ORDERS_PAGE_LIMIT, sort: 'createdAt,desc' },
      retries: 2
    })
    if (!result.ok) return undefined
    const doc = toOrderDoc(result.data)
    const orders = doc.orders.filter((item) => item.reference === reference)
    if (orders.length === 0) return doc.orders.length >= BETDEX_ORDERS_PAGE_LIMIT ? undefined : null
    if (orders.length === 1) {
      const orderId = orders[0].id
      return { ...doc, orders, trades: doc.trades.filter((trade) => trade.order?._ids?.includes(orderId)) }
    }
    // Preserve all matches: callers must treat duplicate references as ambiguous,
    // never silently select the first provider order.
    const orderIds = new Set(orders.map((order) => order.id))
    return { ...doc, orders, trades: doc.trades.filter((trade) => trade.order?._ids?.some((id) => orderIds.has(id))) }
  }

  async getOrder(id: string): Promise<BdxOrderDoc | undefined> {
    const result = await this.request<unknown>('GET', `/orders/${encodeURIComponent(id)}`, { retries: 1 })
    if (!result.ok) {
      logger.debug(`BetDEX GET /orders/${id}: ${result.error}`, 'BetdexApi')
      return undefined
    }
    return toOrderDoc(result.data)
  }

  async orderTrades(id: string): Promise<BdxOrderDoc['trades']> {
    const result = await this.request<{ trades?: BdxOrderDoc['trades'] }>(
      'GET',
      `/orders/${encodeURIComponent(id)}/trades`,
      { retries: 1 }
    )
    return result.ok ? result.data.trades ?? [] : []
  }

  async cancelOrder(id: string): Promise<BdxResult<unknown>> {
    return this.request('POST', `/orders/${encodeURIComponent(id)}/cancel`, { retries: 1, mutation: 'cancel' })
  }
}

export const betdexApi = new BetdexApi()
