import type { AuthValidationResult, Bookmaker, SessionInfo } from '@bolt-types/index'
import { logger } from '@logging/index'
import { futoddsApi } from '@futodds/FutoddsApi'
import { normalizeMatches } from '@futodds/FutoddsNormalizer'
import type { FutoddsSuccessResponse } from '@futodds/types'
import { secureTokenStore } from './SecureTokenStore'

type AuthListener = (session: SessionInfo) => void

export class AuthManager {
  private session: SessionInfo = {
    tokenStored: false,
    authorized: false
  }

  private refreshTimer?: ReturnType<typeof setInterval>
  private listeners: AuthListener[] = []
  private lastGamesCount = 0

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

  async validateToken(token: string, endpoint: string): Promise<AuthValidationResult> {
    if (!endpoint) {
      return { valid: false, error: 'Endpoint Futodds não configurado' }
    }

    if (!token.trim()) {
      return { valid: false, error: 'Token vazio' }
    }

    logger.info('Validando token Futodds no servidor...', 'AuthManager')

    const result = await futoddsApi.fetchMatches(endpoint, token.trim())

    if (!result.ok || !result.response) {
      const errorMsg = result.error ?? 'Falha na comunicação com Futodds'
      logger.warning(`Validação Futodds falhou: ${errorMsg}`, 'AuthManager')
      const refused = result.statusCode === 401 || result.statusCode === 403
      return { valid: false, error: errorMsg, ...(refused ? { tokenRejected: true } : {}) }
    }

    if (!result.response.success) {
      const errorMsg = result.response.error ?? 'Token inválido'
      logger.warning(`Token Futodds rejeitado: ${errorMsg}`, 'AuthManager')
      return { valid: false, error: errorMsg }
    }

    const successResponse = result.response as FutoddsSuccessResponse
    this.updateSessionFromSuccess(successResponse, this.session.tokenStored)

    logger.info(
      `Token Futodds válido — ${successResponse.data.length} jogos ao vivo`,
      'AuthManager'
    )

    return {
      valid: true,
      authorizedForOpenBot: true,
      lastValidatedAt: this.session.lastValidatedAt
    }
  }

  async storeTokenSecurely(token: string): Promise<void> {
    secureTokenStore.store(token)
    this.session = { ...this.session, tokenStored: true }
    this.notifyListeners()
  }

  async getStoredToken(): Promise<string | null> {
    return secureTokenStore.retrieve()
  }

  setBookmaker(bookmaker: Bookmaker): void {
    secureTokenStore.setBookmaker(bookmaker)
    this.resetSessionMemory()
  }

  resetSessionMemory(): void {
    this.stopPeriodicRefresh()
    this.session = {
      tokenStored: secureTokenStore.hasStoredToken(),
      authorized: false
    }
    this.lastGamesCount = 0
    this.notifyListeners()
  }

  async clearToken(): Promise<void> {
    secureTokenStore.clear()
    this.session = { tokenStored: false, authorized: false }
    this.lastGamesCount = 0
    this.notifyListeners()
    logger.info('Sessão Futodds encerrada', 'AuthManager')
  }

  async restoreSession(endpoint: string): Promise<AuthValidationResult> {
    if (!secureTokenStore.hasStoredToken()) {
      return { valid: false, error: 'Nenhum token armazenado' }
    }

    const token = secureTokenStore.retrieve()
    if (!token) {
      return { valid: false, error: 'Token armazenado inválido' }
    }

    this.session.tokenStored = true
    const result = await this.validateToken(token, endpoint)

    if (result.valid) {
      logger.info('Sessão Futodds restaurada', 'AuthManager')
    } else {
      this.session.authorized = false
      this.notifyListeners()
    }

    return result
  }

  async refreshAuthorization(endpoint: string): Promise<AuthValidationResult> {
    const token = await this.getStoredToken()
    if (!token) {
      const alreadyClear = !this.session.tokenStored && !this.session.authorized
      this.session = { tokenStored: false, authorized: false }
      if (!alreadyClear) this.notifyListeners()
      return { valid: false, error: 'Token não encontrado' }
    }

    const result = await this.validateToken(token, endpoint)

    if (!result.valid || !result.authorizedForOpenBot) {
      this.session = {
        ...this.session,
        authorized: false,
        lastValidatedAt: new Date().toISOString(),
        tokenRejected: result.tokenRejected === true
      }
      this.notifyListeners()
      logger.warning(
        'Autorização Futodds inválida — novas apostas bloqueadas',
        'AuthManager'
      )
    }

    return result
  }

  startPeriodicRefresh(endpoint: string, intervalMs: number): void {
    this.stopPeriodicRefresh()

    this.refreshTimer = setInterval(() => {
      void this.refreshAuthorization(endpoint)
    }, intervalMs)

    logger.info(
      `Revalidação Futodds agendada a cada ${intervalMs / 1000}s`,
      'AuthManager'
    )
  }

  stopPeriodicRefresh(): void {
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer)
      this.refreshTimer = undefined
    }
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
