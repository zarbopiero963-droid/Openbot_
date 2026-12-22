import { useEffect, useState } from 'react'
import type { BackupKind, BackupStatus } from '@bolt-types/index'

const RESTORE_PHRASE = 'RESTAURAR'

const KIND_LABEL: Record<BackupKind, string> = {
  manual: 'Feita por você',
  auto: 'Automática',
  'pre-restore': 'Antes de uma restauração',
  rescue: 'Dados salvos da memória',
  migration: 'Antes de uma atualização'
}

export function BackupSection() {
  const [status, setStatus] = useState<BackupStatus | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [phrase, setPhrase] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const run = async (action: () => Promise<string | null>) => {
    setBusy(true)
    setMessage(null)
    setError(null)
    try {
      setMessage(await action())
      setStatus(await window.boltAPI.getBackups())
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    void run(async () => null)
  }, [])

  const create = () => run(async () => `Cópia criada: ${(await window.boltAPI.createBackup()).name}`)
  const restore = (name: string) => run(async () => {
    await window.boltAPI.restoreBackup(name, phrase)
    setSelected(null)
    return 'O OpenBot vai fechar. Abra-o de novo para concluir a restauração.'
  })

  return (
    <section className="bolt-settings__section">
      <h3>Cópias de segurança e registros</h3>
      <p className="bolt-settings__note">
        O OpenBot faz uma cópia do banco de dados por dia e guarda as 7 últimas. As outras cópias nunca são apagadas.
      </p>
      {status?.lastRestore && (
        <p role="status" className={`bolt-settings__feedback ${status.lastRestore.error ? 'bolt-settings__feedback--error' : ''}`}>
          {status.lastRestore.error
            ? `Restauração não feita: ${status.lastRestore.error}. Os dados não mudaram.`
            : `Restaurado neste início: ${status.lastRestore.name}. O kill switch está ativo e o LIVE desativado: confira na casa as ordens feitas depois da cópia.`}
        </p>
      )}
      <button type="button" className="bolt-settings__btn" disabled={busy} onClick={() => void create()}>
        Criar cópia agora
      </button>
      {status && (
        <>
          <div className="bolt-settings__mapping-table-wrap">
            <table className="bolt-settings__mapping-table">
              <thead>
                <tr><th>Data</th><th>Tipo</th><th>Tamanho</th><th></th></tr>
              </thead>
              <tbody>
                {status.backups.map((item) => (
                  <tr key={item.name}>
                    <td title={item.name}>{new Date(item.createdAt).toLocaleString('pt-BR')}</td>
                    <td>{KIND_LABEL[item.kind]}</td>
                    <td>{(item.size / 1024).toFixed(0)} KB</td>
                    <td>
                      <button
                        type="button"
                        className="bolt-settings__btn"
                        disabled={busy}
                        onClick={() => { setSelected(item.name); setPhrase('') }}
                      >
                        Restaurar…
                      </button>
                    </td>
                  </tr>
                ))}
                {status.backups.length === 0 && <tr><td colSpan={4}>Nenhuma cópia ainda.</td></tr>}
              </tbody>
            </table>
          </div>
          {selected && (
            <div role="group" aria-label="Confirmar restauração">
              <p className="bolt-settings__note">
                Restaurar <code>{selected}</code>? Todos os dados voltam ao momento da cópia. As ordens registradas depois
                deixam de aparecer e de contar nos limites, mesmo que ainda estejam abertas na casa. Os dados atuais são
                copiados antes, o kill switch fica ativo e o LIVE desativado.
              </p>
              <label className="bolt-settings__label" htmlFor="restore-phrase">Para confirmar, digite {RESTORE_PHRASE}</label>
              <div className="bolt-settings__token">
                <input
                  id="restore-phrase"
                  className="bolt-settings__token-input"
                  value={phrase}
                  autoComplete="off"
                  onChange={(event) => setPhrase(event.target.value)}
                />
                <button
                  type="button"
                  className="bolt-settings__btn"
                  disabled={busy || phrase !== RESTORE_PHRASE}
                  onClick={() => void restore(selected)}
                >
                  Restaurar e fechar o OpenBot
                </button>
                <button type="button" className="bolt-settings__btn" onClick={() => setSelected(null)}>Cancelar</button>
              </div>
            </div>
          )}
          <p className="bolt-settings__note">Cópias: <code>{status.directory}</code></p>
          {status.logDirectory && (
            <p className="bolt-settings__note">Registros (até 5 arquivos de 10 MB): <code>{status.logDirectory}</code></p>
          )}
        </>
      )}
      {message && <p role="status" className="bolt-settings__feedback">{message}</p>}
      {error && <p role="alert" className="bolt-settings__feedback bolt-settings__feedback--error">{error}</p>}
    </section>
  )
}
