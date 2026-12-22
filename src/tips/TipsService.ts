import { BrowserWindow } from 'electron'
import { logger } from '@logging/index'
import { storageManager } from '@storage/index'
import { futoddsClient } from '@futodds/index'
import type { Tip, TipSource } from '@bolt-types/index'
import { redactError } from '@secrets/redact'
import { parseValuebetCsv, tipIdentity } from './parseValuebetCsv'
import { isIncompleteTipUrl, redactTipUrl, splitUserInfo } from './tipUrl'

export const DEFAULT_TIP_POLL_SECONDS = 60
export const MIN_TIP_POLL_SECONDS = 15
export const MAX_TIP_POLL_SECONDS = 3600

const FETCH_TIMEOUT_MS = 30000

export interface TipSourceInput {
  id?: string
  label: string
  url: string
  enabled: boolean
  pollIntervalSeconds: number
}

function clampInterval(seconds: number): number {
  if (!Number.isFinite(seconds)) return DEFAULT_TIP_POLL_SECONDS
  return Math.min(MAX_TIP_POLL_SECONDS, Math.max(MIN_TIP_POLL_SECONDS, Math.round(seconds)))
}

function defaultLabelFromUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '') || 'CSV'
  } catch {
    return 'CSV'
  }
}

function validateUrl(url: string): string {
  const trimmed = url.trim()
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new Error('Informe uma URL válida de CSV')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('A URL do CSV precisa começar com http ou https')
  }
  return trimmed
}

function broadcastTipsUpdated(): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send('tips:updated')
  }
}

const PURGE_INTERVAL_MS = 15 * 60 * 1000

export class TipsService {
  private timers = new Map<string, ReturnType<typeof setInterval>>()
  private fetching = new Set<string>()
  private started = false
  private purgeTimer?: ReturnType<typeof setInterval>

  start(): void {
    if (this.started) {
      this.resyncTimers()
      return
    }
    this.started = true
    this.resyncTimers()
    void this.purgeExpiredTips(true)
    void this.disableTipsAlreadyUsedInBets()
    void this.refreshEnabledSources()
    this.purgeTimer = setInterval(() => {
      void this.purgeExpiredTips(true)
    }, PURGE_INTERVAL_MS)
    logger.info('Leitura de dicas CSV iniciada', 'TipsService')
  }

  stop(): void {
    for (const timer of this.timers.values()) clearInterval(timer)
    this.timers.clear()
    if (this.purgeTimer) {
      clearInterval(this.purgeTimer)
      this.purgeTimer = undefined
    }
    this.started = false
  }

  async listSources(): Promise<TipSource[]> {
    return storageManager.getTipSources()
  }

  async listTips(): Promise<Tip[]> {
    const names = await storageManager.getEventNameMap()
    const kickoffs = new Map<string, string>()
    for (const game of futoddsClient.getKnownGames()) {
      const id = String(game.id)
      names.set(id, `${game.homeTeam} x ${game.awayTeam}`)
      if (game.kickoffAt) kickoffs.set(id, game.kickoffAt)
    }
    const tips = await storageManager.getTips()
    return tips.map((tip) => {
      const eventId = String(tip.eventId)
      return {
        ...tip,
        eventId,
        eventName: names.get(eventId) ?? tip.eventName,
        eventKickoff: kickoffs.get(eventId)
      }
    })
  }

  async saveSource(input: TipSourceInput): Promise<TipSource> {
    const existing = input.id ? await storageManager.getTipSource(input.id) : null
    // The key of this address is not known any more: the other fields can be changed without it.
    const unchanged = existing?.urlState === 'missing' && input.url.trim() === existing.url
    const url = unchanged ? existing.url : validateUrl(input.url)
    if (!unchanged && isIncompleteTipUrl(input.url)) throw new Error('Informe a URL completa do CSV, com o token')
    const now = new Date().toISOString()
    const source: TipSource = {
      id: existing?.id ?? crypto.randomUUID(),
      label: input.label.trim() || defaultLabelFromUrl(url),
      url,
      enabled: input.enabled,
      pollIntervalSeconds: clampInterval(input.pollIntervalSeconds),
      lastFetchedAt: existing?.lastFetchedAt,
      lastError: existing?.lastError,
      lastTipCount: existing?.lastTipCount ?? 0,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      ...(unchanged ? { urlState: 'missing' as const } : {})
    }
    await storageManager.saveTipSource(source)
    this.scheduleSource(source)
    if (source.enabled) {
      await this.fetchSource(source.id)
    } else {
      broadcastTipsUpdated()
    }
    return (await storageManager.getTipSource(source.id)) ?? source
  }

  async deleteSource(id: string): Promise<void> {
    const timer = this.timers.get(id)
    if (timer) clearInterval(timer)
    this.timers.delete(id)
    await storageManager.deleteTipSource(id)
    broadcastTipsUpdated()
  }

