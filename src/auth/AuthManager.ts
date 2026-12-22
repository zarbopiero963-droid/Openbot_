import type { AuthValidationResult, Bookmaker, CredentialStatus, SessionInfo } from '@bolt-types/index'
import type { SaveResult } from '@secrets/index'
import { logger } from '@logging/index'
import { futoddsApi } from '@futodds/FutoddsApi'
import { normalizeMatches } from '@futodds/FutoddsNormalizer'
import type { FutoddsSuccessResponse } from '@futodds/types'
import type { FutoddsFetchResult } from '@futodds/FutoddsApi'
import { secureTokenStore } from './SecureTokenStore'

/** RC-A01: longest suspension; then the session is revoked, so a real revocation cannot stay hidden. */
export const MAX_SUSPENSION_MS = 15 * 60_000
export const BACKOFF_BASE_MS = 5_000
export const BACKOFF_MAX_MS = 60_000

/** No status = no readable answer (network, timeout). Any other status is an answer about the request. */
export function isTransientStatus(status: number | undefined): boolean {
  return status === undefined || status === 408 || status === 425 || status === 429 || status >= 500
}

type AuthListener = (session: SessionInfo) => void

export class AuthManager {
  private session: SessionInfo = {
    tokenStored: false,
    authorized: false
  }

  private refreshTimer?: ReturnType<typeof setInterval>
  private listeners: AuthListener[] = []
  private lastGamesCount = 0
  /** Incremented when the token or the bookmaker changes: the answer to an older check is discarded. */
  private generation = 0
  private inflight: { generation: number; promise: Promise<AuthValidationResult> } | null = null
  private suspension: { since: number; attempts: number } | null = null
  private retryTimer?: ReturnType<typeof setTimeout>

  getSession(): SessionInfo {
    return { ...this.session }
  }

  isAuthorized(): boolean {
    return this.session.authorized
  }

  getLastGamesCount(): number {
    return this.lastGamesCount
  }

