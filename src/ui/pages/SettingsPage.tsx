import { useEffect, useMemo, useState } from 'react'
import type {
  AppSettings,
  BetfairBrowserStatus,
  BetfairSite,
  Bookmaker,
  CredentialInventory,
  CredentialStatus,
  RealGateState,
  SessionInfo
} from '@bolt-types/index'
import { listMarketOptionsForUi } from '@betfair/betfairMarketCatalog'
import { listMagicMarketOptionsForUi } from '@magicmarkets/magicMarketCatalog'
import { listBetdexMarketOptionsForUi } from '@betdex/betdexMarketCatalog'
import { listFourcastersMarketOptionsForUi } from '@fourcasters/fourcastersMarketCatalog'
import { FOURCASTERS_MIN_BOOK_COUNTERPART, FOURCASTERS_TAKER_COMMISSION } from '@fourcasters/fourcastersLimits'
import { FOURCASTERS_BRANDS, type FourcastersBrandId } from '@fourcasters/brands'
import { bookmakerLabel, currencyLabel, isFourcastersFamily } from '@bolt-types/houses'
import {
  DEFAULT_TELEGRAM_MESSAGE_TEMPLATE,
  TELEGRAM_TEMPLATE_PLACEHOLDERS
} from '@telegram/telegramTemplate'
import { BackupSection } from '../components/BackupSection'
import { NetworkRecorderPanel } from '../components/NetworkRecorderPanel'
import { CredentialHelp, credentialText, hasCredential } from '../components/CredentialInfo'
import './SettingsPage.css'
import './BetfairPage.css'

const BETFAIR_MARKET_OPTIONS = listMarketOptionsForUi()
const MAGIC_MARKET_OPTIONS = listMagicMarketOptionsForUi()
const BETDEX_MARKET_OPTIONS = listBetdexMarketOptionsForUi()
const FOURCASTERS_MARKET_OPTIONS = listFourcastersMarketOptionsForUi()

type MarketMapSettingKey =
  | 'betfairToMagicMarketMap'
  | 'betfairToBetdexMarketMap'
  | 'betfairToFourcastersMarketMap'
  | 'betfairToGolazoMarketMap'

function formatDateTime(value?: string): string {
  if (!value) return '—'
  return new Date(value).toLocaleString('pt-BR')
}

function defaultMappedKey(
  betfairKey: string,
  map: Record<string, string> | undefined,
  targetKeys: Set<string>
): string {
  const saved = map?.[betfairKey]?.trim()
  if (saved && targetKeys.has(saved)) return saved
  if (targetKeys.has(betfairKey)) return betfairKey
  return ''
}

