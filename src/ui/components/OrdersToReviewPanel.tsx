import { useCallback, useEffect, useState } from 'react'
import type { Bookmaker, OperationMode, OrderDecision, OrderResolutionProposal, OrderToReview } from '@bolt-types/index'
import { formatHouseMoney } from '@bolt-types/houses'
import { parseTypedAmount } from '../utils/parseTypedAmount'
import './OrdersToReviewPanel.css'

const DECISION_LABELS: Record<OrderDecision, string> = {
  EVIDENCE: 'Ler o estado na casa (somente leitura)',
  NOT_PLACED: 'A ordem não existe na casa',
  CLOSED_UNMATCHED: 'Existiu e foi encerrada sem correspondência',
  UNMATCHED: 'Está aberta, ainda não correspondida',
  ACCEPTED: 'Está correspondida, no todo ou em parte',
  SETTLED: 'Já foi liquidada',
  REOPEN: 'Reabrir: voltar ao estado anterior'
}
const KIND_LABELS: Record<OrderToReview['kind'], string> = {
  UNCERTAIN: 'Incerta',
  OVERDUE: 'Aberta além do prazo normal: a verificar',
  LEGACY_REJECTED: 'Recusa antiga sem prova: a verificar',
  RESOLVED: 'Resolvida pelo operador'
}

function decisionsFor(item: OrderToReview): OrderDecision[] {
  if (item.kind === 'RESOLVED') return ['REOPEN']
  const all: OrderDecision[] = item.kind === 'OVERDUE' ? ['EVIDENCE', 'CLOSED_UNMATCHED', 'SETTLED', ...(item.reopenable ? ['REOPEN' as const] : [])] : item.bet.mode === 'SIMULATION'
    ? ['EVIDENCE', 'NOT_PLACED']
    : ['EVIDENCE', 'NOT_PLACED', 'CLOSED_UNMATCHED', 'UNMATCHED', 'ACCEPTED', 'SETTLED']
  return all.filter((decision) => (decision !== 'EVIDENCE' || item.evidence !== 'NONE') && (decision !== 'NOT_PLACED' || !item.bet.externalBetId) &&
    (decision !== 'CLOSED_UNMATCHED' || !((item.bet.matchedStake ?? 0) > 0)))
}