  subscribe(listener: AuthListener): () => void {
    this.listeners.push(listener)
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener)
    }
  }

  initialize(userDataPath: string): void {
    secureTokenStore.initialize(userDataPath)
  }

  private notifyListeners(): void {
    const session = this.getSession()
    for (const listener of this.listeners) {
      listener(session)
    }
  }

  private updateSessionFromSuccess(
    response: FutoddsSuccessResponse,
    tokenStored: boolean
  ): void {
    this.endSuspension()
    this.lastGamesCount = response.data.length
    this.session = {
      tokenStored,
      authorized: true,
      lastValidatedAt: response.meta?.timestamp ?? new Date().toISOString(),
      expiresAt: undefined,
      user: undefined,
      plan: undefined
    }
    this.notifyListeners()
  }

  private endSuspension(): void {
    if (this.retryTimer) clearTimeout(this.retryTimer)
    this.retryTimer = undefined
    this.suspension = null
  }

  private newGeneration(): void {
    this.generation++
    this.endSuspension()
  }

  async validateToken(token: string, endpoint: string): Promise<AuthValidationResult> {
    const generation = this.generation
    const { result, response } = await this.checkToken(token, endpoint)
    if (generation !== this.generation) return this.superseded()
    if (response) this.updateSessionFromSuccess(response, this.session.tokenStored)
    return result
  }

  /** Asks the server; does not change the session. */
  private async checkToken(
    token: string,
    endpoint: string
  ): Promise<{ result: AuthValidationResult; response?: FutoddsSuccessResponse }> {
    if (!endpoint) {
      return { result: { valid: false, error: 'Endpoint Futodds não configurado' } }
    }

    if (!token.trim()) {
      return { result: { valid: false, error: 'Token vazio' } }
    }

    logger.info('Validando token Futodds no servidor...', 'AuthManager')

    // An exception here (e.g. an invalid endpoint) is not an answer and not temporary: not authorized.
    const result = await futoddsApi
      .fetchMatches(endpoint, token.trim())
      .catch((error: unknown) => ({ ok: false, statusCode: 0, error: error instanceof Error ? error.message : String(error) }) as FutoddsFetchResult)

    if (result.response && typeof result.response.success !== 'boolean') {
      return { result: { valid: false, transient: true, error: 'Resposta Futodds ilegível' } }
    }

    if (!result.ok || !result.response) {
      const errorMsg = result.error ?? 'Falha na comunicação com Futodds'
      logger.warning(`Validação Futodds falhou: ${errorMsg}`, 'AuthManager')
      const refused = result.statusCode === 401 || result.statusCode === 403
      return {
        result: {
          valid: false,
          error: errorMsg,
          ...(refused ? { tokenRejected: true } : {}),
          ...(isTransientStatus(result.statusCode) ? { transient: true } : {}),
          ...(result.retryAfterMs !== undefined ? { retryAfterMs: result.retryAfterMs } : {})
        }
      }
    }

    if (!result.response.success) {
      const errorMsg = result.response.error ?? 'Token inválido'
      logger.warning(`Token Futodds rejeitado: ${errorMsg}`, 'AuthManager')
      return { result: { valid: false, error: errorMsg } }
    }

    const successResponse = result.response as FutoddsSuccessResponse
    if (!Array.isArray(successResponse.data)) {
      return { result: { valid: false, transient: true, error: 'Resposta Futodds ilegível' } }
    }

    logger.info(
      `Token Futodds válido — ${successResponse.data.length} jogos ao vivo`,
      'AuthManager'
    )

    return {
      result: {
        valid: true,
        authorizedForOpenBot: true,
        lastValidatedAt: successResponse.meta?.timestamp ?? new Date().toISOString()
      },
      response: successResponse
    }
  }

  async storeTokenSecurely(token: string): Promise<SaveResult> {
    const saved = secureTokenStore.store(token.trim())
    if (!saved.ok) return saved
    this.newGeneration()
    this.session = { ...this.session, tokenStored: true, suspended: undefined }
    this.notifyListeners()
    return saved
  }

  async getStoredToken(): Promise<string | null> {
    return secureTokenStore.retrieve()
  }

  getTokenStatus(): { current: CredentialStatus; all: CredentialStatus[] } {
    return { current: secureTokenStore.status(), all: secureTokenStore.allStatuses() }
  }

  setBookmaker(bookmaker: Bookmaker): void {
    secureTokenStore.setBookmaker(bookmaker)
    this.resetSessionMemory()
  }

  resetSessionMemory(): void {
    this.stopPeriodicRefresh()
    this.newGeneration()
    this.session = {
      tokenStored: secureTokenStore.hasStoredToken(),
      authorized: false
    }
    this.lastGamesCount = 0
    this.notifyListeners()
  }

  async clearToken(): Promise<void> {
    secureTokenStore.clear()
    this.newGeneration()
    this.session = { tokenStored: false, authorized: false }
    this.lastGamesCount = 0
    this.notifyListeners()
    logger.info('Sessão Futodds encerrada', 'AuthManager')
  }

  async restoreSession(endpoint: string): Promise<AuthValidationResult> {
    if (!secureTokenStore.hasStoredToken()) {
      return { valid: false, error: secureTokenStore.status().help ?? 'Nenhum token armazenado' }
    }

    const token = secureTokenStore.retrieve()
    if (!token) {
      return { valid: false, error: 'Token armazenado inválido' }
    }

    this.session.tokenStored = true
    const generation = this.generation
    const { result, response } = await this.checkToken(token, endpoint)
    if (generation !== this.generation) return this.superseded()

    if (response) {
      this.updateSessionFromSuccess(response, true)
      logger.info('Sessão Futodds restaurada', 'AuthManager')
    } else {
      this.session.authorized = false
      this.notifyListeners()
    }

    return result
  }

  private superseded(): AuthValidationResult {
    return { valid: false, error: 'Verificação descartada: token ou casa de apostas alterados' }
  }

  /** One check at a time: periodic, retry and manual requests share the one in progress. */
  refreshAuthorization(endpoint: string): Promise<AuthValidationResult> {
    if (this.inflight?.generation === this.generation) return this.inflight.promise
    const current = {
      generation: this.generation,
      promise: this.refresh(endpoint).finally(() => {
        if (this.inflight === current) this.inflight = null
      })
    }
    this.inflight = current
    return current.promise
  }

  private async refresh(endpoint: string): Promise<AuthValidationResult> {
    const generation = this.generation
    const token = await this.getStoredToken()
    if (!token) {
      this.endSuspension()
      const alreadyClear = !this.session.tokenStored && !this.session.authorized
      this.session = { tokenStored: false, authorized: false }
      if (!alreadyClear) this.notifyListeners()
      return { valid: false, error: 'Token não encontrado' }
    }

    const { result, response } = await this.checkToken(token, endpoint)
    if (generation !== this.generation) return this.superseded()
    if (response) {
      const resumed = this.suspension !== null
      this.updateSessionFromSuccess(response, this.session.tokenStored)
      if (resumed) logger.info('Autorização Futodds confirmada — novas apostas liberadas', 'AuthManager')
      return result
    }
    if (result.transient && this.suspend(endpoint, result.retryAfterMs)) return result

    if (!result.valid || !result.authorizedForOpenBot) {
      this.endSuspension()
      this.session = {
        ...this.session,
        authorized: false,
        lastValidatedAt: new Date().toISOString(),
        tokenRejected: result.tokenRejected === true,
        suspended: undefined
      }
      this.notifyListeners()
      logger.warning(
        'Autorização Futodds inválida — novas apostas bloqueadas',
        'AuthManager'
      )
    }

    return result
  }

  /**
   * RC-A01: only a session already authorized can be suspended. New orders stop at once; the check is
   * repeated with a growing wait, never before the server's Retry-After. False = maximum time elapsed.
   */
  private suspend(endpoint: string, retryAfterMs = 0): boolean {
    if (!this.session.authorized && !this.suspension) return false
    // Monotonic: a change of the system clock must not lengthen the suspension.
    const now = performance.now()
    const started = this.suspension === null
    const suspension = this.suspension ?? { since: now, attempts: 0 }
    const remaining = suspension.since + MAX_SUSPENSION_MS - now
    if (remaining <= 0) {
      logger.warning('Verificação Futodds suspensa por tempo demais — autorização revogada', 'AuthManager')
      return false
    }
    // A manual check in the meantime does not postpone the retry already planned.
    if (this.retryTimer) return true
    this.suspension = suspension
    const backoff = Math.min(BACKOFF_BASE_MS * 2 ** suspension.attempts++, BACKOFF_MAX_MS)
    // Even when the server asks for a longer wait, the maximum time ends the suspension.
    // The 50 ms cover a timer that fires slightly early.
    const delay = Math.min(Math.max(backoff, retryAfterMs && retryAfterMs + 50), remaining)
    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined
      void this.refreshAuthorization(endpoint)
    }, delay)
    if (started) {
      this.session = { ...this.session, authorized: false, suspended: true, tokenRejected: undefined }
      this.notifyListeners()
    }
    logger.warning(
      `Verificação Futodds suspensa — novas apostas bloqueadas, nova tentativa em ${Math.ceil(delay / 1000)}s`,
      'AuthManager'
    )
    return true
  }

  startPeriodicRefresh(endpoint: string, intervalMs: number): void {
    this.stopPeriodicRefresh()

    this.refreshTimer = setInterval(() => {
      if (this.retryTimer) return // suspended: the retry timer drives the checks
      void this.refreshAuthorization(endpoint)
    }, intervalMs)

    logger.info(
      `Revalidação Futodds agendada a cada ${intervalMs / 1000}s`,
      'AuthManager'
    )
  }

  stopPeriodicRefresh(): void {
    this.generation++ // a check still in progress must not plan another retry
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer)
      this.refreshTimer = undefined
    }
    if (this.retryTimer) clearTimeout(this.retryTimer)
    this.retryTimer = undefined
  }

  async fetchAndNormalizeGames(endpoint: string, token: string) {
    const result = await futoddsApi.fetchMatches(endpoint, token)
    if (!result.ok || !result.response?.success) {
      const apiError =
        result.response && !result.response.success ? result.response.error : undefined
      return { success: false, games: [], error: result.error ?? apiError }
    }
    const games = normalizeMatches(result.response.data)
    return { success: true, games, meta: result.response.meta }
  }
}

export const authManager = new AuthManager()