function BetfairMarketMapEditor({
  map,
  settingKey,
  houseLabel,
  targetOptions,
  onSaved
}: {
  map: Record<string, string> | undefined
  settingKey: MarketMapSettingKey
  houseLabel: string
  targetOptions: Array<{ value: string; label: string }>
  onSaved: (next: AppSettings) => void
}) {
  const targetKeys = useMemo(() => new Set(targetOptions.map((item) => item.value)), [targetOptions])
  const [draft, setDraft] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {}
    for (const option of BETFAIR_MARKET_OPTIONS) {
      initial[option.value] = defaultMappedKey(option.value, map, targetKeys)
    }
    return initial
  })
  const [filter, setFilter] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const next: Record<string, string> = {}
    for (const option of BETFAIR_MARKET_OPTIONS) {
      next[option.value] = defaultMappedKey(option.value, map, targetKeys)
    }
    setDraft(next)
  }, [map, targetKeys])

  const visible = useMemo(() => {
    const query = filter.trim().toLowerCase()
    if (!query) return BETFAIR_MARKET_OPTIONS
    return BETFAIR_MARKET_OPTIONS.filter(
      (option) =>
        option.label.toLowerCase().includes(query) ||
        option.value.toLowerCase().includes(query)
    )
  }, [filter])

  const mappedCount = Object.values(draft).filter(Boolean).length

  const handleSave = async () => {
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      const nextMap: Record<string, string> = {}
      for (const [betfairKey, targetKey] of Object.entries(draft)) {
        if (targetKey && targetKeys.has(targetKey)) {
          nextMap[betfairKey] = targetKey
        }
      }
      const saved = await window.boltAPI.saveSettings({ [settingKey]: nextMap })
      onSaved(saved)
      setMessage(
        `${Object.keys(saved[settingKey] ?? {}).length} mercado(s) mapeado(s) para a ${houseLabel}.`
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  const fillSameKeys = () => {
    setDraft((prev) => {
      const next = { ...prev }
      for (const option of BETFAIR_MARKET_OPTIONS) {
        if (targetKeys.has(option.value)) next[option.value] = option.value
      }
      return next
    })
  }

  const clearAll = () => {
    setDraft((prev) => {
      const next: Record<string, string> = {}
      for (const key of Object.keys(prev)) next[key] = ''
      return next
    })
  }

  return (
    <div className="bolt-settings__mapping">
      <h4 className="bolt-settings__subtitle">Mapeamento de mercados (dicas CSV)</h4>
      <p className="bolt-settings__note bolt-settings__note--tight">
        As dicas importadas usam os nomes oficiais da Betfair. Aqui você indica o mercado
        equivalente na {houseLabel} (também pelo nome oficial do catálogo). Sem mapeamento,
        só funcionam as chaves idênticas nos dois catálogos.
      </p>
      <div className="bolt-settings__mapping-toolbar">
        <input
          type="search"
          className="bolt-settings__token-input"
          placeholder="Filtrar mercado Betfair…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <button type="button" className="bolt-settings__btn" onClick={fillSameKeys} disabled={saving}>
          Preencher iguais
        </button>
        <button type="button" className="bolt-settings__btn" onClick={clearAll} disabled={saving}>
          Limpar
        </button>
        <button
          type="button"
          className="bolt-settings__btn bolt-settings__btn--primary"
          onClick={() => void handleSave()}
          disabled={saving}
        >
          {saving ? 'Salvando…' : 'Salvar mapeamento'}
        </button>
      </div>
      <p className="bolt-settings__mapping-count">
        {mappedCount} de {BETFAIR_MARKET_OPTIONS.length} com destino {houseLabel}
        {filter.trim() ? ` · exibindo ${visible.length}` : ''}
      </p>
      <div className="bolt-settings__mapping-table-wrap">
        <table className="bolt-settings__mapping-table">
          <thead>
            <tr>
              <th>Mercado Betfair (oficial)</th>
              <th>Mercado {houseLabel} (oficial)</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((option) => (
              <tr key={option.value}>
                <td>
                  <span className="bolt-settings__mapping-label">{option.label}</span>
                  <code className="bolt-settings__mapping-key">{option.value}</code>
                </td>
                <td>
                  <select
                    className="bolt-settings__select bolt-settings__select--mapping"
                    value={draft[option.value] ?? ''}
                    disabled={saving}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, [option.value]: e.target.value }))
                    }
                  >
                    <option value="">— não mapear —</option>
                    {targetOptions.map((target) => (
                      <option key={target.value} value={target.value}>
                        {target.label}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && <p className="bolt-settings__feedback bolt-settings__feedback--error">{error}</p>}
      {message && <p className="bolt-settings__feedback">{message}</p>}
    </div>
  )
}

function MagicApiKeyFields({ onChange }: { onChange: () => void }) {
  const [apiKey, setApiKey] = useState('')
  const [status, setStatus] = useState<{ stored: boolean; connected: boolean; credential: CredentialStatus } | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loadStatus = async () => {
    setStatus(await window.boltAPI.getMagicApiStatus())
    onChange()
  }

  useEffect(() => {
    void loadStatus()
  }, [])

  const handleSave = async () => {
    const value = apiKey.trim()
    if (!value) {
      setError('Informe a chave da API Magic Markets.')
      setMessage(null)
      return
    }
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      const result = await window.boltAPI.storeMagicApiKey(value)
      if (!result.valid) {
        setError(result.error ?? 'Chave inválida.')
        await loadStatus()
        return
      }
      setApiKey('')
      await loadStatus()
      setMessage(`Chave verificada. O bot já pode operar nesta casa. ${result.notice ?? ''}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  const handleClear = async () => {
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      await window.boltAPI.clearMagicApiKey()
      setApiKey('')
      await loadStatus()
      setMessage('Chave removida.')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <label className="bolt-settings__label" htmlFor="magic-api-key">
        Chave da API
      </label>
      <div className="bolt-settings__token">
        <input
          id="magic-api-key"
          type="password"
          className="bolt-settings__token-input"
          placeholder={status?.stored ? 'Chave gravada — cole outra para substituir' : 'Cole a chave da API'}
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
        />
        <button type="button" className="bolt-settings__btn" onClick={() => void handleSave()} disabled={saving}>
          {saving ? 'Salvando...' : 'Salvar chave'}
        </button>
      </div>
      {error && <p className="bolt-settings__feedback bolt-settings__feedback--error">{error}</p>}
      {message && <p className="bolt-settings__feedback">{message}</p>}
      <div className="bolt-settings__grid">
        <div className="bolt-settings__item">
          <span className="bolt-settings__label">Chave gravada</span>
          <span className="bolt-settings__value">{credentialText(status?.credential)}</span>
        </div>
        <div className="bolt-settings__item">
          <span className="bolt-settings__label">API</span>
          <span className="bolt-settings__value">{status?.connected ? 'Conectada' : 'Desconectada'}</span>
        </div>
      </div>
      <CredentialHelp credential={status?.credential} />
      {hasCredential(status?.credential) && (
        <div className="bolt-settings__actions">
          <button type="button" className="bolt-settings__btn" onClick={() => void handleClear()} disabled={saving}>
            Remover chave
          </button>
        </div>
      )}
    </>
  )
}

function BetdexCredentialFields({ onChange }: { onChange: () => void }) {
  const [walletId, setWalletId] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [status, setStatus] = useState<{
    stored: boolean
    credential: CredentialStatus
    connected: boolean
    walletId: string | null
  } | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loadStatus = async () => {
    setStatus(await window.boltAPI.getBetdexApiStatus())
    onChange()
  }

  useEffect(() => {
    void loadStatus()
  }, [])

  const handleSave = async () => {
    if (!walletId.trim() || !apiKey.trim()) {
      setError('Informe o Wallet ID e a API Key da BetDEX.')
      setMessage(null)
      return
    }
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      const result = await window.boltAPI.storeBetdexCredentials(walletId.trim(), apiKey.trim())
      if (!result.valid) {
        setError(result.error ?? 'Credenciais inválidas.')
        await loadStatus()
        return
      }
      setWalletId('')
      setApiKey('')
      await loadStatus()
      setMessage(`Credenciais verificadas. O bot já pode operar nesta casa. ${result.notice ?? ''}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  const handleClear = async () => {
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      await window.boltAPI.clearBetdexCredentials()
      await loadStatus()
      setMessage('Credenciais removidas.')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <label className="bolt-settings__label" htmlFor="betdex-wallet-id">
        Wallet ID
      </label>
      <div className="bolt-settings__token">
        <input
          id="betdex-wallet-id"
          type="text"
          autoComplete="off"
          spellCheck={false}
          className="bolt-settings__token-input"
          placeholder={status?.stored ? 'Gravado — cole outro para substituir' : '01K...-User-123'}
          value={walletId}
          onChange={(e) => setWalletId(e.target.value)}
        />
      </div>
      <label className="bolt-settings__label" htmlFor="betdex-api-key">
        API Key
      </label>
      <div className="bolt-settings__token">
        <input
          id="betdex-api-key"
          type="password"
          className="bolt-settings__token-input"
          placeholder={status?.stored ? 'Gravada — cole outra para substituir' : 'Cole a API Key'}
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
        />
        <button type="button" className="bolt-settings__btn" onClick={() => void handleSave()} disabled={saving}>
          {saving ? 'Verificando...' : 'Verificar e salvar'}
        </button>
      </div>
      {error && <p className="bolt-settings__feedback bolt-settings__feedback--error">{error}</p>}
      {message && <p className="bolt-settings__feedback">{message}</p>}
      <div className="bolt-settings__grid">
        <div className="bolt-settings__item">
          <span className="bolt-settings__label">Credenciais gravadas</span>
          <span className="bolt-settings__value">
            {credentialText(status?.credential)}{status?.walletId ? ` · ${status.walletId}` : ''}
          </span>
        </div>
        <div className="bolt-settings__item">
          <span className="bolt-settings__label">API</span>
          <span className="bolt-settings__value">{status?.connected ? 'Conectada' : 'Desconectada'}</span>
        </div>
      </div>
      <CredentialHelp credential={status?.credential} />
      {hasCredential(status?.credential) && (
        <div className="bolt-settings__actions">
          <button type="button" className="bolt-settings__btn" onClick={() => void handleClear()} disabled={saving}>
            Remover credenciais
          </button>
        </div>
      )}
    </>
  )
}

function TelegramAlertsSection({
  settings,
  onCredentialChange,
  onSettingsChange
}: {
  settings: AppSettings
  onCredentialChange: () => void
  onSettingsChange: (next: AppSettings) => void
}) {
  const [token, setToken] = useState('')
  const [chatId, setChatId] = useState(settings.telegramChatId ?? '')
  const [template, setTemplate] = useState(
    settings.telegramMessageTemplate || DEFAULT_TELEGRAM_MESSAGE_TEMPLATE
  )
  const [enabled, setEnabled] = useState(Boolean(settings.telegramAlertsEnabled))
  const [credential, setCredential] = useState<CredentialStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setChatId(settings.telegramChatId ?? '')
    setTemplate(settings.telegramMessageTemplate || DEFAULT_TELEGRAM_MESSAGE_TEMPLATE)
    setEnabled(Boolean(settings.telegramAlertsEnabled))
  }, [settings.telegramChatId, settings.telegramMessageTemplate, settings.telegramAlertsEnabled])

  useEffect(() => {
    void window.boltAPI.getTelegramStatus().then((status) => setCredential(status.credential))
  }, [])

  const persist = async (partial: Partial<AppSettings>) => {
    const saved = await window.boltAPI.saveSettings(partial)
    onSettingsChange(saved)
    return saved
  }

  const handleSaveToken = async () => {
    if (!token.trim()) {
      setError('Informe o token do bot Telegram.')
      setMessage(null)
      return
    }
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      const result = await window.boltAPI.storeTelegramBotToken(token.trim())
      if (!result.valid) {
        setError(result.error ?? 'Não foi possível salvar o token.')
        return
      }
      setToken('')
      setCredential((await window.boltAPI.getTelegramStatus()).credential)
      onCredentialChange()
      setMessage(result.notice ?? 'Token do bot Telegram salvo (criptografado).')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const handleClearToken = async () => {
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      await window.boltAPI.clearTelegramBotToken()
      setCredential((await window.boltAPI.getTelegramStatus()).credential)
      onCredentialChange()
      setMessage('Token do Telegram removido.')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const handleSaveConfig = async () => {
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      await persist({
        telegramAlertsEnabled: enabled,
        telegramChatId: chatId.trim(),
        telegramMessageTemplate: template.trim() || DEFAULT_TELEGRAM_MESSAGE_TEMPLATE
      })
      setMessage('Configuração do Telegram salva.')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const handleTest = async () => {
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      await persist({
        telegramAlertsEnabled: enabled,
        telegramChatId: chatId.trim(),
        telegramMessageTemplate: template.trim() || DEFAULT_TELEGRAM_MESSAGE_TEMPLATE
      })
      const result = await window.boltAPI.sendTelegramTestMessage()
      if (!result.ok) {
        setError(result.error ?? 'Falha ao enviar a mensagem de teste.')
        return
      }
      setMessage('Mensagem de teste enviada no Telegram.')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="bolt-settings__section">
      <h3>Telegram</h3>
      <p className="bolt-settings__note">
        Quando o bot registra uma aposta (simulação ou real), envia uma mensagem para o chat
        configurado. O token do bot só é gravado com a proteção do sistema; chat id e o modelo da
        mensagem ficam nas configurações da casa ativa.
      </p>
      <label className="bolt-settings__check">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
          disabled={busy}
        />
        Ativar alertas de aposta
      </label>
      <label className="bolt-settings__label" htmlFor="telegram-token">
        Token do bot
      </label>
      <div className="bolt-settings__token">
        <input
          id="telegram-token"
          type="password"
          className="bolt-settings__token-input"
          placeholder={hasCredential(credential) ? 'Token presente — cole outro para substituir' : 'Token do BotFather'}
          value={token}
          onChange={(e) => setToken(e.target.value)}
          disabled={busy}
        />
        <button type="button" className="bolt-settings__btn" onClick={handleSaveToken} disabled={busy}>
          Salvar token
        </button>
        {hasCredential(credential) ? (
          <button type="button" className="bolt-settings__btn" onClick={handleClearToken} disabled={busy}>
            Remover
          </button>
        ) : null}
      </div>
      <p className="bolt-settings__note">Token gravado: {credentialText(credential)}</p>
      <CredentialHelp credential={credential} />
      <label className="bolt-settings__label" htmlFor="telegram-chat">
        Chat id
      </label>
      <input
        id="telegram-chat"
        type="text"
        className="bolt-settings__token-input"
        placeholder="Ex.: 123456789 ou -100…"
        value={chatId}
        onChange={(e) => setChatId(e.target.value)}
        disabled={busy}
      />
      <label className="bolt-settings__label" htmlFor="telegram-template">
        Modelo da mensagem
      </label>
      <textarea
        id="telegram-template"
        className="bolt-settings__textarea"
        rows={8}
        value={template}
        onChange={(e) => setTemplate(e.target.value)}
        disabled={busy}
      />
      <p className="bolt-settings__note bolt-settings__note--tight">
        Placeholders:{' '}
        {TELEGRAM_TEMPLATE_PLACEHOLDERS.map((name) => `{{${name}}}`).join(', ')}
      </p>
      <div className="bolt-settings__actions">
        <button type="button" className="bolt-settings__btn" onClick={handleSaveConfig} disabled={busy}>
          Salvar configuração
        </button>
        <button type="button" className="bolt-settings__btn" onClick={handleTest} disabled={busy}>
          Enviar mensagem de teste
        </button>
      </div>
      {error ? <p className="bolt-settings__feedback bolt-settings__feedback--error">{error}</p> : null}
      {message ? <p className="bolt-settings__feedback">{message}</p> : null}
    </section>
  )
}

function FourcastersCredentialFields({ brand, onChange }: { brand: FourcastersBrandId; onChange: () => void }) {
  const label = FOURCASTERS_BRANDS[brand].label
  const [apiKey, setApiKey] = useState('')
  const [status, setStatus] = useState<{
    stored: boolean
    credential: CredentialStatus
    connected: boolean
    keyId: string | null
    username: string | null
  } | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loadStatus = async () => {
    setStatus(await window.boltAPI.getFourcastersApiStatus(brand))
    onChange()
  }

  useEffect(() => {
    void loadStatus()
  }, [brand])

  const handleSave = async () => {
    const trimmed = apiKey.trim()
    if (!trimmed) {
      setError(`Informe a API Key da ${label}.`)
      setMessage(null)
      return
    }
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      const result = await window.boltAPI.storeFourcastersCredentials(brand, trimmed)
      if (!result.valid) {
        setError(result.error ?? 'API Key recusada.')
        await loadStatus()
        return
      }
      setApiKey('')
      await loadStatus()
      setMessage(`API Key verificada. O bot já pode operar nesta casa. ${result.notice ?? ''}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  const handleClear = async () => {
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      await window.boltAPI.clearFourcastersCredentials(brand)
      await loadStatus()
      setMessage('Credenciais removidas.')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  const storedDetail = status?.keyId
    ? ` · ${status.keyId}`
    : status?.username
      ? ` · ${status.username} (login legado — cole uma API Key para substituir)`
      : ''

  return (
    <>
      <label className="bolt-settings__label" htmlFor="fourcasters-apikey">
        API Key ({label})
      </label>
      <div className="bolt-settings__token">
        <input
          id="fourcasters-apikey"
          type="password"
          autoComplete="off"
          spellCheck={false}
          className="bolt-settings__token-input"
          placeholder={status?.stored ? 'Gravada — cole outra chave para substituir' : `4ck_... (API Key da ${label})`}
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
        />
        <button type="button" className="bolt-settings__btn" onClick={() => void handleSave()} disabled={saving}>
          {saving ? 'Verificando...' : 'Verificar e salvar'}
        </button>
      </div>
      <p className="bolt-settings__note">
        Gere a chave em Minha Conta → Segurança → API Keys no site da {label}. A chave só é gravada
        com a proteção do sistema e pode ser revogada a qualquer momento pela conta. Só o Key ID público
        (4ck_XXXXXXXX) é mostrado aqui.
      </p>
      {error && <p className="bolt-settings__feedback bolt-settings__feedback--error">{error}</p>}
      {message && <p className="bolt-settings__feedback">{message}</p>}
      <div className="bolt-settings__grid">
        <div className="bolt-settings__item">
          <span className="bolt-settings__label">Credenciais gravadas</span>
          <span className="bolt-settings__value">{credentialText(status?.credential)}{storedDetail}</span>
        </div>
        <div className="bolt-settings__item">
          <span className="bolt-settings__label">API</span>
          <span className="bolt-settings__value">{status?.connected ? 'Conectada' : 'Desconectada'}</span>
        </div>
      </div>
      <CredentialHelp credential={status?.credential} />
      {hasCredential(status?.credential) && (
        <div className="bolt-settings__actions">
          <button type="button" className="bolt-settings__btn" onClick={() => void handleClear()} disabled={saving}>
            Remover credenciais
          </button>
        </div>
      )}
    </>
  )
}

/** 0.07 * 100 is 7.000000000000001. */
const ratePercent = (rate: number): string => String(Number((rate * 100).toFixed(6)))
const shortAccount = (account: string): string => (account.length > 12 ? `${account.slice(0, 5)}…${account.slice(-5)}` : account)

function SimulationLatencySection({ settings, onSettingsChange }: { settings: AppSettings; onSettingsChange: (next: AppSettings) => void }) {
  const [value, setValue] = useState(String(settings.simulationLatencyMs))
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => setValue(String(settings.simulationLatencyMs)), [settings.simulationLatencyMs])

  const handleSave = async () => {
    setMessage(null)
    setError(null)
    try {
      const parsed = Number(value)
      if (!value.trim() || !Number.isInteger(parsed) || parsed < 0 || parsed > 10000) {
        throw new Error('La latenza deve essere un numero intero tra 0 e 10000 ms.')
      }
      onSettingsChange(await window.boltAPI.saveSettings({ simulationLatencyMs: parsed }))
      setMessage(`Latenza salvata: ${parsed} ms.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <section className="bolt-settings__section">
      <h3>Latenza della simulazione</h3>
      <p className="bolt-settings__note">
        Attesa fissa prima di abbinare un ordine simulato: i prezzi si rileggono dopo l'attesa. Si somma al ritardo degli ordini dal vivo,
        quando la casa lo pubblica (Betfair, BetDEX, 4casters, Golazo, Betional). 96EX e Magic Markets non lo pubblicano: lì non è simulato,
        e l'ordine lo segnala. Se la casa indica un ritardo non leggibile o oltre 30 secondi, l'ordine simulato è rifiutato.
      </p>
      <label className="bolt-settings__label" htmlFor="sim-latency">Latenza (ms)</label>
      <div className="bolt-settings__token">
        <input
          id="sim-latency"
          type="number"
          min="0"
          max="10000"
          step="100"
          className="bolt-settings__token-input"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        <button type="button" className="bolt-settings__btn bolt-settings__btn--primary" onClick={() => void handleSave()}>
          Salva latenza
        </button>
      </div>
      {error && <p className="bolt-settings__feedback bolt-settings__feedback--error">{error}</p>}
      {message && <p className="bolt-settings__feedback">{message}</p>}
    </section>
  )
}

function CommissionRateSection({
  bookmaker,
  settings,
  onSettingsChange
}: {
  bookmaker: Bookmaker
  settings: AppSettings
  onSettingsChange: (next: AppSettings) => void
}) {
  const [currentAccount, setCurrentAccount] = useState<string | null>(null)
  /** '' = the rate of the bookmaker, default of every account. */
  const [account, setAccount] = useState('')
  const accountRates = settings.commissionRatesByAccount?.[bookmaker] ?? {}
  const accounts = [...new Set([...(currentAccount ? [currentAccount] : []), ...Object.keys(accountRates)])]
  const defaultRate = settings.commissionRatesByBookmaker?.[bookmaker]
  const savedRate = account ? accountRates[account] : defaultRate
  const [percent, setPercent] = useState(savedRate === undefined ? '' : ratePercent(savedRate))
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setAccount('')
    void window.boltAPI.getCommissionAccount().then(setCurrentAccount, () => setCurrentAccount(null))
  }, [bookmaker])

  useEffect(() => {
    setPercent(savedRate === undefined ? '' : ratePercent(savedRate))
  }, [bookmaker, account, savedRate])

  const handleSave = async () => {
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      const nextRates: Record<string, number> = { ...(account ? accountRates : settings.commissionRatesByBookmaker ?? {}) }
      const key = account || bookmaker
      const value = percent.trim()
      if (!value) {
        delete nextRates[key]
      } else {
        const parsed = Number(value)
        if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
          throw new Error('La commissione deve essere compresa tra 0 e 100%.')
        }
        nextRates[key] = parsed / 100
      }
      const saved = await window.boltAPI.saveSettings(account
        ? { commissionRatesByAccount: { ...(settings.commissionRatesByAccount ?? {}), [bookmaker]: nextRates } }
        : { commissionRatesByBookmaker: nextRates })
      onSettingsChange(saved)
      setMessage(value
        ? `Commissione ${bookmakerLabel(bookmaker)} salvata: ${Number(value).toFixed(2)}%.`
        : account ? 'Commissione del conto rimossa: vale quella predefinita.' : 'Commissione rimossa. I profitti SIM positivi resteranno in attesa finché non sarà configurata una percentuale verificata.')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="bolt-settings__section">
      <h3>Commissione per la simulazione</h3>
      <p className="bolt-settings__note">
        Inserisci la commissione effettiva del conto {bookmakerLabel(bookmaker)}, verificata sul sito o nella documentazione del provider.
        Il valore non viene dedotto automaticamente e non si presume mai 0%: se resta vuoto, i profitti SIM positivi non vengono liquidati come netti.
        Perdite e risultati pari a zero non richiedono una commissione.
        {bookmaker === 'magicmarkets' && ' Magic Markets dichiara 0% nei Termini (11.1): inseriscilo se vale per il tuo conto.'}
      </p>
      {accounts.length > 0 && (
        <>
          <label className="bolt-settings__label" htmlFor="sim-commission-account">Vale per</label>
          <div className="bolt-settings__token">
            <select
              id="sim-commission-account"
              className="bolt-settings__token-input"
              value={account}
              onChange={(event) => setAccount(event.target.value)}
              disabled={saving}
            >
              <option value="">Tutti i conti (predefinita): {defaultRate === undefined ? 'non impostata' : `${ratePercent(defaultRate)}%`}</option>
              {accounts.map((item) => (
                <option key={item} value={item}>
                  Conto {shortAccount(item)}{item === currentAccount ? ' (in uso)' : ''}: {accountRates[item] === undefined ? 'usa la predefinita' : `${ratePercent(accountRates[item])}%`}
                </option>
              ))}
            </select>
          </div>
        </>
      )}
      <label className="bolt-settings__label" htmlFor="sim-commission-rate">
        Commissione {bookmakerLabel(bookmaker)} (%)
      </label>
      <div className="bolt-settings__token">
        <input
          id="sim-commission-rate"
          type="number"
          min="0"
          max="100"
          step="0.01"
          className="bolt-settings__token-input"
          placeholder="Lascia vuoto se non verificata"
          value={percent}
          onChange={(event) => setPercent(event.target.value)}
          disabled={saving}
        />
        <button type="button" className="bolt-settings__btn bolt-settings__btn--primary" onClick={() => void handleSave()} disabled={saving}>
          {saving ? 'Salvando...' : 'Salva commissione'}
        </button>
      </div>
      {error && <p className="bolt-settings__feedback bolt-settings__feedback--error">{error}</p>}
      {message && <p className="bolt-settings__feedback">{message}</p>}
    </section>
  )
}

const LIVE_PHRASE = 'ATIVAR LIVE'

/** RC-B03: LIVE is OFF by default; the main process checks the typed phrase again. */
function LiveGateSection({ gate, onChange }: { gate: RealGateState; onChange: (gate: RealGateState) => void }) {
  const [phrase, setPhrase] = useState('')
  const [error, setError] = useState<string | null>(null)

  const change = async (enabled: boolean) => {
    setError(null)
    try {
      onChange(await window.boltAPI.setLive(enabled, phrase))
      setPhrase('')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <section className="bolt-settings__section">
      <h3>LIVE: {gate.live ? 'ativado' : 'desativado'}</h3>
      <p className="bolt-settings__note">
        Com o LIVE desativado nenhuma ordem real é enviada. Ativá-lo não muda o modo: o modo Real ainda precisa ser
        escolhido e confirmado a cada sessão, e o bot nunca inicia sozinho em Real.
      </p>
      {gate.live ? (
        <button type="button" className="bolt-settings__btn" onClick={() => void change(false)}>
          Desativar LIVE
        </button>
      ) : (
        <>
          <label className="bolt-settings__label" htmlFor="live-phrase">
            Para ativar, digite {LIVE_PHRASE}
          </label>
          <div className="bolt-settings__token">
            <input
              id="live-phrase"
              className="bolt-settings__token-input"
              value={phrase}
              autoComplete="off"
              onChange={(event) => setPhrase(event.target.value)}
            />
            <button
              type="button"
              className="bolt-settings__btn"
              disabled={phrase !== LIVE_PHRASE}
              onClick={() => void change(true)}
            >
              Ativar LIVE (dinheiro real)
            </button>
          </div>
        </>
      )}
      {error && <p role="alert" className="bolt-settings__feedback bolt-settings__feedback--error">{error}</p>}
    </section>
  )
}

export function SettingsPage({
  bookmaker,
  realGate,
  onRealGateChange
}: {
  bookmaker: Bookmaker
  realGate: RealGateState
  onRealGateChange: (gate: RealGateState) => void
}) {
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [session, setSession] = useState<SessionInfo | null>(null)
  const [betfairStatus, setBetfairStatus] = useState<BetfairBrowserStatus | null>(null)
  const [betionalStatus, setBetionalStatus] = useState<BetfairBrowserStatus | null>(null)
  const [ex96Status, setEx96Status] = useState<BetfairBrowserStatus | null>(null)
  const [config, setConfig] = useState<{
    futoddsApiEndpoint: string
    futoddsUpcomingEndpoint: string
    betfairUrl: string
  } | null>(
    null
  )
  const [refreshing, setRefreshing] = useState(false)
  const [refreshMessage, setRefreshMessage] = useState<string | null>(null)
  const [credentials, setCredentials] = useState<CredentialInventory | null>(null)
  const [token, setToken] = useState('')
  const [savingToken, setSavingToken] = useState(false)
  const [tokenMessage, setTokenMessage] = useState<string | null>(null)
  const [tokenError, setTokenError] = useState<string | null>(null)
  const [savingSite, setSavingSite] = useState(false)

  const loadCredentials = () => {
    void window.boltAPI.getCredentials().then(setCredentials)
  }

  const loadData = async () => {
    const [s, sess, cfg, bf, bn, ex, cred] = await Promise.all([
      window.boltAPI.getSettings(),
      window.boltAPI.getSession(),
      window.boltAPI.getConfig(),
      window.boltAPI.getBetfairStatus(),
      window.boltAPI.getBetionalStatus(),
      window.boltAPI.getEx96Status(),
      window.boltAPI.getCredentials()
    ])
    setSettings(s)
    setSession(sess)
    setConfig(cfg)
    setBetfairStatus(bf)
    setBetionalStatus(bn)
    setEx96Status(ex)
    setCredentials(cred)
  }

  useEffect(() => {
    loadData()
    const unsub = window.boltAPI.onBetfairStatus(setBetfairStatus)
    const unsubBetional = window.boltAPI.onBetionalStatus(setBetionalStatus)
    const unsubEx96 = window.boltAPI.onEx96Status(setEx96Status)
    return () => {
      unsub()
      unsubBetional()
      unsubEx96()
    }
  }, [])

  const handleRefreshAuth = async () => {
    setRefreshing(true)
    setRefreshMessage(null)
    try {
      const result = await window.boltAPI.refreshAuth()
      await loadData()
      if (result.valid) {
        setRefreshMessage('Autorização atualizada com sucesso.')
      } else {
        setRefreshMessage(result.error ?? 'Falha na revalidação.')
      }
    } catch (err) {
      setRefreshMessage(String(err))
    } finally {
      setRefreshing(false)
    }
  }

  const handleSaveToken = async () => {
    const value = token.trim()
    if (!value) {
      setTokenError('Informe o token Futodds.')
      setTokenMessage(null)
      return
    }

    setSavingToken(true)
    setTokenError(null)
    setTokenMessage(null)
    try {
      const result = await window.boltAPI.validateToken(value)
      if (!result.valid || !result.authorizedForOpenBot) {
        setTokenError(result.error ?? 'Token inválido ou não autorizado.')
        return
      }
      const saved = await window.boltAPI.storeToken(value)
      if (!saved.success) {
        setTokenError(saved.error ?? 'Token não salvo.')
        return
      }
      setToken('')
      await loadData()
      setTokenMessage(`Token aceito. O OpenBot já pode buscar os jogos. ${saved.notice ?? ''}`)
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : String(err))
    } finally {
      setSavingToken(false)
    }
  }

  const handleClearToken = async () => {
    setSavingToken(true)
    setTokenError(null)
    setTokenMessage(null)
    try {
      await window.boltAPI.clearAuth()
      setToken('')
      await loadData()
      setTokenMessage('Token removido.')
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : String(err))
    } finally {
      setSavingToken(false)
    }
  }

  const handleBetfairSite = async (site: BetfairSite) => {
    if (!settings || site === settings.betfairSite) return
    setSavingSite(true)
    setRefreshMessage(null)
    try {
      const saved = await window.boltAPI.saveSettings({ betfairSite: site })
      setSettings(saved)
      const cfg = await window.boltAPI.getConfig()
      setConfig(cfg)
      setRefreshMessage(
        site === 'com'
          ? 'Site alterado para betfair.com. Faça login de novo no Chrome para usar esse domínio.'
          : 'Site alterado para betfair.bet.br. Faça login de novo no Chrome para usar esse domínio.'
      )
    } catch (err) {
      setRefreshMessage(err instanceof Error ? err.message : String(err))
    } finally {
      setSavingSite(false)
    }
  }

  const handleCheckBetional = async () => {
    setRefreshing(true)
    try {
      await window.boltAPI.checkBetionalSession()
      await loadData()
      setRefreshMessage('Sessão Betional verificada.')
    } finally {
      setRefreshing(false)
    }
  }

  const handleCheckEx96 = async () => {
    setRefreshing(true)
    try {
      await window.boltAPI.checkEx96Session()
      await loadData()
      setRefreshMessage('Sessão 96EX verificada.')
    } finally {
      setRefreshing(false)
    }
  }

  const handleCheckBetfair = async () => {
    setRefreshing(true)
    try {
      const checked = await window.boltAPI.checkBetfairSession()
      await loadData()
      setRefreshMessage(
        checked === 'error' ? 'Sessão Betfair não confirmada — veja a mensagem de status.' : 'Sessão Betfair verificada.'
      )
    } finally {
      setRefreshing(false)
    }
  }

  if (!settings || !session || !config) {
    return <div className="bolt-placeholder-card">Carregando configurações...</div>
  }

  const betfairLabel =
    betfairStatus?.status === 'connected'
      ? 'Conectado'
      : betfairStatus?.status === 'expired'
        ? 'Sessão expirada'
        : betfairStatus?.status === 'connecting'
          ? 'Conectando'
          : betfairStatus?.status === 'error'
            ? 'Erro'
            : 'Desconectado'

  const learning = (house: string) => (
    <div className="bolt-settings__learning">
      <h4 className="bolt-settings__subtitle">Modo aprendizado</h4>
      <p className="bolt-settings__note bolt-settings__note--tight">
        Desligado até você iniciar. Grava o tráfego da aba da {house} no Chrome para diagnóstico; senhas, cookies,
        tokens e dados da conta ficam mascarados. No disco ficam no máximo 10 gravações, por 14 dias.
      </p>
      <NetworkRecorderPanel key={house} house={house} roomy />
    </div>
  )

  return (
    <div className="bolt-settings">
      <section className="bolt-settings__section">
        <h3>Configurações gerais</h3>
        <div className="bolt-settings__grid">
          <div className="bolt-settings__item">
            <span className="bolt-settings__label">Intervalo Futodds</span>
            <span className="bolt-settings__value">{settings.futoddsPollInterval / 1000}s</span>
          </div>
          <div className="bolt-settings__item">
            <span className="bolt-settings__label">Revalidação token</span>
            <span className="bolt-settings__value">{settings.authRefreshInterval / 1000}s</span>
          </div>
          <div className="bolt-settings__item">
            <span className="bolt-settings__label">Modo padrão</span>
            <span className="bolt-settings__value">{settings.defaultMode}</span>
          </div>
          <div className="bolt-settings__item">
            <span className="bolt-settings__label">Limite diário</span>
            <span className="bolt-settings__value">{settings.dailyLimit} apostas</span>
          </div>
          <div className="bolt-settings__item">
            <span className="bolt-settings__label">Stake máxima</span>
            <span className="bolt-settings__value">
              {currencyLabel(bookmaker)} {settings.maxStake}
            </span>
          </div>
          <div className="bolt-settings__item">
            <span className="bolt-settings__label">Exposição máxima</span>
            <span className="bolt-settings__value">
              {currencyLabel(bookmaker)} {settings.maxExposure}
            </span>
          </div>
          <div className="bolt-settings__item">
            <span className="bolt-settings__label">Perda diária máxima</span>
            <span className="bolt-settings__value">
              {currencyLabel(bookmaker)} {settings.maxDailyLoss}
            </span>
          </div>
          <div className="bolt-settings__item">
            <span className="bolt-settings__label">Apostas por estratégia, jogo e mercado</span>
            <span className="bolt-settings__value">
              {settings.maxBetsPerGame}
            </span>
          </div>
          <div className="bolt-settings__item">
            <span className="bolt-settings__label">Apostas abertas por estratégia</span>
            <span className="bolt-settings__value">
              {settings.maxSimultaneousBets}
            </span>
          </div>
        </div>
      </section>

      <LiveGateSection gate={realGate} onChange={onRealGateChange} />

      <section className="bolt-settings__section">
        <h3>Futodds</h3>
        <label className="bolt-settings__label" htmlFor="futodds-token">
          Token Futodds
        </label>
        <div className="bolt-settings__token">
          <input
            id="futodds-token"
            type="password"
            className="bolt-settings__token-input"
            placeholder={
              session.tokenStored
                ? 'Token salvo — cole outro para substituir'
                : 'Cole seu token aqui'
            }
            value={token}
            onChange={(e) => setToken(e.target.value)}
            autoComplete="off"
            disabled={savingToken}
          />
          <button
            type="button"
            className="bolt-settings__btn bolt-settings__btn--primary"
            onClick={handleSaveToken}
            disabled={savingToken}
          >
            {savingToken ? 'Salvando...' : 'Salvar token'}
          </button>
        </div>
        {tokenError && <p className="bolt-settings__feedback bolt-settings__feedback--error">{tokenError}</p>}
        {tokenMessage && <p className="bolt-settings__feedback">{tokenMessage}</p>}
        <div className="bolt-settings__grid">
          <div className="bolt-settings__item">
            <span className="bolt-settings__label">Status do token</span>
            <span className="bolt-settings__value">
              {session.authorized
                ? 'Autorizado'
                : session.suspended
                  ? 'Verificação suspensa (falha temporária): nenhuma nova aposta'
                  : 'Não autorizado'}
            </span>
          </div>
          <div className="bolt-settings__item">
            <span className="bolt-settings__label">Token armazenado</span>
            <span className="bolt-settings__value">
              {credentialText(credentials?.futodds)}
            </span>
          </div>
          <div className="bolt-settings__item">
            <span className="bolt-settings__label">Última validação</span>
            <span className="bolt-settings__value">{formatDateTime(session.lastValidatedAt)}</span>
          </div>
        </div>
        <CredentialHelp credential={credentials?.futodds} />
        <div className="bolt-settings__endpoint">
          <span>Jogos ao vivo:</span>
          <code>{config.futoddsApiEndpoint}</code>
        </div>
        <div className="bolt-settings__endpoint">
          <span>Jogos futuros:</span>
          <code>{config.futoddsUpcomingEndpoint}</code>
        </div>
        <div className="bolt-settings__actions">
          <button
            className="bolt-settings__btn"
            onClick={handleRefreshAuth}
            disabled={refreshing || savingToken || !session.tokenStored}
          >
            {refreshing ? 'Atualizando...' : 'Atualizar autorização'}
          </button>
          {hasCredential(credentials?.futodds) && (
            <button
              type="button"
              className="bolt-settings__btn"
              onClick={handleClearToken}
              disabled={savingToken || refreshing}
            >
              Remover token
            </button>
          )}
        </div>
      </section>

      {credentials && (
        <section className="bolt-settings__section">
          <h3>Credenciais neste computador</h3>
          <p className="bolt-settings__note">
            {credentials.protected
              ? 'As credenciais são gravadas com a proteção do sistema.'
              : 'Este computador não tem armazenamento seguro: o OpenBot não grava credenciais em disco. Veja docs/CREDENCIAIS.md.'}
          </p>
          <div className="bolt-settings__grid">
            {credentials.items.map((item) => (
              <div className="bolt-settings__item" key={item.label}>
                <span className="bolt-settings__label">{item.label}</span>
                <span className="bolt-settings__value">{credentialText(item)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <BackupSection />

      <TelegramAlertsSection settings={settings} onCredentialChange={loadCredentials} onSettingsChange={setSettings} />
      <CommissionRateSection bookmaker={bookmaker} settings={settings} onSettingsChange={setSettings} />
      <SimulationLatencySection settings={settings} onSettingsChange={setSettings} />

      {bookmaker === 'magicmarkets' ? (
        <section className="bolt-settings__section">
          <h3>Magic Markets</h3>
          <p className="bolt-settings__note">
            Estratégias, histórico, dicas e o token Futodds valem só para esta casa.
            O bot opera pela API: crie a chave em magicmarkets.com → Settings → API.
            Stake é USDT, sem converter real.
          </p>
          <MagicApiKeyFields onChange={loadCredentials} />
          <BetfairMarketMapEditor
            map={settings.betfairToMagicMarketMap}
            settingKey="betfairToMagicMarketMap"
            houseLabel="Magic Markets"
            targetOptions={MAGIC_MARKET_OPTIONS}
            onSaved={setSettings}
          />
        </section>
      ) : bookmaker === 'betdex' ? (
        <section className="bolt-settings__section">
          <h3>BetDEX</h3>
          <p className="bolt-settings__note">
            Estratégias, histórico, dicas e o token Futodds valem só para esta casa.
            O bot opera pela API: em betdex.com abra o saldo → API → Generate (a conta
            precisa da verificação básica). Copie o Wallet ID e a API Key. Stake é USDC.
          </p>
          <BetdexCredentialFields onChange={loadCredentials} />
          <BetfairMarketMapEditor
            map={settings.betfairToBetdexMarketMap}
            settingKey="betfairToBetdexMarketMap"
            houseLabel="BetDEX"
            targetOptions={BETDEX_MARKET_OPTIONS}
            onSaved={setSettings}
          />
        </section>
      ) : isFourcastersFamily(bookmaker) ? (
        <section className="bolt-settings__section">
          <h3>{FOURCASTERS_BRANDS[bookmaker].label}</h3>
          <p className="bolt-settings__note">
            Estratégias, histórico, dicas e o token Futodds valem só para esta casa.
            {bookmaker === 'golazo'
              ? ' A Golazo roda na plataforma da 4casters (mesma API e mesmos jogos), mas usa a API Key gerada na sua conta em golazo44.com.'
              : ' O bot autentica com a API Key gerada em 4casters.io (Minha Conta → Segurança → API Keys), sem precisar da senha.'}{' '}
            Stake é em dólar (USD) e quem toma liquidez paga a comissão da conta.
          </p>
          <FourcastersCredentialFields brand={bookmaker} onChange={loadCredentials} />
          <div className="bolt-settings__rules">
            <strong>Regras da {FOURCASTERS_BRANDS[bookmaker].label} que afetam a stake</strong>
            <ul>
              <li>
                <strong>Saldo:</strong> o OpenBot mostra e confere o saldo livre, ou seja, o saldo da conta
                menos o que já está em jogo. No site, o saldo exibido não desconta apostas em aberto. Ordem
                ainda não casada não reserva saldo.
              </li>
              <li>
                <strong>Mínimo para deixar no livro:</strong> quem for tomar a sua ordem precisa arriscar
                pelo menos US$ {FOURCASTERS_MIN_BOOK_COUNTERPART}. A favor, isso é stake × (odd − 1); contra,
                é a própria stake. Ex.: stake US$ 5 a favor só fica no livro com odd 3,00 ou mais.
              </li>
              <li>
                <strong>Abaixo do mínimo:</strong> no modo “tomar e deixar”, o bot envia como “só tomar”:
                casa o que existir na hora e o restante não fica anunciado. A tela de estratégias avisa
                quando a stake está abaixo.
              </li>
              <li>
                <strong>Só tomar:</strong> aceita valores pequenos (US$ 0,50 testado).
              </li>
              <li>
                <strong>Comissão:</strong> quem toma liquidez paga {FOURCASTERS_TAKER_COMMISSION * 100}%. O
                resultado no histórico já vem com a comissão descontada.
              </li>
            </ul>
          </div>
          <BetfairMarketMapEditor
            map={bookmaker === 'golazo' ? settings.betfairToGolazoMarketMap : settings.betfairToFourcastersMarketMap}
            settingKey={bookmaker === 'golazo' ? 'betfairToGolazoMarketMap' : 'betfairToFourcastersMarketMap'}
            houseLabel={FOURCASTERS_BRANDS[bookmaker].label}
            targetOptions={FOURCASTERS_MARKET_OPTIONS}
            onSaved={setSettings}
          />
        </section>
      ) : bookmaker === 'betional' ? (
        <section className="bolt-settings__section">
          <h3>Betional</h3>
          <p className="bolt-settings__note">
            Estratégias, histórico, dicas e o token Futodds valem só para esta casa.
            O login é feito no Google Chrome, pelo painel de sessão na barra superior.
            O OpenBot não grava a senha da Betional. Saldo em dólar (USD). Stake mínima US$ 1,00.
            Comissão da conta: 5,25%. As dicas CSV usam as chaves Betfair, e o catálogo da Betional
            resolve essas chaves.
          </p>
          <div className="bolt-settings__grid">
            <div className="bolt-settings__item">
              <span className="bolt-settings__label">Status</span>
              <span className="bolt-settings__value">{betionalStatus?.status ?? 'desconectado'}</span>
            </div>
            <div className="bolt-settings__item">
              <span className="bolt-settings__label">Última verificação</span>
              <span className="bolt-settings__value">{formatDateTime(betionalStatus?.lastCheckedAt)}</span>
            </div>
          </div>
          <div className="bolt-settings__actions">
            <button className="bolt-settings__btn" onClick={() => void handleCheckBetional()} disabled={refreshing}>
              Verificar sessão
            </button>
          </div>
          {learning('Betional')}
        </section>
      ) : bookmaker === 'ex96' ? (
        <section className="bolt-settings__section">
          <h3>96EX</h3>
          <p className="bolt-settings__note">
            Estratégias, histórico, dicas e o token Futodds valem só para esta casa.
            O login é feito no Google Chrome (96ex.one), pelo painel de sessão na barra superior.
            O OpenBot não grava a senha da 96EX. Saldo em dólar (USD). A stake mínima vem da API
            currency da exchange. Os jogos usam o mesmo event id da Futodds/Betfair — sem
            matches-links. Mercados e escada de odds seguem o formato Betfair.
          </p>
          <div className="bolt-settings__grid">
            <div className="bolt-settings__item">
              <span className="bolt-settings__label">Status</span>
              <span className="bolt-settings__value">{ex96Status?.status ?? 'desconectado'}</span>
            </div>
            <div className="bolt-settings__item">
              <span className="bolt-settings__label">Última verificação</span>
              <span className="bolt-settings__value">{formatDateTime(ex96Status?.lastCheckedAt)}</span>
            </div>
          </div>
          <div className="bolt-settings__actions">
            <button className="bolt-settings__btn" onClick={() => void handleCheckEx96()} disabled={refreshing}>
              Verificar sessão
            </button>
          </div>
          {learning('96EX')}
        </section>
      ) : (
      <section className="bolt-settings__section">
        <h3>Betfair</h3>
        <label className="bolt-settings__label" htmlFor="betfair-site">
          Site
        </label>
        <select
          id="betfair-site"
          className="bolt-settings__select"
          value={settings.betfairSite}
          disabled={savingSite}
          onChange={(e) => void handleBetfairSite(e.target.value as BetfairSite)}
        >
          <option value="br">betfair.bet.br</option>
          <option value="com">betfair.com</option>
        </select>
        <p className="bolt-settings__note">
          betfair.com usa a Exchange internacional: login, páginas e APIs ficam nesse domínio.
          O valor da aposta segue a moeda da conta.
        </p>
        <div className="bolt-settings__grid">
          <div className="bolt-settings__item">
            <span className="bolt-settings__label">Status</span>
            <span className="bolt-settings__value">{betfairLabel}</span>
          </div>
          <div className="bolt-settings__item">
            <span className="bolt-settings__label">Última verificação</span>
            <span className="bolt-settings__value">
              {formatDateTime(betfairStatus?.lastCheckedAt)}
            </span>
          </div>
        </div>
        <div className="bolt-settings__endpoint">
          <span>URL Betfair:</span>
          <code>{config.betfairUrl}</code>
        </div>
        <div className="bolt-settings__actions">
          <button
            className="bolt-settings__btn"
            onClick={handleCheckBetfair}
            disabled={refreshing}
          >
            Verificar sessão
          </button>
        </div>
        <p className="bolt-settings__note">
          O login Betfair é feito pelo Google Chrome (botão de sessão na barra superior).
        </p>

        {learning('Betfair')}
      </section>
      )}

      {refreshMessage && (
        <p className="bolt-settings__note">{refreshMessage}</p>
      )}
    </div>
  )
}
