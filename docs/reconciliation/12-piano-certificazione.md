# 12 — Piano di certificazione

Livelli di evidenza (AGENTS.md §5): L1 unit/mock → L2 SIM → L3 sandbox ufficiale → L4 REAL read-only → L5 REAL mutativo. **L5 e LIVE non sono autorizzati.**

Stato al 21/12/2026 (✅ = scheda completata). L'harness in-process con trasporto simulato eseguito sull'artefatto installato è L1 sull'artefatto, non L2.

| Provider | Livello attuale | Prossimo livello | Prerequisiti | Scheda |
|---|---|---|---|---|
| Betfair int./BR | L1 + L2 (multi-livello) | L4 | RC-B01 ✅ (#77), RC-H01 ✅ (#85), RC-H06; lookup customerRef BLOCKED (FU-H01-D, G-02); account e login dell'utente | RC-P01 |
| Betfair Italia | nessuno (non implementata) | L1 | RC-B01, RC-H14 | RC-P02 |
| Betional | L1 + L2 top-of-book | L4 | RC-H02 ✅ (#86), RC-H07; autorizzazione dell’operatore (T&C 7.3): REAL BLOCKED fino ad allora | RC-P03 |
| 96EX | L1 + L2 top-of-book | L4 | RC-H05, RC-H08; termini e documentazione verificati (REAL BLOCKED fino ad allora) | RC-P04 |
| BetDEX | L1 (recovery E03 anche su mock nel bundle) | L3 sandbox, poi L4 | RC-H09 (R3), RC-H10; solo sandbox ufficiale gratuita e consentita; nessuna spesa né volume per i $500/settimana (REAL BLOCKED) | RC-P09, RC-P05 |
| Magic Markets | L1 (anche eseguito sull'artefatto installato, #87) | L2 (RC-D01), poi L4 | RC-H03 ✅ (#87), RC-R01, RC-D01, RC-H11; verifica o autorizzazione ufficiale (ToS 27.1 e 5.7); deposito minimo API 10 USDT (operazione finanziaria NON autorizzata) | RC-P06 |
| 4casters | L1 | L2 (RC-D03), poi L4 | RC-H04, RC-D03, RC-H12; termini; account dell'utente | RC-P07 |
| Golazo | L1 | L2, poi L4 | RC-H04, RC-D03, RC-H13; host API; account separato; API Key Golazo su conto reale (D-GOL-KEY) | RC-P08 |
| Next Play | nessuno (33 operazioni NOT_IMPLEMENTED su `main`) | L1 (RC-NP01…NP03), L2 (RC-NP08) | RC-NP01…NP04, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03; REAL read-only BLOCKED (autorizzazione separata); sandbox ufficiale non documentata (RC-NP11) | RC-NP05, RC-NP11 |
| LIVE (tutti) | — | solo piano | Tutte le schede B, RC-O01, L4 di ciascun provider incluso Betfair Italia (RC-P01…RC-P08, compresa RC-P02), budget > 0 approvato | RC-P10 |

Prerequisiti comuni a tutte le RC-P01…P08, riportati anche nelle dipendenze delle schede (rilievi B-1 e M-4 della revisione 1): RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 (N2, condizione 7). RC-P05 dipende anche da RC-H09 (R3) e RC-H10; RC-P09 da RC-H09, RC-H10, RC-G05 e RC-N03.

Regola (decisione del proprietario del 20/12/2026, osservazione n-1 della revisione 2): **nessun provider può essere dichiarato certificato LIVE senza la propria certificazione read-only precedente.** RC-P10 dipende quindi da RC-P01…RC-P08, inclusa RC-P02; Betfair Italia resta condizionata a RC-H14 tramite RC-P02.

Livelli di evidenza da distinguere sempre (G-11): estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only, REAL operativo. L’estrazione non è un’installazione. Limiti gVisor, libfuse2 e GUI documentati; una verifica impossibile resta BLOCKED o NOT EXECUTED.

Procedura comune L4:
1. Artefatto della PR installato in isolamento su Agent37 o sul computer dell'utente (XDG temporaneo, /opt/OpenBot non toccato).
2. Login manuale dell'utente.
3. Guardia di rete con allowlist delle sole letture.
4. Esecuzione della checklist.
5. Report sanitizzato con esito PASS/FAIL/BLOCKED per ogni capability.
6. Revisione indipendente.
