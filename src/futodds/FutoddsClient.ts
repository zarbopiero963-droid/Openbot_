/**
 * FutoddsClient — polling de dados ao vivo.
 */

import type { Game } from '@bolt-types/index'
import { logger } from '@logging/index'
import { storageManager } from '@storage/index'
import { futoddsApi } from './FutoddsApi'
import {
  extractHouseLinksByFixture,
  type FixtureHouseLinks,
  type HouseEventLink
} from './matchesLinks'
import { normalizeMatches } from './FutoddsNormalizer'
import type { FutoddsSuccessResponse } from './types'

const HOUSE_LINKS_BATCH = 40

export interface FutoddsPollResult {
  success: boolean
  games: Game[]
  timestamp: string
  error?: string
}

export class FutoddsClient {
  private lastPollAt?: string
  private lastUpcomingPollAt?: string
  private cachedGames: Game[] = []
  private cachedUpcomingGames: Game[] = []
  private polling = false
  private inflight = false
  private inflightUpcoming = false
  private upcomingFetchPromise: Promise<FutoddsPollResult> | null = null
  private pollTimer?: ReturnType<typeof setInterval>
  private upcomingTimer?: ReturnType<typeof setInterval>
  private consecutiveErrors = 0
  private onDataCallback?: (games: Game[]) => void
  private houseLinksByFixture = new Map<string, FixtureHouseLinks>()
  /** Fixtures já consultados no matches-links (com ou sem link). */
  private houseLinksChecked = new Set<string>()
  private houseLinksInflight: Promise<void> | null = null

  getLastPollAt(): string | undefined {
    return this.lastPollAt
  }

  getCachedGames(): Game[] {
    return [...this.cachedGames]
  }

  getCachedUpcomingGames(): Game[] {
    return [...this.cachedUpcomingGames]
  }

  getKnownGames(): Game[] {
    const byId = new Map<string, Game>()
    for (const game of this.cachedUpcomingGames) byId.set(game.id, game)
    for (const game of this.cachedGames) byId.set(game.id, game)
    return [...byId.values()]
  }

  isPolling(): boolean {
    return this.polling
  }

  setCachedGames(games: Game[], timestamp?: string): void {
    this.cachedGames = games
    this.lastPollAt = timestamp ?? new Date().toISOString()
  }

  setCachedUpcomingGames(games: Game[], timestamp?: string): void {
    this.cachedUpcomingGames = games
    this.lastUpcomingPollAt = timestamp ?? new Date().toISOString()
  }

  async fetchLiveGames(endpoint: string, token: string): Promise<FutoddsPollResult> {
    if (this.inflight) {
      return {
        success: false,
        games: this.cachedGames,
        timestamp: new Date().toISOString(),
        error: 'Consulta Futodds já em andamento'
      }
    }

    this.inflight = true
    const timestamp = new Date().toISOString()

    try {
      const result = await futoddsApi.fetchMatches(endpoint, token)

      if (!result.ok || !result.response) {
        const error = result.error ?? 'Falha na consulta Futodds'
        this.consecutiveErrors++
        logger.warning(`Futodds: ${error}`, 'FutoddsClient')
        return { success: false, games: this.cachedGames, timestamp, error }
      }

      if (!result.response.success) {
        const error = result.response.error ?? 'Token inválido'
        this.consecutiveErrors++
        logger.warning(`Futodds: ${error}`, 'FutoddsClient')
        return { success: false, games: this.cachedGames, timestamp, error }
      }

      const successResponse = result.response as FutoddsSuccessResponse
      const games = normalizeMatches(successResponse.data)
      this.cachedGames = games
      this.lastPollAt = successResponse.meta?.timestamp ?? timestamp
      this.consecutiveErrors = 0
      await storageManager.upsertGames(games)

      logger.info(`Futodds atualizado — ${games.length} jogos`, 'FutoddsClient')

      return { success: true, games, timestamp: this.lastPollAt }
    } finally {
      this.inflight = false
    }
  }

  normalizeResponse(raw: unknown): Game[] {
    if (!raw || typeof raw !== 'object') return []

    const response = raw as FutoddsSuccessResponse
    if (!response.success || !Array.isArray(response.data)) return []

    return normalizeMatches(response.data)
  }

