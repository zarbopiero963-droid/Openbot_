import { killSwitch } from '@execution/killSwitch'
import { realGate, type MutationKind } from '@execution/realGate'
import { logger } from '@logging/index'
import { FOURCASTERS_BRANDS, FOURCASTERS_BRAND_IDS, type FourcastersBrandId } from './brands'
import { fourcastersCredentialStores } from './FourcastersCredentialStore'
import {
  FOURCASTERS_API_BASE,
  type FcBetsByReference,
  type FcFlatGame,
  type FcPlaceOrder,
  type FcPlaceResult,
  type FcResult,
  type FcSingleOrderbook,
  type FcUser,
  type FourcastersCredentials
} from './types'

/** O servidor aborta em 15 s (503); um pouco mais de folga no cliente. */
const REQUEST_TIMEOUT_MS = 20000
/** Login tem limite por IP e por conta: nunca refaz mais de um por minuto. */
const RELOGIN_MIN_INTERVAL_MS = 60000
const USER_AGENT = 'OpenBot/1.0 (4casters API client)'

type Query = Record<string, string | number | undefined>

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

/** Erros vêm como `{ error: "msg" }` ou `{ error: { message, code } }`. */
function apiError(json: unknown, status: number): string {
  const error = (json as { error?: unknown } | null)?.error
  if (typeof error === 'string' && error) return error
  if (error && typeof error === 'object') {
    const message = (error as { message?: unknown }).message
    if (typeof message === 'string' && message) return message
  }
  return `HTTP ${status}`
}

/** Erros da API Key (docs.4casters.io/pages/rest/api-keys, tabela "Responses"). */
function apiKeyErrorMessage(label: string, status: number, detail: string): string {
  const code = detail.trim()
  if (/ApiKeyExpired/i.test(code)) {
    return `API Key da ${label} expirada. Gere uma nova chave em Minha Conta → Segurança → API Keys.`
  }
  if (/InvalidCredentials/i.test(code)) return `API Key da ${label} inválida, malformada ou revogada.`
  if (/ApiKeyIpNotAllowed/i.test(code)) {
    return `IP atual não autorizado pela API Key da ${label}. Ajuste os IPs permitidos na conta.`
  }
  if (/AccountFrozen/i.test(code)) return `Conta ${label} congelada. Fale com o suporte da ${label}.`
  if (/LoginSessionRequired/i.test(code)) {
    return `Esta operação na ${label} exige sessão do site e não pode ser feita com API Key.`
  }
  if (status === 401) return `API Key da ${label} recusada (${detail}).`
  return `Acesso negado pela ${label} (${detail}).`
}

function loginErrorMessage(label: string, status: number, detail: string): string {
  switch (status) {
    case 400:
    case 401:
      return `Usuário ou senha da ${label} incorretos.`
    case 403:
      return `Conta ${label} bloqueada, fechada ou congelada. Fale com o suporte da ${label}.`
    case 428:
      return `A ${label} está pedindo verificação humana no login agora. Tente de novo mais tarde.`
    case 429:
      return `Muitas tentativas de login na ${label}. Aguarde alguns minutos e tente de novo.`
    default:
      return `${label} recusou o login (${status}): ${detail}`
  }
}

export interface FourcastersApiOptions {
  brand?: FourcastersBrandId
  credentials?: () => FourcastersCredentials | null
  saveToken?: (token: string) => void
  baseUrl?: string
}

/**
 * Cliente REST da 4casters (https://docs.4casters.io). Autentica com a API Key da conta, enviada crua em
 * `Authorization` (sem login, sem token, sem novo login em 401). Credenciais legadas já gravadas
 * (usuário e senha) continuam usando login + token Bearer como antes.
 * Marcas white-label (Golazo) usam a mesma API; muda só o nome nas mensagens e o cofre de credenciais.
 */
export class FourcastersApi {
  private token?: string
  private loginPromise?: Promise<string>
  private lastLoginAt = 0
  private readonly credentials: () => FourcastersCredentials | null
  private readonly saveToken: (token: string) => void
  private readonly baseUrl: string
  private readonly label: string

  constructor(options: FourcastersApiOptions = {}) {
    const brand = options.brand ?? 'fourcasters'
    const store = fourcastersCredentialStores[brand]
    this.label = FOURCASTERS_BRANDS[brand].label
    this.credentials = options.credentials ?? (() => store.retrieve())
    this.saveToken = options.saveToken ?? ((token) => store.saveToken(token))
    this.baseUrl = options.baseUrl ?? FOURCASTERS_API_BASE
  }