  async refreshSource(id: string): Promise<void> {
    await this.fetchSource(id)
  }

  async setTipEnabled(id: string, enabled: boolean): Promise<void> {
    await storageManager.setTipEnabled(id, enabled)
    broadcastTipsUpdated()
  }

  async deleteTips(ids: string[]): Promise<number> {
    const count = await storageManager.deleteTips(ids)
    logger.info(`Dicas visíveis removidas: ${count}`, 'TipsService')
    broadcastTipsUpdated()
    return count
  }

  async disableTipAfterBet(id: string, eventName?: string): Promise<void> {
    await storageManager.setTipEnabled(id, false)
    const prefix = eventName?.trim() ? `${eventName.trim()} — ` : ''
    logger.info(`${prefix}Dica inativada após aposta: ${id}`, 'TipsService')
    broadcastTipsUpdated()
  }

  async disableTipsAlreadyUsedInBets(): Promise<number> {
    const disabled = await storageManager.disableTipsUsedInBets()
    if (disabled.length > 0) {
      logger.info(`Dicas inativadas porque já têm aposta: ${disabled.length}`, 'TipsService')
      broadcastTipsUpdated()
    }
    return disabled.length
  }

  async refreshEnabledSources(): Promise<void> {
    const sources = await storageManager.getTipSources()
    for (const source of sources.filter((item) => item.enabled)) {
      await this.fetchSource(source.id)
    }
  }

  private async purgeExpiredTips(broadcast: boolean): Promise<void> {
    const knownGames = futoddsClient.getKnownGames()
    if (knownGames.length > 0) {
      await storageManager.upsertGames(knownGames)
    }
    const kickoffs = new Map<string, string>()
    for (const game of knownGames) {
      if (game.kickoffAt) kickoffs.set(String(game.id), game.kickoffAt)
    }
    const removed = await storageManager.purgeExpiredTips(kickoffs)
    if (removed > 0) {
      logger.info(`Dicas removidas 5h após o horário da partida: ${removed}`, 'TipsService')
      if (broadcast) broadcastTipsUpdated()
    }
  }

  private resyncTimers(): void {
    for (const timer of this.timers.values()) clearInterval(timer)
    this.timers.clear()
    void storageManager.getTipSources().then((sources) => {
      for (const source of sources) this.scheduleSource(source)
    })
  }

  private scheduleSource(source: TipSource): void {
    const existing = this.timers.get(source.id)
    if (existing) clearInterval(existing)
    this.timers.delete(source.id)
    if (!this.started || !source.enabled) return
    const timer = setInterval(() => {
      void this.fetchSource(source.id)
    }, source.pollIntervalSeconds * 1000)
    this.timers.set(source.id, timer)
  }

  private async fetchSource(id: string): Promise<void> {
    if (this.fetching.has(id)) return
    const source = await storageManager.getTipSource(id)
    if (!source) return

    this.fetching.add(id)
    try {
      if (source.urlState === 'missing') throw new Error('URL incompleta: informe de novo a URL do CSV em Editar')
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
      const { url, authorization } = splitUserInfo(source.url)
      const response = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'text/csv,text/plain,*/*', ...(authorization ? { Authorization: authorization } : {}) },
        signal: controller.signal
      })
      clearTimeout(timeout)

      const text = await response.text()
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }

      const rows = parseValuebetCsv(text)
      const fetchedAt = new Date().toISOString()
      const tips: Tip[] = rows.map((row) => ({
        id: tipIdentity(row),
        sourceId: source.id,
        sourceLabel: source.label,
        provider: row.provider,
        marketType: row.marketType,
        selectionName: row.selectionName,
        eventId: row.eventId,
        price: row.price,
        side: row.side ?? 'BACK',
        fetchedAt,
        enabled: true
      }))

      await storageManager.replaceTipsForSource(source.id, tips)
      await this.purgeExpiredTips(false)
      await storageManager.saveTipSource({
        ...source,
        lastFetchedAt: fetchedAt,
        lastError: undefined,
        lastTipCount: tips.length,
        updatedAt: fetchedAt
      })
      this.scheduleSource({ ...source, lastFetchedAt: fetchedAt, lastTipCount: tips.length })
      logger.info(
        `Dicas atualizadas (${redactTipUrl(source.url)}): ${tips.length} linha(s)`,
        'TipsService'
      )
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'AbortError'
          ? 'Tempo esgotado ao ler o CSV'
          : redactError(err)
      const updatedAt = new Date().toISOString()
      await storageManager.saveTipSource({
        ...source,
        lastError: message,
        updatedAt
      })
      logger.warning(`Falha ao ler dicas (${redactTipUrl(source.url)}): ${message}`, 'TipsService')
    } finally {
      this.fetching.delete(id)
      broadcastTipsUpdated()
    }
  }
}

export const tipsService = new TipsService()
