# 07 — Difetti, regressioni e rischi (Registro D)

Snapshot: `main` 4a9feba. Gli stati sono verificati nel codice dove è indicato un file:riga. Tutti i rilievi sono statici (L1): nessuna esecuzione reale.

| ID | Gravità | Descrizione | Evidenza | Stato | PR |
|---|---|---|---|---|---|
| **D-GEO-1** | **CRITICAL (conformità)** | Geolocalizzazione falsificata (San Paolo) e permesso geolocation concesso in automatico a qualsiasi origin che contenga "betfair"; ritenta fino a 5 volte la pagina geolocation-required | betfairGeolocation.ts:4-8,10-26,28-40; BrowserManager.ts:323; externalChrome.ts:191-203; importato in 28cacd9 e presente anche in upstream | RISOLTO — RC-B01, PR #77, merge `c236bc8` (20/12/2026): rimozione completa della falsificazione (decisione del proprietario del 20/12/2026); residui FU-B01-A/B/D → RC-B05 (registro 18) | RC-B01 |
| D-AMB-1 | HIGH | Betional: `!placed.ok` → REJECTED senza lookup | BetionalProvider.ts:234-241 | RISOLTO (RC-H02, PR #86, `3936b73`): esito ambiguo → UNKNOWN con lookup read-only rigoroso (DT-004) | RC-H02 |
| D-AMB-2 | HIGH | Magic: requestUuid casuale a ogni chiamata; esito non ok o order_id assente → REJECTED | MagicMarketsProvider.ts:236-249; docs ufficiali | RISOLTO — RC-H03, PR #87, merge `6798f02` (21/12/2026): request_uuid = riferimento persistito; POST con un solo tentativo; lookup `tracked/{uuid}`; REJECTED solo con rifiuto documentato confermato dal lookup (DT-005). Riconciliazione al riavvio: FU-H03-A → RC-R01 | RC-H03 |
| D-AMB-3 | HIGH | Betfair: invii multipli dello stesso ordine. Fino a 5 endpoint di placement in sequenza (4 solo BR + 1 globale) e, per ciascuno, fino a 3 trasporti in cascata in fetchWithSession (Chrome esterno, pagina, partizione) che ripetono la stessa POST su esito !ok: fino a 15 POST (BR) o 3 (internazionale) per un ordine. Correzione dopo la revisione 1: la prima versione indicava 6 endpoint e ometteva i trasporti | BetfairApiExecutor.ts:152-174, 440-483 | RISOLTO — RC-H01, PR #85, merge `9dc14a8` (un solo trasporto per POST; endpoint successivo solo dopo errore di protocollo JSON-RPC su attempt JSON-RPC) | RC-H01 |
| D-AMB-6 | HIGH | Betfair: esito promosso ad ACCEPTED/UNMATCHED senza betId ("Ordem enviada — betId pendente"), contro AGENTS.md §4 | BetfairApiExecutor.ts:496-527 | RISOLTO — RC-H01, PR #85, merge `9dc14a8` (successo senza betId → PENDING) | RC-H01 |
| D-AMB-4 | MEDIUM-HIGH | 4casters/Golazo: lista vuota dal lookup → REJECTED | FourcastersProvider.ts:415-436 | RISOLTO — RC-H04, PR #92, merge `83aa5cd` (21/12/2026): esito incerto (rete, timeout, 4xx/5xx, risposta senza createdSessions, eccezione) → UNKNOWN con 4 lookup read-only per userReference e verifica d'identità; lista vuota mai REJECTED; un solo POST a livello HTTP; nessun reinvio dopo rejected_order_too_small (DT-007). Riconciliazione al riavvio di un ordine trovato: FU-H04-A (RC-H12) | RC-H04 |
| D-AMB-5 | MEDIUM | 96EX: solo evaluate-timeout porta a PENDING | Ex96Provider.ts:425-461 | RISOLTO — RC-H05, PR #93, merge `c5cc4b1` (21/12/2026): ogni esito non confermato dopo la consegna della POST → UNKNOWN; istantanea read-only delle offerte prima dell'invio e lookup per attributi rigoroso; adozione solo di un'offerta nuova e univoca, mai cancellata automaticamente; NOT_SENT solo senza frame (DT-008). Riavvio: UNKNOWN senza reinvio, risoluzione assistita in RC-R02 (FU-H05-A) | RC-H05 |
| (contesto D-AMB) | — | Un REJECTED senza id esterno non blocca un reinvio | ExecutionEngine.ts:141-146 | — | RC-G01 |
| P1 | HIGH | Nessun kill switch nel livello di esecuzione | grep: 0 | CORRETTO dalla PR di RC-B02 (#25, DT-011; commit di merge da annotare nella PR successiva): stato durevole, gate prima di ogni richiesta mutativa di tutti i provider e della SIM | RC-B02 |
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
| N2 | MEDIUM | Flake Windows; causa NON DETERMINATA alla data della riconciliazione | #16 | RISOLTO — RC-N03, PR #80, merge `221d3d3` (20/12/2026): cause S1 timeout di 5 s, S2 EPERM su rename, S3 EPERM/EACCES/EBUSY sul lock; T-N03-02 0/500. Residui FU-N03-A…C → RC-N02, RC-O01 (registro 18) | RC-N03 |
| D-LOW-1 | LOW | PR #17: manca il test automatico del ripristino in storeFourcastersCredentials | AppOrchestrator.ts:1104; body #4 ("Restano aperti") | APERTO | RC-H12 |
| D-LOW-2 | LOW | PR #17: la documentazione 4casters non cita gli endpoint di trading utilizzabili con la API Key | body #4; il revisore segnala che docs.4casters.io/pages/authentication.md indica la API Key per "bots, scripts, backend jobs" (da citare con URL e data in RC-H12) | APERTO | RC-H12 |
| D-GOL-KEY | LOW | PR #17: API Key Golazo non verificata su conto reale | body #4 | APERTO (BLOCKED: richiede account dell'utente) | RC-P08 |
| N3 | LOW | Il backfill della migrazione 020 si basa su status_message | — | LIMITE | RC-C03 |
| N4 | LOW | Marcatore read-only permanente; il downgrade lo ignora | — | LIMITE | RC-C03 |
| D-WIN-1 | MEDIUM | Altri fallimenti Windows: run 49818264509 attempt 1 (TestTimeoutError, e2e:181, main ae2fe87); run 49678678874 EPERM su rename | job 153493321951 | RISOLTO — ricondotto alle cause S1/S2 diagnosticate da RC-N03 (PR #80, `221d3d3`) | RC-N03 |
| D-REP-1 | LOW (processo) | Il body della #4 riportava "CI post-merge E02 PASS" senza menzionare l'attempt 1 FAIL | run 49818264509 | RETTIFICATO in questa riconciliazione | — |
| D-DOC-1 | LOW (documentale) | I commenti #4 7754302941 e PR #11 7754302103 riportano la direzione dei prezzi inversa. Corretta, da codice e test: BACK → quota più alta; LAY → quota più bassa | SimulationMatchingEngine.ts:80-82 | RETTIFICATO in questa riconciliazione | — |
| D-CR-1 | LOW | L'esposizione in BotEngine legge la modalità dopo execute | BotEngine.ts:266 | APERTO (1 dei 20 rilievi CodeRabbit della review 6361848442 sulla PR #11: 18 corretti, 2 aperti; rettifica n-2 della revisione 2) | RC-B03 |
| D-CR-OK | — | Review CodeRabbit 6361848442: 20 rilievi in totale (14 nel body: 13 Minor + 1 Trivial; 6 Major inline). Corretti 18: i 13 del body elencati in D-CR-1 escluso; inline 4938216204 (direzione, quotedMeetsLimit), 4938216193 (commissione configurabile, SettingsPage), 4938216172 (riconciliazione SIM attiva con bookmaker, indipendente dalla modalità: simulationReconciliation.ts:4-6), 4938216179 (PENDING/UNKNOWN SIM esclusi dal settlement: storage index.ts:926-943), 4938216219 (runTransaction ripristina lo snapshot: database.ts:394-418). Aperti 2: D-CR-1 e 4938216212 (snapshot SIM BetDEX/4casters, e parte Magic = D-MAG-1) | come indicato | 18 CORRETTI / 2 APERTI | RC-B03, RC-D01..D03 |
| D-MAG-1 | MEDIUM | Magic getMarketData: id evento errato (segmento sport), nessuna size | MagicMarketsProvider.ts:111 | APERTO; thread PR #11 segnato risolto ma il bot non conferma | RC-D01 |
| D-SEC-2 | MEDIUM | BrowserView provider con sandbox:false | BrowserManager.ts:313-315 | APERTO | RC-B05 |
| D-SEC-3 | LOW | Token Futodds nella query string (non loggato) | FutoddsApi.ts:12-14 | APERTO | RC-B06 |
| D-DEV-17 | LOW (processo) | Agent37 NOT EXECUTED nella PR #17 nonostante il gate storico "per ogni scheda" | #4 c37 | ACCETTATA solo per la PR #17 (Decisione del proprietario del 20/12/2026); per il futuro Agent37 obbligatorio per le PR applicative pertinenti (Registro G, G-11) | RC-G05 |
| D-INC-6 | LOW (processo) | Il primo smoke Agent37 della PR #6 ha scritto nel profilo utente (/home/node/.config/openbot) senza cancellazioni | PR #6 | MITIGATO (regola XDG temporaneo) | — |
| D-GUI-1 | LOW | GUI su desktop fisico mai certificata; SIGTRAP allo shutdown nella PR #1 | PR #1 | APERTO | RC-M02 |
| D-LEGAL-1 | BLOCCO | Termini di Betional (7.3) e Magic (27.1) restrittivi sull'automazione | Registro F | DECISO il 20/12/2026: Betional REAL BLOCKED fino all’autorizzazione dell’operatore; Magic: nessuna automazione su account reali, verifica o autorizzazione ufficiale prima del REAL (G-03, G-04) | RC-P03, RC-P06 |
| D-ACC-1 | BLOCCO | Accesso API reale BetDEX: ≥ $500/settimana | developers.betdex.com | BLOCKED (budget zero) | RC-P05 |

Regressioni: confrontando la storia delle PR #1–#17 non risultano regressioni funzionali su main. I fallimenti post-merge (ab00af8, 5f9f2ff) sono stati corretti dalle PR #3 e #8; il caso ae2fe87 è registrato come D-WIN-1.