  resetSession(): void {
    this.token = undefined
  }

  private async login(): Promise<string> {
    if (this.loginPromise) return this.loginPromise
    this.loginPromise = (async () => {
      const creds = this.credentials()
      if (!creds?.username || !creds.password) {
        throw new Error(`Informe a API Key da ${this.label} em Configurações.`)
      }
      this.lastLoginAt = Date.now()
      const res = await fetch(`${this.baseUrl}/user/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': USER_AGENT },
        body: JSON.stringify({ username: creds.username, password: creds.password }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      })
      const json = (await res.json().catch(() => ({}))) as { data?: { user?: { auth?: string } } }
      if (!res.ok) throw new Error(loginErrorMessage(this.label, res.status, apiError(json, res.status)))
      const token = json.data?.user?.auth
      if (!token) throw new Error(`${this.label} não devolveu o token de acesso`)
      this.token = token
      this.saveToken(token)
      logger.info(`${this.label}: login feito, token novo guardado`, 'FourcastersApi')
      return token
    })()
    try {
      return await this.loginPromise
    } finally {
      this.loginPromise = undefined
    }
  }

  private async ensureToken(): Promise<string> {
    if (this.token) return this.token
    const stored = this.credentials()?.token
    if (stored) {
      this.token = stored
      return stored
    }
    return this.login()
  }

  private async request<T>(
    method: 'GET' | 'POST',
    path: string,
    /** RC-B02 `mutation`: creates or cancels an order; the kill switch is checked before every attempt. */
    opts: { query?: Query; body?: unknown; retries?: number; singleAttempt?: boolean; mutation?: MutationKind } = {}
  ): Promise<FcResult<T>> {
    const url = new URL(`${this.baseUrl}/${path.replace(/^\//, '')}`)
    for (const [k, v] of Object.entries(opts.query ?? {})) {
      if (v !== undefined) url.searchParams.set(k, String(v))
    }
    // RC-H04: singleAttempt = the request reaches fetch at most once (no retry, no re-login resend).
    const retries = opts.singleAttempt ? 0 : opts.retries ?? 2
    let last: FcResult<T> = { ok: false, status: 0, error: 'sem resposta' }
    let relogged = false
    let anySent = false

    for (let attempt = 0; attempt <= retries; attempt++) {
      let sent = false
      try {
        const apiKey = this.credentials()?.apiKey?.trim()
        const token = apiKey ? undefined : await this.ensureToken()
        const blocked = opts.mutation ? realGate.blockMutation(`${this.label} ${method} ${path}`, opts.mutation) : null
        if (blocked) return anySent ? last : { ok: false, status: 0, error: blocked.message, notSent: true, blockedReason: blocked.reason }
        sent = true
        anySent = true
        const res = await fetch(url, {
          method,
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'User-Agent': USER_AGENT,
            Authorization: apiKey ?? `Bearer ${token}`
          },
          body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
        })
        const rotated = apiKey ? null : res.headers.get('x-auth-token')
        if (rotated && rotated !== token) {
          this.token = rotated
          this.saveToken(rotated)
        }
        const text = await res.text()
        let json: unknown
        try {
          json = text ? JSON.parse(text) : {}
        } catch {
          json = { error: text.slice(0, 200) }
        }
        if (res.ok) return { ok: true, data: json as T }

        const detail = apiError(json, res.status)
        if (apiKey && (res.status === 401 || res.status === 403)) {
          if (opts.mutation) killSwitch.tripOnAuthFailure(this.label, res.status)
          // Chave recusada: não há login a refazer; repetir só gastaria limite.
          return { ok: false, status: res.status, error: apiKeyErrorMessage(this.label, res.status, detail) }
        }
        last = { ok: false, status: res.status, error: detail }
        if (!opts.singleAttempt && !apiKey && res.status === 401 && !relogged && Date.now() - this.lastLoginAt > RELOGIN_MIN_INTERVAL_MS) {
          // Token vencido ou invalidado: um novo login e a mesma chamada de novo.
          relogged = true
          this.token = undefined
          await this.login()
          attempt -= 1
          continue
        }
        if ((res.status === 429 || res.status >= 500) && attempt < retries) {
          const wait = Number(res.headers.get('retry-after')) * 1000 || 1000 * 2 ** attempt
          await delay(Math.min(wait, 15000))
          continue
        }
        if (opts.mutation) killSwitch.tripOnAuthFailure(this.label, res.status)
        return last
      } catch (err) {
        // notSent: the failure happened before fetch was called (credentials/login), so nothing left the app.
        last = sent
          ? { ok: false, status: 0, error: errorMessage(err) }
          : { ok: false, status: 0, error: errorMessage(err), notSent: true }
        if (opts.singleAttempt) return last
        if (/usuário ou senha|bloqueada|verificação humana|tentativas de login|Informe o usuário|Informe a API Key/i.test(last.error)) {
          return last
        }
        if (attempt < retries) await delay(1000 * 2 ** attempt)
      }
    }
    return last
  }

  /** Valida as credenciais atuais (API Key direta, ou login legado) lendo a conta. */
  async checkLogin(): Promise<FcResult<FcUser>> {
    this.token = undefined
    if (!this.credentials()?.apiKey?.trim()) {
      try {
        await this.login()
      } catch (err) {
        return { ok: false, status: 0, error: errorMessage(err) }
      }
    }
    return this.me()
  }

  async me(): Promise<FcResult<FcUser>> {
    const result = await this.request<{ data?: { user?: FcUser } }>('GET', '/user/getMe')
    if (!result.ok) return result
    const user = result.data.data?.user
    return user ? { ok: true, data: user } : { ok: false, status: 200, error: 'conta não veio na resposta' }
  }

  /** Livro aninhado do jogo, com ids dos jogos filhos (ao vivo, 1º tempo, props). */
  async singleOrderbook(gameID: string, retries?: number): Promise<FcSingleOrderbook | undefined> {
    const result = await this.request<{ data?: FcSingleOrderbook }>('GET', '/exchange/getSingleOrderbook', {
      query: { gameID },
      retries
    })
    if (!result.ok) {
      logger.warning(`${this.label} livro ${gameID}: ${result.error}`, 'FourcastersApi')
      return undefined
    }
    return result.data?.data
  }

  /** Flat book of one game (v2, the endpoint 4casters recommends); undefined unless the answer is that game and no other. */
  async orderbook(gameID: string, retries?: number): Promise<FcFlatGame | undefined> {
    const result = await this.request<{ data?: { games?: FcFlatGame[] } }>('GET', '/exchange/v2/getOrderbook', { query: { gameID }, retries })
    if (!result.ok) {
      logger.warning(`${this.label} livro v2 ${gameID}: ${result.error}`, 'FourcastersApi')
      return undefined
    }
    const games = result.data?.data?.games
    return games?.length === 1 && games[0]?.id === gameID ? games[0] : undefined
  }

  /**
   * Envia uma ordem uma única vez (RC-H04): sem novas tentativas e sem reenvio após novo login.
   * Sem resposta conclusiva, quem chama procura pelo userReference (somente leitura).
   */
  async placeOrder(order: FcPlaceOrder): Promise<FcResult<FcPlaceResult>> {
    const result = await this.request<{ data?: { createdSessions?: FcPlaceResult[] } }>('POST', '/session/v3/place', {
      body: { orders: [order] },
      singleAttempt: true,
      mutation: 'create'
    })
    if (!result.ok) {
      logger.warning(`${this.label} place recusado (${result.status}): ${result.error}`, 'FourcastersApi')
      return result
    }
    const placed = result.data.data?.createdSessions?.[0]
    if (!placed) return { ok: false, status: 200, error: `${this.label} não devolveu o resultado da ordem` }
    return { ok: true, data: placed }
  }

  /** Tudo que saiu de uma ordem do bot; undefined se a consulta falhou. */
  async betsByReference(userReference: string, gameID: string): Promise<FcBetsByReference | undefined> {
    const result = await this.request<{ data?: Partial<FcBetsByReference> }>('GET', '/user/getBetByUserReference', {
      query: { userReference, gameID }
    })
    if (!result.ok) {
      logger.debug(`${this.label} getBetByUserReference ${userReference}: ${result.error}`, 'FourcastersApi')
      return undefined
    }
    const data = result.data.data ?? {}
    return { unmatched: data.unmatched ?? [], matched: data.matched ?? [], graded: data.graded ?? [] }
  }

  async cancelByReference(gameID: string, userReference: string): Promise<FcResult<unknown>> {
    return this.request('POST', '/session/cancelByReference', {
      body: { gameID, userReferences: [userReference] },
      retries: 1,
      mutation: 'cancel'
    })
  }
}

export const fourcastersApis = Object.fromEntries(
  FOURCASTERS_BRAND_IDS.map((brand) => [brand, new FourcastersApi({ brand })])
) as Record<FourcastersBrandId, FourcastersApi>

export const fourcastersApi = fourcastersApis.fourcasters
