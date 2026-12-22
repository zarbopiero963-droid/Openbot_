import { logger } from '@logging/index'
import { withoutToken } from '../config/index'
import { redactError, registerSecret } from '../secrets/redact'
import type { FutoddsApiResponse } from './types'

const DEFAULT_TIMEOUT_MS = 30000
const MAX_RETRIES = 2
/** A longer Retry-After is shortened to this, so that a wrong value cannot block the app until its restart. */
export const MAX_RETRY_AFTER_MS = 60 * 60_000

export function buildFutoddsUrl(
  endpoint: string,
  extra?: Record<string, string | number>
): string {
  const url = new URL(withoutToken(endpoint))
  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      url.searchParams.set(key, String(value))
    }
  }
  return url.toString()
}

/**
 * RC-B06: the token goes in the header documented by Futodds (issue #13), not in the address.
 * FUTODDS_TOKEN_IN_URL=true is only for an endpoint that refuses the header.
 */
function authenticate(url: string, token: string): { url: string; headers: Record<string, string> } {
  registerSecret(token)
  if (process.env.FUTODDS_TOKEN_IN_URL !== 'true') {
    return { url, headers: { Accept: 'application/json', Authorization: `Bearer ${token}` } }
  }
  const withToken = new URL(url)
  withToken.searchParams.set('api_token', token)
  return { url: withToken.toString(), headers: { Accept: 'application/json' } }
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
  /** RC-A01: after a Retry-After no request with the same token leaves before `until` (polling included). `until` is monotonic. */
  private pause: { key: string; until: number; statusCode: number } | null = null

  private pausedResult(key: string): FutoddsFetchResult | null {
    if (this.pause?.key !== key) return null
    const retryAfterMs = this.pause.until - performance.now()
    if (retryAfterMs <= 0) {
      this.pause = null
      return null
    }
    const { statusCode } = this.pause
    return { ok: false, statusCode, retryAfterMs, error: `HTTP ${statusCode} — nova consulta em ${Math.ceil(retryAfterMs / 1000)}s` }
  }

  async fetchMatches(
    endpoint: string,
    token: string,
    extra?: Record<string, string | number>
  ): Promise<FutoddsFetchResult> {
    const request = authenticate(buildFutoddsUrl(endpoint, extra), token)
    let lastError: string | undefined
    const pauseKey = `${new URL(endpoint).origin} ${token}`

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      // Also before an internal retry: another request may have received a Retry-After meanwhile.
      const paused = this.pausedResult(pauseKey)
      if (paused) return paused
      const controller = new AbortController()
      // Covers the body too: a reply that never ends must not leave the check pending forever.
      const timeout = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS)
      try {
        const httpResponse = await fetch(request.url, {
          method: 'GET',
          headers: request.headers,
          signal: controller.signal
        })

        const statusCode = httpResponse.status

        if (!httpResponse.ok) {
          lastError = `HTTP ${statusCode}`
          const retryAfterMs =
            statusCode === 429 || statusCode === 503 ? parseRetryAfterMs(httpResponse.headers?.get('retry-after')) : undefined
          if (retryAfterMs !== undefined) {
            this.pause = { key: pauseKey, until: performance.now() + retryAfterMs, statusCode }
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
            error: body.error ? redactError(body.error) : 'Resposta de erro da API Futodds'
          }
        }

        return { ok: true, statusCode, response: body }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          lastError = 'Timeout na consulta Futodds'
        } else {
          lastError = redactError(err)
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
