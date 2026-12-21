# Archivio

Copie verificabili di documenti esterni al repository, salvate prima di una modifica (AGENTS.md §14.4).

| File | Fonte | Acquisizione | sha256 |
|---|---|---|---|
| `issue-4-corpo-2026-12-21.md` | Corpo della Issue #4 (`GET /repos/zarbopiero963-droid/Openbot_/issues/4`, campo `body`), ultimo aggiornamento del corpo all'«aggiornamento 4» del 20/12/2026; `updated_at` dell'issue 2026-12-21T12:07:37Z | 21/12/2026, prima della riscrittura del corpo come stato corrente (mandato supplementare del 21/12/2026, punto 4) | `ee79714a615759fe4360a247717380b9836c975271f0e52e7f165b759c53e4b1` |

Il file è il campo `body` restituito dall'API seguito da un newline finale (output di `gh api … --jq .body`). Verifica: `sha256sum issue-4-corpo-2026-12-21.md`.
