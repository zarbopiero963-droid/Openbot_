import type { NotSentReason } from '@bolt-types/index'
import { killSwitch } from '@execution/killSwitch'
import { realGate, type MutationKind } from '@execution/realGate'
import { logger } from '@logging/index'
import {
  MAGIC_API_BASE,
  type MagicBetslip,
  type MagicEnvelope,
  type MagicOffer,
  type MagicOrder,
  type MagicStakeTuple
} from './types'
import { magicApiKeyStore } from './MagicApiKeyStore'
import {
  MAGIC_ORDER_ALREADY_CREATED,
  type MagicCreateOrderOutcome,
  type MagicTrackedLookup
} from './magicOrderReference'

export function parseUsdt(value: unknown): number | null {
  if (Array.isArray(value) && value.length >= 2) {
    const amount = Number(value[1])
    return Number.isFinite(amount) ? amount : null
  }
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && Number.isFinite(Number(value))) return Number(value)
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    for (const key of ['amount', 'value', 'USDT', 'usdt']) {
      if (record[key] !== undefined) {
        const amount = Number(record[key])
        if (Number.isFinite(amount)) return amount
      }
    }
  }
  return null
}

/** Melhor odd do price_list (descendente na API). Sem filtrar por stake. */
export function bestOfferPrice(offer: MagicOffer | undefined): number | null {
  const list = offer?.price_list
  if (!list?.length) return null
  let best: number | null = null
  for (const row of list) {
    const price = row.effective?.price
    if (typeof price !== 'number' || !Number.isFinite(price) || price <= 1) continue
    if (best === null || price > best) best = price
  }
  return best
}

function stakeFitsLevel(
  stake: number,
  min: MagicStakeTuple | null | undefined,
  max: MagicStakeTuple | null | undefined
): boolean {
  const minAmt = parseUsdt(min)
  const maxAmt = parseUsdt(max)
  if (minAmt !== null && stake + 1e-9 < minAmt) return false
  if (maxAmt !== null && stake - 1e-9 > maxAmt) return false
  return true
}

/** Melhor odd em que o stake cabe (min/max do nível). Fallback: melhor odd geral. */
export function bestOfferPriceForStake(
  offer: MagicOffer | undefined,
  stake: number
): number | null {
  const list = offer?.price_list
  if (!list?.length) return null
  let bestFit: number | null = null
  for (const row of list) {
    const price = row.effective?.price
    if (typeof price !== 'number' || !Number.isFinite(price) || price <= 1) continue
    if (!stakeFitsLevel(stake, row.effective?.min, row.effective?.max)) continue
    if (bestFit === null || price > bestFit) bestFit = price
  }
  return bestFit ?? bestOfferPrice(offer)
}

function errorMessage(status: number, body: MagicEnvelope<unknown> | undefined, fallback: string): string {
  if (body?.code) {
    const details = body.data
    if (details && typeof details === 'object') {
      return `Magic Markets ${body.code}: ${JSON.stringify(details)}`
    }
    return `Magic Markets ${body.code}`
  }
  if (status === 401) return 'Chave da API Magic Markets inválida.'
  return fallback
}

export class MagicApi {
  async request<T>(
    method: string,
    path: string,
    options?: {
      query?: Record<string, string | string[] | number | undefined>
      body?: unknown
      /**
       * RC-H03 (review #87, M-1): exactly one HTTP attempt. No retry after a transport error or a 429:
       * used for POST /v2/orders/, which must never be sent twice (AGENTS.md §4), idempotency or not.
       */
      singleAttempt?: boolean
      /** RC-B02: creates, changes or closes an order; the kill switch is checked before every attempt. */
      mutation?: MutationKind
    }
  ): Promise<{ ok: boolean; status: number; data?: T; error?: string; envelope?: MagicEnvelope<T>; notSent?: boolean; blockedReason?: NotSentReason }> {
    const apiKey = magicApiKeyStore.retrieve()
    if (!apiKey) {
      // Proven by code: no fetch is attempted without a key.
      return { ok: false, status: 0, notSent: true, error: 'Informe a chave da API Magic Markets em Configurações.' }
    }

    const url = new URL(path.replace(/^\//, ''), `${MAGIC_API_BASE}/`)
    if (options?.query) {
      for (const [key, value] of Object.entries(options.query)) {
        if (value === undefined) continue
        if (Array.isArray(value)) {
          for (const item of value) url.searchParams.append(key, String(item))
        } else {
          url.searchParams.set(key, String(value))
        }
      }
    }

    let lastError = 'Falha na API Magic Markets'
    const attempts = options?.singleAttempt ? 1 : 3
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const blocked = options?.mutation ? realGate.blockMutation(`Magic Markets ${method} ${path}`, options.mutation) : null
      if (blocked) return { ok: false, status: 0, error: blocked.message, blockedReason: blocked.reason, notSent: attempt === 0 || undefined }
      try {
        const response = await fetch(url, {
          method,
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'X-Api-Key': apiKey
          },
          body: options?.body === undefined ? undefined : JSON.stringify(options.body)
        })
        const status = response.status
        if (options?.mutation) killSwitch.tripOnAuthFailure('Magic Markets', status)
        let envelope: MagicEnvelope<T> | undefined
        try {
          envelope = (await response.json()) as MagicEnvelope<T>
        } catch {
          envelope = undefined
        }

        if (status === 429 && !options?.singleAttempt) {
          const wait = Number(
            (envelope?.data as { retry_after?: number } | undefined)?.retry_after ??
              response.headers.get('Retry-After') ??
              1
          )
          await delay(Math.max(1, Number.isFinite(wait) ? wait : 1) * 1000)
          continue
        }

        if (!response.ok || envelope?.status === 'error') {
          return {
            ok: false,
            status,
            envelope,
            error: errorMessage(status, envelope, `HTTP ${status}`)
          }
        }

        return { ok: true, status, envelope, data: envelope?.data }
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err)
        if (attempt < attempts - 1) await delay(500 * (attempt + 1))
      }
    }

