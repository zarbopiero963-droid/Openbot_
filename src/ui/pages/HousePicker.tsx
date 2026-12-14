import { useState } from 'react'
import type { Bookmaker } from '@bolt-types/index'
import './HousePicker.css'

interface HousePickerProps {
  onSelect: (bookmaker: Bookmaker) => Promise<void>
}

export function HousePicker({ onSelect }: HousePickerProps) {
  const [pending, setPending] = useState<Bookmaker | null>(null)
  const [error, setError] = useState<string | null>(null)

  const choose = async (bookmaker: Bookmaker) => {
    setPending(bookmaker)
    setError(null)
    try {
      await onSelect(bookmaker)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setPending(null)
    }
  }

  return (
    <div className="bolt-house">
      <div className="bolt-house__card">
        <h1>OpenBot</h1>
        <p className="bolt-house__lead">Qual casa você quer usar nesta sessão?</p>
        <p className="bolt-house__note">
          Estratégias, histórico, dicas e configurações de uma casa não aparecem nas outras.
        </p>
        <div className="bolt-house__choices">
          <button
            type="button"
            className="bolt-house__choice"
            disabled={pending !== null}
            onClick={() => void choose('betfair')}
          >
            <strong>Betfair</strong>
            <span>Exchange no Chrome, como já funciona hoje.</span>
          </button>
          <button
            type="button"
            className="bolt-house__choice"
            disabled={pending !== null}
            onClick={() => void choose('magicmarkets')}
          >
            <strong>Magic Markets</strong>
            <span>Exchange por API. Cole a chave em Configurações para o bot operar.</span>
          </button>
          <button
            type="button"
            className="bolt-house__choice"
            disabled={pending !== null}
            onClick={() => void choose('betdex')}
          >
            <strong>BetDEX</strong>
            <span>Exchange por API, saldo em USDC. Informe o Wallet ID e a API Key em Configurações.</span>
          </button>
          <button
            type="button"
            className="bolt-house__choice"
            disabled={pending !== null}
            onClick={() => void choose('fourcasters')}
          >
            <strong>4casters</strong>
            <span>
              Exchange por API, saldo em dólar. Informe o usuário e a senha em Configurações. Ordem no
              livro exige US$ 10 do outro lado.
            </span>
          </button>
          <button
            type="button"
            className="bolt-house__choice"
            disabled={pending !== null}
            onClick={() => void choose('betional')}
          >
            <strong>Betional</strong>
            <span>Exchange no Chrome, saldo em dólar. O login acontece na janela do Chrome.</span>
          </button>
          <button
            type="button"
            className="bolt-house__choice"
            disabled={pending !== null}
            onClick={() => void choose('ex96')}
          >
            <strong>96EX</strong>
            <span>
              White-label Betfair no Chrome (96ex.one), saldo em dólar. Usa o mesmo id de evento da
              Futodds/Betfair. Login na janela do Chrome.
            </span>
          </button>
          <button
            type="button"
            className="bolt-house__choice"
            disabled={pending !== null}
            onClick={() => void choose('golazo')}
          >
            <strong>Golazo</strong>
            <span>
              Plataforma da 4casters com a marca Golazo, saldo em dólar. Informe o usuário e a senha da
              Golazo em Configurações. Ordem no livro exige US$ 10 do outro lado.
            </span>
          </button>
        </div>
        {error && <p className="bolt-house__error">{error}</p>}
      </div>
    </div>
  )
}
