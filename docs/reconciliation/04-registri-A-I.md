# 04 — Registri di riconciliazione A–I

Snapshot: `main` 4a9feba (19/12/2026). La catena di ogni voce è: REQUISITO → FONTE → CODICE → INTERFACCIA → TEST → EVIDENZA → STATO → PR residua. Gli ID sono stabili. Le schede `RC-*` sono in `09-schede/` e la roadmap è in `08-roadmap.md`.

Livelli di evidenza (AGENTS.md §5): **L1** unit/mock · **L2** SIM · **L3** sandbox ufficiale · **L4** REAL read-only · **L5** REAL mutativo.

## Registro A — Requisiti e decisioni approvate

| ID | Requisito / decisione | Fonte | Codice | Interfaccia | Test | Evidenza | Stato | PR residua |
|---|---|---|---|---|---|---|---|---|
| A-GOV-01 | Una sola PR di lavoro alla volta, merge solo con tutti i gate | AGENTS.md §2; #4 governance | — | — | — | Storico PR #1–#17 sequenziali | RISPETTATO | — |
| A-GOV-03 | Famiglia browser: nessun bypass di CAPTCHA, MFA o restrizioni geografiche | AGENTS.md §3.2 | src/browser/betfairGeolocation.ts | BrowserView Betfair | assente | D-GEO-1 | RISPETTATO dal 20/12/2026 — violazione preesistente rimossa da RC-B01 (PR #77, `c236bc8`); residui FU-B01-A/B/D risolti da RC-B05 (PR #100, `790080e`) | RC-B01 |
| A-GOV-04 | Mai un retry cieco; un esito ambiguo resta incerto; audit history | AGENTS.md §4 | ExecutionEngine.ts:141-146,317; adapter | — | E01/E03 parziali | D-AMB-1..5; C-AUD-1 | PARZIALE — contratto comune RC-G01 (#83, `2598f57`); Betfair RC-H01 (#85, `9dc14a8`), Betional RC-H02 (#86, `3936b73`), Magic RC-H03 (#87, `6798f02`) completati; 4casters/Golazo RC-H04 (#92), 96EX RC-H05 (#93) e RC-R01 (#94) completati; storico append-only RC-C01 (#103) completato; risoluzione assistita RC-R02 (#104, `66a3a47`, 22/12/2026, livello 1, DT-019) | RC-G01, RC-H01..H05, RC-C01, RC-R01, RC-R02 |
| A-GOV-05 | LIVE OFF; kill switch, limiti e separazione delle modalità nel livello di esecuzione | AGENTS.md §5 | ExecutionEngine.setMode:67; AppOrchestrator:710-720 | Selettore modalità, HousePicker | tests/execution/killSwitch*.test.ts, tests/api/*KillSwitch.test.ts (RC-B02); tests/execution/realGate.test.ts, tests/api/AppOrchestratorRealGate.test.ts (RC-B03); tests/execution/executionLimits.test.ts, tests/execution/killSwitchProviders.test.ts (RC-B04) | P1, P2, P3 corretti (RC-B02, RC-B03) | Kill switch (DT-011), gate LIVE/REAL (DT-012) e limiti nel motore (DT-013, PR #98) implementati, livello 1; restano FU-B04-A…D | RC-B02, RC-B03, RC-B04 |
| A-GOV-06 | Nessun segreto in log, fixture o artefatti | AGENTS.md §6 | src/secrets (redazione unica, archivio unico) | — | tests/secrets, scansione di log e pacchetti in CI | — | APPLICATO dalla PR #101 (`66380ca`, 22/12/2026, livello 1, DT-016); residui FU-B06-A, FU-B06-B, FU-B06-D, FU-B06-E | RC-B06 |
| A-GOV-12 | Ripresa di una scheda sbloccata (FU-GOV-B): non si interrompe la PR corrente; dopo il suo post-merge si rivalutano le dipendenze e la scheda riprende nell'ordine cronologico, con precedenza agli arretrati eseguibili; eccezione per P0/P1 di sicurezza, integrità dei dati, esposizione o correttezza degli ordini; una sola PR operativa | Disposizione del proprietario del 21/12/2026, #4 c7912414086 (trascrizione dell'agente con provenienza) | — | — | — | Integrata in AGENTS.md §13.6 dalla PR di RC-H04 (#23); FU-GOV-B nel registro 18 | APPLICATO | — |
| A-GOV-11 | Stop conditions | AGENTS.md §11 | — | — | — | D-GEO-1, termini provider | APPLICATO (escalation in #4) | — |
| A-SEQ | Sequenza vincolante in 15 punti | #4 body, "aggiornamento 3" | — | — | — | Punti 1–15 completati: riconciliazione (PR #75), revisione indipendente, approvazione del proprietario del 20/12/2026 e ripresa dello sviluppo (RC-B01, PR #77) | COMPLETATA — l'esecuzione della roadmap segue AGENTS.md §13.6 e l'ordine cronologico di `08-roadmap.md` | — |
| A-N2 | Autorizzazione condizionata N2: 7 condizioni (in particolare 4: #16 aperta fino a diagnosi; 7: rischi risolti prima della certificazione REAL) | #4 c7876262274 | — | — | — | #16 chiusa dopo la diagnosi di RC-N03 (PR #80, `221d3d3`, 20/12/2026) | SODDISFATTA per le condizioni 4 (diagnosi) e 7 per N2; RC-N03 resta dipendenza di tutte le RC-P* | RC-N03 |
| A-R3 | Rischio R3 accettato solo per E03; BetDEX REAL BLOCKED | #4 c33/c36, #14 | BetDEX reference | — | — | — | VINCOLANTE | RC-H09 |
| A-R1A | La recovery è read-only (opzione A) | decisione del proprietario (PR #12) | OrderReconciliationService, recovered_at | — | 26 test E03 | Agent37 E03 75/75 | IMPLEMENTATO L1 + mock su bundle | — |
| A-E01 | Ciclo PENDING/UNKNOWN, idempotenza, reference stabile | #4 E01 | PR #6 (migrazione 018) | — | test E01 | PR #6 merged 5f9f2ff | IMPLEMENTATO L1/L2; modifica ordine MANCANTE | RC-I01 |
| A-E02 | Simulatore deterministico, parziali, commissioni, scadenza | #4 E02 | SimulationMatchingEngine/OrderAdapter | — | 361/1 | PR #9/#11, Agent37 c5a789b PASS | IMPLEMENTATO L2 (Betfair multi-livello; 96EX e Betional multi-livello dal `71d1940` (#111), livello 1; Magic multi-livello dal `19587f8` (#108), livello 1; BetDEX multi-livello dal `2263594` (#109), livello 1; 4casters e Golazo multi-livello dal `d9c0597` (#110), livello 1; lato del book corretto per tutte le case in `19587f8`, DT-023; età dei prezzi, ritardo dal vivo e commissione del conto dal `75c733b` (#112), livello 1, DT-027) | RC-D01..D05 |
| A-E03 | Crash recovery; persistenza e integrità del registro eventi/audit | #4 E03 | PR #12 | — | E03 | merge 33ff433, 4ª revisione APPROVED con R3/N2 | IMPLEMENTATO L1 + mock; audit trail PRESENTE dalla PR #103 (`3bbde81`, 22/12/2026, livello 1, DT-018) | RC-C01, RC-C03 |
| A-E05 | Contract test comuni, capability | #4 E05 | — | — | — | capability dichiarate, nessun risultato vuoto (tests/contract) | PRESENTE da RC-G02 (PR #102, `3d7bf51`, 22/12/2026, livello 1, DT-017); funzioni mancanti in RC-H06..H13 | RC-G02, RC-H06..H13 |
| A-E06 | Sicurezza e safety | #4 E06 | — | — | — | P1–P3 corretti (RC-B02, RC-B03) | Implementati, livello 1 (limiti dalla PR #98); restano FU-B04-A…D | RC-B02..B04 |
| A-E07 | End-to-end | #4 E07 | — | — | — | — | MANCANTE | RC-O01 |
| A-MOT-DUTCH | Dutching BACK/LAY e liability (gruppo 4, fuori dalla tranche E01–E07) | #4 body §4 | assente | — | — | — | MANCANTE | RC-F02 |
| A-UNAE-01..10 | Universal Network Adapter Engine (vincolante): recorder, redazione, discovery, protocol analyzer, schema registry, adapter builder, runtime/isolamento, change detector, reconciliation, certification center | #4 c7744061730 | registratore e redazione per Betfair, Betional e 96EX (moduli 1–2, `ecc4495`, #113, DT-028); catalogo, analisi, registro degli schemi e blocco al cambio di formato (moduli 3–5 e 8, PR di RC-G04, DT-029); il resto manca | — | — | — | PARZIALE L1 (moduli 1–5, 8) | RC-G03 (1–2), RC-G04 (3–5, 8), RC-G05 (6, 7, 10), RC-G01/RC-C01 (9), RC-G02 (contratto) |
| A-UNAE-PILOT | Prova multi-operatore: adapter pilota senza API pubbliche, core invariato, nessuna regressione Betfair (§5 e passo 6) | #4 c7744061730 | assente | — | — | — | MANCANTE | RC-G06 |
| A-PROV-* | Provider da integrare: 96EX, Betfair Italia, BetDEX, Magic, 4casters, Golazo (separato), Betional | #4 PROV-old; decisione 15/12 (Golazo separato) | adapter in src/* tranne Betfair Italia | HousePicker | per adapter | — | PARZIALE (Betfair Italia ASSENTE) | RC-H*, RC-P* |
| A-DIST-L | Linux deb/AppImage, install/upgrade/purge | PR #1–#3 | electron-builder | — | install-smoke | CI | IMPLEMENTATO (GUI desktop fisica non certificata) | RC-N02, RC-M02 |
| A-DIST-W | Windows NSIS/portable, install/upgrade/uninstall | PR #5 | — | — | install-smoke Windows | CI | IMPLEMENTATO | RC-N02 |
| A-SEC-DEP | Audit delle dipendenze permanente | PR #7 | CI npm audit | — | — | 0 vulnerabilità al merge #7 | IMPLEMENTATO | — |
| A-CHR-01 | Stabilità Chrome/Chromium L/W (#20 storica) | #4 body | externalChrome.ts | — | — | — | PARZIALE | RC-N01 |
| A-AGENT37 | Agent37 obbligatorio per ogni scheda pertinente | #4 body (gate) | — | — | harness fuori repo | PR #17 NOT EXECUTED | DEVIAZIONE ACCETTATA solo per la PR #17 (Decisione del proprietario del 20/12/2026); regole future in G-11 | RC-G05 |
| A-STR-01 | Strategie contemporanee, duplicati, dati obsoleti, H24 | mandato §8 | StrategyEngine.ts | Strategie | parziali | C-STALE/CONFL/COOL | PARZIALE | RC-F01 |
| A-FUT-13 | Futodds esteso, a fine roadmap | #13 | FutoddsApi.ts | Tips | — | — | PIANIFICATO | RC-E01 |
| A-H24-01/02 | Automazione e stabilità H24 | mandato §10/§16 | — | — | — | — | PARZIALE: gli errori transitori Futodds non fermano il bot (RC-A01, PR #99, livello 1); supervisione e prova H24 mancanti | RC-A01, RC-M01, RC-M02 |
| A-ACC-01 / A-POS-01 | Contabilità, posizioni | mandato §7 | SettlementService.ts | Storico | parziali | R4 | PARZIALE | RC-L01, RC-I02, RC-C02 |
| A-CERT | Certificazione per livello e per provider | AGENTS.md §5/§10 | — | — | — | nessun L3, L4 o L5 | NON ESEGUITA | RC-P01..P10 |
| A-SEC-CRED | Archivio credenziali sicuro universale: nessun fallback `basic_text`, iniezione a runtime su VPS headless, inventario senza lettura dei valori | disposizione del proprietario del 20/12/2026 (16-nextplay.md §13) §1 | src/secrets | Impostazioni | tests/secrets, `rc-b06-electron.cjs` | NP-SEC-2 | PRESENTE dalla PR #101 (`66380ca`, 22/12/2026, livello 1) per le credenziali di oggi; chiave Next Play in RC-NP01 | RC-B06, RC-NP01 |
| A-NP-FUNC | Tutte le 33 operazioni Next Play documentate (singole, Combo, corse, catalogo, storico, settlement, correzioni) | disposizione del proprietario del 20/12/2026 (16-nextplay.md §13) §2–§4 | — | — | — | §13.3 | MANCANTE | RC-NP01…NP04, RC-NP06, RC-NP07 |
| A-NP-SIM | Simulatore Next Play a tre livelli, ledger virtuale, etichette di fedeltà, isolamento SIM/REAL nel trasporto | disposizione del proprietario del 20/12/2026 (16-nextplay.md §13) §5–§7 | — | — | — | — | MANCANTE | RC-NP08, RC-NP09, RC-NP11 |
| A-NP-STRAT | Strategie, hedging, SL/TP Next Play in SIM; cashout BLOCKED; Futodds non obbligatorio per sport non coperti | disposizione del proprietario del 20/12/2026 (16-nextplay.md §13) §8–§10 | — | — | — | — | MANCANTE | RC-NP10, RC-NP02 |

## Registro B — Implementazioni presenti (verificate nel codice)

| ID | Implementazione | Codice | Test | Livello |
|---|---|---|---|---|
| B-01 | Contratto BettingProvider e 6 adapter (Betfair, Betional, 96EX, BetDEX, Magic, 4casters/Golazo) | src/types/index.ts:469-490; src/*/…Provider.ts | per adapter | L1 |
| B-02 | Idempotenza ordini (strategy, event, market, selection, side), lock inter-processo, single-instance | ExecutionEngine.ts; storage withOrderExecutionLock; main/singleInstance.ts | E01, cross-process | L1/L2 |
| B-03 | PENDING/UNKNOWN con clientReference; lookup read-only BetDEX e 4casters/Golazo | BetdexProvider.ts:82/93; FourcastersProvider.ts:103/109 | E01/E03 | L1 |
| B-04 | Simulatore deterministico multi-livello: priorità di prezzo BACK desc/LAY asc, parziali, take_only, scadenza, cancellazione, ledger fills, replay | SimulationMatchingEngine.ts:61-110; SimulationOrderAdapter.ts; storage index.ts:605-860 | 361/1; review CR 13/14 corretti | L2 |
| B-05 | Crash recovery read-only, recovered_at (migrazione 020) con backup verificato | OrderReconciliationService.ts; database.ts:229-262 | 26 test E03 | L1 + mock sul bundle |
| B-06 | Credenziali cifrate (safeStorage) con fail-closed | auth/SecureTokenStore.ts; Magic/4casters/BetDEX/Telegram store | — | L1 |
| B-07 | Settlement per provider | SettlementService.ts (931 righe) | integrazione via mock | L1 |
| B-08 | Packaging Linux/Windows, install-smoke, npm audit in CI | .github/workflows/* | CI | CI |
| B-09 | Strategie con condizioni, cooldown, stake calculator, entry odds | src/strategies/* | sì | L1 |
| B-10 | API Key 4casters/Golazo (import selettivo da S3) | src/fourcasters/* | PR #17 | L1 |

## Registro C — Funzionalità mancanti o parziali

| ID | Descrizione | Evidenza | PR |
|---|---|---|---|
| C-AUD-1 | Registro eventi d'ordine append-only: PRESENTE dalla PR #103 (`3bbde81`, 22/12/2026, livello 1, DT-018) | migrations.ts (migrazione 023) | RC-C01 |
| C-CAP-1 | getOpenBets/getBetHistory stub `[]` nei 6 adapter; cancelBet Betfair sempre false. Dal 22/12/2026 (RC-G02, PR #102) lanciano `UnsupportedCapability`; le funzioni restano da implementare | vedi Registro F | RC-G02, RC-H06..H13 |
| C-LOOKUP-1 | Lookup per reference assente in Betfair, Betional, 96EX e Magic | vedi Registro F | RC-H01..H05 |
| C-SIMSNAP | Snapshot SIM assenti per BetDEX e 4casters/Golazo; Magic errato — Magic CORRETTO in `19587f8` (#108, 22/12/2026, livello 1, DT-023); BetDEX CORRETTO in `2263594` (#109, 22/12/2026, livello 1, DT-024); 4casters e Golazo CORRETTO in `d9c0597` (#110, 22/12/2026, livello 1, DT-025) | BetdexProvider.ts:235; FourcastersProvider.ts:206; MagicMarketsProvider.ts:111 | RC-D01..D03 |
| C-DEPTH | Solo top-of-book per 96EX e Betional — CORRETTO in `71d1940` (#111, 22/12/2026, livello 1, DT-026) | ex96Parser.ts:216-218; betionalMarkets.ts:327-367 | RC-D04 |
| C-COMM | Commissioni non per provider/account — CORRETTO in `75c733b` (#112, 22/12/2026, livello 1, DT-027); conto distinto solo per BetDEX, 4casters e Golazo (FU-D05-C) | #4 c16-19, c24 | RC-D05 |
| C-STALE-1 / C-CONFL-1 / C-COOL-1 | Età dei dati, conflitti tra strategie, cooldown non persistente | StrategyEngine.ts:46-210 | RC-F01 |
| C-DUTCH | Dutching assente | grep | RC-F02 |
| C-MOD | Modifica ordine e risposte fuori sequenza | contratto senza modify | RC-I01 |
| C-BKP-1 / C-LOG-1 | Backup operatore assente; log solo in memoria — CORRETTO in `9d4a318` (#107, 22/12/2026, livello 1, DT-022) | database.ts; logging/index.ts:40-86 | RC-C04 |
| C-AUTO-1 | Autostart assente | grep setLoginItemSettings | RC-N02 |
| C-BFIT | Betfair Italia non implementata | solo betfair.com e .bet.br | RC-H14 |
| C-KS / C-LIVE | Kill switch presente (RC-B02, DT-011); gate LIVE presente dalla PR di RC-B03 (DT-012), OFF di default | src/execution/killSwitch.ts, src/execution/realGate.ts | RC-B02, RC-B03 |
| C-POS / C-ACC | Posizioni e contabilità riconciliate | — | RC-I02, RC-L01 |
| C-OPT | Cashout, hedging, stop loss/take profit (approvati come obbligatori il 20/12/2026) | — | RC-Q02, RC-Q03 |

## Registro D — Difetti, regressioni e rischi

Vedi `07-difetti-regressioni.md`.

## Registro E — Test e certificazioni

| ID | Oggetto | Risultato | Livello | Fonte |
|---|---|---|---|---|
| E-01 | Suite su main 4a9feba | CI Linux/Windows PASS (post-merge PR #17) | CI | runs |
| E-02 | E02 su Agent37 (c5a789b) | PASS: deb installato, 19 migrazioni, matcher 6/6 | L2 sull'artefatto | #4 c31 |
| E-03 | E03 su Agent37 (f80954a) | PASS 75/75; recovery BetDEX solo unit/mock e mock sul bundle | L1 | #4 c36 |
| E-04 | PR #17 su Agent37 | NOT EXECUTED (deviazione) | — | #4 c37 |
| E-05 | Post-merge E02, Windows (run 49818264509) | attempt 1 **FAIL** (TestTimeoutError 5000 ms, e2e:181), attempt 2 PASS; nel body della #4 risultava solo "PASS" | CI | job 153493321951 |
| E-06 | N2: PR #12, Windows (run 50543392983) | attempt 1 FAIL, attempt 2 PASS | CI | #16 |
| E-07 | PR #11: EPERM su rename, Windows-only (run 49678678874) | FAIL; corretto come asserzione in 9f0bd2f | CI | runs |
| E-08 | Lint | NOT CONFIGURED | — | PR #12 |
| E-09 | Copertura CodeRabbit | PR #11 fino a 085c295; #12 e #17 senza review del bot | — | registro GitHub |
| E-10 | GUI su desktop fisico | NON certificata (solo Xvfb; SIGTRAP allo shutdown nella PR #1) | — | PR #1 |
| E-11 | Certificazioni L3, L4, L5 | NESSUNA eseguita | — | — |
| E-12 | Run totali | 248 analizzati: 77 con conclusione failure + 2 attempt-1 falliti nascosti dal rerun = 79 (corretto dopo la revisione 1; la prima versione indicava 78 + 2) | CI | runs |

## Registro F — Provider, API e funzionalità GUI

Vedi `05-matrice-exchange.md` (matrice e fonti per provider).

## Registro G — Dipendenze e blocchi esterni

| ID | Blocco | Impatto | Azione richiesta |
|---|---|---|---|
| G-01 | D-GEO-1: geolocalizzazione artificiale Betfair | Schede Betfair | DECISO (Decisione del proprietario del 20/12/2026): rimozione completa; solo localizzazione autentica; verificare l’assenza di impostazioni equivalenti; nessun aggiramento di geo, MFA o CAPTCHA; Betfair internazionale e Betfair Italia configurazioni distinte; RC-B01 resta la prima PR |
| G-02 | Documentazione Betfair: HTTP 403 | customerRef, limiti, endpoint Italia NON VERIFICATI | DECISO: recuperare la documentazione ufficiale mediante fonti autorizzate; se inaccessibile, i requisiti dipendenti restano BLOCKED |
| G-03 | Betional T&C cl. 7.3: bot vietati salvo pre-autorizzazione | REAL Betional | DECISO: Betional mantenuta; sviluppo offline, mock, SIM e test locali autorizzati; REAL BLOCKED fino all’autorizzazione dell’operatore |
| G-04 | Magic ToS 27.1 (divieto di "automated software") e 5.7 (robot/software: "all bets being void and accounts permanently blocked") | REAL Magic | DECISO: funzionalità tecniche e SIM offline mantenute; nessuna automazione su account reali in contrasto con 27.1/5.7; verifica o autorizzazione ufficiale prima della certificazione REAL |
| G-05 | Termini e API 96EX non accessibili (sito JS, marchio "BFB247") | REAL 96EX | DECISO: recuperare e verificare termini, documentazione e modalità consentite; REAL BLOCKED fino alla verifica |
| G-06 | API reale BetDEX: Basic Verification e ≥ $500/settimana | REAL BetDEX (budget zero) | DECISO: nessuna spesa o volume per i $500/settimana; solo sandbox ufficiali gratuite ove disponibili e consentite; altrimenti mock e SIM |
| G-07 | BetDEX reference non documentato (R3) | REAL BetDEX | DECISO: compatibilità del reference (#14) obbligatoria per il REAL |
| G-08 | Host API di Golazo non verificato | RC-H13 | DECISO: verificare host e compatibilità API Key; nessuna equivalenza con 4casters presunta senza evidenza |
| G-09 | Termini 4casters (4casters.io/rules) non letti | REAL 4casters; condizione di blocco di RC-H12 | DECISO: acquisire e verificare i termini ufficiali; REAL subordinato alle autorizzazioni applicabili |
| G-10 | Repository upstream inaccessibile | Diff esatti upstream | Accesso al repository |
| G-11 | Agent37: limiti gVisor (R8), libfuse2 assente | Livello di evidenza | DECISO: deviazione PR #17 accettata solo per quella PR. Per il futuro: CI Linux e Windows obbligatorie; Agent37 obbligatorio per le PR applicative pertinenti; artefatto dell’esatto commit; installazione isolata; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only, REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED |
| G-12 | Futodds: piano Free (1 req/s, 100/giorno) | RC-E01 | DECISO: piano Free (1 req/s, 100/giorno), nessun abbonamento, nessuna esposizione di credenziali; #13 resta a fine roadmap; preservati 45 endpoint, AI Big Data Query, automazioni CSV, integrazione API diretta, 97 indicatori e 511 componenti (da verificare) |
| G-13 | N2: causa NON DETERMINATA | RC-N03 (obbligatoria, P0, seconda PR; prerequisito delle certificazioni read-only) | DECISO: diagnosi attiva e obbligatoria su timeout, concorrenza, locking, persistenza, filesystem/EPERM e riavvio, senza attendere nuovi fallimenti; nessuna asserzione indebolita, nessun retry che nasconda fallimenti, nessuna ipotesi classificata come causa senza evidenza |
| G-14 | Credenziali reali solo tramite azione dell'utente nell'app | RC-P* | Azione dell'utente |

## Registro H — Roadmap e schede PR

Vedi `08-roadmap.md`, `09-schede/`, `11-matrice-dipendenze.md` e `13-conteggio-pr.md`.
- Schede storiche della #4 assorbite: PR-A→RC-H06, PR-B→RC-H07, PR-C→RC-H08, PR-D→RC-G01+RC-C01, PR-E→RC-G03, PR-F→RC-G05, PR-K→RC-G02, PR-G→RC-H09/H10, PR-H→RC-H12, PR-I→RC-H13, PR-J→RC-H11, #20 Chrome→RC-N01.
- Schede E storiche: E05→RC-G02; E06→RC-B02/B03/B04; E07→RC-O01.
- Issue esistenti riusate senza duplicazioni: #13→RC-E01, #14→RC-H09, #15→RC-C02, #16→RC-N03.
- La specifica PR-H "login e token" è SUPERATA da PR #17 (API Key).

## Registro I — Aggiornamenti OpenBot originale (upstream)

Data: 19/12/2026. Riferimento ufficiale: `main` `4a9feba0132a75b7cdb4944f1a154abd995429b7`.
Fonte upstream: ZIP forniti dal proprietario, conservati su Agent37 (dati non fidati, solo estratti e confrontati, mai eseguiti).

## I-0 Snapshot e provenienza

| ID | File ZIP (Agent37) | sha256 (16) | Commit dichiarato | Stato |
|---|---|---|---|---|
| S1 | `/home/node/Node/openbot_betfair-main (1).zip` | `c2f947fec46599c3` | 6abc255 (da registro storico) | Base dell'import della PR #1 (`28cacd9`, più il porting Linux) |
| S2 | `/home/node/Node/openbot_betfair-main (2).zip` | `c4fdabac72b5d6f5` | af9c298 | Mai importato |
| S3 | `/home/node/openbot-e02-artifact/openbot_betfair-main (3).zip` | `e5ac27e16d068b73` | 0037117 | Importato SOLO per l'autenticazione API Key 4casters/Golazo (PR #17) |
| S4 | `openbot_betfair-main (4).zip` (fornito dal proprietario il 20/12/2026; copia della sessione, effimera) | `9773b2c5bf38d3f9` | 15c4394 | Censito il 20/12/2026 (Next Play): nessun import. Audit e piano in `16-nextplay.md` |

- Il repository upstream `cidmarcos-openbot/openbot_betfair` **non è accessibile**: commit e storia sono **BLOCKED**.
- I confronti S1→S2→S3 sono **confronti fra snapshot**, non diff di commit Git (AGENTS.md §7.3).

## I-1 Metodo ripetibile (procedura)

1. Su Agent37, estrarre ogni ZIP in una directory dedicata e vuota (`/home/node/upstream-audit/sN`). Non eseguire script, `npm` né `node`.
2. Generare i manifest: `find . -type f -not -path './node_modules/*' | sort | xargs sha256sum` (prefisso di 16 caratteri + percorso).
3. Generare i manifest di `main` (`git ls-files | xargs sha256sum`) e della base d'import `28cacd9` (`git show 28cacd9:<p> | sha256sum`).
4. Fare il confronto a 3 vie per ogni file: base, upstream, `main`. Classi:
   - IDENTICO;
   - MODIFICATO SOLO UPSTREAM;
   - MODIFICATO SOLO IN MAIN;
   - MODIFICATO IN ENTRAMBI;
   - SOLO UPSTREAM;
   - SOLO MAIN.
5. Calcolare il diff puro upstream (S1→S3) con `diff -U1` su Agent37, per isolare le modifiche dell'autore originale da quelle del porting e delle PR #1–#17.
6. Classificare ogni modifica upstream: IMPORTATA / DA IMPORTARE (con PR dedicata) / ADATTARE / ESCLUSA / DECISIONE DEL PROPRIETARIO, con motivazione.
7. Usare lo script `recon/upstream` (`cmp3way.txt`) come evidenza. Al prossimo ZIP si ripetono i punti 1–6, con l'ultimo snapshot come nuova base.

## I-2 Risultati del confronto a 3 vie (S3 rispetto a `main`, base `28cacd9`)

| Classe | File |
|---|---:|
| Identici fra S3 e `main` | 150 |
| Solo in `main` (porting, CI, E02/E03, governance, test) | 40 |
| Modificati in entrambi | 22 |
| Modificati solo in `main` | 18 |
| Modificati solo upstream | 21 |
| Solo upstream (nuovi) | 9 |
| **Totale** | **260 percorsi** (220 upstream, 251 `main`) |

- **S1→S3:** 51 differenze.
- **S2→S3:** 16 differenze (4casters API Key, AuthManager, AppOrchestrator, menu/finestra, App/Layout/Settings, `types`).

## I-3 Modifiche upstream e decisione proposta

| ID | Modifica upstream (S1→S3) | File | Stato su `main` | Classe proposta | Motivazione |
|---|---|---|---|---|---|
| I-01 | Autenticazione 4casters/Golazo con API Key | `fourcasters/*`, `ipc`, `preload`, `global.d.ts`, `SettingsPage`, `HousePicker`, docs | IMPORTATA (PR #17, `4a9feba`) | IMPORTATA | Unità/mock PASS; REAL read-only NOT EXECUTED |
| I-02 | `uncertainOrderReconcile.ts`: `isTransportUncertainty` (status 0/≥500/timeout/network) + `pollReconcileLookup` (4×1,5 s) | nuovo | ASSENTE | **DA IMPORTARE (adattato), priorità ALTA** | Base per correggere D-AMB-1…5: gli esiti incerti diventano UNKNOWN invece di REJECTED (AGENTS.md §4) |
| I-03 | Betional: dopo un esito incerto, lookup `/api/orders?limit=30` → UNKNOWN; non REJECTED | `BetionalProvider.ts` | `main`: `!placed.ok` → **REJECTED** senza lookup | **DA IMPORTARE (adattato)** | Il match upstream è permissivo (accetta eventId/marketId/side vuoti, tolleranza 0,05): va reso stretto secondo il contratto E03 |
| I-04 | Magic Markets: `requestUuid` stabile; 409/transporto/assenza di `order_id` → UNKNOWN con `uuid:`; `MagicApi` restituisce lo status | `MagicMarketsProvider.ts`, `MagicApi.ts` | `main`: → **REJECTED** | **DA IMPORTARE** | AGENTS.md §4 |
| I-05 | Betfair: `customerRef` stabile per operazione; dopo una risposta incerta, riconciliazione dal mercato e **stop** (non prova un altro endpoint) → UNKNOWN | `BetfairApiExecutor.ts` | `main`: con `!result.ok` **prova l'endpoint successivo** (retry cieco), poi REJECTED | **DA IMPORTARE, priorità ALTA** | Rischio di doppio ordine reale Betfair (D-AMB-3). Il `customerRef` upstream usa un timestamp, non la reference stabile di `main` (PR #6): va adattato |
| I-06 | BetDEX: `pollReconcileLookup` (4 tentativi) al posto di un lookup singolo dopo 2 s | `BetdexProvider.ts` | `main`: lookup singolo; E03 corregge "vuoto → UNKNOWN" | ADATTARE (opzionale) | Migliora la probabilità di risolvere subito; deve restare compatibile con R3/R5 (#14) |
| I-07 | `placeResultStatus.ts`: `resolveStoredBetStatus`, `blocksDuplicateResend`, `isClosedWithoutFill`, `shouldNotifyTelegramOnPlace`; `ExecutionEngine` persiste PENDING/UNKNOWN | nuovo + `ExecutionEngine.ts` | `main` (PR #6/E03) ha già una logica equivalente in linea (UNKNOWN blocca il reinvio) | ADATTARE | Utile come refactoring con test; nessuna urgenza funzionale |
| I-08 | AuthManager Futodds: errori transitori (rete, 429, 5xx) non revocano la sessione attiva | `AuthManager.ts`, `types`, test `authManagerTransient` | PRESENTE — RC-A01, PR #99, merge `c34acad` (22/12/2026), riscritto e non copiato (DT-014) | **ADATTATO** | Prima di RC-A01 un errore di rete alla rivalidazione toglieva l'autorizzazione e fermava il bot. Impatto H24 (fase M) |
| I-09 | Notifica "bot fermato automaticamente" (IPC `bot:auto-stopped`, notifica di sistema, flashFrame) | `AppOrchestrator`, `preload` | ASSENTE | DA IMPORTARE (fase M) | Osservabilità H24 |
| I-10 | Bootstrap asincrono della casa con `bookmakerBootGeneration` (evita gare fra selezioni rapide) | `AppOrchestrator.ts` | ASSENTE | ADATTARE (attenzione) | Tocca le stesse aree di E03 (scheduler, recovery, autoStart, P3): va valutato con E06 |
| I-11 | `chromeExecutable.ts`: ricerca di Chrome per SO + `CHROME_PATH` + `chromeMissingMessage` | nuovo + `externalChrome`, sessioni Betional/96EX | `main` ha già il proprio porting Linux (PR #1) | ADATTARE | Confrontare con `main` per evitare regressioni del porting; il test `chromeExecutable` differisce |
| I-12 | Menu applicazione File/Edit/View/Window/Help, `titleBarOverlay`, AppMenuBar, IPC `app:popup-app-menu` | `window.ts`, `ipc`, `preload`, `App`, `Layout`, CSS | ASSENTE | DECISO (Decisione del proprietario del 20/12/2026): DevTools disabilitati per impostazione predefinita in produzione, disponibili in sviluppo e diagnostica autorizzati (RC-B05). APPLICATO da RC-B05 (PR #100, 22/12/2026, DT-015): menu esplicito, senza DevTools e reload nelle versioni pacchettizzate; `OPENBOT_DEVTOOLS=1` per la diagnostica autorizzata. `titleBarOverlay`, AppMenuBar e IPC `app:popup-app-menu` non importati | Il menu View include **`toggleDevTools`** e `reload` in produzione: richiede valutazione di sicurezza (fase B/N). Comportamento di `titleBarOverlay` su Linux da verificare |
| I-13 | Restyling dell'interfaccia (13 file CSS/TSX, icona SVG, `buttons.css`) | `ui/*` | ASSENTE | ADATTARE (fase Q, obbligatoria dal 20/12/2026) | Solo estetica |
| I-14 | `EX96_SIGNUP_URL` (link d'affiliazione `record.96.partners`) | `ex96Constants.ts` | ASSENTE | DECISO (Decisione del proprietario del 20/12/2026): NON importare; collegamenti ufficiali diretti; nessun nuovo codice affiliato; licenze e attribuzioni preservate. VERIFICATO da RC-B05 (PR #100): 0 link affiliati nel codice; parametri di affiliazione rimossi dai link aperti | Link commerciale, non funzionale |
| I-15 | `package.json`: blocco `build` electron-builder (AppImage, deb, nsis) e `build:linux` | `package.json` | `main` ha già un packaging certificato e diverso (PR #2/#3/#5) | ESCLUSA | Sostituirebbe il packaging certificato (AGENTS.md §6/§7) |
| I-16 | README/GUIA upstream | docs | Parzialmente allineati (PR #17) | ADATTARE | Solo le parti pertinenti |
| I-17 | (S3→S4) Testo della scheda Golazo in HousePicker: "Usuário e senha" → "API Key" | `HousePicker.tsx` | ASSENTE | ADATTARE (follow-up in RC-Q01) | Cosmetica, coerente con I-01 |
| I-18 | (S3→S4) Link di registrazione Next Play con referral `/r/7447-vnit` | `HousePicker.tsx` | ASSENTE | ESCLUSA | Decisione I-14: nessun link di affiliazione |
| I-19 | (S3→S4) Integrazione Next Play Exchange: 11 file nuovi + 22 modifiche trasversali | `src/nextplay/*` e altri | ASSENTE | DA IMPORTARE (adattato) con le schede RC-NP01…NP04 (le funzioni ufficiali assenti upstream: RC-NP02, NP03, NP06, NP07) | Audit, difetti NP-* e matrice in `16-nextplay.md` |

**Già importati o equivalenti:** I-01 (PR #17); la parte "UNKNOWN blocca il reinvio" di I-07 (PR #6).

**Difetti noti NON corretti nemmeno upstream (S3):**
- Magic `getMarketData` con identità `sport|…` (rilievo CodeRabbit della PR #11);
- i placeholder `getMarketData` di BetDEX e 4casters;
- 4casters con lookup vuoto → REJECTED (vedi D-AMB-4).

## I-4 Difetti di `main` evidenziati dal confronto (da riportare nel registro D)

| ID | Gravità | Provider | Evidenza (`main` `4a9feba`) | Impatto | Correzione upstream |
|---|---|---|---|---|---|
| D-AMB-1 | HIGH (prerequisito LIVE) | Betional | `BetionalProvider.ts:235-241`: qualunque `!placed.ok`, inclusi timeout, 5xx e rete, → `REJECTED` senza lookup | REJECTED senza id esterno non blocca il reinvio (`ExecutionEngine.ts:141-146`): possibile **secondo ordine reale** | I-03 |
| D-AMB-2 | HIGH (prerequisito LIVE) | Magic Markets | `MagicMarketsProvider.ts:247-249`: `!order.ok` o assenza di `order_id` → `REJECTED`, anche con 409 o errore di trasporto | Come sopra | I-04 |
| D-AMB-3 | HIGH (prerequisito LIVE) | Betfair | `BetfairApiExecutor.ts:483-544`: in caso di `!result.ok` registra l'errore e **prova l'endpoint successivo** (retry cieco), poi `REJECTED` | Possibile **doppio ordine reale** su endpoint diversi; violazione di AGENTS.md §4 ("never blindly retry") | I-05 |
| D-AMB-4 | MEDIUM-HIGH | 4casters/Golazo | `FourcastersProvider.ts:415-436`: con status 0/≥500, lookup unico dopo 2 s; se la lista è vuota → `REJECTED` | Una lista vuota non prova l'inesistenza (stesso difetto corretto per BetDEX in `f5cfba8`) | Non corretto nemmeno upstream (S3) |
| D-AMB-5 | MEDIUM | 96EX | `Ex96Provider.ts:426-445`: gestisce solo il pattern "evaluate timeout"; gli altri errori di trasporto → `REJECTED` | Come sopra, in misura minore | Non corretto upstream |

**Livello di evidenza:** lettura del codice (statica). Non riprodotto con test. Nessun impatto attuale, perché LIVE è OFF; restano **prerequisiti della certificazione REAL o LIVE** (fasi G/I/P).
