import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { BetSide, Bookmaker, Strategy, StrategyCondition, Tip } from '@bolt-types/index'
import { parseTipProviders, toggleTipProviderList } from '../../tips/findEnabledTip'
import {
  findMarketDefinition,
  getMarketUILabel,
  getSelectionUILabel,
  listMarketOptionsForUi,
  listSelectionOptionsForUi,
  normalizeStrategyMarketSelection
} from '@betfair/betfairMarketCatalog'
import {
  describeMagicStrategyMarket,
  listMagicMarketOptionsForUi,
  listMagicSelectionOptionsForUi
} from '@magicmarkets/magicMarketCatalog'
import {
  describeBetdexStrategyMarket,
  listBetdexMarketOptionsForUi,
  listBetdexSelectionOptionsForUi
} from '@betdex/betdexMarketCatalog'
import {
  describeFourcastersStrategyMarket,
  listFourcastersMarketOptionsForUi,
  listFourcastersSelectionOptionsForUi
} from '@fourcasters/fourcastersMarketCatalog'
import {
  BETIONAL_MIN_STAKE_USD,
  describeBetionalStrategyMarket,
  listBetionalMarketOptionsForUi,
  listBetionalSelectionOptionsForUi
} from '../../betional/betionalMarketCatalog'
import {
  FOURCASTERS_MIN_BOOK_COUNTERPART,
  FOURCASTERS_TAKER_COMMISSION,
  fourcastersBookCounterpart,
  fourcastersMinStakeForBook
} from '@fourcasters/fourcastersLimits'
import { bookmakerLabel, currencyLabel, isApiExchange, isFourcastersFamily } from '@bolt-types/houses'
import {
  CONDITION_OPERATORS,
  findFieldDefinition,
  getFieldLabel,
  getFieldsForGroup,
  STRATEGY_FIELD_GROUPS
} from '@strategies/strategyFieldCatalog'
import { normalizeFixedStake } from '@strategies/stakeCalculator'
import {
  clampOrderDurationSeconds,
  DEFAULT_ORDER_DURATION_SECONDS,
  describeExchangeMode,
  MAX_ORDER_DURATION_SECONDS,
  MIN_ORDER_DURATION_SECONDS,
  normalizeExchangeMode
} from '@strategies/orderExecutionOptions'
import { NumberField } from '../components/NumberField'
import './StrategiesPage.css'

const BETFAIR_MARKET_OPTIONS = listMarketOptionsForUi()
const MAGIC_MARKET_OPTIONS = listMagicMarketOptionsForUi()
const BETDEX_MARKET_OPTIONS = listBetdexMarketOptionsForUi()
const FOURCASTERS_MARKET_OPTIONS = listFourcastersMarketOptionsForUi()
const BETIONAL_MARKET_OPTIONS = listBetionalMarketOptionsForUi()

function emptyStrategy(): Strategy {
  const now = new Date().toISOString()
  return normalizeStrategyMarketSelection({
    id: crypto.randomUUID(),
    name: 'Nova estratégia',
    description: '',
    enabled: true,
    market: 'OVER_UNDER_1.5_GOALS',
    selection: 'Mais de 1,5 gols',
    side: 'BACK',
    conditions: [
      { field: 'minute', operator: '>=', value: 10 },
      { field: 'minute', operator: '<=', value: 80 },
      { field: 'homeScore', operator: '=', value: 0 },
      { field: 'awayScore', operator: '=', value: 0 }
    ],
    stake: { type: 'FIXED', value: 5 },
    minOdds: 3,
    maxOdds: 5,
    disadvantageTicks: 0,
    cooldownMinutes: 0,
    maxEntriesPerEvent: 1,
    maxEntriesPerMarket: 1,
    useImportedTips: false,
    tipProvider: '',
    useTipMarket: true,
    useTipPrice: false,
    persistInPlay: false,
    exchangeMode: 'make_and_take',
    orderDurationSeconds: DEFAULT_ORDER_DURATION_SECONDS,
    createdAt: now,
    updatedAt: now
  })
}

function normalizeStrategyStake(strategy: Strategy): Strategy {
  return normalizeStrategyMarketSelection({
    ...strategy,
    stake: { type: 'FIXED', value: normalizeFixedStake(strategy.stake.value) }
  })
}

function duplicateStrategy(strategy: Strategy): Strategy {
  const now = new Date().toISOString()
  const base = normalizeStrategyStake(strategy)
  return {
    ...base,
    id: crypto.randomUUID(),
    name: `${base.name} (cópia)`,
    enabled: false,
    conditions: base.conditions.map((condition) => ({ ...condition })),
    stake: { ...base.stake },
    createdAt: now,
    updatedAt: now
  }
}

