import { logger } from '@logging/index'
import type { FutoddsApiResponse } from './types'

const DEFAULT_TIMEOUT_MS = 30000
const MAX_RETRIES = 2
/** A longer Retry-After is shortened to this, so that a wrong value cannot block the app until its restart. */
export const MAX_RETRY_AFTER_MS = 60 * 60_000

export function buildFutoddsUrl(
  endpoint: string,
  token: string,
  extra?: Record<string, string | number>
): string {
  const base = endpoint.replace(/[?&]api_token=[^&]*/, '').replace(/\?$/, '')
  const url = new URL(base)
  url.searchParams.set('api_token', token)
  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      url.searchParams.set(key, String(value))
    }
  }
  return url.toString()
}

/** Retry-After as seconds or HTTP date → ms from now; undefined when missing or not usable. */
export function parseRetryAfterMs(value: string | null | undefined, now = Date.now()): number | undefined {
  const text = value?.trim()
  if (!text) return undefined
  const ms = /^\d+$/.test(text) ? Number(text) * 1000 : Date.parse(text) - now
  return Number.isFinite(ms) && ms > 0 ? Math.min(ms, MAX_RETRY_AFTER_MS) : undefined
}

export interface FutoddsFetchResult {
  ok: boolean
  response?: FutoddsApiResponse
  statusCode?: number
  error?: string
  /** Wait asked by the server (Retry-After), in ms. */
  retryAfterMs?: number
}

export class FutoddsApi {
  /** RC-A01: after a Retry-After no request with the same token leaves before `until` (polling included). */
  private pause: { key: string; until: number; statusCode: number } | null = null

  async fetchMatches(
    endpoint: string,
    token: string,
    extra?: Record<string, string | number>
  ): Promise<FutoddsFetchResult> {
    const url = buildFutoddsUrl(endpoint, token, extra)
    let lastError: string | undefined
    const pauseKey = buildFutoddsUrl(new URL(endpoint).origin, token)
    if (this.pause?.key === pauseKey) {
      const retryAfterMs = this.pause.until - Date.now()
      if (retryAfterMs > 0) {
        const { statusCode } = this.pause
        return { ok: false, statusCode, retryAfterMs, error: `HTTP ${statusCode} — nova consulta em ${Math.ceil(retryAfterMs / 1000)}s` }
      }
      this.pause = null
    }

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      const controller = new AbortController()
      // Covers the body too: a reply that never ends must not leave the check pending forever.
      const timeout = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS)
      try {
        const httpResponse = await fetch(url, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal
        })

        const statusCode = httpResponse.status

        if (!httpResponse.ok) {
          lastError = `HTTP ${statusCode}`
          const retryAfterMs =
            statusCode === 429 || statusCode === 503 ? parseRetryAfterMs(httpResponse.headers?.get('retry-after')) : undefined
          if (retryAfterMs !== undefined) {
            this.pause = { key: pauseKey, until: Date.now() + retryAfterMs, statusCode }
            return { ok: false, statusCode, retryAfterMs, error: lastError }
          }
          if (attempt < MAX_RETRIES && statusCode >= 500) {
            await this.delay(1000 * (attempt + 1))
            continue
          }
          return { ok: false, statusCode, error: lastError }
        }

        const body = (await httpResponse.json()) as FutoddsApiResponse

        if (!body.success) {
          return {
            ok: false,
            statusCode,
            response: body,
            error: body.error ?? 'Resposta de erro da API Futodds'
          }
        }

        return { ok: true, statusCode, response: body }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          lastError = 'Timeout na consulta Futodds'
        } else {
          lastError = err instanceof Error ? err.message : String(err)
        }

        if (attempt < MAX_RETRIES) {
          logger.warning(
            `Futodds: falha na tentativa ${attempt + 1} — ${lastError}`,
            'FutoddsApi'
          )
          await this.delay(1000 * (attempt + 1))
          continue
        }
      } finally {
        clearTimeout(timeout)
      }
    }

    return { ok: false, error: lastError ?? 'Erro desconhecido' }
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
  }
}

export const futoddsApi = new FutoddsApi()