    logger.warning(lastError, 'MagicApi')
    return { ok: false, status: 0, error: lastError }
  }

  async validateKey(): Promise<{ valid: boolean; error?: string }> {
    const result = await this.request('GET', 'xrates/')
    if (!result.ok) return { valid: false, error: result.error }
    return { valid: true }
  }

  async getBalance(): Promise<{ ok: boolean; balance: number; error?: string }> {
    const result = await this.request<{ balance?: unknown }>('GET', 'balance/')
    if (!result.ok) return { ok: false, balance: 0, error: result.error }
    const balance = parseUsdt(result.data?.balance)
    if (balance === null) return { ok: false, balance: 0, error: 'Saldo Magic Markets ilegível' }
    return { ok: true, balance }
  }

  /** undefined = not read: it says nothing about the prices. An empty list = no price now. */
  async getOffers(sport: string, eventId: string, betType?: string): Promise<MagicOffer[] | undefined> {
    const result = await this.request<MagicOffer[]>('GET', 'offers/', {
      query: {
        sport,
        event_id: [eventId],
        bet_type: betType ? [betType] : undefined,
        limit: 500
      }
    })
    return result.ok && Array.isArray(result.data) ? result.data : undefined
  }

  async createBetslip(input: {
    sport: string
    eventId: string
    betType: string
    liveScore?: { home: number; away: number }
  }): Promise<{ ok: boolean; betslip?: MagicBetslip; error?: string }> {
    const result = await this.request<MagicBetslip>('POST', 'betslips/', {
      body: {
        sport: input.sport,
        event_id: input.eventId,
        bet_type: input.betType,
        betslip_type: 'normal',
        live_score: input.liveScore ?? null
      }
    })
    if (!result.ok || !result.data?.betslip_id) {
      return { ok: false, error: result.error ?? 'Betslip recusado' }
    }
    return { ok: true, betslip: result.data }
  }

  async getBetslip(betslipId: string): Promise<MagicBetslip | undefined> {
    const result = await this.request<MagicBetslip>('GET', `betslips/${betslipId}/`)
    return result.ok ? result.data : undefined
  }

  async waitForQuote(betslipId: string, timeoutMs = 10000): Promise<MagicBetslip | undefined> {
    const started = Date.now()
    let last: MagicBetslip | undefined
    while (Date.now() - started < timeoutMs) {
      last = await this.getBetslip(betslipId)
      if (bestOfferPrice(last as MagicOffer)) return last
      if (last?.price_list && last.price_list.length > 0) return last
      await delay(350)
    }
    return last ?? this.getBetslip(betslipId)
  }

  async createOrder(input: {
    betslipId: string
    price: number
    stake: number
    duration?: number
    exchangeMode?: 'make_and_take' | 'take_only' | 'dark'
    keepOpenIr?: boolean
    requestUuid: string
    currentScore?: [number, number]
  }): Promise<MagicCreateOrderOutcome<MagicOrder>> {
    // Exactly one HTTP attempt (review #87, M-1): after a transport error or any other uncertain answer the
    // provider performs a read-only lookup by request_uuid, never a second POST. The documented idempotency
    // on request_uuid ("Idempotency") is a second line of defence, not a licence to resend.
    const result = await this.request<MagicOrder>('POST', 'orders/', {
      singleAttempt: true,
      mutation: 'create',
      body: {
        betslip_id: input.betslipId,
        price: input.price,
        stake: ['USDT', input.stake],
        duration: input.duration ?? 15,
        exchange_mode: input.exchangeMode ?? 'make_and_take',
        keep_open_ir: Boolean(input.keepOpenIr),
        request_uuid: input.requestUuid,
        accept_better_price: true,
        accept_partial_fill: true,
        current_score: input.currentScore
      }
    })
    const code = result.envelope?.status === 'error' && typeof result.envelope.code === 'string' ? result.envelope.code : undefined
    // Documented as HTTP 400; the code is authoritative (409 accepted for compatibility).
    if (!result.ok && code === MAGIC_ORDER_ALREADY_CREATED) {
      const existingId = (result.envelope?.data as { order_id?: number | string } | undefined)?.order_id
      if (existingId !== undefined && existingId !== null && String(existingId).trim()) {
        const existing = await this.getOrder(String(existingId))
        if (existing?.order_id !== undefined) return { ok: true, status: result.status, code, order: existing }
      }
      return { ok: false, status: result.status, code, error: result.error ?? 'Ordem já criada; order_id não recuperado' }
    }
    if (!result.ok) {
      return { ok: false, status: result.status, code, notSent: result.notSent === true || undefined, blockedReason: result.blockedReason, error: result.error ?? 'Ordem recusada' }
    }
    return { ok: true, status: result.status, order: result.data }
  }

  /**
   * Read-only lookup by the `request_uuid` sent at creation (GET /v2/orders/tracked/{uuid}/).
   * 404 = no order with this UUID; any other failure is "lookup failed", never "no order".
   */
  async getTrackedOrder(requestUuid: string): Promise<MagicTrackedLookup<MagicOrder>> {
    const result = await this.request<MagicOrder>('GET', `orders/tracked/${encodeURIComponent(requestUuid)}/`)
    if (result.ok) {
      const orderId = result.data?.order_id
      return orderId !== undefined && orderId !== null && String(orderId).trim()
        ? { kind: 'found', order: result.data as MagicOrder }
        : { kind: 'error', status: result.status }
    }
    // Documented: 404 with code `not_found` (common error codes). A 404 without that envelope (proxy, wrong
    // path) is not proof of absence (review #87, o-2).
    if (result.status === 404 && result.envelope?.code === 'not_found') {
      return { kind: 'not-found' }
    }
    return { kind: 'error', status: result.status }
  }

  /** null = no such order (404); undefined = not read. Neither proves what became of an order that was accepted. */
  async getOrder(orderId: string): Promise<MagicOrder | null | undefined> {
    const result = await this.request<MagicOrder>('GET', `orders/${orderId}/`)
    if (!result.ok) {
      logger.warning(`GET orders/${orderId}/: ${result.error ?? `HTTP ${result.status}`}`, 'MagicApi')
      return result.status === 404 ? null : undefined
    }
    return result.data
  }

  /**
   * Grade w/l/p/v por placar — forma correta de liquidar com placar final (docs). Always the grid of the `for` side:
   * `w` = the outcome happened. The caller turns it into the result of a LAY (profitFromWinlossCell).
   */
  async getBetTypeWinlossGrid(
    sport: string,
    betType: string
  ): Promise<string[][] | undefined> {
    const result = await this.request<{ winloss_grid?: string[][] }>(
      'GET',
      `sports/${encodeURIComponent(sport)}/bet_types/${encodeURIComponent(betType.replace(/^against,/, 'for,'))}/`
    )
    if (!result.ok) {
      logger.warning(
        `GET bet_types ${sport}/${betType}: ${result.error ?? `HTTP ${result.status}`}`,
        'MagicApi'
      )
      return undefined
    }
    return Array.isArray(result.data?.winloss_grid) ? result.data.winloss_grid : undefined
  }

  /** Eventos com preço no book; eventos encerrados costumam não aparecer. */
  async getEvent(
    sport: string,
    eventId: string
  ): Promise<{
    event_id?: string
    home_team?: string
    away_team?: string
    result?: {
      ft_home?: number | null
      ft_away?: number | null
    } | null
  } | undefined> {
    const result = await this.request<
      Array<{
        event_id?: string
        home_team?: string
        away_team?: string
        result?: { ft_home?: number | null; ft_away?: number | null } | null
      }>
    >('GET', 'events/', {
      query: { sport, event_id: [eventId], limit: 10 }
    })
    if (!result.ok || !Array.isArray(result.data)) return undefined
    return result.data.find((item) => item.event_id === eventId) ?? result.data[0]
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export const magicApi = new MagicApi()