function selectionOptionsFor(bookmaker: Bookmaker, marketKey: string) {
  if (bookmaker === 'magicmarkets') return listMagicSelectionOptionsForUi(marketKey)
  if (bookmaker === 'betdex') return listBetdexSelectionOptionsForUi(marketKey)
  if (isFourcastersFamily(bookmaker)) return listFourcastersSelectionOptionsForUi(marketKey)
  if (bookmaker === 'betional') return listBetionalSelectionOptionsForUi(marketKey)
  return listSelectionOptionsForUi(marketKey)
}

function describeStrategyMarket(strategy: Strategy, bookmaker: Bookmaker): string {
  if (bookmaker === 'magicmarkets') {
    return describeMagicStrategyMarket(strategy.market, strategy.selection)
  }
  if (bookmaker === 'betdex') {
    return describeBetdexStrategyMarket(strategy.market, strategy.selection)
  }
  if (isFourcastersFamily(bookmaker)) {
    return describeFourcastersStrategyMarket(strategy.market, strategy.selection)
  }
  if (bookmaker === 'betional') {
    return describeBetionalStrategyMarket(strategy.market, strategy.selection)
  }
  const definition = findMarketDefinition(strategy.market)
  const marketLabel = definition
    ? getMarketUILabel(strategy.market, definition.displayName)
    : strategy.market
  const selectionLabel = getSelectionUILabel(strategy.selection)
  if (strategy.market.startsWith('VAR_')) {
    return marketLabel
  }
  return `${marketLabel} · ${selectionLabel}`
}

function fieldGroupsFor(bookmaker: Bookmaker) {
  return STRATEGY_FIELD_GROUPS.map((group) =>
    group.id === 'betfair' &&
    (isApiExchange(bookmaker) || bookmaker === 'betional' || bookmaker === 'ex96')
      ? {
          ...group,
          label: bookmakerLabel(bookmaker),
          description: `Odd da seleção configurada na ${bookmakerLabel(bookmaker)}`
        }
      : group
  )
}

function fieldLabelFor(key: string, bookmaker: Bookmaker): string {
  if (isApiExchange(bookmaker) && key === 'odd') return `Odd da seleção ${bookmakerLabel(bookmaker)}`
  return getFieldLabel(key)
}

