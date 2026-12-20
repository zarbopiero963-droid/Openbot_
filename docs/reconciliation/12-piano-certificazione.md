# 12 — Piano di certificazione

Livelli di evidenza (AGENTS.md §5): L1 unit/mock → L2 SIM → L3 sandbox ufficiale → L4 REAL read-only → L5 REAL mutativo. **L5 e LIVE non sono autorizzati.**

| Provider | Livello attuale | Prossimo livello | Prerequisiti | Scheda |
|---|---|---|---|---|
| Betfair int./BR | L1 + L2 (multi-livello) | L4 | RC-B01, RC-H01, RC-H06; account e login dell'utente | RC-P01 |
| Betfair Italia | nessuno (non implementata) | L1 | RC-B01, RC-H14 | RC-P02 |
| Betional | L1 + L2 top-of-book | L4 | RC-H02, RC-H07; decisione su T&C 7.3 | RC-P03 |
| 96EX | L1 + L2 top-of-book | L4 | RC-H05, RC-H08; termini | RC-P04 |
| BetDEX | L1 (recovery E03 anche su mock nel bundle) | L3 sandbox, poi L4 | RC-H09 (R3), RC-H10; autorizzazione sandbox; accesso API (≥ $500/settimana: BLOCKED) | RC-P09, RC-P05 |
| Magic Markets | L1 | L2 (RC-D01), poi L4 | RC-H03, RC-D01, RC-H11; decisione su ToS 27.1 e 5.7; deposito minimo API 10 USDT (operazione finanziaria NON autorizzata) | RC-P06 |
| 4casters | L1 | L2 (RC-D03), poi L4 | RC-H04, RC-D03, RC-H12; termini; account dell'utente | RC-P07 |
| Golazo | L1 | L2, poi L4 | RC-H04, RC-D03, RC-H13; host API; account separato; API Key Golazo su conto reale (D-GOL-KEY) | RC-P08 |
| LIVE (tutti) | — | solo piano | Tutte le schede B, RC-O01, L4 dei provider, budget > 0 approvato | RC-P10 |

Prerequisiti comuni a tutte le RC-P01…P08, riportati anche nelle dipendenze delle schede (rilievi B-1 e M-4 della revisione 1): RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 (N2, condizione 7). RC-P05 dipende anche da RC-H09 (R3) e RC-H10; RC-P09 da RC-H09, RC-H10, RC-G05 e RC-N03.

Procedura comune L4:
1. Artefatto della PR installato in isolamento su Agent37 o sul computer dell'utente (XDG temporaneo, /opt/OpenBot non toccato).
2. Login manuale dell'utente.
3. Guardia di rete con allowlist delle sole letture.
4. Esecuzione della checklist.
5. Report sanitizzato con esito PASS/FAIL/BLOCKED per ogni capability.
6. Revisione indipendente.
