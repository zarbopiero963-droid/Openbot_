# 07 — Difetti, regressioni e rischi (Registro D)

Snapshot: `main` 4a9feba. Gli stati sono verificati nel codice dove è indicato un file:riga. Tutti i rilievi sono statici (L1): nessuna esecuzione reale.

| ID | Gravità | Descrizione | Evidenza | Stato | PR |
|---|---|---|---|---|---|
| **D-GEO-1** | **CRITICAL (conformità)** | Geolocalizzazione falsificata (San Paolo) e permesso geolocation concesso in automatico a qualsiasi origin che contenga "betfair"; ritenta fino a 5 volte la pagina geolocation-required | betfairGeolocation.ts:4-8,10-26,28-40; BrowserManager.ts:323; externalChrome.ts:191-203; importato in 28cacd9 e presente anche in upstream | APERTO, preesistente | RC-B01 |
| D-AMB-1 | HIGH | Betional: `!placed.ok` → REJECTED senza lookup | BetionalProvider.ts:234-241 | APERTO | RC-H02 |
| D-AMB-2 | HIGH | Magic: requestUuid casuale a ogni chiamata; esito non ok o order_id assente → REJECTED | MagicMarketsProvider.ts:236-249; docs ufficiali | APERTO | RC-H03 |
| D-AMB-3 | HIGH | Betfair: fino a 6 endpoint di placement tentati in sequenza dopo un esito non ok (retry cieco) | BetfairApiExecutor.ts:445-544 | APERTO | RC-H01 |
| D-AMB-4 | MEDIUM-HIGH | 4casters/Golazo: lista vuota dal lookup → REJECTED | FourcastersProvider.ts:415-436 | APERTO | RC-H04 |
| D-AMB-5 | MEDIUM | 96EX: solo evaluate-timeout porta a PENDING | Ex96Provider.ts:425-461 | APERTO | RC-H05 |
| (contesto D-AMB) | — | Un REJECTED senza id esterno non blocca un reinvio | ExecutionEngine.ts:141-146 | — | RC-G01 |
| P1 | HIGH | Nessun kill switch nel livello di esecuzione | grep: 0 | APERTO, prerequisito di qualsiasi LIVE | RC-B02 |
| P2 | HIGH | Il settlement esegue cancelIfOpen anche in SIMULATION (righe non recuperate di BetDEX e 4casters) | SettlementService | APERTO | RC-B03 |
| P3 | MEDIUM | HousePicker → defaultMode REAL senza conferma, più autoStartBot | App.tsx, HousePicker | APERTO | RC-B03 |
| P4 | LOW | UNKNOWN legacy con reference UUID irrisolvibili | #14 | APERTO | RC-H09 |
| R1 | HIGH | Cancellazione automatica delle righe recuperate | — | CORRETTO in 9016a02 | — |
| R2 | MEDIUM | Test tautologici | — | CORRETTO in 9016a02 | — |
| R3 | MEDIUM | Reference BetDEX non documentato | OpenAPI `{"type":"string"}` | ACCETTATO solo per E03; REAL BLOCKED | RC-H09 (#14) |
| R4 | MEDIUM | Stake al posto della quantità abbinata | #15 | APERTO | RC-C02 |
| R5 | LOW | Lookup BetDEX limitato alla prima pagina (500) | #14 | APERTO | RC-H09 |
| R6 | LOW | Il salvataggio delle credenziali BetDEX non avvia la riconciliazione | — | APERTO | RC-H10 |
| R7 | LOW | Settlement e recovery non serializzati | — | PARZIALE | RC-C03 |
| R8 | LOW | Guardia di rete dell'harness Agent37 in-process (gVisor) | — | LIMITE DOCUMENTATO | — |
| N1 | — | Orchestratore E03 | — | CORRETTO in f80954a | — |
| N2 | MEDIUM | Flake Windows; causa NON DETERMINATA | #16 | APERTO, rischio accettato con condizioni | RC-N03 |
| N3 | LOW | Il backfill della migrazione 020 si basa su status_message | — | LIMITE | RC-C03 |
| N4 | LOW | Marcatore read-only permanente; il downgrade lo ignora | — | LIMITE | RC-C03 |
| D-WIN-1 | MEDIUM | Altri fallimenti Windows: run 49818264509 attempt 1 (TestTimeoutError, e2e:181, main ae2fe87); run 49678678874 EPERM su rename | job 153493321951 | Evidenza per #16, causa NON DETERMINATA | RC-N03 |
| D-REP-1 | LOW (processo) | Il body della #4 riportava "CI post-merge E02 PASS" senza menzionare l'attempt 1 FAIL | run 49818264509 | RETTIFICATO in questa riconciliazione | — |
| D-DOC-1 | LOW (documentale) | I commenti #4 7754302941 e PR #11 7754302103 riportano la direzione dei prezzi inversa. Corretta, da codice e test: BACK → quota più alta; LAY → quota più bassa | SimulationMatchingEngine.ts:80-82 | RETTIFICATO in questa riconciliazione | — |
| D-CR-1 | LOW | L'esposizione in BotEngine legge la modalità dopo execute | BotEngine.ts:266 | APERTO (1 dei 14 rilievi CR della PR #11) | RC-B03 |
| D-CR-OK | — | 13 rilievi CR su 14 (review 6361848442) verificati corretti su main | SimulationMatchingEngine.ts:80-101; SimulationOrderAdapter; storage index.ts:651-831; database.ts (retry 019); AppOrchestrator.ts:82; test :163-165 | CORRETTI | — |
| D-MAG-1 | MEDIUM | Magic getMarketData: id evento errato (segmento sport), nessuna size | MagicMarketsProvider.ts:111 | APERTO; thread PR #11 segnato risolto ma il bot non conferma | RC-D01 |
| D-SEC-2 | MEDIUM | BrowserView provider con sandbox:false | BrowserManager.ts:313-315 | APERTO | RC-B05 |
| D-SEC-3 | LOW | Token Futodds nella query string (non loggato) | FutoddsApi.ts:12-14 | APERTO | RC-B06 |
| D-DEV-17 | LOW (processo) | Agent37 NOT EXECUTED nella PR #17 nonostante il gate storico "per ogni scheda" | #4 c37 | DA DECIDERE | RC-G05 |
| D-INC-6 | LOW (processo) | Il primo smoke Agent37 della PR #6 ha scritto nel profilo utente (/home/node/.config/openbot) senza cancellazioni | PR #6 | MITIGATO (regola XDG temporaneo) | — |
| D-GUI-1 | LOW | GUI su desktop fisico mai certificata; SIGTRAP allo shutdown nella PR #1 | PR #1 | APERTO | RC-M02 |
| D-LEGAL-1 | BLOCCO | Termini di Betional (7.3) e Magic (27.1) restrittivi sull'automazione | Registro F | DECISIONE DEL PROPRIETARIO | RC-P03, RC-P06 |
| D-ACC-1 | BLOCCO | Accesso API reale BetDEX: ≥ $500/settimana | developers.betdex.com | BLOCKED (budget zero) | RC-P05 |

Regressioni: confrontando la storia delle PR #1–#17 non risultano regressioni funzionali su main. I fallimenti post-merge (ab00af8, 5f9f2ff) sono stati corretti dalle PR #3 e #8; il caso ae2fe87 è registrato come D-WIN-1.