function formatUsd(value: number): string {
  return `US$ ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function FourcastersStakeNotice({ strategy, houseLabel }: { strategy: Strategy; houseLabel: string }) {
  const stake = strategy.stake.value
  const min = FOURCASTERS_MIN_BOOK_COUNTERPART
  const commission = `${FOURCASTERS_TAKER_COMMISSION * 100}%`
  const fallback =
    `Abaixo disso a ${houseLabel} recusa a ordem no livro e o bot envia como “só tomar”: casa só o que existir na hora, na odd pedida, e o restante não fica anunciado.`

  let warning: ReactNode = null
  if (normalizeExchangeMode(strategy.exchangeMode) !== 'take_only') {
    if (strategy.side === 'LAY') {
      if (stake < min) {
        warning = (
          <>
            <strong>Stake abaixo do mínimo para deixar no livro.</strong> No contra, quem tomar a sua
            ordem arrisca a própria stake a favor ({formatUsd(stake)}), e a {houseLabel} exige pelo menos{' '}
            {formatUsd(min)}. {fallback} Para a ordem poder ficar no livro, use stake de {formatUsd(min)} ou mais.
          </>
        )
      }
    } else if (strategy.minOdds === undefined) {
      warning = (
        <>
          <strong>Defina a odd mínima.</strong> Para ficar no livro, quem tomar a sua ordem precisa arriscar
          pelo menos {formatUsd(min)} (stake × (odd − 1)). Sem odd mínima não dá para conferir a stake.
        </>
      )
    } else {
      const counterpart = fourcastersBookCounterpart(stake, strategy.minOdds, 'BACK')
      const needed = fourcastersMinStakeForBook(strategy.minOdds, 'BACK')
      if (counterpart < min) {
        warning = (
          <>
            <strong>Stake baixa para deixar no livro.</strong> Na odd {strategy.minOdds.toFixed(2)}, quem tomar a
            sua ordem arriscaria só {formatUsd(counterpart)} ({formatUsd(stake)} × ({strategy.minOdds.toFixed(2)} − 1)),
            e a {houseLabel} exige {formatUsd(min)}. {fallback}
            {needed !== undefined ? ` Para ficar no livro em toda a faixa, use stake de ${formatUsd(needed)} ou mais.` : ''}
          </>
        )
      }
    }
  }

  return (
    <>
      <p className="bolt-form-hint">
        Na {houseLabel} a stake é em dólar e o bot confere o saldo livre (o saldo da conta menos o que já está
        em jogo). Quem toma liquidez paga {commission} de comissão. “Só tomar” aceita valores pequenos;
        ordem que fica no livro exige que o outro lado arrisque pelo menos {formatUsd(min)}.
      </p>
      {warning ? <p className="bolt-form-warning">{warning}</p> : null}
    </>
  )
}

export function StrategiesPage({ bookmaker }: { bookmaker: Bookmaker }) {
  const [strategies, setStrategies] = useState<Strategy[]>([])
  const [editing, setEditing] = useState<Strategy | null>(null)
  const [loading, setLoading] = useState(true)
  const [activeConditionGroup, setActiveConditionGroup] = useState(STRATEGY_FIELD_GROUPS[0].id)
  const [conditionPicker, setConditionPicker] = useState('')
  const [tips, setTips] = useState<Tip[]>([])
  const isMagic = bookmaker === 'magicmarkets'
  const isApiHouse = isApiExchange(bookmaker)
  const houseLabel = bookmakerLabel(bookmaker)
  const currency = currencyLabel(bookmaker)
  const marketOptions = isMagic
    ? MAGIC_MARKET_OPTIONS
    : bookmaker === 'betdex'
      ? BETDEX_MARKET_OPTIONS
      : isFourcastersFamily(bookmaker)
        ? FOURCASTERS_MARKET_OPTIONS
        : bookmaker === 'betional'
          ? BETIONAL_MARKET_OPTIONS
          : BETFAIR_MARKET_OPTIONS
  const conditionGroups = fieldGroupsFor(bookmaker)

  const selectionOptions = useMemo(() => {
    if (!editing) return []
    return selectionOptionsFor(bookmaker, editing.market)
  }, [editing?.market, bookmaker])

  const load = useCallback(async () => {
    const [list, nextTips] = await Promise.all([
      window.boltAPI.listStrategies(),
      window.boltAPI.listTips()
    ])
    setStrategies(list.map((strategy) => normalizeStrategyMarketSelection(strategy)))
    setTips(nextTips)
    setLoading(false)
  }, [])

  const tipProviders = useMemo(
    () =>
      Array.from(new Set(tips.map((tip) => tip.provider.trim()).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b)
      ),
    [tips]
  )

  useEffect(() => {
    void load()
    return window.boltAPI.onTipsUpdated(() => {
      void window.boltAPI.listTips().then(setTips)
    })
  }, [load])

  const handleMarketChange = (marketKey: string) => {
    if (!editing) return
    const options = selectionOptionsFor(bookmaker, marketKey)
    setEditing({
      ...editing,
      market: marketKey,
      selection: options[0]?.value ?? editing.selection
    })
  }

  const handleSave = async () => {
    if (!editing) return
    const toSave = normalizeStrategyStake({
      ...editing,
      exchangeMode: normalizeExchangeMode(editing.exchangeMode),
      orderDurationSeconds: clampOrderDurationSeconds(editing.orderDurationSeconds),
      updatedAt: new Date().toISOString()
    })
    await window.boltAPI.saveStrategy(toSave)
    setEditing(null)
    await load()
  }

  const handleDelete = async (id: string) => {
    if (!window.confirm('Excluir esta estratégia?')) return
    await window.boltAPI.deleteStrategy(id)
    if (editing?.id === id) setEditing(null)
    await load()
  }

  const handleToggle = async (strategy: Strategy) => {
    const nextEnabled = !strategy.enabled
    const updatedAt = new Date().toISOString()
    await window.boltAPI.saveStrategy({
      ...normalizeStrategyStake(strategy),
      enabled: nextEnabled,
      updatedAt
    })
    if (editing?.id === strategy.id) {
      setEditing({ ...editing, enabled: nextEnabled, updatedAt })
    }
    await load()
  }

  const handleDuplicate = (strategy: Strategy) => {
    setEditing(duplicateStrategy(strategy))
  }

  const updateCondition = (index: number, patch: Partial<StrategyCondition>) => {
    if (!editing) return
    const conditions = [...editing.conditions]
    conditions[index] = { ...conditions[index], ...patch }
    setEditing({ ...editing, conditions })
  }

  const removeCondition = (index: number) => {
    if (!editing) return
    setEditing({
      ...editing,
      conditions: editing.conditions.filter((_, i) => i !== index)
    })
  }

  const addConditionFromField = (fieldKey: string) => {
    if (!editing || !fieldKey) return
    const definition = findFieldDefinition(fieldKey)
    if (!definition) return
    setEditing({
      ...editing,
      conditions: [
        ...editing.conditions,
        {
          field: fieldKey,
          operator: definition.defaultOperator,
          value: definition.defaultValue ?? 0
        }
      ]
    })
    setConditionPicker('')
  }

  if (loading) return <div className="bolt-placeholder-card">Carregando estratégias...</div>

  return (
    <div className="bolt-strategies">
      <header className="bolt-strategies__header">
        <div>
          <h2 className="bolt-strategies__title">Estratégias</h2>
          <p className="bolt-strategies__subtitle">
            {isApiHouse
              ? `Configure mercados da ${houseLabel} e filtros Futodds`
              : bookmaker === 'betional'
                ? 'Configure mercados da Betional e filtros Futodds com condições comparativas'
                : bookmaker === 'ex96'
                  ? 'Configure mercados da 96EX (formato Betfair) e filtros Futodds'
                  : 'Configure mercados Betfair e filtros Futodds com condições comparativas'}
          </p>
        </div>
        <button className="bolt-btn bolt-btn--primary" onClick={() => setEditing(emptyStrategy())}>
          + Nova estratégia
        </button>
      </header>

      <div className="bolt-strategies__layout">
        <aside className="bolt-strategies__list">
          {strategies.length === 0 ? (
            <div className="bolt-strategies__empty">Nenhuma estratégia configurada.</div>
          ) : (
            strategies.map((strategy) => (
              <article
                key={strategy.id}
                className={`bolt-strategy-card ${editing?.id === strategy.id ? 'bolt-strategy-card--active' : ''}`}
              >
                <div className="bolt-strategy-card__top">
                  <div>
                    <div className="bolt-strategy-card__name">{strategy.name}</div>
                    {strategy.description?.trim() ? (
                      <div className="bolt-strategy-card__desc">{strategy.description.trim()}</div>
                    ) : null}
                    <div className="bolt-strategy-card__meta">
                      {strategy.useImportedTips && strategy.useTipMarket
                        ? 'Mercado, seleção e tipo de aposta do CSV'
                        : describeStrategyMarket(strategy, bookmaker)}
                    </div>
                    <div className="bolt-strategy-card__meta">
                      {strategy.side === 'LAY' ? (isApiHouse ? 'contra' : 'LAY') : isApiHouse ? 'a favor' : 'BACK'} ·{' '}
                      {currency} {strategy.stake.value}
                      {strategy.conditions.length > 0
                        ? ` · ${strategy.conditions.length} filtro(s)`
                        : ''}
                      {strategy.useImportedTips && parseTipProviders(strategy.tipProvider).length > 0
                        ? ` · dicas ${parseTipProviders(strategy.tipProvider).join(', ')}${
                            strategy.useTipMarket ? ' · mercado CSV' : ''
                          }${strategy.useTipPrice ? ' · odd CSV' : ''}`
                        : ''}${strategy.persistInPlay ? ' · manter ao vivo' : ''}${
                          isApiHouse
                            ? ` · ${describeExchangeMode(strategy.exchangeMode)} · ${clampOrderDurationSeconds(strategy.orderDurationSeconds)}s`
                            : ''
                        }
                    </div>
                  </div>
                  <button
                    type="button"
                    className={`bolt-switch ${strategy.enabled ? 'bolt-switch--on' : ''}`}
                    role="switch"
                    aria-checked={strategy.enabled}
                    aria-label={strategy.enabled ? 'Desativar estratégia' : 'Ativar estratégia'}
                    onClick={() => handleToggle(strategy)}
                  >
                    <span className="bolt-switch__track" aria-hidden="true">
                      <span className="bolt-switch__thumb" />
                    </span>
                    <span className="bolt-switch__label">
                      {strategy.enabled ? 'Ativa' : 'Pausada'}
                    </span>
                  </button>
                </div>
                <div className="bolt-strategy-card__actions">
                  <button
                    className="bolt-strategy-card__btn"
                    onClick={() => setEditing(normalizeStrategyStake({ ...strategy }))}
                  >
                    Editar
                  </button>
                  <button className="bolt-strategy-card__btn" onClick={() => handleDuplicate(strategy)}>
                    Duplicar
                  </button>
                  <button className="bolt-strategy-card__btn" onClick={() => handleDelete(strategy.id)}>
                    Excluir
                  </button>
                </div>
              </article>
            ))
          )}
        </aside>

        {editing ? (
          <div className="bolt-strategy-editor">
            <div className="bolt-strategy-editor__header">
              <h3>{editing.createdAt === editing.updatedAt ? 'Nova estratégia' : 'Editar estratégia'}</h3>
              <div className="bolt-form-actions bolt-form-actions--inline">
                <button className="bolt-btn bolt-btn--primary" onClick={handleSave}>
                  Salvar estratégia
                </button>
                <button className="bolt-btn" onClick={() => setEditing(null)}>Cancelar</button>
              </div>
            </div>

            <section className="bolt-editor-section">
              <div className="bolt-editor-section__head">
                <h4>Identidade</h4>
                <p>Nome e descrição da estratégia</p>
              </div>
              <div className="bolt-form-grid bolt-form-grid--identity">
                <div className="bolt-form-field">
                  <label>Nome da estratégia</label>
                  <input
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    placeholder="Ex.: Over 2.5 pressão alta"
                    autoFocus
                  />
                </div>
                <div className="bolt-form-field">
                  <label>Descrição</label>
                  <input
                    value={editing.description ?? ''}
                    onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                    placeholder="Opcional — anote o contexto ou a ideia da entrada"
                  />
                </div>
              </div>
            </section>

            <section className="bolt-editor-section">
              <div className="bolt-editor-section__head">
                <h4>Apostar em dicas importadas</h4>
                <p>Filtra jogos com dica ativa. Opcionalmente usa o mercado do CSV</p>
              </div>
              <div className="bolt-tips-option bolt-tips-option--section">
                <label className="bolt-check">
                  <input
                    type="checkbox"
                    checked={Boolean(editing.useImportedTips)}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        useImportedTips: e.target.checked,
                        useTipMarket: e.target.checked ? (editing.useTipMarket ?? true) : editing.useTipMarket
                      })
                    }
                  />
                  <span>Ativar filtro por dicas</span>
                </label>
                <p className="bolt-form-hint bolt-form-hint--inline">
                  Só entra em jogos com dica ativa de um destes providers. Separe vários por
                  vírgula. Os filtros Futodds continuam opcionais.
                </p>
                {editing.useImportedTips ? (
                  <>
                    <div className="bolt-form-field">
                      <label>Providers</label>
                      <input
                        value={editing.tipProvider ?? ''}
                        onChange={(e) => setEditing({ ...editing, tipProvider: e.target.value })}
                        placeholder="vb_under35, vb_under3"
                      />
                      {tipProviders.length > 0 ? (
                        <div className="bolt-preset-row bolt-preset-row--tight">
                          {tipProviders.map((provider) => (
                            <button
                              key={provider}
                              type="button"
                              className={`bolt-preset-chip ${
                                parseTipProviders(editing.tipProvider).some(
                                  (item) => item.toLowerCase() === provider.toLowerCase()
                                )
                                  ? 'bolt-preset-chip--active'
                                  : ''
                              }`}
                              onClick={() =>
                                setEditing({
                                  ...editing,
                                  tipProvider: toggleTipProviderList(editing.tipProvider, provider)
                                })
                              }
                            >
                              {provider}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <span className="bolt-form-hint bolt-form-hint--inline">
                          Nenhum provider carregado ainda. Você pode escrever os nomes
                          separados por vírgula.
                        </span>
                      )}
                    </div>
                    <div className="bolt-radio-group bolt-radio-group--inline">
                      <label className="bolt-check">
                        <input
                          type="radio"
                          name={`tip-market-${editing.id}`}
                          checked={Boolean(editing.useTipMarket)}
                          onChange={() => setEditing({ ...editing, useTipMarket: true })}
                        />
                        <span>Usar mercado, seleção e tipo de aposta do CSV</span>
                      </label>
                      <label className="bolt-check">
                        <input
                          type="radio"
                          name={`tip-market-${editing.id}`}
                          checked={!editing.useTipMarket}
                          onChange={() => setEditing({ ...editing, useTipMarket: false })}
                        />
                        <span>Escolher mercado, seleção e tipo de aposta abaixo</span>
                      </label>
                    </div>
                    <div className="bolt-radio-group bolt-radio-group--inline">
                      <span className="bolt-form-hint bolt-form-hint--inline">Odd da ordem</span>
                      <label className="bolt-check">
                        <input
                          type="radio"
                          name={`tip-price-${editing.id}`}
                          checked={!editing.useTipPrice}
                          onChange={() => setEditing({ ...editing, useTipPrice: false })}
                        />
                        <span>Usar odd disponível na {houseLabel}</span>
                      </label>
                      <label className="bolt-check">
                        <input
                          type="radio"
                          name={`tip-price-${editing.id}`}
                          checked={Boolean(editing.useTipPrice)}
                          onChange={() => setEditing({ ...editing, useTipPrice: true })}
                        />
                        <span>Apostar na odd do Price do CSV</span>
                      </label>
                      <p className="bolt-form-hint bolt-form-hint--inline">
                        A faixa de odds e os ticks valem sobre a odd escolhida. No Price do CSV, a
                        ordem é enviada nesse limite; a odd do livro pode ser diferente.
                      </p>
                    </div>
                  </>
                ) : null}
              </div>
            </section>

            <section className="bolt-editor-section">
              <div className="bolt-editor-section__head">
                <h4>Aposta {houseLabel}</h4>
                <p>
                  {editing.useImportedTips && editing.useTipMarket
                    ? 'Mercado, seleção e tipo de aposta vêm de cada dica do CSV'
                    : 'Mercado, seleção e tipo de aposta da ordem'}
                </p>
              </div>
              {editing.useImportedTips && editing.useTipMarket ? (
                <p className="bolt-form-hint">
                  Cada dica define o mercado (ex.: OVER_UNDER_35), a seleção (ex.: Menos de 3,5
                  gols) e o tipo BACK/LAY, se o CSV tiver essa coluna. Sem coluna de lado, usa
                  BACK.
                </p>
              ) : (
                <>
                  <div className="bolt-form-grid bolt-form-grid--3">
                    <div className="bolt-form-field">
                      <label>Mercado</label>
                      <select value={editing.market} onChange={(e) => handleMarketChange(e.target.value)}>
                        {marketOptions.map((option) => (
                          <option key={option.value} value={option.value}>{option.label}</option>
                        ))}
                        {editing &&
                        !marketOptions.some((option) => option.value === editing.market) ? (
                          <option value={editing.market}>
                            {editing.market} (não disponível nesta casa)
                          </option>
                        ) : null}
                      </select>
                    </div>
                    <div className="bolt-form-field">
                      <label>Seleção</label>
                      <select
                        value={editing.selection}
                        disabled={editing.market.startsWith('VAR_')}
                        onChange={(e) => setEditing({ ...editing, selection: e.target.value })}
                      >
                        {selectionOptions.map((option) => (
                          <option key={option.value} value={option.value}>{option.label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="bolt-form-field">
                      <label>Tipo de aposta</label>
                      <select
                        value={editing.side}
                        onChange={(e) => setEditing({ ...editing, side: e.target.value as BetSide })}
                      >
                        <option value="BACK">
                          {isApiHouse ? 'A favor (for)' : 'BACK (apostar a favor)'}
                        </option>
                        <option value="LAY">
                          {isApiHouse ? 'Contra (against)' : 'LAY (apostar contra)'}
                        </option>
                      </select>
                    </div>
                  </div>
                  {editing.market.startsWith('VAR_') && (
                    <p className="bolt-form-hint">
                      Linha calculada no momento da entrada pelo placar Futodds. Ex.: 1x1 → Over limite = Over 2.5;
                      Over a frente = Over 3.5. HT usa a mesma lógica nos mercados de 1º tempo.
                    </p>
                  )}
                </>
              )}
            </section>

            <section className="bolt-editor-section">
              <div className="bolt-editor-section__head">
                <h4>Stake e odds</h4>
                <p>Valor fixo e faixa de odd aceita</p>
              </div>
              <div className="bolt-form-grid bolt-form-grid--4">
                <div className="bolt-form-field">
                  <label>Stake ({currency})</label>
                  <NumberField
                    integer
                    min={1}
                    step={1}
                    value={editing.stake.value}
                    onChange={(value) =>
                      setEditing({
                        ...editing,
                        stake: { type: 'FIXED', value: normalizeFixedStake(value ?? 1) }
                      })
                    }
                  />
                  <p className="bolt-form-hint">Somente valores inteiros: 5, 6, 7, 10, 15…</p>
                </div>
                <div className="bolt-form-field">
                  <label>Odd mínima</label>
                  <NumberField
                    allowEmpty
                    min={1.01}
                    step="0.01"
                    value={editing.minOdds}
                    onChange={(minOdds) => setEditing({ ...editing, minOdds })}
                  />
                </div>
                <div className="bolt-form-field">
                  <label>Odd máxima</label>
                  <NumberField
                    allowEmpty
                    min={1.01}
                    step="0.01"
                    value={editing.maxOdds}
                    onChange={(maxOdds) => setEditing({ ...editing, maxOdds })}
                  />
                </div>
                <div className="bolt-form-field">
                  <label className="bolt-form-label-with-help">
                    <span>Ticks em desvantagem</span>
                    <span className="bolt-help">
                      <button
                        type="button"
                        className="bolt-help__icon"
                        aria-label="Como funcionam os ticks em desvantagem"
                        aria-describedby="ticks-help-tip"
                      >
                        ?
                      </button>
                      <span id="ticks-help-tip" className="bolt-help__tip" role="tooltip">
                        BACK desce na escada; LAY sobe (ex.: 5 ticks em 1.80 → 1.75 a favor / 1.85 contra). A escada é a mesma da Betfair.
                      </span>
                    </span>
                  </label>
                  <NumberField
                    min={0}
                    step="1"
                    value={editing.disadvantageTicks ?? 0}
                    onChange={(value) =>
                      setEditing({
                        ...editing,
                        disadvantageTicks: Math.max(0, value ?? 0)
                      })
                    }
                  />
                </div>
              </div>
              <p className="bolt-form-hint">
                O bot só envia se a odd atual da casa estiver nesta faixa. Fora dela, não tenta
                apostar.
              </p>
              {isFourcastersFamily(bookmaker) ? (
                <FourcastersStakeNotice strategy={editing} houseLabel={houseLabel} />
              ) : null}
              {bookmaker === 'betional' && editing.stake.value < BETIONAL_MIN_STAKE_USD ? (
                <p className="bolt-form-warning">
                  A stake mínima da Betional é US$ {BETIONAL_MIN_STAKE_USD.toFixed(2)}. Abaixo disso a ordem
                  não é enviada.
                </p>
              ) : null}
              {isFourcastersFamily(bookmaker) ? null : (
                <div className="bolt-radio-group bolt-radio-group--inline">
                  <span className="bolt-form-hint bolt-form-hint--inline">
                    Ao vivo (aposta não correspondida)
                  </span>
                  <label className="bolt-check">
                    <input
                      type="radio"
                      name={`persist-${editing.id}`}
                      checked={!editing.persistInPlay}
                      onChange={() => setEditing({ ...editing, persistInPlay: false })}
                    />
                    <span>Cancelar</span>
                  </label>
                  <label className="bolt-check">
                    <input
                      type="radio"
                      name={`persist-${editing.id}`}
                      checked={Boolean(editing.persistInPlay)}
                      onChange={() => setEditing({ ...editing, persistInPlay: true })}
                    />
                    <span>Manter</span>
                  </label>
                  <p className="bolt-form-hint bolt-form-hint--inline">
                    Se a ordem ainda não tiver sido correspondida quando o mercado suspender
                    (início do jogo, por exemplo), Cancelar remove a aposta. Manter deixa a
                    ordem no livro quando o mercado voltar.
                  </p>
                </div>
              )}
              {isApiHouse ? (
                <>
                  <div className="bolt-radio-group">
                    <span className="bolt-form-hint bolt-form-hint--inline">
                      Modo da ordem na {houseLabel}
                    </span>
                    <label className="bolt-check">
                      <input
                        type="radio"
                        name={`exchange-${editing.id}`}
                        checked={normalizeExchangeMode(editing.exchangeMode) === 'make_and_take'}
                        onChange={() =>
                          setEditing({ ...editing, exchangeMode: 'make_and_take' })
                        }
                      />
                      <span>Tomar e deixar no livro</span>
                    </label>
                    <label className="bolt-check">
                      <input
                        type="radio"
                        name={`exchange-${editing.id}`}
                        checked={normalizeExchangeMode(editing.exchangeMode) === 'take_only'}
                        onChange={() => setEditing({ ...editing, exchangeMode: 'take_only' })}
                      />
                      <span>Só tomar liquidez</span>
                    </label>
                    {isMagic ? (
                      <label className="bolt-check">
                        <input
                          type="radio"
                          name={`exchange-${editing.id}`}
                          checked={normalizeExchangeMode(editing.exchangeMode) === 'dark'}
                          onChange={() => setEditing({ ...editing, exchangeMode: 'dark' })}
                        />
                        <span>Oculta</span>
                      </label>
                    ) : null}
                    <p className="bolt-form-hint bolt-form-hint--inline">
                      Tomar e deixar: cruza o que já existe e o restante fica anunciado até
                      acabar o tempo (pode aparecer unmatched). Só tomar: entra na odd
                      disponível no momento, se estiver na faixa min/máx da estratégia; o
                      restante não vai para o livro.
                      {isMagic
                        ? ' Oculta: como tomar e deixar, mas o restante não aparece para os outros.'
                        : ` Na ${houseLabel} o bot cancela o restante quando o tempo acaba.`}
                      {isFourcastersFamily(bookmaker)
                        ? ` Ordens pré-jogo são canceladas pela ${houseLabel} no apito inicial; ao vivo o mercado é outro.`
                        : ''}
                    </p>
                  </div>
                  <div className="bolt-form-grid bolt-form-grid--3">
                    <div className="bolt-form-field">
                      <label>Duração da ordem (segundos)</label>
                      <NumberField
                        integer
                        min={MIN_ORDER_DURATION_SECONDS}
                        max={MAX_ORDER_DURATION_SECONDS}
                        step={1}
                        value={clampOrderDurationSeconds(editing.orderDurationSeconds)}
                        onChange={(value) =>
                          setEditing({
                            ...editing,
                            orderDurationSeconds: clampOrderDurationSeconds(
                              value ?? DEFAULT_ORDER_DURATION_SECONDS
                            )
                          })
                        }
                      />
                      <p className="bolt-form-hint">
                        Tempo que a ordem fica aberta se não for correspondida ({MIN_ORDER_DURATION_SECONDS}–
                        {MAX_ORDER_DURATION_SECONDS} s). Padrão {DEFAULT_ORDER_DURATION_SECONDS} s.
                      </p>
                    </div>
                  </div>
                </>
              ) : null}
            </section>

            <section className="bolt-editor-section">
              <div className="bolt-editor-section__head">
                <h4>Controle de entradas</h4>
                <p>Limites para evitar repetição excessiva</p>
              </div>
              <div className="bolt-form-grid bolt-form-grid--3">
                <div className="bolt-form-field">
                  <label>Cooldown (min)</label>
                  <NumberField
                    min={0}
                    value={editing.cooldownMinutes ?? 0}
                    onChange={(value) =>
                      setEditing({ ...editing, cooldownMinutes: value ?? 0 })
                    }
                  />
                </div>
                <div className="bolt-form-field">
                  <label>Máx. entradas por jogo</label>
                  <NumberField
                    min={1}
                    value={editing.maxEntriesPerEvent ?? 1}
                    onChange={(value) =>
                      setEditing({ ...editing, maxEntriesPerEvent: value ?? 1 })
                    }
                  />
                  <p className="bolt-form-hint">Soma de todos os mercados nesse jogo</p>
                </div>
                <div className="bolt-form-field">
                  <label>Máx. entradas por mercado</label>
                  <NumberField
                    min={1}
                    value={editing.maxEntriesPerMarket ?? 1}
                    onChange={(value) =>
                      setEditing({ ...editing, maxEntriesPerMarket: value ?? 1 })
                    }
                  />
                  <p className="bolt-form-hint">Mesmo jogo + mesmo mercado</p>
                </div>
                <div className="bolt-form-field">
                  <label>Máx. entradas total</label>
                  <NumberField
                    allowEmpty
                    min={1}
                    placeholder="Ilimitado"
                    value={editing.maxEntriesTotal}
                    onChange={(maxEntriesTotal) => setEditing({ ...editing, maxEntriesTotal })}
                  />
                </div>
              </div>
            </section>

            <section className="bolt-editor-section bolt-editor-section--conditions">
              <div className="bolt-editor-section__head">
                <h4>Filtros Futodds</h4>
                <p>Opcionais. Se existirem, todas precisam ser verdadeiras</p>
              </div>

              {editing.conditions.length > 0 ? (
                <div className="bolt-condition-list">
                  {editing.conditions.map((condition, index) => (
                    <div key={`${condition.field}-${index}`} className="bolt-condition-card">
                      <div className="bolt-condition-card__label">{fieldLabelFor(condition.field, bookmaker)}</div>
                      <select
                        value={condition.operator}
                        onChange={(e) =>
                          updateCondition(index, {
                            operator: e.target.value as StrategyCondition['operator']
                          })
                        }
                      >
                        {CONDITION_OPERATORS.map((op) => (
                          <option key={op} value={op}>{op}</option>
                        ))}
                      </select>
                      <NumberField
                        step="any"
                        value={typeof condition.value === 'number' ? condition.value : Number(condition.value)}
                        onChange={(value) =>
                          updateCondition(index, { value: value ?? 0 })
                        }
                      />
                      <button
                        type="button"
                        className="bolt-condition-card__remove"
                        onClick={() => removeCondition(index)}
                        aria-label="Remover condição"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="bolt-condition-empty">Nenhum filtro — a estratégia entra em qualquer contexto.</div>
              )}

              <div className="bolt-condition-builder">
                <div className="bolt-condition-tabs">
                  {conditionGroups.map((group) => (
                    <button
                      key={group.id}
                      type="button"
                      className={`bolt-condition-tab ${activeConditionGroup === group.id ? 'bolt-condition-tab--active' : ''}`}
                      onClick={() => setActiveConditionGroup(group.id)}
                    >
                      {group.label}
                    </button>
                  ))}
                </div>

                <div className="bolt-condition-panel">
                  <p className="bolt-condition-panel__desc">
                    {conditionGroups.find((g) => g.id === activeConditionGroup)?.description}
                  </p>
                  <div className="bolt-form-grid bolt-form-grid--2">
                    <div className="bolt-form-field">
                      <label>Adicionar filtro</label>
                      <select
                        value={conditionPicker}
                        onChange={(e) => setConditionPicker(e.target.value)}
                      >
                        <option value="">Selecione um indicador…</option>
                        {getFieldsForGroup(activeConditionGroup).map((field) => (
                          <option key={field.key} value={field.key}>
                            {fieldLabelFor(field.key, bookmaker)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="bolt-form-field bolt-form-field--align-end">
                      <button
                        type="button"
                        className="bolt-btn bolt-btn--primary"
                        disabled={!conditionPicker}
                        onClick={() => addConditionFromField(conditionPicker)}
                      >
                        Adicionar filtro
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <p className="bolt-form-hint">
                Times da casa/visitante nos mercados são resolvidos automaticamente em cada jogo.
              </p>
            </section>

            <div className="bolt-form-actions">
              <button className="bolt-btn bolt-btn--primary" onClick={handleSave}>
                Salvar estratégia
              </button>
              <button className="bolt-btn" onClick={() => setEditing(null)}>Cancelar</button>
            </div>
          </div>
        ) : (
          <div className="bolt-strategy-editor bolt-strategy-editor--placeholder">
            <p>Selecione uma estratégia para editar ou crie uma nova.</p>
          </div>
        )}
      </div>
    </div>
  )
}