  startPolling(
    endpoint: string,
    token: string,
    intervalMs: number,
    onData: (games: Game[]) => void
  ): void {
    this.stopPolling()
    this.polling = true
    this.onDataCallback = onData

    const poll = async () => {
      const result = await this.fetchLiveGames(endpoint, token)
      if (result.success && this.onDataCallback) {
        this.onDataCallback(result.games)
      } else if (this.consecutiveErrors >= 3) {
        const backoff = Math.min(intervalMs * this.consecutiveErrors, 300000)
        logger.warning(`Futodds: backoff ${backoff / 1000}s após erros`, 'FutoddsClient')
      }
    }

    void poll()

    this.pollTimer = setInterval(() => {
      void poll()
    }, intervalMs)

    logger.info(`Polling Futodds iniciado — intervalo ${intervalMs / 1000}s`, 'FutoddsClient')
  }

  async fetchUpcomingGames(endpoint: string, token: string): Promise<FutoddsPollResult> {
    if (this.upcomingFetchPromise) return this.upcomingFetchPromise
    this.upcomingFetchPromise = this.fetchUpcomingGamesInternal(endpoint, token)
    try {
      return await this.upcomingFetchPromise
    } finally {
      this.upcomingFetchPromise = null
    }
  }

  private async fetchUpcomingGamesInternal(
    endpoint: string,
    token: string
  ): Promise<FutoddsPollResult> {
    this.inflightUpcoming = true
    const timestamp = new Date().toISOString()

    try {
      const collected: FutoddsSuccessResponse['data'] = []
      let page = 1
      let total = Number.POSITIVE_INFINITY
      let usePaging = false

      const first = await futoddsApi.fetchMatches(endpoint, token)
      if (first.ok && first.response && first.response.success) {
        const successResponse = first.response as FutoddsSuccessResponse
        const rows = extractMatchRows(successResponse)
        collected.push(...rows)
        total = successResponse.meta?.total ?? rows.length
        usePaging = Boolean(successResponse.meta?.total && rows.length < successResponse.meta.total)
        this.publishUpcoming(collected, timestamp)
        page = 2
      } else {
        const paged = await futoddsApi.fetchMatches(endpoint, token, { page: 1, limit: 500 })
        if (!paged.ok || !paged.response || !paged.response.success) {
          const error =
            paged.error ??
            first.error ??
            (paged.response && !paged.response.success ? paged.response.error : undefined) ??
            'Falha nos jogos futuros'
          logger.warning(`Futodds upcoming: ${error}`, 'FutoddsClient')
          return { success: false, games: this.cachedUpcomingGames, timestamp, error }
        }
        const successResponse = paged.response as FutoddsSuccessResponse
        const rows = extractMatchRows(successResponse)
        collected.push(...rows)
        total = successResponse.meta?.total ?? rows.length
        usePaging = rows.length > 0 && collected.length < total
        this.publishUpcoming(collected, timestamp)
        page = 2
      }

      while (usePaging && collected.length < total && page <= 20) {
        const result = await futoddsApi.fetchMatches(endpoint, token, { page, limit: 500 })
        if (!result.ok || !result.response || !result.response.success) {
          logger.warning(
            `Futodds upcoming: falha na página ${page} — ${result.error ?? 'erro'}`,
            'FutoddsClient'
          )
          break
        }
        const rows = extractMatchRows(result.response as FutoddsSuccessResponse)
        if (rows.length === 0) break
        collected.push(...rows)
        this.publishUpcoming(collected, timestamp)
        page += 1
      }

      const games = this.cachedUpcomingGames
      if (collected.length > 0 && games.length === 0) {
        const sample = collected[0] as Record<string, unknown>
        logger.warning(
          `Futodds upcoming: ${collected.length} linhas mas nenhum jogo reconhecido. Campos: ${Object.keys(sample).join(', ')}`,
          'FutoddsClient'
        )
      }

      await storageManager.upsertGames(games)
      logger.info(`Futodds upcoming atualizado — ${games.length} jogos futuros`, 'FutoddsClient')
      return { success: games.length > 0 || collected.length === 0, games, timestamp }
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err)
      logger.warning(`Futodds upcoming: ${error}`, 'FutoddsClient')
      return { success: false, games: this.cachedUpcomingGames, timestamp, error }
    } finally {
      this.inflightUpcoming = false
    }
  }

  private publishUpcoming(rows: FutoddsSuccessResponse['data'], timestamp: string): void {
    const games = normalizeMatches(rows)
    if (games.length === 0) return
    this.cachedUpcomingGames = games
    this.lastUpcomingPollAt = timestamp
  }

  startUpcomingPolling(
    endpoint: string,
    token: string,
    intervalMs: number,
    onUpdated?: (games: Game[]) => void
  ): void {
    this.stopUpcomingPolling()
    const poll = async () => {
      try {
        const result = await this.fetchUpcomingGames(endpoint, token)
        if (result.success) onUpdated?.(result.games)
      } catch (err) {
        logger.warning(
          `Futodds upcoming: ${err instanceof Error ? err.message : String(err)}`,
          'FutoddsClient'
        )
      }
    }
    void poll()
    this.upcomingTimer = setInterval(() => {
      void poll()
    }, intervalMs)
    logger.info(`Polling Futodds upcoming iniciado — intervalo ${intervalMs / 1000}s`, 'FutoddsClient')
  }

  getMagicLink(fixtureId?: string): HouseEventLink | undefined {
    if (!fixtureId) return undefined
    return this.houseLinksByFixture.get(fixtureId)?.magicmarkets
  }

  getBetdexLink(fixtureId?: string): HouseEventLink | undefined {
    if (!fixtureId) return undefined
    return this.houseLinksByFixture.get(fixtureId)?.betdex
  }

  getFourcastersLink(fixtureId?: string): HouseEventLink | undefined {
    if (!fixtureId) return undefined
    return this.houseLinksByFixture.get(fixtureId)?.fourcasters
  }

  getBetionalLink(fixtureId?: string): HouseEventLink | undefined {
    if (!fixtureId) return undefined
    return this.houseLinksByFixture.get(fixtureId)?.betional
  }

  /** Busca no matches-links os links das casas dos jogos em cache ainda não consultados. */
  async enrichHouseLinks(endpoint: string, token: string): Promise<void> {
    if (this.houseLinksInflight) {
      await this.houseLinksInflight
    }
    this.houseLinksInflight = this.enrichHouseLinksInternal(endpoint, token)
    try {
      await this.houseLinksInflight
    } finally {
      this.houseLinksInflight = null
    }
  }

  private async enrichHouseLinksInternal(endpoint: string, token: string): Promise<void> {
    const pending = [...this.cachedGames, ...this.cachedUpcomingGames]
      .map((game) => game.fixtureId?.trim())
      .filter((id): id is string => Boolean(id))
      .filter((id) => !this.houseLinksChecked.has(id))

    const unique = [...new Set(pending)]
    if (unique.length === 0) return

    for (let i = 0; i < unique.length; i += HOUSE_LINKS_BATCH) {
      const batch = unique.slice(i, i + HOUSE_LINKS_BATCH)
      const result = await futoddsApi.fetchMatches(endpoint, token, {
        fixture_id: batch.join(',')
      })
      if (!result.ok || !result.response?.success) {
        logger.warning(
          `Futodds matches-links: ${result.error ?? 'falha ao buscar links das casas'}`,
          'FutoddsClient'
        )
        return
      }

      for (const [fixtureId, links] of extractHouseLinksByFixture(result.response)) {
        this.houseLinksByFixture.set(fixtureId, links)
      }
      for (const fixtureId of batch) this.houseLinksChecked.add(fixtureId)
    }
  }

  stopUpcomingPolling(): void {
    if (this.upcomingTimer) {
      clearInterval(this.upcomingTimer)
      this.upcomingTimer = undefined
    }
  }

  stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer)
      this.pollTimer = undefined
    }
    this.polling = false
    this.onDataCallback = undefined
  }
}

function extractMatchRows(response: FutoddsSuccessResponse | Record<string, unknown>): FutoddsSuccessResponse['data'] {
  const raw = response as Record<string, unknown>
  if (Array.isArray(raw.data)) return raw.data as FutoddsSuccessResponse['data']
  if (Array.isArray(raw.matches)) return raw.matches as FutoddsSuccessResponse['data']
  if (Array.isArray(raw.games)) return raw.games as FutoddsSuccessResponse['data']
  return []
}

export const futoddsClient = new FutoddsClient()