/** RC-R02: two steps. The first only checks and reads; nothing changes until the second is confirmed. */
function ResolutionForm({ item, bookmaker, onDone }: { item: OrderToReview; bookmaker: Bookmaker; onDone: (message: string) => void }) {
  const decisions = decisionsFor(item)
  const [decision, setDecision] = useState<OrderDecision | ''>(item.kind === 'RESOLVED' ? 'REOPEN' : '')
  const [reason, setReason] = useState('')
  const [number, setNumber] = useState('')
  const [result, setResult] = useState('')
  const [proposal, setProposal] = useState<Extract<OrderResolutionProposal, { ok: true }> | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const id = (name: string): string => `review-${item.bet.id}-${name}`

  const run = async (step: () => Promise<void>): Promise<void> => {
    setBusy(true)
    setError('')
    try {
      await step()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }
  const showNumber = !item.bet.externalBetId && item.bet.mode === 'REAL' && decision !== '' && decision !== 'NOT_PLACED' && decision !== 'REOPEN'
  const check = (): Promise<void> => run(async () => {
    if (!decision) return
    const answer = await window.boltAPI.prepareOrderResolution({
      betId: item.bet.id, decision, reason,
      ...(showNumber && number.trim() ? { externalBetId: number.trim() } : {}),
      ...(decision === 'SETTLED' && result.trim() ? { result: parseTypedAmount(result) } : {})
    })
    if (answer.ok) setProposal(answer)
    else setError(answer.error)
  })
  const confirm = (): Promise<void> => run(async () => {
    if (!proposal) return
    const answer = await window.boltAPI.confirmOrderResolution(proposal.token)
    setProposal(null)
    if (answer.ok) onDone(`Ordem registrada como ${answer.status}.`)
    else setError(answer.error)
  })

  if (proposal) {
    return (
      <div className="bolt-review__form" role="group" aria-label="Confirmar resolução">
        <p>
          <strong>Confirme: {DECISION_LABELS[proposal.decision]}</strong><br />
          Estado: {proposal.fromStatus} → {proposal.toStatus}
          {proposal.externalBetId ? ` · número na casa: ${proposal.externalBetId}` : ''}
          {proposal.result === undefined ? '' : ` · resultado: ${formatHouseMoney(proposal.result, bookmaker)}`}<br />
          Evidência: {proposal.evidence}<br />
          Motivo: {reason.trim()}
        </p>
        <p className="bolt-review__hint">
          Nada é enviado à casa. Se a informação estiver errada, a exposição real fica calculada a menos. O registro não pode ser apagado; a resolução pode ser reaberta.
        </p>
        <div className="bolt-review__actions">
          <button type="button" className="bolt-btn bolt-btn--danger" disabled={busy} onClick={() => void confirm()}>Confirmar resolução</button>
          <button type="button" className="bolt-btn" disabled={busy} onClick={() => setProposal(null)}>Voltar</button>
        </div>
      </div>
    )
  }

  return (
    <div className="bolt-review__form" role="group" aria-label="Resolver ordem">
      <label htmlFor={id('decision')}>O que você verificou na casa</label>
      <select id={id('decision')} value={decision} onChange={(e) => setDecision(e.target.value as OrderDecision)}>
        <option value="">Escolha…</option>
        {decisions.map((value) => <option key={value} value={value}>{DECISION_LABELS[value]}</option>)}
      </select>
      {showNumber ? (
        <>
          <label htmlFor={id('number')}>
            Número da ordem na casa{decision === 'ACCEPTED' || decision === 'UNMATCHED' || (decision === 'EVIDENCE' && item.evidence === 'ORDER_ID') ? '' : ' (se souber)'}
          </label>
          <input id={id('number')} value={number} maxLength={200} onChange={(e) => setNumber(e.target.value)} />
        </>
      ) : null}
      {decision === 'SETTLED' ? (
        <>
          <label htmlFor={id('result')}>Resultado final (negativo se perdeu)</label>
          <input id={id('result')} inputMode="decimal" value={result} onChange={(e) => setResult(e.target.value)} />
        </>
      ) : null}
      <label htmlFor={id('reason')}>Motivo e o que você viu (obrigatório)</label>
      <textarea id={id('reason')} rows={2} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
      {error ? <p className="bolt-review__error" role="alert">{error}</p> : null}
      <div className="bolt-review__actions">
        <button type="button" className="bolt-btn" disabled={busy || !decision || reason.trim().length < 10} onClick={() => void check()}>
          {busy ? 'Verificando…' : 'Verificar (etapa 1 de 2)'}
        </button>
      </div>
    </div>
  )
}

function Evidence({ item }: { item: OrderToReview }) {
  const at = (value: string): string => new Date(value).toLocaleString('pt-BR')
  return (
    <ul className="bolt-review__evidence">
      <li>Referência: {item.bet.clientReference ?? 'nenhuma'}</li>
      <li>Número na casa: {item.bet.externalBetId ?? 'desconhecido'}</li>
      {item.bet.statusMessage ? <li>Mensagem: {item.bet.statusMessage}</li> : null}
      <li>Última resposta da casa: {item.lastProviderResult ? `${item.lastProviderResult.outcome} em ${at(item.lastProviderResult.at)}` : 'nenhuma registrada'}</li>
      <li>Última reconciliação: {item.lastLookup ? `${item.lastLookup.outcome} em ${at(item.lastLookup.at)}` : 'nenhuma'}</li>
      <li>Conta: {item.accountKey ?? 'não registrada'}{item.otherAccount ? ' — a conta ou chave em uso mudou desde o envio' : ''}</li>
      {item.resolution ? <li>Resolução: {DECISION_LABELS[item.resolution.decision]}, por {item.resolution.author} em {at(item.resolution.at)} — {item.resolution.reason}</li> : null}
    </ul>
  )
}

/** Orders nobody can reconcile or settle automatically: they keep counting in the exposure until resolved here. */
export function OrdersToReviewPanel({ bookmaker }: { bookmaker: Bookmaker }) {
  const [items, setItems] = useState<OrderToReview[]>([])
  const [openId, setOpenId] = useState('')
  const [message, setMessage] = useState('')
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    try {
      setItems(await window.boltAPI.listOrdersToReview())
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [])
  useEffect(() => {
    void load()
    const offBets = window.boltAPI.onBetsUpdated?.(() => void load())
    const offMode = window.boltAPI.onModeChange?.((_mode: OperationMode) => void load())
    return () => {
      offBets?.()
      offMode?.()
    }
  }, [load, bookmaker])

  if (failed) return <p className="bolt-review__error" role="alert">Não foi possível ler as ordens a verificar.</p>
  if (items.length === 0 && !message) return null
  const pending = items.filter((item) => item.kind !== 'RESOLVED').length
  return (
    <section className="bolt-review" aria-label="Ordens a verificar">
      <h3>Ordens a verificar ({pending})</h3>
      <p className="bolt-review__hint">
        Confira cada ordem no site da casa. Enquanto incerta ou aberta, ela conta na exposição e não é reenviada.
      </p>
      {message ? <p role="status">{message}</p> : null}
      <ul className="bolt-review__list">
        {items.map((item) => (
          <li key={item.bet.id} className="bolt-review__item">
            <div className="bolt-review__row">
              <div>
                <strong>{item.bet.eventName}</strong> — {item.bet.marketName}, {item.bet.selectionName}<br />
                {item.bet.side} {formatHouseMoney(item.bet.stake, bookmaker)} @ {item.bet.odds.toFixed(2)} · {item.bet.mode} · {new Date(item.bet.placedAt).toLocaleString('pt-BR')}
              </div>
              <span className={`bolt-review__kind bolt-review__kind--${item.kind.toLowerCase()}`}>{KIND_LABELS[item.kind]} ({item.bet.status})</span>
              <button type="button" className="bolt-btn bolt-btn--small" aria-expanded={openId === item.bet.id}
                onClick={() => setOpenId(openId === item.bet.id ? '' : item.bet.id)}>
                {openId === item.bet.id ? 'Fechar' : item.kind === 'RESOLVED' ? 'Detalhes' : 'Resolver'}
              </button>
            </div>
            {openId === item.bet.id ? (
              <>
                <Evidence item={item} />
                {item.blocked
                  ? <p className="bolt-review__hint">{item.blocked}</p>
                  : <ResolutionForm key={`${item.bet.id}-${item.kind}`} item={item} bookmaker={bookmaker}
                      onDone={(text) => { setMessage(text); setOpenId(''); void load() }} />}
              </>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  )
}
