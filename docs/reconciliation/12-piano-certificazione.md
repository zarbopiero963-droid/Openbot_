# 12 — Piano di certificazione

Livelli di evidenza (AGENTS.md §5): L1 unit/mock → L2 SIM → L3 sandbox ufficiale → L4 REAL read-only → L5 REAL mutativo. **L5 e LIVE non sono autorizzati.**

| Provider | Livello attuale | Prossimo livello | Prerequisiti | Scheda |
|---|---|---|---|---|
| Betfair int./BR | L1 + L2 (multi-livello) | L4 | RC-B01, RC-H01, RC-H06, RC-B02/B03, RC-G05; account e login dell'utente | RC-P01 |
| Betfair Italia | nessuno (non implementata) | L1 | RC-H14 | RC-P02 |
| Betional | L1 + L2 top-of-book | L4 | Decisione su T&C 7.3; RC-H02, RC-H07 | RC-P03 |
| 96EX | L1 + L2 top-of-book | L4 | Termini; RC-H05, RC-H08 | RC-P04 |
| BetDEX | L1 (recovery E03 anche su mock nel bundle) | L3 sandbox, poi L4 | Autorizzazione sandbox; R3; accesso API (≥ $500/settimana: BLOCKED) | RC-P09, RC-P05 |
| Magic Markets | L1 | L2 (RC-D01), poi L4 | Decisione su ToS 27.1; deposito minimo API 10 USDT (operazione finanziaria NON autorizzata) | RC-P06 |
| 4casters | L1 | L2 (RC-D03), poi L4 | Termini; account dell'utente | RC-P07 |
| Golazo | L1 | L2, poi L4 | Host API; account separato | RC-P08 |
| LIVE (tutti) | — | solo piano | Tutte le schede B, RC-O01, L4 dei provider, budget > 0 approvato | RC-P10 |

Procedura comune L4:
1. Artefatto della PR installato in isolamento su Agent37 o sul computer dell'utente (XDG temporaneo, /opt/OpenBot non toccato).
2. Login manuale dell'utente.
3. Guardia di rete con allowlist delle sole letture.
4. Esecuzione della checklist.
5. Report sanitizzato con esito PASS/FAIL/BLOCKED per ogni capability.
6. Revisione indipendente.
