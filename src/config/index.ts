import type { AppSettings, Bookmaker, OperationMode } from '@bolt-types/index'
import {
  betfairSiteFromUrl,
  DEFAULT_BETFAIR_EXCHANGE_URL,
  exchangeUrlForBetfairSite
} from '../betfair/betfairSite'
import { DEFAULT_TELEGRAM_MESSAGE_TEMPLATE } from '../telegram/telegramTemplate'

const FUTODDS_DEFAULT_ENDPOINT =
  'https://csv.futodds.com/functions/v1/matches-betfair-live'

export const FUTODDS_DEFAULT_UPCOMING_ENDPOINT =
  'https://csv.futodds.com/functions/v1/matches-betfair-upcoming'

export const FUTODDS_DEFAULT_LINKS_ENDPOINT =
  'https://csv.futodds.com/functions/v1/matches-links'

export const FUTODDS_UPCOMING_POLL_MS = 60 * 60 * 1000

/** The token never travels in the address (RC-B06): one left there by an old configuration is removed. */
export function withoutToken(endpoint: string): string {
  return endpoint
    .replace(/([?&])api_token=[^&#]*/gi, '$1')
    .replace(/&{2,}/g, '&')
    .replace('?&', '?')
    .replace(/[?&]+(?=#|$)/, '')
}

export function deriveUpcomingEndpoint(liveEndpoint: string): string {
  const stripped = withoutToken(liveEndpoint)
  if (stripped.includes('matches-betfair-live')) {
    return stripped.replace('matches-betfair-live', 'matches-betfair-upcoming')
  }
  return FUTODDS_DEFAULT_UPCOMING_ENDPOINT
}

export function deriveLinksEndpoint(liveEndpoint: string): string {
  const stripped = withoutToken(liveEndpoint)
  if (stripped.includes('matches-betfair-live')) {
    return stripped.replace('matches-betfair-live', 'matches-links')
  }
  return FUTODDS_DEFAULT_LINKS_ENDPOINT
}

export interface AppConfig {
  futoddsApiEndpoint: string
  futoddsUpcomingEndpoint: string
  futoddsPollInterval: number
  authRefreshInterval: number
  defaultOperationMode: OperationMode
  browserNetworkDebug: boolean
  betfairUrl: string
  appName: string
  appSubtitle: string
}

export const MAX_SIMULATION_LATENCY_MS = 10_000

const DEFAULT_SETTINGS: AppSettings = {
  futoddsPollInterval: 60000,
  authRefreshInterval: 300000,
  autoStartBot: false,
  defaultMode: 'SIMULATION',
  dailyLimit: 100,
  defaultStakePercent: 1,
  maxStake: 500,
  maxExposure: 1000,
  maxBetsPerGame: 1,
  maxSimultaneousBets: 5,
  maxDailyLoss: 1000,
  logLevel: 'INFO',
  browserNetworkDebug: false,
  betfairSite: betfairSiteFromUrl(process.env.BETFAIR_URL ?? DEFAULT_BETFAIR_EXCHANGE_URL),
  commissionRatesByBookmaker: {},
  commissionRatesByAccount: {},
  simulationLatencyMs: 0,
  betfairToMagicMarketMap: {},
  betfairToBetdexMarketMap: {},
  betfairToFourcastersMarketMap: {},
  betfairToGolazoMarketMap: {},
  telegramAlertsEnabled: false,
  telegramChatId: '',
  telegramMessageTemplate: DEFAULT_TELEGRAM_MESSAGE_TEMPLATE
}

function parseEnvInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback
  const parsed = Number.parseInt(value, 10)
  return Number.isFinite(parsed) ? parsed : fallback
}

function parseEnvBool(value: string | undefined, fallback: boolean): boolean {
  if (!value) return fallback
  return value.toLowerCase() === 'true' || value === '1'
}

export function loadConfig(): AppConfig {
  const endpoint =
    process.env.FUTODDS_API_ENDPOINT ??
    process.env.FUTODDS_AUTH_ENDPOINT ??
    process.env.FUTODDS_LIVE_ENDPOINT ??
    FUTODDS_DEFAULT_ENDPOINT

  return {
    futoddsApiEndpoint: withoutToken(endpoint),
    futoddsUpcomingEndpoint:
      withoutToken(process.env.FUTODDS_UPCOMING_ENDPOINT ?? deriveUpcomingEndpoint(endpoint)),
    futoddsPollInterval: parseEnvInt(process.env.FUTODDS_POLL_INTERVAL, 60000),
    authRefreshInterval: parseEnvInt(process.env.AUTH_REFRESH_INTERVAL, 300000),
    defaultOperationMode:
      (process.env.DEFAULT_OPERATION_MODE as OperationMode) ?? 'SIMULATION',
    browserNetworkDebug: parseEnvBool(process.env.BROWSER_NETWORK_DEBUG, false),
    betfairUrl: exchangeUrlForBetfairSite(
      betfairSiteFromUrl(process.env.BETFAIR_URL ?? DEFAULT_BETFAIR_EXCHANGE_URL)
    ),
    appName: 'OpenBot',
    appSubtitle: 'Assistente de Apostas'
  }
}

export function mergeSettingsWithDefaults(partial?: Partial<AppSettings>): AppSettings {
  const merged = { ...DEFAULT_SETTINGS, ...partial }
  const site = partial?.betfairSite
  merged.betfairSite = site === 'com' || site === 'br' ? site : DEFAULT_SETTINGS.betfairSite
  merged.commissionRatesByBookmaker = cleanCommissionRates(merged.commissionRatesByBookmaker)
  merged.commissionRatesByAccount = cleanAccountRates(merged.commissionRatesByAccount)
  const latency = merged.simulationLatencyMs
  merged.simulationLatencyMs = typeof latency === 'number' && Number.isFinite(latency)
    ? Math.min(MAX_SIMULATION_LATENCY_MS, Math.max(0, Math.round(latency))) : 0
  merged.betfairToMagicMarketMap = cleanMarketMap(merged.betfairToMagicMarketMap)
  merged.betfairToBetdexMarketMap = cleanMarketMap(merged.betfairToBetdexMarketMap)
  merged.betfairToFourcastersMarketMap = cleanMarketMap(merged.betfairToFourcastersMarketMap)
  merged.betfairToGolazoMarketMap = cleanMarketMap(merged.betfairToGolazoMarketMap)
  merged.telegramAlertsEnabled = Boolean(merged.telegramAlertsEnabled)
  merged.telegramChatId =
    typeof merged.telegramChatId === 'string' ? merged.telegramChatId.trim() : ''
  merged.telegramMessageTemplate =
    typeof merged.telegramMessageTemplate === 'string' && merged.telegramMessageTemplate.trim()
      ? merged.telegramMessageTemplate
      : DEFAULT_TELEGRAM_MESSAGE_TEMPLATE
  return merged
}

function cleanMarketMap(map: unknown): Record<string, string> {
  if (!map || typeof map !== 'object' || Array.isArray(map)) return {}
  return Object.fromEntries(
    Object.entries(map)
      .filter(
        ([key, value]) =>
          typeof key === 'string' &&
          typeof value === 'string' &&
          key.trim().length > 0 &&
          value.trim().length > 0
      )
      .map(([key, value]) => [key.trim(), String(value).trim()])
  )
}

export function getDefaultSettings(): AppSettings {
  return { ...DEFAULT_SETTINGS }
}

export const CONFIG_KEYS = {
  FUTODDS_API_ENDPOINT: 'FUTODDS_API_ENDPOINT',
  FUTODDS_UPCOMING_ENDPOINT: 'FUTODDS_UPCOMING_ENDPOINT',
  FUTODDS_POLL_INTERVAL: 'FUTODDS_POLL_INTERVAL',
  AUTH_REFRESH_INTERVAL: 'AUTH_REFRESH_INTERVAL',
  DEFAULT_OPERATION_MODE: 'DEFAULT_OPERATION_MODE',
  BROWSER_NETWORK_DEBUG: 'BROWSER_NETWORK_DEBUG',
  BETFAIR_URL: 'BETFAIR_URL'
} as const

const COMMISSION_BOOKMAKERS = new Set(['betfair', 'magicmarkets', 'betdex', 'fourcasters', 'golazo', 'betional', 'ex96'])
const isRate = (rate: unknown): rate is number => typeof rate === 'number' && Number.isFinite(rate) && rate >= 0 && rate <= 1

function cleanAccountRates(value: unknown): AppSettings['commissionRatesByAccount'] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return Object.fromEntries(Object.entries(value)
    .filter(([house, rates]) => COMMISSION_BOOKMAKERS.has(house) && rates && typeof rates === 'object' && !Array.isArray(rates))
    .map(([house, rates]) => [house, Object.fromEntries(Object.entries(rates as object).filter(([account, rate]) => account.trim() && isRate(rate)))]))
}

function cleanCommissionRates(value: unknown): Partial<Record<Bookmaker, number>> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const result: Partial<Record<Bookmaker, number>> = {}
  for (const [key, rate] of Object.entries(value)) {
    if (COMMISSION_BOOKMAKERS.has(key) && isRate(rate)) {
      result[key as Bookmaker] = rate
    }
  }
  return result
}
