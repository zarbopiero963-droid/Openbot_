import { logger } from '@logging/index'
import type { FutoddsApiResponse } from './types'

const DEFAULT_TIMEOUT_MS = 30000
const MAX_RETRIES = 2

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

export interface FutoddsFetchResult {
  ok: boolean
  response?: FutoddsApiResponse
  statusCode?: number
  error?: string
}

export class FutoddsApi {
  async fetchMatches(
    endpoint: string,
    token: string,
    extra?: Record<string, string | number>
  ): Promise<FutoddsFetchResult> {
    const url = buildFutoddsUrl(endpoint, token, extra)
    let lastError: string | undefined

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        const controller = new AbortController()
        const timeout = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS)

        const httpResponse = await fetch(url, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal
        })

        clearTimeout(timeout)

        const statusCode = httpResponse.status

        if (!httpResponse.ok) {
          lastError = `HTTP ${statusCode}`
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
      }
    }

    return { ok: false, error: lastError ?? 'Erro desconhecido' }
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
  }
}

export const futoddsApi = new FutoddsApi()
