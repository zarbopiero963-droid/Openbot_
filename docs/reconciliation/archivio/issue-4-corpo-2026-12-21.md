## STATO CORRENTE — 20/12/2026, aggiornamento 4 (prevale sui blocchi sottostanti)

### Sequenza vincolante: avanzamento
- Punti 1–8 ✅ (dettaglio nel blocco del 19/12 qui sotto).
- 9–13 ✅ Riconciliazione generale, roadmap A–Q, schede, Test Master Plan e conteggio: PR documentale **#75** (`docs/reconciliation/`), commit attuale `f471088`. Testo integrale della disposizione finale: commento 7885504619.
- 14 ✅ Revisioni indipendenti:
  - revisione 1 **CHANGES REQUESTED** (commento 7877360489); tutti i rilievi corretti in `1cfc199`;
  - revisione 2 **APPROVED** con le osservazioni n-1 e n-2 (commento 7877512448).
  - revisione 3 su `954e97c` **CHANGES REQUESTED** (commento 7885483420); corretti in `f471088`;
  - revisione 3-bis su `f471088` **APPROVED** (0 rilievi; commento 7885623339).
- 15 ✅ Approvazione condizionata del proprietario (20/12/2026) soddisfatta: **PR #75 mergiata**, `main` `85de300edba9109717933839bbef199353f9cdf5` (squash di `f471088`, tree identico). CI PR 6/6 PASS su `f471088`; CI post-merge Linux 50617860730 + Windows 50617860755 **6/6 PASS**.

**Sviluppo ripreso** secondo la sequenza approvata: RC-B01 (#18) → RC-N03 (#16) → RC-G01 (#19) → … (`docs/reconciliation/08-roadmap.md`). Una sola PR di lavoro alla volta.

### Roadmap (stato attuale e storico)
| Dato | Prima versione (90cca37) | Dopo la revisione 1 (1cfc199) | **Attuale (main 85de300 = f471088)** |
|---|---|---|---|
| PR: totale (obbligatorie / opzionali / condizionate) | 61 (45 / 4 / 12) | 62 (47 / 4 / 11) | **62 (47 / 4 / 11)** |
| Test pianificati | 181 | 217 (5 con soglia proposta) | **244** (7 con soglia approvata) |
| Schede · issue nuove · issue preesistenti aggiornate | 61 · 57 · 4 | 62 · 58 · 4 | **62 · 58 (#18–#74, #76) · 4 (#13–#16)** |
| Requisiti con destinazione · difetti con PR | 25/25 · 24/24 | 26/26 · 28/28 | **26/26 · 28/28** |
| Run CI falliti censiti · rilievi CodeRabbit | 77 · 14 | 79 · 20 (18 corretti, 2 aperti) | **79 · 20 (18 corretti, 2 aperti)** |

CI della PR #75: verde su `1cfc199`; sul commit finale va verificata prima del merge.

### Decisioni del proprietario del 20/12/2026 (registrate nei documenti e nelle issue)
**Roadmap e revisione 2**
- **n-1:** RC-P02 tra i prerequisiti di RC-P10 (#70). Nessun LIVE senza la certificazione read-only del provider stesso.
- **n-2:** D-CR-1 corretto in "1 dei 20".

**Sicurezza e piattaforma**
- **G-01 / RC-B01:** rimozione completa della geolocalizzazione artificiale. Betfair internazionale e Betfair Italia restano configurazioni distinte.
- **I-12:** DevTools disabilitati in produzione. Su main non c'è un menu personalizzato, quindi oggi resta il menu predefinito di Electron; registrato in RC-B05.
- **I-14:** nessun link affiliato.

**Provider**
- **G-02…G-09:** decisioni per provider, nessun operatore eliminato:
  - Betional: REAL bloccato fino all'autorizzazione dell'operatore;
  - Magic: nessuna automazione su account reali;
  - 96EX: termini da verificare;
  - BetDEX: nessuna spesa, solo sandbox gratuite;
  - Golazo: host e API Key da verificare;
  - 4casters: termini.
- **RC-G06:** pilota 96EX, offline.
- **G-12 Futodds:** piano Free; la #13 resta a fine roadmap.

**Processo e verifica**
- **G-11 Agent37:** deviazione accettata solo per la PR #17. Per il futuro: Linux, Windows e Agent37 obbligatori per le PR applicative pertinenti, con livelli di evidenza distinti.
- **G-13 / RC-N03 (#16):** diagnosi **attiva e obbligatoria** (non più "riproduzione necessaria"). P0, seconda PR. Causa NON DETERMINATA.
- **RC-F01:** politica configurabile contro duplicazioni e conflitti.
- **Soglie approvate:** T-C04-02, T-D05-02/03/04, T-M02-01/02/03.
- **D-AMB-1..6:** massima priorità. RC-H01 copre i 5 endpoint, i 3 trasporti e le 15 trasmissioni, con crash e duplicati.

Vincoli: LIVE OFF, budget reale zero, nessuna operazione finanziaria, una sola PR di lavoro alla volta, nessuna autocertificazione.

---

## STORICO — 19/12/2026, aggiornamento 3 (superato dall’aggiornamento 4 per i punti 9–15)

### SEQUENZA VINCOLANTE APPROVATA DA PIERO (19/12/2026) — da rispettare in tutte le sessioni
1. ✅ Correzione PR #12 (E03): `9016a02` (R1/R2) + `f80954a` (N1/N2, solo test).
2. ✅ Revisione indipendente E03: 4ª revisione **APPROVED FOR MERGE** con eccezioni R3 e N2 (https://github.com/zarbopiero963-droid/Openbot_/pull/12#issuecomment-7876291682).
3. ✅ Certificazione dell'artefatto esatto su Agent37: installazione isolata del `.deb` di `f80954a`, **75/75 PASS** (installazione isolata + mock deterministico sul bundle; non provider reale).
4. ✅ Merge E03: `main` `33ff43355922badf7be79394afef69e24520740e` (squash della PR #12). CI post-merge Linux 50551159434 + Windows 50551159389 **6/6 PASS** (https://github.com/zarbopiero963-droid/Openbot_/issues/4#issuecomment-7876404322).
5. ✅ PR #17, integrazione selettiva dell'aggiornamento originale OpenBot: autenticazione API Key 4casters/Golazo (upstream `003711762fc6c2aa7970f153d1956ac914cdf23f`, ZIP SHA-256 `e5ac27e16d068b736e585ad5b6368c8aac3829c834a6d0601cffd02e485ef261`), secondo AGENTS.md §7. Confronto su snapshot: il repo upstream è inaccessibile, quindi la verifica del commit è BLOCKED.
6. ✅ Revisione indipendente PR #17: **APPROVED FOR MERGE**, rilievi LOW-1 e LOW-2 (https://github.com/zarbopiero963-droid/Openbot_/pull/17#issuecomment-7876636080).
7. ✅ Merge: `main` `4a9feba0132a75b7cdb4944f1a154abd995429b7` (squash della PR #17). CI post-merge Linux 50553611106 + Windows 50553611173 **6/6 PASS** (https://github.com/zarbopiero963-droid/Openbot_/issues/4#issuecomment-7876734638).
8. ✅ **STOP allo sviluppo funzionale ATTIVO** dal merge `4a9feba`. E05 e ogni altra implementazione non partono prima del punto 15.
9. Riconciliazione generale completa: repository, GitHub, OpenBot originale, documentazione ufficiale dei provider, Futodds/strategie, simulatore, piattaforma/sicurezza; registri A–I.
10. Roadmap definitiva (fasi A–Q, PR concrete).
11. Creazione di tutte le schede PR come issue collegate alla #4.
12. Test Master Plan.
13. Conteggio definitivo delle PR (obbligatorie, opzionali, condizionate, totale).
14. Revisione indipendente della riconciliazione in una nuova sessione.
15. Approvazione del proprietario, poi ripresa dello sviluppo.

**Punto corrente: 9** (riconciliazione generale completa). Restano aperti e tracciati:
- PR #17: LOW-1 (manca il test automatico del ripristino in `storeFourcastersCredentials`), LOW-2 (la documentazione 4casters non cita esplicitamente gli endpoint di trading per la API Key), API Key Golazo non verificata su conto reale, verifica del commit upstream BLOCKED;
- R3/R5/P4 → #14 (certificazione REAL BetDEX **BLOCKED**);
- R4 → #15;
- N2 → #16 (aperta; causa NON DETERMINATA; dal 20/12/2026 diagnosi attiva e obbligatoria in RC-N03);
- R6 → E05; R7 → E07;
- P1/P2/P3 → E06, prerequisiti di qualsiasi LIVE.

E03 REAL è certificata solo a livello unit/mock e mock sul bundle installato, non su provider reale.

Vincoli: LIVE OFF, budget reale zero, nessuna operazione finanziaria, una sola PR di lavoro alla volta, `main` unico riferimento, nessuna autocertificazione.

### Checkpoint 19/12/2026 19:00 UTC — 2ª revisione indipendente PR #12 E03 su `f5cfba8` (punto 2 della sequenza vincolante): **CHANGES REQUIRED, merge NO**
Rapporto completo: https://github.com/zarbopiero963-droid/Openbot_/pull/12#issuecomment-7872729619. Revisione eseguita da una sessione diversa da quella implementativa; nessun push, nessuna approvazione.
- **Verificati (PASS):**
  - suite 388 PASS / 1 SKIP (baseline main 361/1);
  - i nuovi test applicati a `2db4cc3` danno 10 FAIL / 8 PASS;
  - typecheck, build, audit, diff-check;
  - CI 6/6 sul commit esatto (tree del merge identico);
  - digest dell'artifact 17321854892;
  - Agent37: riesecuzione fedele 41/41 e controllo negativo su `2db4cc3` (difetto riprodotto). Livello di evidenza: mock deterministico sul bundle compilato.
- **R1 — HIGH, bloccante:** la recovery read-only, ripristinando un ordine BetDEX ancora aperto (`Unmatched`/`PartiallyMatched`), lo fa entrare nel `SettlementService`, che invia **automaticamente** `POST /orders/{id}/cancel` senza bot, al riavvio in REAL. Riprodotto in locale e sull'artefatto esatto: 89 tentativi, rifiutati dal mock. La fixture della certificazione 41/41 non conteneva ordini aperti (R2).
- **Decisioni richieste al proprietario:**
  1. R1: escludere gli ordini ripristinati dalla cancellazione automatica, oppure approvare il rientro nel ciclo di vita mutativo;
  2. R3: accettare il rischio funzionale del nuovo client reference BetDEX (lunghezza, caratteri e unicità non documentati; BLOCKED per la certificazione REAL; un nuovo formato richiede una PR dedicata);
  3. modalità di installazione reale del `.deb` su Agent37 (NOT EXECUTED; finora solo estrazione).
- **Preesistenti segnalati, fuori perimetro:** assenza di kill switch (HIGH); cancellazione automatica anche in SIMULATION (HIGH); `defaultMode` REAL applicato senza conferma e auto-start del bot con nuovi ordini REAL (MEDIUM).
- **Stato della sequenza:** punto 2 FAIL. Torna al punto 1 (correzione) → nuova revisione indipendente → punto 3 sull'artefatto finale. Punti 4 e seguenti non avviati.
- LIVE OFF; budget reale zero; nessuna operazione reale.

### Checkpoint 19/12/2026 18:25 UTC — PR #12 E03 (punti 1–3 della sequenza vincolante)
- **Punto 1, correzione E03: completata** su `f5cfba8`, con test di regressione permanenti (10 FAIL prima / 18 PASS dopo). Suite: 388 PASS / 1 SKIP. CI 6/6 PASS.
- **Punto 3, Agent37 artefatto esatto: PASS 41/41.** Coperti: estrazione isolata, avvio GUI, recovery e settlement eseguiti **sul bundle compilato** con mock BetDEX deterministico e guardia di rete, persistenza, riavvio. Il controllo negativo sull'artefatto pre-correzione riproduce il difetto. L'installazione di sistema su Agent37 non è stata eseguita (preservata quella esistente; coperta dalla CI). Evidenze: https://github.com/zarbopiero963-droid/Openbot_/pull/12#issuecomment-7872388825
- **Aperti:**
  - client reference BetDEX: lunghezza, charset e unicità NON DOCUMENTATI dalla fonte ufficiale → BLOCKED fino a una prova in sandbox o a una conferma di BetDEX;
  - provider reale: NOT EXECUTED.
- **Punto 2, nuova revisione indipendente: DA ESEGUIRE in una nuova sessione separata** (dossier nel commento della PR). Merge non autorizzato fino ad allora. Punti 4 e seguenti non avviati.
- LIVE OFF; budget reale zero; nessuna operazione reale.

---

### Stato al 19/12/2026
- **CI post-merge E02 su `main` `ae2fe87`: PASS** (Linux run 49818264667, Windows run 49818264509).
- **PR #12 E03: APERTA, DRAFT, NON mergeabile.**
  - Revisione indipendente su `2db4cc3`: FAIL (https://github.com/zarbopiero963-droid/Openbot_/pull/12#issuecomment-7871779174).
  - Correzioni su `f5cfba8`:
    - un ordine BetDEX Cancelled parzialmente abbinato ora mantiene l'esposizione (stato derivato dal classificatore canonico);
    - risposta persa + lookup vuoto → UNKNOWN invece di REJECTED, che rendeva possibile un ordine duplicato;
    - limite di pagina documentato (500);
    - le righe REAL chiuse senza abbinamento dalla recovery ricevono result 0.
  - Test: 388 PASS / 1 SKIP su `f5cfba8`, contro 370/1 su `2db4cc3` e i 368 riportati inizialmente da Agent37 su un working tree precedente. I nuovi test di regressione davano 10 FAIL prima della correzione e 18/18 PASS dopo.
  - Ancora richiesti: CI su `f5cfba8`, artefatto esatto su Agent37 e **nuova revisione indipendente in un'altra sessione**.
  - Reference BetDEX (lunghezza e charset): NON VERIFICATO, la documentazione ufficiale non specifica limiti. REAL read-only: NOT EXECUTED.
- **Agent37:** raggiungibile tramite Composio (istanza `d11aw1y8t6`). ZIP originale verificato: SHA-256 conforme, commit `0037117…`. Audit dell'aggiornamento originale: NON ancora eseguito, secondo la sequenza (punto 5).
- LIVE OFF; nessun ordine reale.

---

## STATO CORRENTE — 16/12/2026, 14:20 CET

- **PR #11 E02: MERGED** in `main`; merge commit squash `ae2fe871f00fdea89de91c213d89a6b4b7a699d7`; head verificato `c5a789b305b25985353e2ec90c37dc63106f1c0c`.
- Revisione manuale completata; 8/8 thread inline risolti. La descrizione PR è stata corretta sulla priorità prezzo: BACK → lay odds qualificanti più alte per prime; LAY → back odds qualificanti più basse per prime.
- CI PR sul commit esatto: Linux 3/3 PASS e Windows 3/3 PASS. Source validation: 361 test PASS / 1 SKIP; typecheck/build/diff check PASS; npm audit 0 vulnerabilità.
- Agent37 Debian 12: .deb esatto installato; binario e app.asar corrispondenti all'artefatto CI; avvio SIMULATION, migrazioni e storage PASS; SQLite integrity PASS prima e dopo shutdown; 6/6 test funzionali eseguiti sul matcher compilato nell'artefatto PASS.
- **CI post-merge su main ancora IN CORSO** al controllo delle 14:20 CET: Windows run 49818264509 e Linux run 49818264667. Verificare entrambi 3/3 PASS prima di chiudere il gate post-merge e iniziare E03.
- Provider scope: Betfair ha ingestione multi-livello; 96EX è top-of-book; BetDEX, Fourcasters/Golazo e Magic Markets fail-closed in assenza di snapshot eseguibili certificati. Nessun provider LIVE-certified.
- **E02 tecnicamente accettata e integrata; E03 non ancora avviata, in attesa del PASS CI post-merge. LIVE OFF; nessun ordine reale.**

# REGISTRO AUTOREVOLE — riconciliazione PR e roadmap (15/12/2026)

> Questa sezione in testa prevale sulle etichette e sui numeri PR storici presenti più sotto. Le vecchie schede numerate #9–#20 erano una pianificazione precedente: i numeri GitHub #9 e #10 sono ora effettivamente assegnati a E02 e AGENTS.md. Le schede residue vanno identificate per codice/funzione e riceveranno il numero GitHub solo all'apertura.

## Registro PR effettive — verificato via GitHub

| PR | Ambito | Stato |
|---|---|---|
| #1 | Import progetto e porting Linux | MERGED |
| #2 | Packaging Linux .deb/AppImage | MERGED |
| #3 | Disabilitazione publish automatico | MERGED |
| #5 | Packaging Windows installer/portable e CI | MERGED |
| #6 | Order Lifecycle, PENDING/UNKNOWN, idempotenza, recovery e protezioni | MERGED |
| #7 | Remediation dipendenze e npm audit | MERGED |
| #8 | Correzione runner E2E cross-process | MERGED |
| #9 | E02 Execution Simulator | MERGED |
| #10 | AGENTS.md governance obbligatoria | MERGED |
| #11 | E02 deterministic SIM matching, partial fills and expiry | MERGED |

Tutte le PR sopra elencate risultano chiuse e merged. Non esiste una PR #4: questo numero identifica la presente issue.

### Evidenze PR #10 — AGENTS.md
- Merge commit: `3a5c736885a43d30d702efbc1f72573fb4ce756a`.
- File root `AGENTS.md`, 143 righe; unica modifica della PR.
- CI PR: Linux 3/3 PASS; Windows 3/3 PASS. Entrambi includono verify (npm ci, audit, typecheck, suite test), packaging e install-smoke/upgrade/launch/shutdown.
- Review threads: 0.
- Verifica `main`: il branch punta al merge commit indicato e il file è presente.
- CI post-merge su main: Linux run 49615607554 e Windows run 49615607406 completati 3/3 PASS ciascuno (6/6). Linux verify, package e install-smoke; Windows verify, package e install-smoke. Gate post-merge CHIUSO.

### Correzione delle etichette storiche
- La sezione storica "Sicurezza e vulnerabilità — IN CORSO" è superata dalla PR #7: npm audit 0 vulnerabilità nella CI della PR e workflow verify. Non ripristinare il vecchio conteggio 17 come stato corrente.
- Le sezioni che descrivono PR #6 come OPEN/NON MERGIARE sono note storiche superate: PR #6 è MERGED. I risultati registrati nei relativi aggiornamenti restano evidenze storiche, ma non rappresentano lo stato GitHub attuale.
- Le schede pianificate con vecchi numeri #9–#20 non sono PR aperte. #9 è già E02 merged e #10 è AGENTS.md merged; i numeri successivi non sono ancora assegnati da GitHub.
- La presenza di test unitari/SIM non certifica un provider reale. Per ogni exchange mantenere distinti: unit/mock, SIM, sandbox ufficiale, real read-only, operazioni mutative. LIVE resta OFF; nessun ordine o denaro reale autorizzati.


## Audit tecnico requisito-per-requisito — 15/12/2026

### E02 — Execution Simulator (PR #9 base + PR #11 completion): COMPLETATO / MERGED
**Evidenze verificate sul head PR #11 `c5a789b305b25985353e2ec90c37dc63106f1c0c`; merge commit `ae2fe871f00fdea89de91c213d89a6b4b7a699d7`**
- [x] Adapter SIM locale read-only: non invoca metodi provider di scrittura.
- [x] Matching limit BACK/LAY con prezzi limite corretti e priorità prezzo: BACK consuma prima le lay odds qualificanti più alte; LAY consuma prima le back odds qualificanti più basse.
- [x] Matching totale/parziale, quantità eseguite/residue, media ponderata e fill ledger immutabile.
- [x] Libro multi-livello e liquidità insufficiente; test per limiti prezzo, livelli multipli, quantità malformate e assenza di fill fittizi.
- [x] Movimento prezzo tra richiesta e snapshot: il limite impedisce il fill a quota peggiore del limite; prezzi migliorativi sono accettati. Test dei confini per entrambi i lati.
- [x] Idempotenza client-reference anche dopo partial fill; mismatch di stake/odds e identità rifiutati.
- [x] take_only, expiry, cancellation, conservazione dell'esposizione abbinata e gestione di ordini incerti.
- [x] Commissioni configurabili per bookmaker; fee ignota non viene assunta zero per profitto positivo; perdite/zero liquidabili senza fee.
- [x] Liability LAY calcolata sull'esposizione effettivamente abbinata e quota media ponderata; test regressione dedicato.
- [x] Fail-closed su snapshot non tradabile/liquidità non certificata; nessun ordine creato quando il provider non espone quantità eseguibile.
- [x] GitHub Actions sul PR head: Linux 3/3 e Windows 3/3 PASS.
- [x] Test suite esatta: 361 PASS / 1 SKIP; typecheck, build e diff check PASS; npm audit 0 vulnerabilità.
- [x] Agent37 Debian 12: installazione del .deb esatto, equivalenza binario/app.asar con artefatto CI, startup SIMULATION, 19 migrazioni, 3 tabelle E02, SQLite integrity prima/dopo shutdown e shutdown pulito PASS.
- [x] Matcher compilato nell'artefatto installato: 6/6 casi deterministici PASS.
- [x] Revisione manuale; 8 thread inline chiusi; PR #11 squash-merged con commit `ae2fe871f00fdea89de91c213d89a6b4b7a699d7`.
**Limiti espliciti — NON certificati**
- Betfair: acquisizione multi-livello implementata e testata.
- 96EX: top-of-book soltanto.
- BetDEX, Fourcasters/Golazo e Magic Markets: SIM matching fail-closed finché non esistono snapshot read-only con identità e quantità eseguibile certificate.
- Nessun provider è certificato LIVE; nessun ordine reale è stato eseguito.
**Post-merge:** CI su `main` (Linux run 49818264667, Windows run 49818264509) era ancora in corso al 16/12/2026 14:20 CET. Il gate post-merge si chiude soltanto quando entrambi completano 3/3 PASS.

### E03 — Crash Recovery & Reconciliation: PASS nel perimetro SIM; REAL NOT EXECUTED
**Già provato e da non duplicare**
- [x] PENDING/UNKNOWN e client reference persistiti prima del submit.
- [x] Crash prima del submit: ordine resta PENDING e non viene reinviato.
- [x] Crash dopo persistenza provider SIM ma prima dell'update locale: recupero tramite lookup read-only.
- [x] Timeout con risposta tardiva, risultati not-found/unsupported/ambiguous/mismatch e timeout: non promuove lo stato.
- [x] Idempotenza concorrente stessa istanza e due processi sulla stessa base SQLite per placement e reconciliation SIM.
- [x] Scheduler SIM immediato, intervallo 15s, stop su passaggio a REAL e shutdown.
Evidenze: OrderExecutionReconciliation.e2e.test.ts (6 scenari), OrderReconciliationService.test.ts (6 casi), SimulationReconciliationScheduler.integration.test.ts (5 casi), AppOrchestratorSimulationReconciliation.test.ts (2 casi); PR #6 merged.
**Limite esplicito**
- OrderReconciliationService rifiuta REAL per progetto e test; è riconciliazione SIM locale. Separatamente, SettlementService contiene polling provider-specifico delle scommesse REAL già persistite con externalBetId (Betfair, Betional, 96EX, BetDEX, Fourcasters/Golazo e Magic Markets): questo aggiorna stati/settlement ma non risolve in modo generico un ordine PENDING/UNKNOWN senza externalBetId dopo crash/timeout.
- BetDEX e Fourcasters espongono helper di lookup clientReference, ma non sono collegati al servizio comune di recovery; gli altri adapter non espongono tale lookup.
- E03: SIM recovery PASS; polling per externalBetId IMPLEMENTATO ma live NOT EXECUTED; recovery generico REAL by clientReference NOT IMPLEMENTED. Nessun test mutativo reale autorizzato.

### E05 — Exchange Contract Tests: PARZIALE
- [x] Esistono test unitari specifici di parser, mapping, odds ladder, stato ordini e riferimenti per singoli provider.
- [ ] Non risulta una suite contrattuale comune applicata a tutti gli adapter.
- [ ] Non risultano prove complete uniformi per autenticazione/session expiry, error mapping, timeout, idempotenza, partial fill, cancellazione, open orders, history e reconciliation.
- [ ] getOpenBets() e getBetHistory() restituiscono array vuoti nei sette adapter verificati: 96EX, Betional, Betfair, BetDEX, 4casters, Golazo via FourcastersProvider e Magic Markets.
- [ ] Betfair cancelBet() restituisce sempre false, anche se BetfairApiExecutor contiene funzioni di ricerca ordini/posizioni non esposte dal provider.
- [ ] Lookup reference nel codice per BetDEX e Fourcasters/Golazo; non presente come capability comune in 96EX, Betional, Betfair o Magic Markets.
- [ ] Mapping di status e identità/account da testare con duplicati, parziali, annullati con fill e risposte ambigue.

### E06 — Security & Safety: PARZIALE, gate LIVE non certificato
**Già provato**
- [x] PR #7 remediation dipendenze integrata; npm audit incluso in verify e 0 vulnerabilità nella CI della PR.
- [x] Lock dei percorsi ordini/riconciliazione SIM e single-instance desktop provati nella PR #6.
- [x] RiskManager testato per stake, exposure, daily limit, scope e liability BACK/LAY.
- [x] AGENTS.md impone LIVE OFF durante lo sviluppo, nessun bypass MFA/CAPTCHA/geo e nessun segreto nei log.
**Lacune**
- [ ] ExecutionEngine parte da SIMULATION ma setMode() accetta REAL; AppOrchestrator.setOperationMode(REAL) non mostra un kill-switch globale indipendente dalla UI. Non dichiarare LIVE bloccato a livello runtime.
- [ ] Non certificato che stop/kill switch interrompa o riconcili in modo sicuro ordini in-flight.
- [ ] Limiti RiskManager da dimostrare sul percorso immediatamente precedente a ogni adapter/provider, non solo nei test della classe.
- [ ] Test negativi di separazione SIM→REAL, configurazione incompleta, provider sconosciuto, sessione scaduta, replay, credenziali/log e account isolation da completare.
Stato: policy/repository safeguards presenti; runtime LIVE safety NOT CERTIFIED. Non attivare REAL.

### E07 — End-to-End: PARZIALE
- [x] E2E SIM con SQLite persistente e processi figli per crash/restart e reconciliation.
- [x] CI packaging/install-smoke Linux e Windows; Agent37 ha evidenze storiche di installazione del pacchetto Linux sui commit PR #6.
- [ ] Flusso completo quote → selezione → ordine SIM con matching → monitoraggio → settlement non certificato come unico scenario integrato.
- [ ] Partial fill, liquidità insufficiente, cancellazione e settlement nel medesimo flusso non provati end-to-end.
- [ ] Provider real read-only non provato su account/sessioni attuali; il polling nel codice non è una prova live. GUI desktop fisica Linux non certificata (Xvfb è solo smoke headless).

### Riconciliazione provider — codice verificato su main, non certificazione live

| Provider | Famiglia / evidenza codice | Capability implementate osservate | Gap dimostrati |
|---|---|---|---|
| 96EX | Browser autenticato + API interne via Puppeteer/frame | market/prices, place, cancel, lookup offer per ID, settled-profit read | open/history stub; nessuna lookup comune client reference; live read-only NOT EXECUTED |
| Betional | Browser autenticato + API interne del sito | saldo/markets, place, cancel, settled-profit read | open/history stub; nessuna lookup comune client reference; live read-only NOT EXECUTED |
| Betfair Italia | Chrome autenticato + endpoint interni | saldo/markets/book/place; executor ha funzioni ricerca ordini/posizioni | cancelBet sempre false; open/history stub; ricerca/posizioni non collegate al contratto provider; live read-only NOT EXECUTED |
| BetDEX | REST documentata nel progetto, API key + wallet ID | markets/prices/place/cancel, lookup client reference, readOrder/trades | open/history stub; lookup status/identity da irrobustire; live read-only NOT EXECUTED |
| 4casters | REST documentata nel progetto, credenziali account | orderbook/place/cancel, lookup client reference, readOrder | open/history stub; lookup aggregata e non convalida tutti i campi identità ordine; live read-only NOT EXECUTED |
| Golazo | Stessa piattaforma/API 4casters ma bookmaker/account/credenziali separati | modulo FourcastersProvider parametrizzato per brand | account/config separati; test autenticazione/isolamento specifici mancanti |
| Magic Markets | REST documentata nel progetto, API key | markets/betslip/place/cancel, readOrderProfit | open/history stub; nessuna lookup client reference; live read-only NOT EXECUTED |

I test repository sono unit/mock o SIM; i documenti provider descrivono API e flussi ma non costituiscono prova di accesso reale attuale. Nessuno dei sette provider viene dichiarato certificato in sandbox o real read-only. Non eseguire ordini reali.

### Ordine di lavoro corretto e prossima PR singola
1. E03 — Crash Recovery & Reconciliation: prossima scheda da eseguire dopo CI post-merge PASS di PR #11; mantenere i casi SIM già PASS e certificare separatamente il perimetro REAL read-only, senza placement/cancel reali.
2. E03 — mantenere i casi SIM già PASS; definire e testare separatamente eventuale lookup REAL read-only, senza placement/cancel reali. Il servizio comune resta SIM-only finché non esistono contratti provider sicuri.
3. E05 — suite contrattuale comune e capability matrix per adapter; registrare esplicitamente le capability stub.
4. E06 — runtime safety: kill switch, enforcement mode, risk gate al confine provider, test negativi.
5. E07 — flussi E2E sopra il motore SIM certificato e le capability dei provider.
6. Provider onboarding/certification per singolo provider e account; Golazo separato da 4casters.
7. Una sola PR aperta alla volta; CI Linux/Windows, packaging/install-smoke, Agent37 dove previsto, review e post-merge PASS prima della successiva.

## Roadmap residua — codici stabili, numeri PR da assegnare

1. **E03 — Crash Recovery & Reconciliation (completamento/certificazione):** riesaminare i criteri originari R1–R10 e le prove già incluse in PR #6; segnare PASS solo i criteri con evidenza sul commit merged. Chiudere eventuali lacune residue con una PR dedicata, senza duplicare quanto già certificato.
2. **E05 — Exchange Contract Tests:** suite contrattuale comune e capability matrix per adapter; distinguere placeholder/stub da implementazioni effettive; test stati, precisione, auth, rate limit, timeout, lookup, cancellazione e reconciliation.
3. **E06 — Security & Safety:** verificare LIVE OFF al confine execution/provider, kill switch, limiti, account isolation, segreti/log, fail-closed, replay e concorrenza. La remediation npm di PR #7 è già completata e non va duplicata.
4. **E07 — End-to-End:** flussi completi quote→SIM order→matching→monitoraggio/settlement, partial fill, timeout→UNKNOWN→reconciliation, crash/restart e kill switch; UI/storage/log coerenti.
5. **Provider browser/internal API:** audit e certificazione separata per 96EX, Betional e Betfair Italia; rispettare sessione utente, login/MFA manuale e controlli del provider. Non presumere capacità complete: cancellazione, open orders, history e lookup vanno provati per ciascun adapter.
6. **Provider REST:** audit e certificazione separata per BetDEX, 4casters, Golazo e Magic Markets; verificare documentazione e compatibilità effettiva prima del riuso del codice. Golazo mantiene account/configurazione separati da 4casters.
7. **Chrome/Chromium e stabilità multipiattaforma:** avvio, sessioni, persistenza, GUI, shutdown, riavvio e processi residui su Linux/Windows; distinguere CLI/headless, Xvfb e desktop GUI reale.
8. **Certificazione Agent37 per ogni scheda che la richiede:** scaricare artefatto prodotto dallo stesso commit, verificare SHA-256/versione, installare il vero pacchetto Linux, testare funzioni specifiche, persistenza, log, exit code e recovery. Xvfb non è desktop GUI fisico.

### Regole di sequenza da questo punto
- Prima chiudere e documentare CI post-merge di PR #10.
- Poi eseguire riconciliazione requisito-per-requisito della Issue #4 e della roadmap contro commit, codice, test, workflow e artefatti.
- Correggere le etichette storiche e mantenere una sola lista autorevole delle schede residue.
- Una sola PR di lavoro alla volta. Ogni scheda deve avere scope, audit iniziale, file/componenti, test Linux/Windows, prova Agent37 dove richiesta, dipendenze e criteri PASS/FAIL/BLOCKED/NOT EXECUTED.
- Nessun merge se i gate previsti sono incompleti; dopo ogni merge verificare CI su `main`.
- LIVE OFF; niente denaro reale, nessun bypass CAPTCHA/MFA/geo o controlli provider, nessuna spesa/upgrade senza approvazione.

---

## Roadmap OpenBot

Questa issue è il registro operativo del progetto. Gli elementi sono marcati completati solo quando risultano integrati o verificati con evidenze disponibili. Le attività non ancora certificate restano aperte.

## 1. Distribuzione multipiattaforma

### Linux — COMPLETATO
- [x] Import del progetto e porting iniziale Linux integrati in `main` (PR #1).
- [x] Packaging Linux `.deb` e AppImage x64 (PR #2).
- [x] Disabilitata la pubblicazione automatica indesiderata di electron-builder con `--publish never` (PR #3).
- [x] Typecheck e suite Vitest: 270 test superati nel workflow su `main`.
- [x] Build e verifica degli artefatti `.deb` e AppImage.
- [x] Installazione del pacchetto 0.1.0 e aggiornamento a 0.1.1 nel test CI.
- [x] Avvio e chiusura pulita di `.deb` e AppImage in ambiente grafico virtuale Xvfb.
- [x] Disinstallazione/purge e verifica della rimozione del pacchetto.
- [x] Workflow GitHub Actions su `main` completamente verde: run [#49411936435](https://github.com/zarbopiero963-droid/Openbot_/actions/runs/49411936435), 3/3 job PASS (`verify`, `linux-packages`, `linux-install-smoke`).

Nota: la prova GUI è stata eseguita in CI con Xvfb; non equivale ancora a una certificazione su desktop Linux fisico.

### Windows — COMPLETATO (PR #5)
- [x] Installer Windows NSIS `.exe` e distribuzione portable x64.
- [x] Test installazione 0.1.0 e aggiornamento a 0.1.1.
- [x] Test avvio e chiusura dell'app installata.
- [x] Test avvio/terminazione portable e verifica assenza di processi residui.
- [x] Disinstallazione e verifica rimozione.
- [x] Regressione Linux.
- [x] PR #5 merged in `main` con merge commit `76eaa2677b026aded300942519401500dfb8013b`.
- [x] Workflow Windows su `main`: run [#49422780530](https://github.com/zarbopiero963-droid/Openbot_/actions/runs/49422780530), 3/3 job PASS.
- [x] Workflow Linux su `main`: run [#49422780605](https://github.com/zarbopiero963-droid/Openbot_/actions/runs/49422780605), 3/3 job PASS.

Nota: la verifica GUI Linux è eseguita in CI con Xvfb; non equivale a certificazione su desktop Linux fisico.

## ARCHIVIO STORICO — audit sicurezza precedente (stato superato dalla PR #7)

Audit precedente:
| Stato | Quantità |
| --- | ---: |
| Vulnerabilità iniziali | 17 |
| Critical iniziali | 2 |
| Vulnerabilità dopo aggiornamento Vitest | 14 |
| Critical residue dopo Vitest | 0 |
| High residue dopo Vitest | 13 |
| Moderate residue dopo Vitest | 1 |

- [x] Aggiornamento locale di Vitest da 3.0.5 a 5.1.2.
- [x] Typecheck superato dopo l'aggiornamento.
- [x] 270 test superati dopo l'aggiornamento.
- [x] Packaging Linux verificato localmente dopo l'aggiornamento.
- [ ] Ripubblicare la modifica Vitest in una PR pulita basata sull'attuale `main`.
- [ ] Analizzare e aggiornare Electron verificando la compatibilità.
- [ ] Analizzare Puppeteer e dipendenze transitive.
- [ ] Risolvere le vulnerabilità di Vite e degli altri pacchetti interessati.
- [ ] Eseguire audit completo e test regressivi dopo ogni aggiornamento.

Le quantità dell'audit sono quelle dell'ultima rilevazione disponibile, non una scansione aggiornata di questo commit.

## ARCHIVIO STORICO — prime note integrazioni exchange (da leggere con la matrice provider autorevole in testa)
- [ ] 96EX Exchange: recuperare le modifiche aggiornate di Cid e integrare soltanto le novità utili, adattandole alla nostra architettura.
- [ ] Betfair Italia.
- [ ] BetDEX.
- [ ] Magic Markets.
- [ ] 4casters.

Per ogni integrazione verificare autenticazione/sessioni, mercati/quote, invio/modifica/cancellazione, ordini aperti, commissioni/saldo, timeout, riconciliazione e fail-closed. La sola presenza nell'interfaccia non costituisce certificazione.

## 4. Motore ordini e protezioni — SELEZIONATO
- [ ] Timeout senza identificativo: mantenere stato incerto/PENDING; mai ACCEPTED senza conferma provider.
- [ ] Idempotenza anti-duplicato con chiave che includa mercato, selezione, lato e richiesta.
- [ ] Ordini parzialmente abbinati: quantità eseguita/residua e stato coerenti.
- [ ] Correggere e verificare cancellazione ordini e lettura ordini aperti.
- [ ] Stake frazionari e precisione monetaria.
- [ ] Dutching BACK/LAY e liability: da verificare nella fase dedicata alle strategie, non inclusa nel perimetro selezionato di questa tranche.
- [ ] Test di crash, riavvio, timeout, retry e risposte ambigue.

## 5. SIM, riconciliazione e test end-to-end — PERIMETRO APPROVATO
L'utente ha selezionato i gruppi 1, 2, 3, 5, 6 e 7 della matrice test proposta. Il gruppo 4 (Dutching e strategie) resta fuori da questa tranche.

### E01 — Order Lifecycle
- [ ] Invio ordine: conferma provider necessaria per passare ad ACCEPTED.
- [ ] Timeout senza order ID: stato PENDING/UNKNOWN e riconciliazione prima di ogni retry.
- [ ] Idempotenza e test concorrenti anti-duplicazione.
- [ ] Partial fill, fill completo, residuo e cancellazione.
- [ ] Modifica ordine e gestione delle risposte fuori sequenza.
- [ ] `cancelBet()` e `getOpenBets()` devono riflettere il provider reale, senza risultati fittizi.

### E02 — Execution Simulator
- [ ] Matching totale e parziale.
- [ ] Liquidità insufficiente e ordini non abbinati.
- [ ] Variazione quota tra richiesta e matching.
- [ ] Scadenza, cancellazione e slippage.
- [ ] Commissioni, profitto netto e liability contabilizzati correttamente.
- [ ] Riproducibilità deterministica delle sessioni SIM.

### E03 — Crash Recovery & Reconciliation
- [ ] Crash prima/durante/dopo l'invio ordine.
- [ ] Riavvio con ordini aperti o parzialmente eseguiti.
- [ ] Timeout, retry, risposte duplicate, tardive o fuori sequenza.
- [ ] Riconciliazione provider ↔ stato locale senza duplicare ordini.
- [ ] Persistenza e integrità del registro eventi/audit.

### E05 — Exchange Contract Tests
- [ ] Suite contrattuale comune per ogni adapter.
- [ ] Autenticazione, rinnovo sessione e scadenza credenziali.
- [ ] Catalogo mercati, selezioni, quote e ladder.
- [ ] Invio, modifica, cancellazione, ordini aperti e storico.
- [ ] Saldo, commissioni, precisione e limiti provider.
- [ ] Error mapping, rate limit, timeout e fail-closed.
- [ ] Test con mock deterministici e, dove autorizzato/disponibile, sandbox/read-only; nessun ordine con denaro reale.

### E06 — Security & Safety
- [ ] LIVE OFF per default e in tutti gli ambienti CI.
- [ ] SIM non può inviare ordini reali: test negativo sul confine provider.
- [ ] Kill switch efficace durante invio e gestione ordini.
- [ ] Limiti di stake/esposizione verificati lato motore, non solo UI.
- [ ] Credenziali e token assenti da log, artefatti e report.
- [ ] Fail-closed su provider sconosciuto, errore auth, stato incerto e configurazione incompleta.
- [ ] Test di concorrenza/doppio avvio e protezione da replay.

### E07 — End-to-End
- [ ] Flusso completo quote → selezione → ordine SIM → matching → monitoraggio → chiusura.
- [ ] Flusso con partial fill e liquidità insufficiente.
- [ ] Flusso timeout → PENDING → riconciliazione senza doppio ordine.
- [ ] Flusso crash → riavvio → recupero stato.
- [ ] Flusso kill switch durante un'operazione.
- [ ] Verifica UI, stato persistito, log e contabilità coerenti.
- [ ] Esecuzione CI su Linux e Windows.
- [ ] LIVE disabilitato: tutte le prove senza denaro reale.

## 6. Chrome/Chromium e stabilità — DA COMPLETARE
- [ ] Verificare avvio e configurazione del browser.
- [ ] Verificare sessioni, autenticazione e persistenza.
- [ ] Verificare stabilità GUI su Linux e Windows.
- [ ] Testare riavvio e chiusura pulita.
- [ ] Verificare comportamento coerente tra i due sistemi operativi.

## 7. Sequenza operativa
1. [x] Import e porting Linux iniziale.
2. [x] Packaging Linux `.deb` e AppImage, installazione/upgrade, smoke test e shutdown.
3. [x] Completare PR #5 Windows: installer, portable e CI; merge e verifica `main` verdi su Windows 3/3 e Linux 3/3.
4. [ ] Aprire PR isolata E01 per ciclo ordini: stati PENDING/UNKNOWN, chiave idempotente con selezione/lato e blocco dei reinvii finché l'esito resta incerto.
5. [ ] Eseguire in sequenza E02, E03, E05, E06 ed E07; PR isolate e CI completa per ciascun blocco o gruppo strettamente correlato.
6. [ ] Riprendere PR sicurezza e audit dipendenze in tranche controllate.
7. [ ] Confrontare e integrare selettivamente eventuali novità 96EX/Cid, senza sostituire l'architettura.
8. [ ] Certificazione finale multipiattaforma e documentazione.

## Regole di governance
- Una sola PR aperta alla volta.
- PR #5 è chiusa; E01 può iniziare perché `main` è verificato verde su Windows e Linux.
- Ogni modifica deve avere branch dedicato, diff isolato e test pertinenti.
- Nessun merge se i controlli previsti non sono tutti verdi.
- Dopo ogni merge, verificare GitHub Actions su `main`.
- Nessun trading reale durante sviluppo e certificazione; LIVE OFF.
- Nessuna spesa o upgrade a pagamento senza approvazione.
- Dichiarare completati i test soltanto con evidenze verificabili.

## Baseline Cid — allineamento versioni (15/12/2026)

- **Versione di ieri:** secondo quanto confermato dall'utente, la versione attuale di OpenBot deriva dalla stessa base/versione di Cid disponibile ieri. I difetti già individuati nel nostro codice vanno quindi trattati come difetti della base condivisa da verificare anche nell'originale, non come regressioni attribuibili al porting.
- **Aggiornamento di oggi di Cid:** acquisito il file `/home/node/Node/openbot_betfair-main (2).zip` dalla VPS Agent37. SHA-256: `c4fdabac72b5d6f5752132f14288485015e1564f00957448faed73c8d7ff81d1`. Lo ZIP contiene il commit `af9c2987aaa1d7141839a48406323ff609e55721`, mostrato nello screenshot GitHub come commit `af9c298` con 25 file modificati.
- **Snapshot precedente disponibile:** `openbot_betfair-main (1).zip`, commit `6abc255c0e99c189a53c67e3673adfa19b46b222`. I due ZIP sono stati estratti in directory temporanee separate e confrontati. Poiché il commit precedente nello ZIP non è il parent dichiarato `21c232b` del commit `af9c298`, il confronto tra i due archivi comprende potenzialmente modifiche intermedie e NON va presentato come diff esatto del singolo commit GitHub.
- **Confronto sorgente verificato:** l'aggiornamento contiene nuove funzioni di riconciliazione degli ordini incerti, gestione degli stati PENDING/UNKNOWN, reference stabile per Betfair e test unitari dedicati. Il motore `ExecutionEngine` ora conserva PENDING/UNKNOWN e blocca il reinvio per tali stati; il provider Betfair non passa a un altro endpoint dopo una risposta di trasporto incerta e restituisce UNKNOWN con reference.
- **96EX:** il provider continua a restituire `success: true, status: 'PENDING'` in caso di timeout senza ID, ma il nuovo `ExecutionEngine` conserva PENDING invece di promuoverlo ad ACCEPTED. La correzione è coerente a livello di motore, ma resta da certificare con test d'integrazione riproducibili.
- **Betfair:** `customerRef` è ora stabile all'interno della stessa operazione e include market e selection; su risposta incerta viene tentata la riconciliazione prima di interrompere il flusso. Il metodo `BetfairProvider.cancelBet()` resta un placeholder che restituisce sempre false.
- **Difetti ancora presenti nel nuovo sorgente:** `getOpenBets()` restituisce ancora array vuoto in Betfair, BetDEX, Betional, 4casters, Magic Markets e 96EX; `ExecutionEngine.buildDuplicationKey()` continua a usare soltanto strategyId, eventId e marketId, senza selectionId/lato. Quindi l'idempotenza non è ancora completa.
- **Cancellazione:** BetDEX, Betional, 4casters, Magic Markets e 96EX ora invocano funzioni di cancellazione specifiche; Betfair resta non implementato. La correttezza effettiva delle chiamate provider non è ancora certificata con test contrattuali.
- **Stake:** BetDEX e 4casters normalizzano a due decimali per difetto; Betional arrotonda a due decimali. Non risulta più l'arrotondamento generalizzato a interi nei punti ispezionati, ma precisione/minimi devono essere certificati per ogni provider.
- **Differenze del fork:** il clone temporaneo di `zarbopiero963-droid/Openbot_` su `main` è al commit `8fd3144`; i file chiave `ExecutionEngine.ts` e `BetfairApiExecutor.ts` differiscono dal nuovo sorgente Cid, mentre `BetfairProvider.ts` risulta identico. Il confronto va adattato alla nostra architettura e non copiato in blocco.
- **Test non ancora eseguiti:** non è stata eseguita la suite completa/typecheck del nuovo ZIP né una prova live/sandbox dei provider. I test aggiunti nel commit coprono funzioni pure di stato e polling, ma non certificano l'intero ciclo provider → storage → riconciliazione.
- **Decisione:** nessun merge o sostituzione automatica del fork. Le correzioni vanno trasferite in PR isolate dopo la chiusura della PR #5 e validate con E01/E03/E05/E06. LIVE resta OFF; nessun ordine con denaro reale.


## E01 — PR #6 aperta (15/12/2026)
- [x] Branch dedicata `fix/order-pending-idempotency-reconciliation` basata sul `main` verificato dopo PR #5.
- [x] Chiave idempotente estesa a strategia, evento, mercato, selezione e lato BACK/LAY.
- [x] PENDING/UNKNOWN preservati: nessuna promozione automatica a ACCEPTED e nessuna conversione di stato incerto in REJECTED.
- [x] UNKNOWN incluso nelle query di ordini aperti, esposizione e recupero locale.
- [x] Test unitari iniziali per identità ordine e mapping PENDING/UNKNOWN.
- [ ] CI Windows/Linux della PR #6 in attesa di completamento.
- [ ] Test d'integrazione del ciclo completo provider → storage → riconciliazione ancora da completare; nessun retry automatico viene consentito su esito incerto.

PR: https://github.com/zarbopiero963-droid/Openbot_/pull/6
LIVE resta OFF; nessun ordine con denaro reale.

### Verifica approfondita PR #6 — 15/12/2026
- Windows workflow sul commit `8cdb4787`: verify, packages e install-smoke **3/3 PASS**.
- Linux workflow sullo stesso commit: verify e linux-packages **PASS**; linux-install-smoke ancora in esecuzione al controllo.
- Revisione codice: PENDING/UNKNOWN sono mantenuti e UNKNOWN è incluso nelle query di storage/esposizione.
- **Blocco di accettazione:** non è ancora presente una riconciliazione provider→storage implementata e testata end-to-end. L'inclusione di UNKNOWN nelle query non equivale a riconciliare gli ordini. Mancano inoltre test d'integrazione dell'ExecutionEngine con storage/provider simulati e controllo crash/restart.
- **Decisione:** PR #6 resta aperta e non va mergiata. Prima del merge servono prove deterministiche della riconciliazione, inclusi match univoco, nessuna corrispondenza, corrispondenze ambigue, risposte tardive e riavvio; nessun reinvio automatico quando l'esito resta incerto.
- SIM only per le prove, LIVE OFF; nessun ordine reale.
## Estensione PR #6 — piano di riconciliazione verificabile (15/12/2026)

**Stato iniziale:** PR #6 aperta e non mergeata; head verificato `8cdb4787f7d32ee34a8140e608cf044a2cad662b`. Checkout di revisione isolato creato su Agent37 in `/home/node/Node/openbot-pr6-work`, senza modificare l'app installata o i suoi dati. Baseline sul codice esatto della PR: `npm run typecheck` PASS; `npm test -- --reporter=dot` PASS, **276 test su 39 file**. CI packaging precedente: Windows 3/3 PASS; Linux verify, package e install-smoke 3/3 PASS (run Linux #49508492936). Questi risultati non certificano la riconciliazione ordini.

### Evidenze e blocchi tecnici rilevati
- [x] Confermato che l'interfaccia `BettingProvider` espone `getOpenBets()`, ma gli adapter ispezionati includono implementazioni che restituiscono liste vuote: non è sicuro basare un riconciliatore comune su tale metodo senza introdurre un contratto di lettura verificabile.
- [x] Confermato che `StorageManager.getRealBetsToReconcile()` filtra `external_bet_id IS NOT NULL`: esclude ordini PENDING/UNKNOWN senza ID esterno, proprio quelli prodotti da alcuni timeout.
- [x] Confermato che `getBetByDuplicationKey()` cerca solo la chiave nuova: manca la protezione esplicita per record legacy con chiave `strategy:event:market`.
- [x] Confermato che il checkout Agent37 preesistente era un workspace differente; per evitare modifiche alla directory errata è stata creata una copia Git separata e pulita della PR #6.
- [x] Baseline pulita: typecheck PASS e 276/276 test PASS.
- [ ] Non è stato ancora modificato o pubblicato codice per questa estensione. Il piano qui sotto è una specifica di lavoro, non un'attività dichiarata completata.

### Piano di implementazione — criteri obbligatori
- [ ] **R1 — Coda di riconciliazione storage:** aggiungere un metodo dedicato che recuperi PENDING/UNKNOWN inclusi i record senza `external_bet_id`, limitato al bookmaker/account corretto e con modalità SIM/REAL esplicita. Per questa tranche eseguire esclusivamente SIM/mock; nessun percorso deve poter inviare ordini reali.
- [ ] **R2 — Contratto provider di lookup:** definire un'operazione di ricerca in sola lettura per reference stabile/customerRef e, ove disponibile, dettagli ordine. Non usare `getOpenBets()` come fonte autorevole finché l'adapter non garantisce dati reali. Adapter senza lookup affidabile devono restituire esito non risolto, non “nessun ordine”.
- [ ] **R3 — Match deterministico:** associare un ordine locale solo con una corrispondenza provider certa, univoca e coerente su reference, bookmaker/account, mercato, selezione, lato e dati identificativi disponibili. Zero risultati, più risultati, dati incompleti o mismatch mantengono PENDING/UNKNOWN e registrano il motivo.
- [ ] **R4 — Stati monotoni e idempotenza:** risposte tardive o duplicate devono essere idempotenti; non possono far regredire uno stato terminale né sovrascrivere una corrispondenza già certa con dati discordanti. Vietato reinviare l'ordine finché l'esito precedente è irrisolto.
- [ ] **R5 — Timeout e risposte tardive:** testare timeout prima/dopo che il provider abbia creato l'ordine, reference stabile, callback/risposta tardiva, duplicati e risposte fuori sequenza. Nessuna risposta ambigua deve diventare ACCEPTED o REJECTED per supposizione.
- [ ] **R6 — Crash/restart:** persistere reference e checkpoint necessari prima/durante il tentativo; simulare crash prima dell'invio, dopo l'accettazione provider ma prima della persistenza locale e durante la riconciliazione; al riavvio riprendere la lettura senza creare un secondo ordine.
- [ ] **R7 — Chiavi legacy:** riconoscere la vecchia chiave `strategy:event:market` e la nuova chiave strutturata. Verificare record singolo, collisioni legacy (più selezioni/lati con la stessa vecchia chiave), record senza chiave e database già esistente. In caso di ambiguità bloccare il nuovo invio e richiedere riconciliazione; non associare automaticamente un record sbagliato.
- [ ] **R8 — Test con provider e database simulati:** test d'integrazione con fake provider e storage deterministico per trovato univoco, non trovato, multiplo/ambiguo, mismatch, timeout, risposta tardiva, duplicata, fuori sequenza, crash/restart, legacy-key collision e concorrenza. Asserire sia lo stato finale sia il numero di invii (mai duplicato).
- [ ] **R9 — Sicurezza SIM:** verificare con test negativi che il servizio non chiami endpoint di ordine reale, che LIVE resti OFF e che il percorso di riconciliazione sia read-only. Nessuna credenziale reale e nessun ordine reale.
- [ ] **R10 — Verifica finale:** typecheck, intera suite Vitest, build/packaging e install-smoke; CI completa Windows e Linux sulla PR; revisione diff e log; poi merge solo se ogni criterio funzionale è dimostrato e tutti i workflow sono verdi. Dopo eventuale merge, controllare nuovamente Actions su `main`.

### Registro avanzamento
- [x] Piano approvato dall'utente e annotato in questa issue.
- [x] Audit iniziale del contratto provider/storage e baseline test completati.
- [ ] R1–R10: da implementare e verificare.
- [ ] PR #6: resta **OPEN / NOT MERGEABLE** fino alla chiusura di tutti i criteri.
- [ ] Nessun ordine reale; SIM esclusivamente; LIVE OFF.

**Regola di aggiornamento:** dopo ogni singolo passaggio, annotare qui commit/PR, file modificati, test eseguiti con esito e link ai workflow. Non contrassegnare un criterio come completato sulla sola base della pipeline verde.
### Avanzamento effettivo — compatibilità chiavi legacy (15/12/2026, aggiornamento)
- [x] Implementata `buildLegacyOrderIdempotencyKey()` con formato storico `strategy:event:market` in `src/execution/orderLifecycle.ts`.
- [x] `ExecutionEngine.execute()` ora controlla sia la chiave nuova strutturata sia quella legacy prima di inviare una nuova operazione.
- [x] `StorageManager.getBetByDuplicationKey()` accetta entrambe le chiavi e cerca record bloccanti; la query è stata resa prudente anche quando esistono più record con la stessa chiave legacy: un record attivo/già eseguito prevale su un rifiuto senza ID più recente.
- [x] Aggiunti test unitari per il formato legacy e la sua identità più ampia rispetto a selezione/lato.
- [x] Modifiche pubblicate sul branch PR #6 tramite GitHub: `9d73b67`, `c23392f`, `856de73`, `fb50b61`, `c83051f`.
- [x] Checkout pulito sincronizzato al commit `fb50b61`: `npm ci` completato; typecheck PASS; suite completa **278/278 test PASS, 39/39 file**; `git diff --check` PASS.
- [ ] Il commit aggiuntivo `c83051f` (priorità ai record bloccanti tra collisioni legacy) deve ancora essere testato localmente e dalla CI Windows/Linux.
- [ ] R7 resta PARZIALE: manca il test d'integrazione sul database preesistente, inclusi record legacy multipli, selezioni/lati differenti, righe senza chiave e verifica che nessun invio venga effettuato.
- [ ] R1–R6 e R8–R10 ancora da implementare/verificare: il servizio di riconciliazione provider→storage e i test timeout/risposte tardive/duplicate/crash-restart non sono ancora presenti.
- [ ] CI sul nuovo head: attendere e verificare tutti i job Windows/Linux; pipeline verde non sostituisce le prove funzionali.

PR #6 resta aperta e non deve essere mergiata. Tutti gli interventi di questa tranche sono codice di protezione idempotenza, non ancora un servizio di riconciliazione. SIM/mock esclusivamente; LIVE OFF; nessun ordine reale.

### Avanzamento riconciliazione — core SIM/mock pubblicato (15/12/2026)

- [x] Aggiunto StorageManager.getOrdersAwaitingReconciliation(mode): recupera PENDING/UNKNOWN anche senza external_bet_id, con filtro esplicito bookmaker e modalità.
- [x] Aggiunto aggiornamento persistente condizionale: applica il risultato solo se il record è ancora PENDING/UNKNOWN e non ha un ID provider discordante; gli stati terminali non vengono sovrascritti.
- [x] Aggiunto OrderReconciliationService: lookup read-only per reference locale stabile, controllo bookmaker/account, evento, mercato, selezione e lato; zero risultati, risultati multipli, timeout, mismatch e provider senza capability restano irrisolti.
- [x] Il servizio rifiuta esplicitamente la modalità REAL e non espone né invoca metodi di piazzamento ordini.
- [x] Test provider simulato + SQLite reale: recupero PENDING senza ID, match univoco e not-found; verifica della persistenza e del blocco di regressione.
- [x] Test simulati per timeout e risposta tardiva, duplicati/ambiguità, mismatch, provider non supportato e account errato, e ripartenza dopo errore prima della persistenza.
- [x] Verifiche locali sul checkout isolato: typecheck PASS; 285/285 test PASS su 41 file; build Electron PASS; git diff --check PASS.
- [x] Codice pubblicato sul branch della PR #6: servizio dd38ae4; test servizio d296868; test SQLite a6a7e58; storage queue 613d4b0; export servizio aff0061; guardia monotona storage b9cefb1.
- [ ] CI sul nuovo head b9cefb1c9c4520bd7114f7018065d38038396ae5: workflow Linux run #49514980768 e Windows run #49514980880 avviati; attendere esito di tutti i job.
- [ ] Blocco di integrazione ancora aperto: nessun adapter exchange esistente espone ancora la capability findOrdersByClientReference; la nuova interfaccia è implementata e testata con provider mock, ma non è ancora collegata a un endpoint provider reale né a un customerRef passato nel comando di piazzamento. Gli adapter non certificati restano intenzionalmente non supportati.
- [ ] Nessun avvio automatico/scheduler del servizio è stato aggiunto: prima serve un adapter con lookup affidabile e reference stabile effettivamente trasmessa e persistita.
- [ ] Mancano ancora prove E2E del ciclo completo place→timeout→lookup→storage e crash reale del processo; il test attuale simula l'interruzione tra lookup e persistenza.
- [ ] R7 legacy resta da completare con test DB per collisioni legacy effettive e righe senza chiave.

**Stato:** core SIM/mock implementato e pubblicato; riconciliazione provider reale e orchestrazione automatica NON certificate. PR #6 resta OPEN / NON MERGIARE. SIM/mock esclusivamente, LIVE OFF, nessun ordine reale.


### Integrazione aggiuntiva chiavi legacy — 15/12/2026
- [x] Estesa la ricerca anti-duplicato per bloccare anche record storici con duplication_key NULL, usando la tripletta strategia/evento/mercato come fallback prudenziale.
- [x] ExecutionEngine passa l'identità legacy al lookup storage.
- [x] Aggiunto test SQLite per collisioni della chiave legacy tra selezioni/lati e per record di database precedenti senza duplication_key.
- [x] Nuovo head PR #6: 41902cf3e30e82e380b0e851b582034d7ab42bab.
- [x] Verifiche locali finali: typecheck PASS; 286/286 test PASS, 41/41 file; build Electron PASS; diff-check PASS.
- [ ] CI sul nuovo head: Linux run #49515591720 e Windows run #49515591750 in corso; verificare tutti i job prima di proseguire.


### Hardening account scope — 15/12/2026
- [x] La chiamata al servizio ora richiede un accountKey atteso esplicito, separato dall'identità dichiarata dal provider.
- [x] La riconciliazione rifiuta provider collegati a un account diverso e non accetta un match con accountKey discordante.
- [x] Typecheck e suite locale ripetuti dopo la modifica: 286/286 PASS.
- [ ] Nuovo head 211cafe7ee2828c72a0cc99778585211eef54055: attendere e verificare CI Windows/Linux; le run del precedente head 41902cf non certificano quest'ultima modifica.


### CI aggiornamento head finale — 15/12/2026
- [x] Linux verify sul head 211cafe7: PASS.
- [ ] Linux packaging/install-smoke: ancora in esecuzione.
- [ ] Windows verify: ancora in esecuzione.
- [ ] Windows packaging/install-smoke: in attesa del completamento di verify.


### Implementazione reference provider + E2E riavvio — 15/12/2026
**Questo aggiornamento supersede le precedenti note che indicavano il servizio non collegato agli adapter o privo di prova E2E.**

- [x] Migration SQLite 018: `client_reference` su bets + ledger separato `simulated_provider_orders`.
- [x] `ExecutionEngine`: genera la reference prima del piazzamento; in SIM salva PENDING prima di invocare il provider paper locale; in caso di timeout mantiene UNKNOWN e reference; nessuna chiamata all'exchange passato al motore.
- [x] BetDEX: trasmette la reference nel campo nativo `reference`; lookup read-only per wallet e reference. Limite 1.000 ordini; pagina piena senza match = risultato inconclusivo.
- [x] 4casters/Golazo: trasmette `userReference` game-scoped e lookup read-only tramite `betsByReference(userReference, gameID)`.
- [x] Betfair: trasmette `customerRef`, ma non è abilitato alla riconciliazione automatica perché manca ancora un endpoint di lettura per reference verificato.
- [x] Ogni adapter lookup espone il proprio ambito REAL/SIMULATION; il reconciler SIM rifiuta adapter REAL.
- [x] Recupero automatico SIM al cambio/selezione bookmaker quando il modo è SIMULATION.
- [x] E2E vero tra processi Node: piazzamento paper registrato nel ledger, risposta simulata interrotta, connessione DB parent chiusa, processo figlio riapre lo stesso SQLite e riconcilia, processo parent riapre e verifica ACCEPTED; seconda scansione zero ordini.
- [x] Test aggiunti per BetDEX/4casters, ledger idempotente, mismatch reference e modalità.
- [x] Commit implementazione: `e92ae5ebeffc812136954d2a8b2b29ebc6181566`.
- [x] Documentazione README: `2a96134c2d2f6da93bba4ddd3d308e663cf2eef8`.
- [x] Typecheck PASS; **292/292 test PASS, 44/44 file**; build Electron PASS; diff-check PASS.
- [ ] CI Windows [#49523016926](https://github.com/zarbopiero963-droid/Openbot_/actions/runs/49523016926) e Linux [#49523016816](https://github.com/zarbopiero963-droid/Openbot_/actions/runs/49523016816): ancora in esecuzione.
- [ ] Revisione finale Actions e diff; nessun merge fino a CI completa.

**Limite operativo:** test API BetDEX/4casters eseguiti con mock, senza credenziali reali e senza chiamate provider esterne. Gli adapter sono collegati nel codice, ma la verifica live/sandbox esterna non viene eseguita per mantenere LIVE OFF. Il reconciler SIM usa solo il ledger paper locale e rifiuta adapter REAL.


### Retry automatico dopo timeout/risposte tardive — 15/12/2026
- [x] Aggiunto ciclo SIM-only in AppOrchestrator: parte alla selezione bookmaker, esegue il primo recupero immediatamente e riprova ogni 15 secondi.
- [x] Esecuzioni sequenziali, nessuna sovrapposizione; il timer si arresta allo shutdown e quando il modo passa a REAL.
- [x] README aggiornato con il comportamento del retry.
- [x] Commit: `cbec8e47f672feaf90f468c52fba0c06d2188f2e`.
- [ ] CI nuovo head: Linux #49523453396 e Windows #49523453243 in corso.


### Correzione pubblicazione scheduler e nuova CI — 15/12/2026
- [x] La prima CI del commit cbec8e47 ha trovato un errore TS1005 a fine AppOrchestrator: la blob pubblicata era incompleta perché era stato usato un conteggio righe precedente all'ultima modifica.
- [x] Riletto il file completo (1.165 righe), verificato localmente con typecheck PASS e ripubblicato integralmente.
- [x] Commit correttivo: `f73484a38ac1ce6b0e52c8ddf3a4be9996ee33cb`.
- [ ] CI Linux #49523670976 e Windows #49523670952 sul nuovo head: queued.
- [ ] Non considerare superata la CI precedente; attendere i due nuovi workflow.


### Allineamento retry al selettore del modo operativo — 15/12/2026
- [x] Verificato che il cambio effettivo SIM/REAL passa da `AppOrchestrator.setOperationMode`, non da `saveSettings`.
- [x] Retry scheduler ora si avvia solo quando il modo operativo attivo diventa SIMULATION e si ferma quando diventa REAL.
- [x] Evitata la dipendenza errata da `defaultMode` salvato nelle impostazioni.
- [x] Typecheck PASS; 292/292 test PASS; build Electron PASS; diff-check PASS.
- [x] Commit: `1769c1c56c811e2351c09739a9b457f894f1ceb2`.
- [ ] Nuova CI: Linux #49524085679, Windows #49524085714 queued.


### CI verifica su head 1769c1c — 15/12/2026
- [x] Linux verify (npm ci + typecheck + test): PASS.
- [x] Windows verify (npm ci + typecheck + test): PASS.
- [ ] Linux package + install-smoke: in esecuzione.
- [ ] Windows package + install-smoke: in esecuzione.


### Revisione finale CI e codice PR #6 — 15/12/2026
- [x] Linux run [#49524085679](https://github.com/zarbopiero963-droid/Openbot_/actions/runs/49524085679): verify, linux-packages e linux-install-smoke **3/3 PASS**.
- [x] Windows run [#49524085714](https://github.com/zarbopiero963-droid/Openbot_/actions/runs/49524085714): verify, windows-packages e windows-install-smoke **3/3 PASS**.
- [x] Log Linux: build e upload artefatto completati; .deb installato/aggiornato, .deb e AppImage avviati e chiusi con exit code 0; marker di shutdown completato presenti; purge eseguito.
- [x] Log Windows: installer NSIS e portable generati e caricati; installazione 0.1.0 → upgrade 0.1.1; avvio/chiusura installato e portable; assenza processi residui; disinstallazione verificata.
- [x] Nessun errore bloccante nei quattro log; presenti warning non bloccanti (Node/deprecazioni dipendenze, warning grafici Xvfb e warning alternatives durante purge).
- [ ] **Blocco di revisione codice trovato:** in AppOrchestrator.startSimulationReconciliation() il ciclo verifica this.settings.defaultMode === SIMULATION, mentre setOperationMode() cambia executionEngine.mode senza aggiornare settings.defaultMode. Se l'utente passa a SIMULATION a runtime con default salvato REAL, il timer parte ma il callback non esegue mai la riconciliazione. Correggere il guard usando il modo operativo effettivo (e mantenere il controllo bookmaker), aggiungere test del cambio REAL → SIMULATION e SIMULATION → REAL, quindi ripetere CI Linux/Windows sul nuovo head.
- [ ] Aggiornare la precedente nota “Allineamento retry al selettore” che dichiarava eliminata la dipendenza da defaultMode: il diff attuale dimostra che la dipendenza è ancora presente nel callback.
- [ ] Revisione finale dopo la correzione; PR #6 resta OPEN e NON MERGIARE.

**Decisione:** CI packaging/install-smoke completata e verde, ma PR #6 non è ancora funzionalmente accettabile per il difetto del guard scheduler appena individuato. SIM only, LIVE OFF; nessun ordine reale.


### Correzione runtime mode guard — commit `aae93148` (15/12/2026)
- [x] Estratta la regola di abilitazione in `shouldRunSimulationReconciliation(mode, bookmaker)`; usa il modo operativo corrente e richiede una casa selezionata.
- [x] Il callback periodico ora legge `executionEngine.getMode()` a ogni esecuzione; non dipende più da `settings.defaultMode`.
- [x] Anche selezione bookmaker e cambio modo runtime usano la stessa regola; il passaggio a REAL arresta il timer.
- [x] Aggiunti test REAL → SIMULATION con default salvato REAL, SIMULATION → REAL e SIMULATION senza bookmaker.
- [x] Pubblicato il commit `aae93148bb0e85a331527c4059aadf6903b34e4b` direttamente sul branch della PR #6.
- [ ] CI sul nuovo head: Linux run #49526892764 e Windows run #49526893313 in esecuzione; attendere verify, packages e install-smoke.
- [ ] Revisione log e diff finale; nessun merge fino a CI completa e verde.

SIM/mock esclusivamente; LIVE OFF; nessun ordine reale.


### Fix test runtime-mode guard — commit `0f1359fc` (15/12/2026)
- [x] Rimosso l'import di `ExecutionEngine` dal test: caricava moduli Electron/browser e falliva in Vitest perché `app.getPath()` veniva chiamato senza runtime Electron.
- [x] Il test ora verifica direttamente la funzione pura `shouldRunSimulationReconciliation` per REAL→SIMULATION, SIMULATION→REAL e assenza bookmaker.
- [x] Nessuna modifica alla logica di produzione in questa correzione.
- [x] Commit pubblicato sul branch PR #6: `0f1359fc4c1c80382d0ffb162d925fe476f9671d`.
- [ ] CI sul nuovo head: Linux run [#49529569325](https://github.com/zarbopiero963-droid/Openbot_/actions/runs/49529569325) e Windows run [#49529569420](https://github.com/zarbopiero963-droid/Openbot_/actions/runs/49529569420); al primo controllo entrambi i job `verify` erano in esecuzione.
- [ ] Dopo verify: controllare packages e install-smoke su Linux/Windows e leggere i log completi.
- [ ] Revisione finale del diff e di tutti i log; PR #6 resta OPEN / NON MERGIARE.

SIM/mock esclusivamente; LIVE OFF; nessun ordine reale.


### Esito verify sul commit `0f1359fc` — 15/12/2026
- [x] Linux verify: typecheck PASS; Vitest **295/295 PASS, 45/45 file**.
- [x] Windows verify: typecheck PASS; Vitest **294 PASS, 1 skipped, 45/45 file**.
- [ ] Linux packages e install-smoke: ancora in esecuzione (run #49529569325).
- [ ] Windows packages e install-smoke: ancora in esecuzione (run #49529569420).
- [ ] I log dei job packaging/install-smoke non sono ancora scaricabili finché i job sono in corso; revisione finale subordinata alla loro conclusione.
- [ ] Diff finale: correzione limitata al test; nessuna modifica alla logica di produzione. PR resta OPEN / NON MERGIARE.

### Esito CI packaging/install-smoke e revisione head PR #6 — 15/12/2026
- [x] Linux run #49529569325: verify, linux-packages e linux-install-smoke 3/3 PASS.
- [x] Windows run #49529569420: verify, windows-packages e windows-install-smoke 3/3 PASS.
- [x] Linux verify: typecheck PASS; Vitest 295 PASS, 45/45 file.
- [x] Windows verify: typecheck PASS; Vitest 294 PASS, 1 skipped, 45/45 file.
- [x] Linux packaging: creati e caricati .deb (circa 78 MB) e AppImage (circa 117 MB).
- [x] Linux install-smoke: installazione 0.1.0, upgrade 0.1.1, avvio/chiusura .deb e AppImage, purge completati.
- [x] Windows packaging: installer NSIS e portable x64 creati e caricati.
- [x] Windows install-smoke: installazione 0.1.0, upgrade 0.1.1, avvio/chiusura installato e portable, nessun processo residuo, disinstallazione completati.
- [x] Recuperati e revisionati i quattro log completi packaging/install-smoke.
- [x] La verifica Linux GUI usa Xvfb: smoke test headless superato, non prova su desktop Linux fisico.
- [x] Compare PR: base main 76eaa267, branch head 0f1359fc4c1c80382d0ffb162d925fe476f9671d, 24 file modificati.
- [ ] Il test runtime-mode verifica la funzione pura della guardia, non il coordinamento effettivo del timer/callback in AppOrchestrator; resta raccomandato un test d'integrazione mirato.
- [ ] Revisione funzionale completa dei criteri R1–R10: non ancora conclusa.
- [ ] PR #6 resta OPEN / NON MERGIARE. Nessun merge eseguito.

Avvertenze dai log: npm audit nel workflow segnala 17 vulnerabilità (2 moderate, 13 high, 2 critical) e sono presenti warning di deprecazione Node/dipendenze e warning grafici Xvfb; non hanno causato il fallimento dei job, ma il tema sicurezza dipendenze resta separato e aperto. Le cifre npm audit sono riferite all'installazione eseguita da questo workflow.

SIM/mock esclusivamente; LIVE OFF; nessun ordine reale.
### Revisione difetto SIM e gate finali — 15/12/2026

**Verifica del codice sul head `0f1359fc4c1c80382d0ffb162d925fe476f9671d`:**
- [x] `AppOrchestrator` legge `executionEngine.getMode()` dentro il callback periodico: il controllo non dipende dal valore persistito `settings.defaultMode`.
- [x] `setOperationMode()` usa la regola comune `shouldRunSimulationReconciliation(mode, bookmaker)`: avvia la riconciliazione quando il modo attivo è SIMULATION e c'è un bookmaker selezionato; arresta il timer passando a REAL o senza bookmaker.
- [x] La funzione comune consente la riconciliazione esclusivamente con `mode === SIMULATION` e `bookmaker !== null`.
- [x] Il commit `0f1359fc` modifica soltanto `tests/execution/simulationReconciliationMode.test.ts`; nessuna ulteriore modifica alla logica di produzione.
- [x] Test unitario della funzione pura per REAL→SIMULATION, SIMULATION→REAL e bookmaker assente.
- [ ] **Test d'integrazione AppOrchestrator ancora necessario/raccomandato:** verificare con timer controllabile o fake timers che REAL→SIMULATION avvii il ciclo e produca il lookup, SIMULATION→REAL arresti i cicli successivi, bookmaker assente non avvii il lookup, callback già pianificato non esegua riconciliazione dopo il passaggio a REAL e shutdown cancelli il timer. Il test attuale della funzione pura non dimostra questi effetti d'integrazione.

**Revisione funzionale R1–R10:**
- [ ] Eseguire una revisione requisito-per-requisito sul diff completo della PR e sulle prove associate; non considerare i criteri certificati sulla sola base della CI.
- [ ] R1: verificare query storage di PENDING/UNKNOWN, inclusi record senza external ID, e corretta separazione bookmaker/account/mode.
- [ ] R2: verificare lookup read-only per reference stabile e comportamento fail-closed degli adapter senza capability.
- [ ] R3: verificare match univoco e gestione zero/multipli/mismatch/account errato.
- [ ] R4: verificare monotonicità degli stati, idempotenza delle risposte tardive/duplicate e blocco dei reinvii quando l'esito resta incerto.
- [ ] R5: verificare timeout prima/dopo creazione provider, reference stabile, risposte tardive, duplicate e fuori sequenza.
- [ ] R6: verificare crash/restart nei punti critici e ripresa senza secondo piazzamento.
- [ ] R7: verificare chiavi legacy, collisioni, record senza chiave e database preesistenti.
- [ ] R8: verificare test d'integrazione provider/storage, concorrenza e asserzione esplicita sul numero di piazzamenti.
- [ ] R9: verificare isolamento SIM, read-only del reconciler, rifiuto adapter REAL e assenza di chiamate a endpoint di trading reale.
- [ ] R10: completare revisione diff/log, typecheck, suite, build, packaging e install-smoke Linux/Windows; solo dopo valutare il merge.

**CI sul head corrente:** Linux e Windows 3/3 job PASS ciascuno nelle run #49529569325 e #49529569420. Questo certifica build, test e packaging/install-smoke del commit, ma non sostituisce i test d'integrazione e la revisione funzionale R1–R10.

**Decisione:** PR #6 resta OPEN / NON MERGIARE. Non dichiarare R1–R10 completati finché ogni prova non è eseguita e documentata. SIM/mock esclusivamente; LIVE OFF; nessun ordine reale.
### Test d'integrazione timer SIM e checklist R1–R10 — aggiornamento

**Implementazione sul branch PR #6:**
- [x] Estratto il ciclo timer in `SimulationReconciliationScheduler`, con dipendenze iniettabili per test controllabili.
- [x] `AppOrchestrator` usa il scheduler condiviso: avvio immediato, intervallo 15 secondi, stop esplicito e stop in `shutdown()`.
- [x] Il scheduler ricontrolla la condizione runtime prima di ogni ciclo.
- [x] Il scheduler usa un generation token: callback già accodati appartenenti a una generazione fermata vengono ignorati; un ciclo in-flight non riavvia il timer dopo stop.
- [x] Aggiunto `SimulationReconciliationScheduler.integration.test.ts` con casi avvio/ciclo immediato, cambio SIM→REAL, bookmaker assente, callback già accodato e shutdown.
- [ ] Eseguire suite/typecheck/build Linux e Windows sul nuovo head; esaminare log CI e packaging/install-smoke prima della certificazione.

**Checklist funzionale R1–R10 (stato di revisione, non autocertificazione):**
- [ ] R1 — Storage: migrazione `clientReference`; persistenza atomica prima del piazzamento; query PENDING/UNKNOWN anche senza externalBetId; filtro stretto per mode/bookmaker/account; compatibilità DB legacy.
- [ ] R2 — Lookup: capability read-only; reference esatta e stabile; scope SIM/account/bookmaker; provider non supportato fail-closed; nessun fallback a piazzamento.
- [ ] R3 — Matching: match univoco; reference, account, bookmaker e campi evento/mercato/selezione/lato; zero risultati, duplicati, mismatch e account errato restano incerti.
- [ ] R4 — Idempotenza: richieste duplicate/concorrenza; transizioni terminali monotone; risultati tardivi; externalBetId già assegnato; nessun secondo placeBet.
- [ ] R5 — Timeout: timeout prima/dopo accettazione provider; risposta tardiva; retry read-only; reference invariata; nessuna conversione PENDING/UNKNOWN in ACCEPTED senza prova.
- [ ] R6 — Crash/restart: crash prima del submit, dopo submit e prima della persistenza esito; riapertura DB; ripresa da checkpoint; nessun reinvio.
- [ ] R7 — Legacy: migration 018 su DB vuoto e DB preesistente; righe senza clientReference; collisioni/unicità; rollback e ripetibilità migration.
- [ ] R8 — Integrazione: ExecutionEngine→paper adapter→SQLite→reconciler; scheduler timer; callback già accodato; shutdown; concorrenza e conteggio esplicito placeBet.
- [ ] R9 — Sicurezza SIM: guardie REAL/SIM; adapter lookup mode; nessun endpoint/account reale nel reconciler; nessun ordine reale; LIVE OFF verificato in test.
- [ ] R10 — Rilascio: revisione diff completa; test e typecheck; build; packaging/install-smoke Linux e Windows; log e artifact; merge solo dopo tutti i gate.

Nota: i casi scheduler sono stati aggiunti, ma restano NON CERTIFICATI finché la nuova CI non termina verde e i log non sono revisionati. Le checklist R1–R10 sono criteri di verifica individuali; nessun criterio è marcato completato con il solo fatto che esista un test.

**Stato:** PR #6 OPEN / NON MERGIARE fino a CI verde sul nuovo head e completamento documentato di R1–R10. SIM/mock esclusivamente; LIVE OFF; nessun ordine reale.
### Revisione requisito-per-requisito R1–R10 — head `b6bc6bd` — 15/12/2026

**Valutazione basata sul codice e sui test presenti; PASS indica soltanto il perimetro descritto, non certificazione LIVE/provider esterna.**

- [x] **R1 — Storage (PASS per il percorso SIM testato):** migration 018 aggiunge `client_reference`, indice univoco bookmaker/reference e ledger `simulated_provider_orders`; query PENDING/UNKNOWN filtrata per bookmaker e mode include righe senza external ID; update condizionale accetta solo righe ancora incerte. Test storage coprono PENDING/UNKNOWN senza ID esterno e salvataggio/recupero ledger.
- [x] **R2 — Lookup (PASS per SIM):** capability separata `OrderReferenceLookup`, reference stabile, account/bookmaker/mode verificati; il servizio rifiuta capability assente o marcata REAL. Il paper adapter interroga esclusivamente il ledger locale. Nessun fallback a placeBet.
- [x] **R3 — Matching (PASS per il paper adapter):** il paper adapter restituisce reference, external ID, bookmaker, account, evento, mercato, selezione e lato; test coprono not-found, multipli, account errato, bookmaker errato e selection mismatch. Il servizio mantiene l'esito incerto in caso di mismatch/ambiguità.
- [~] **R4 — Idempotenza (PARZIALE):** coperti duplicati provider, terminal state non regressivo, external ID già presente, ledger SIM riutilizzato e blocco dei reinvii nel flusso E2E. Manca una prova stress/concorrenza con due execute simultanei e asserzione sul conteggio atomico dei piazzamenti.
- [x] **R5 — Timeout (PASS nel perimetro SIM/lookup):** test del timeout lookup e risposta tardiva ignorata; E2E simula timeout dopo che il ledger paper ha persistito l'ordine e dimostra recupero tramite reference. Non è una certificazione di timeout contro endpoint exchange esterni.
- [~] **R6 — Crash/restart (PARZIALE):** E2E avvia un processo Node figlio che riapre lo stesso SQLite, recupera il record e dimostra seconda scansione a zero e un solo place paper. Mancano crash injection separati prima del submit e in ciascun confine di persistenza.
- [~] **R7 — Legacy (PARZIALE):** testano collisioni della chiave legacy e record senza `duplication_key`; manca una fixture di database reale creato dalla versione precedente con prova esplicita upgrade/migration 018, preservazione righe e rollback.
- [~] **R8 — Integrazione (PARZIALE):** E2E ExecutionEngine→paper ledger→SQLite→reconciler e test scheduler coprono avvio, ciclo 15s, stop, callback accodato e shutdown. Manca test diretto AppOrchestrator/setOperationMode e prova concorrenza multi-execute.
- [x] **R9 — Sicurezza SIM (PASS nel perimetro testato):** ExecutionEngine in SIM usa `StorageBackedSimulationProvider`, che non importa exchange API; E2E asserisce che il provider exchange non riceve `placeBet`; reconciler rifiuta mode REAL e adapter lookup REAL. LIVE resta OFF.
- [ ] **R10 — Certificazione finale (APERTO):** completare CI packaging/install-smoke sul head `b6bc6bd`, rileggere i log finali, chiudere i gap R4/R6/R7/R8 e risolvere/revieware le vulnerabilità npm audit prima di qualsiasi merge/release.

**Correzione scheduler aggiuntiva:** `selectBookmaker()` ora arresta esplicitamente il scheduler quando il nuovo modo effettivo è REAL; non si limita a lasciare il timer attivo con guardia falsa. Il test SIM→REAL ora verifica `stop()`, cancellazione timer e zero callback futuri.

**CI head `b6bc6bd06928090711bbef90cdb909b3f6072551`:** verify Linux PASS (300/300, 46 file); verify Windows PASS (299 PASS, 1 SKIP, 46 file). Packaging e install-smoke Linux/Windows ancora in esecuzione al momento dell'aggiornamento; run Linux #49554840974, Windows #49554841067.

**Security warning:** entrambe le installazioni CI riportano 17 vulnerabilità npm (2 moderate, 13 high, 2 critical). Non hanno fatto fallire verify, ma R10 non può essere dichiarato completo finché il report non viene triagiato e corretto/accettato formalmente.

**Decisione:** PR #6 OPEN / NON MERGIARE. SIM/mock esclusivamente; LIVE OFF; nessun ordine reale.

---

## ARCHIVIO STORICO — vecchie schede pianificate #9–#20 (non usare questa numerazione per nuove PR)

Le seguenti sono **schede di lavoro pianificate**, non PR già aperte. Ogni scheda dovrà diventare una PR autonoma, con branch dedicato, diff isolato, test riproducibili, CI Linux/Windows e revisione dei log. La numerazione è una pianificazione e va verificata contro i numeri effettivi assegnati da GitHub al momento della creazione.

### PR #9 — E02: Execution Simulator
**Obiettivo:** completare e rendere deterministico il motore di simulazione degli ordini, senza invocare exchange reali.

**Attività**
- [ ] Implementare/verificare matching totale e parziale.
- [ ] Gestire liquidità insufficiente, ordini non abbinati e residui.
- [ ] Simulare variazioni di quota tra richiesta e matching.
- [ ] Gestire scadenza, cancellazione e slippage.
- [ ] Calcolare commissioni, profitto netto e liability con precisione monetaria.
- [ ] Garantire riproducibilità deterministica delle sessioni SIM.

**Criteri di accettazione**
- [ ] Test deterministici per ogni scenario, inclusi casi limite e arrotondamenti.
- [ ] Stato ordine, quantità eseguita/residua, saldo e P&L coerenti.
- [ ] Nessuna chiamata a endpoint exchange o piazzamento reale.
- [ ] Typecheck, suite completa, build e CI Linux/Windows verdi.

**Dipendenze:** PR #6 e #8 completate; contratto del ciclo ordini stabilizzato.

**Prova Agent37 specifica per questa scheda (obbligatoria):**
- [ ] Installare sulla VPS il pacchetto Linux reale generato dal commit della PR e verificare versione/hash.
- [ ] Avviare l'app installata e verificare con log/exit code il comportamento end-to-end pertinente a questa scheda, usando storage reale e senza modalità di sviluppo.
- [ ] Eseguire sulla VPS i casi funzionali specifici elencati sopra; registrare risultati, log e limiti. Nessun ordine reale; LIVE OFF.

### PR #10 — E03: Crash Recovery & Reconciliation
**Obiettivo:** dimostrare che arresti e riavvii non perdano ordini né generino duplicati.

**Attività**
- [ ] Iniettare crash prima dell'invio, durante il submit, dopo la risposta provider e prima/durante la persistenza locale.
- [ ] Simulare crash durante la riconciliazione e durante aggiornamenti di stato.
- [ ] Riavviare usando lo stesso database e riprendere da checkpoint.
- [ ] Gestire ordini aperti, parziali, timeout, retry, risposte duplicate/tardive/fuori sequenza.
- [ ] Verificare integrità e continuità del registro eventi/audit.

**Criteri di accettazione**
- [ ] Ogni punto di crash ha un test riproducibile e un esito atteso.
- [ ] Nessun ordine viene reinviato quando l'esito precedente è incerto.
- [ ] Nessuna perdita o regressione di stato; nessun doppio piazzamento.
- [ ] Test su database persistente e CI Linux/Windows verdi.

**Dipendenze:** PR #6/#8; riutilizzare i contratti di persistenza e riconciliazione già approvati.

**Prova Agent37 specifica per questa scheda (obbligatoria):**
- [ ] Installare sulla VPS il pacchetto Linux reale generato dal commit della PR e verificare versione/hash.
- [ ] Avviare l'app installata e verificare con log/exit code il comportamento end-to-end pertinente a questa scheda, usando storage reale e senza modalità di sviluppo.
- [ ] Eseguire sulla VPS i casi funzionali specifici elencati sopra; registrare risultati, log e limiti. Nessun ordine reale; LIVE OFF.

### PR #11 — E05: Exchange Contract Tests
**Obiettivo:** creare una suite contrattuale comune per verificare gli adapter exchange in modo isolato e ripetibile.

**Attività**
- [ ] Definire contratto comune e fixture per gli adapter.
- [ ] Testare autenticazione, rinnovo sessione e scadenza credenziali.
- [ ] Testare catalogo mercati, selezioni, quote e ladder.
- [ ] Testare invio, modifica, cancellazione, ordini aperti e storico.
- [ ] Testare saldo, commissioni, precisione, limiti e rate limit.
- [ ] Testare mapping errori, timeout, risposte ambigue e fail-closed.
- [ ] Usare mock deterministici e, solo se autorizzati/disponibili, sandbox o letture read-only.

**Criteri di accettazione**
- [ ] Ogni adapter dichiara esplicitamente le capability supportate e non supportate.
- [ ] Nessun placeholder o dato fittizio viene scambiato per risposta provider reale.
- [ ] I test non richiedono credenziali reali né inviano ordini reali.
- [ ] Report contrattuale e CI Linux/Windows verdi.

**Dipendenze:** PR #8 e stabilizzazione dell'interfaccia provider; da applicare prima alle integrazioni #14–#18.

**Prova Agent37 specifica per questa scheda (obbligatoria):**
- [ ] Installare sulla VPS il pacchetto Linux reale generato dal commit della PR e verificare versione/hash.
- [ ] Avviare l'app installata e verificare con log/exit code il comportamento end-to-end pertinente a questa scheda, usando storage reale e senza modalità di sviluppo.
- [ ] Eseguire sulla VPS i casi funzionali specifici elencati sopra; registrare risultati, log e limiti. Nessun ordine reale; LIVE OFF.

### PR #12 — E06: Security & Safety
**Obiettivo:** certificare i confini di sicurezza del motore e impedire che SIM possa raggiungere il trading reale.

**Attività**
- [ ] Verificare LIVE OFF per default in codice, configurazioni e CI.
- [ ] Dimostrare con test negativi che SIM non possa inviare ordini reali.
- [ ] Testare kill switch durante invio e gestione ordini.
- [ ] Verificare limiti stake/esposizione lato motore, non soltanto UI.
- [ ] Verificare assenza di credenziali/token in log, artefatti e report.
- [ ] Testare fail-closed per provider sconosciuto, errori auth, stato incerto e configurazione incompleta.
- [ ] Testare doppio avvio, concorrenza e protezione da replay.

**Criteri di accettazione**
- [ ] Test negativi dimostrano che nessun percorso SIM chiama endpoint di trading reale.
- [ ] Kill switch e limiti sono verificati con test automatici.
- [ ] Nessun segreto compare negli artefatti o nei log controllati.
- [ ] Ogni rischio residuo è documentato e approvato prima del rilascio.
- [ ] CI Linux/Windows verde; LIVE resta OFF.

**Dipendenze:** PR #6/#8 e contratti provider; nessuna attivazione LIVE.

**Prova Agent37 specifica per questa scheda (obbligatoria):**
- [ ] Installare sulla VPS il pacchetto Linux reale generato dal commit della PR e verificare versione/hash.
- [ ] Avviare l'app installata e verificare con log/exit code il comportamento end-to-end pertinente a questa scheda, usando storage reale e senza modalità di sviluppo.
- [ ] Eseguire sulla VPS i casi funzionali specifici elencati sopra; registrare risultati, log e limiti. Nessun ordine reale; LIVE OFF.

### PR #13 — E07: End-to-End
**Obiettivo:** verificare i flussi applicativi completi e la coerenza tra UI, motore, storage, log e contabilità.

**Attività**
- [ ] Flusso quote → selezione → ordine SIM → matching → monitoraggio → chiusura.
- [ ] Flusso con partial fill e liquidità insufficiente.
- [ ] Flusso timeout → PENDING/UNKNOWN → riconciliazione senza duplicati.
- [ ] Flusso crash → riavvio → recupero.
- [ ] Flusso kill switch durante un'operazione.
- [ ] Verificare UI, stato persistito, log e contabilità.
- [ ] Eseguire i flussi in CI su Linux e Windows.

**Criteri di accettazione**
- [ ] Ogni scenario ha asserzioni su stato finale, quantità, saldo, P&L e numero di piazzamenti.
- [ ] Nessun ordine duplicato e nessuna chiamata reale.
- [ ] Evidenze e log allegati alla PR; CI Linux/Windows verde.

**Dipendenze:** PR #9, #10, #12 e contratti #11.

**Prova Agent37 specifica per questa scheda (obbligatoria):**
- [ ] Installare sulla VPS il pacchetto Linux reale generato dal commit della PR e verificare versione/hash.
- [ ] Avviare l'app installata e verificare con log/exit code il comportamento end-to-end pertinente a questa scheda, usando storage reale e senza modalità di sviluppo.
- [ ] Eseguire sulla VPS i casi funzionali specifici elencati sopra; registrare risultati, log e limiti. Nessun ordine reale; LIVE OFF.

### PR #14 — Integrazione 96EX Exchange

**Inventario provider:** il perimetro complessivo comprende sei exchange/provider: Betfair, Magic Markets, BetDEX, 4casters (Golazo), Betional e 96EX. 4casters e Golazo indicano lo stesso provider e non vanno conteggiati separatamente.
**Obiettivo:** integrare e certificare l'adapter 96EX sulla base delle API e delle evidenze disponibili.

**Attività**
- [ ] Verificare autenticazione, sessioni e configurazione.
- [ ] Verificare mercati, quote, selezioni e mapping degli identificativi.
- [ ] Verificare invio SIM/mock, stati PENDING/UNKNOWN e reference stabile.
- [ ] Verificare lookup/riconciliazione, ordini aperti, cancellazione e storico.
- [ ] Verificare timeout, risposte ambigue, rate limit, commissioni e precisione.
- [ ] Documentare capability non supportate e limiti del provider.

**Criteri di accettazione**
- [ ] Adapter conforme ai contract test #11.
- [ ] Nessuna promozione di PENDING/UNKNOWN ad ACCEPTED senza conferma.
- [ ] Nessun reinvio in caso di esito incerto.
- [ ] Test mock/sandbox/read-only documentati; CI Linux/Windows verde.
- [ ] Nessun ordine con denaro reale.

**Dipendenze:** PR #8 e #11; #10/#12 per recovery e sicurezza.



**Prova Agent37 specifica per questa scheda (obbligatoria):**
- [ ] Installare sulla VPS il pacchetto Linux reale generato dal commit della PR e verificare versione/hash.
- [ ] Avviare l'app installata e verificare con log/exit code il comportamento end-to-end pertinente a questa scheda, usando storage reale e senza modalità di sviluppo.
- [ ] Eseguire sulla VPS i casi funzionali specifici elencati sopra; registrare risultati, log e limiti. Nessun ordine reale; LIVE OFF.

### PR #15 — Integrazione Betional
**Obiettivo:** verificare e integrare Betional sulla base delle API e delle capability effettivamente disponibili.

**Attività**
- [ ] Verificare documentazione, disponibilità API, autenticazione e gestione sessione.
- [ ] Verificare catalogo, mercati, quote, selezioni e mapping degli identificativi.
- [ ] Verificare le capability effettive di invio, modifica, cancellazione, ordini aperti e storico.
- [ ] Verificare reference, idempotenza, timeout, stati PENDING/UNKNOWN e riconciliazione.
- [ ] Verificare saldo, stake minimo/massimo, precisione, commissioni e rate limit.
- [ ] Documentare endpoint e capability non disponibili; nessun fallback implicito.

**Criteri di accettazione**
- [ ] Adapter conforme ai contract test #11 per tutte le capability dichiarate.
- [ ] Stati incerti mai promossi ad ACCEPTED senza conferma del provider.
- [ ] Errori, capability mancanti e risposte ambigue gestiti fail-closed.
- [ ] Evidenze mock/sandbox/read-only allegate; CI Linux/Windows verde.
- [ ] Nessun ordine con denaro reale.

**Dipendenze:** PR #11 e #12; disponibilità effettiva di API/documentazione Betional.

**Prova Agent37 specifica per questa scheda (obbligatoria):**
- [ ] Installare sulla VPS il pacchetto Linux reale generato dal commit della PR e verificare versione/hash.
- [ ] Avviare l'app installata e verificare con log/exit code il comportamento end-to-end pertinente a questa scheda, usando storage reale e senza modalità di sviluppo.
- [ ] Eseguire sulla VPS i casi funzionali specifici elencati sopra; registrare risultati, log e limiti. Nessun ordine reale; LIVE OFF.

### PR #16 — Integrazione Betfair Italia
**Obiettivo:** verificare e integrare Betfair Italia senza assumere che le capability mancanti siano disponibili.

**Attività**
- [ ] Verificare disponibilità e condizioni correnti dell'accesso API per il contesto Italia.
- [ ] Verificare autenticazione, sessione e rinnovo.
- [ ] Verificare catalogo mercati, quote, ladder e mapping.
- [ ] Verificare capability di invio, modifica, cancellazione, ordini aperti e storico.
- [ ] Risolvere o documentare il placeholder di cancellazione e l'eventuale assenza di getOpenBets.
- [ ] Verificare customerRef/reference, timeout, riconciliazione, commissioni e precisione.

**Criteri di accettazione**
- [ ] Capability dichiarate sulla base di documentazione/API e test, non della sola UI.
- [ ] Le funzioni non supportate falliscono in modo esplicito e sicuro.
- [ ] Contract test #11 superati; evidenze sandbox/read-only allegate.
- [ ] Nessun ordine reale; CI Linux/Windows verde.

**Dipendenze:** PR #11 e #12; accesso/documentazione API effettivamente disponibile.

**Prova Agent37 specifica per questa scheda (obbligatoria):**
- [ ] Installare sulla VPS il pacchetto Linux reale generato dal commit della PR e verificare versione/hash.
- [ ] Avviare l'app installata e verificare con log/exit code il comportamento end-to-end pertinente a questa scheda, usando storage reale e senza modalità di sviluppo.
- [ ] Eseguire sulla VPS i casi funzionali specifici elencati sopra; registrare risultati, log e limiti. Nessun ordine reale; LIVE OFF.

### PR #17 — Integrazione BetDEX
**Obiettivo:** verificare l'adapter BetDEX e le sue capability effettive.

**Attività**
- [ ] Verificare stato API, sandbox/production, autenticazione e wallet secondo documentazione disponibile.
- [ ] Verificare mercati, quote, mapping e limiti.
- [ ] Verificare invio SIM/mock, modifica/cancellazione e lettura ordini.
- [ ] Verificare timeout, idempotenza, reference e riconciliazione.
- [ ] Verificare commissioni, maker/taker, precisione e rate limit.
- [ ] Documentare eventuali capability non disponibili.

**Criteri di accettazione**
- [ ] Contract test #11 superati per tutte le capability dichiarate.
- [ ] Nessun fallback ambiguo e nessun dato simulato presentato come reale.
- [ ] Test read-only/sandbox documentati; CI Linux/Windows verde.
- [ ] Nessun ordine reale.

**Dipendenze:** PR #11 e #12; conferma tecnica/documentazione BetDEX.

**Prova Agent37 specifica per questa scheda (obbligatoria):**
- [ ] Installare sulla VPS il pacchetto Linux reale generato dal commit della PR e verificare versione/hash.
- [ ] Avviare l'app installata e verificare con log/exit code il comportamento end-to-end pertinente a questa scheda, usando storage reale e senza modalità di sviluppo.
- [ ] Eseguire sulla VPS i casi funzionali specifici elencati sopra; registrare risultati, log e limiti. Nessun ordine reale; LIVE OFF.

### PR #18 — Integrazione Magic Markets
**Obiettivo:** verificare e integrare Magic Markets secondo le API realmente disponibili.

**Attività**
- [ ] Verificare autenticazione e sessioni.
- [ ] Verificare catalogo, mercati, quote e selezioni.
- [ ] Verificare capability ordine, cancellazione, ordini aperti e storico.
- [ ] Verificare timeout, error mapping, idempotenza e riconciliazione.
- [ ] Verificare commissioni, saldo, precisione e rate limit.
- [ ] Documentare le capability mancanti e i limiti.

**Criteri di accettazione**
- [ ] Contract test #11 superati sulle capability dichiarate.
- [ ] Errori e funzioni non supportate gestiti fail-closed.
- [ ] Evidenze mock/sandbox/read-only allegate; CI Linux/Windows verde.
- [ ] Nessun ordine reale.

**Dipendenze:** PR #11 e #12; disponibilità effettiva di API/documentazione.

**Prova Agent37 specifica per questa scheda (obbligatoria):**
- [ ] Installare sulla VPS il pacchetto Linux reale generato dal commit della PR e verificare versione/hash.
- [ ] Avviare l'app installata e verificare con log/exit code il comportamento end-to-end pertinente a questa scheda, usando storage reale e senza modalità di sviluppo.
- [ ] Eseguire sulla VPS i casi funzionali specifici elencati sopra; registrare risultati, log e limiti. Nessun ordine reale; LIVE OFF.

### PR #19 — Integrazione 4casters (Golazo)
**Obiettivo:** verificare e integrare 4casters con precisione monetaria e ciclo ordini coerenti.

**Attività**
- [ ] Verificare autenticazione, sessione e catalogo.
- [ ] Verificare quote, mercati, selezioni e mapping.
- [ ] Verificare invio SIM/mock, modifica/cancellazione, ordini aperti e storico.
- [ ] Verificare timeout, reference, idempotenza e riconciliazione.
- [ ] Verificare precisione stake, commissioni, saldo e limiti.
- [ ] Documentare capability non supportate.

**Criteri di accettazione**
- [ ] Contract test #11 superati.
- [ ] Nessun arrotondamento o conversione monetaria non documentata.
- [ ] Nessun fallback pericoloso su timeout o stato incerto.
- [ ] Evidenze e CI Linux/Windows verdi; nessun ordine reale.

**Dipendenze:** PR #11 e #12; documentazione/API accessibile.

**Prova Agent37 specifica per questa scheda (obbligatoria):**
- [ ] Installare sulla VPS il pacchetto Linux reale generato dal commit della PR e verificare versione/hash.
- [ ] Avviare l'app installata e verificare con log/exit code il comportamento end-to-end pertinente a questa scheda, usando storage reale e senza modalità di sviluppo.
- [ ] Eseguire sulla VPS i casi funzionali specifici elencati sopra; registrare risultati, log e limiti. Nessun ordine reale; LIVE OFF.

### PR #20 — Chrome/Chromium, stabilità e certificazione multipiattaforma
**Obiettivo:** completare le verifiche di browser, GUI, installazione e stabilità su Linux e Windows.

**Attività**
- [ ] Verificare individuazione, avvio e configurazione Chrome/Chromium.
- [ ] Verificare sessioni, autenticazione e persistenza.
- [ ] Verificare stabilità GUI, navigazione e gestione errori.
- [ ] Verificare riavvio, shutdown e assenza di processi residui.
- [ ] Eseguire test su Linux e Windows; distinguere Xvfb/headless da desktop reale.
- [ ] Verificare pacchetti, installazione, upgrade e disinstallazione.
- [ ] Aggiornare README, istruzioni installazione e troubleshooting.
- [ ] Produrre report finale con commit, workflow, artefatti e limiti residui.

**Criteri di accettazione**
- [ ] CI Linux/Windows verde sul commit finale.
- [ ] Installazione/upgrade/avvio/chiusura/disinstallazione verificati su entrambi i sistemi.
- [ ] Prova desktop reale distinta e documentata dove disponibile; Xvfb non viene presentato come prova desktop fisico.
- [ ] Nessun segreto negli artefatti; nessun trading reale.
- [ ] Documentazione finale completa e roadmap riconciliata.

**Dipendenze:** PR #9–#19 e completamento dei gate di sicurezza.


**Prova Agent37 specifica per questa scheda (obbligatoria):**
- [ ] Installare sulla VPS il pacchetto Linux reale generato dal commit della PR e verificare versione/hash.
- [ ] Avviare l'app installata e verificare con log/exit code il comportamento end-to-end pertinente a questa scheda, usando storage reale e senza modalità di sviluppo.
- [ ] Eseguire sulla VPS i casi funzionali specifici elencati sopra; registrare risultati, log e limiti. Nessun ordine reale; LIVE OFF.

### Gate Agent37 — requisiti storici da applicare alle nuove schede pertinenti

Questa prova è obbligatoria per ogni scheda, non soltanto per la PR finale. I test unitari, i mock, i workflow CI e Xvfb da soli **non** sostituiscono la verifica dell'applicazione installata sulla VPS.

**Procedura Agent37**
- [ ] Partire dal commit esatto della PR e identificare il pacchetto Linux prodotto da quella build (preferibilmente artefatto CI della PR; registrare URL/nome, versione e SHA-256).
- [ ] Scaricare sulla VPS Agent37 il pacchetto Linux reale prodotto dalla build verificata; non ricostruire un pacchetto diverso e non usare file di una build precedente.
- [ ] Verificare hash, architettura, dipendenze e compatibilità con il sistema della VPS prima dell'installazione.
- [ ] Installare/aggiornare il vero pacchetto .deb sulla VPS Debian 12 con il package manager appropriato; registrare output e versione installata.
- [ ] Avviare l'applicazione installata, non uno script di sviluppo, e verificare startup, caricamento configurazione/database, log, funzioni interessate dalla PR e chiusura pulita.
- [ ] Eseguire sulla VPS i test funzionali specifici della scheda con comportamento applicativo reale e persistenza reale; usare mock soltanto per simulare il sistema esterno quando non esiste sandbox/provider di test, dichiarandolo esplicitamente.
- [ ] Verificare riavvio dell'app e della VPS quando pertinente, mantenimento dei dati e assenza di processi orfani.
- [ ] Raccogliere log, exit code, versione, commit SHA, hash pacchetto, comandi eseguiti e risultati; allegare evidenze alla PR e aggiornare questa Issue.
- [ ] Ripetere dopo ogni correzione che cambia il pacchetto o il comportamento testato.

**Vincoli e distinzione delle prove**
- Agent37 è una VPS Debian 12 senza display desktop nativo: il test di installazione e del processo applicativo va eseguito sulla VPS. Per verificare la GUI interattiva serve un display/desktop remoto effettivo; Xvfb è ammesso per smoke headless, ma non può essere dichiarato test GUI desktop reale.
- Non installare un desktop remoto, modificare in modo invasivo la VPS, eliminare dati OpenBot o sostenere costi senza autorizzazione. Preservare configurazione e database esistenti.
- LIVE resta OFF: niente denaro reale, niente ordini reali. Per gli exchange usare letture read-only e sandbox/demo autorizzate; se non esiste sandbox, fermarsi a test contrattuali/mock e documentare il limite. Non usare mai il conto reale per “provare” un ordine.
- La prova su Agent37 non sostituisce CI Linux/Windows: entrambe sono obbligatorie.

**Criterio di completamento comune:** una scheda non è PASS e non può essere considerata pronta al merge finché non sono disponibili sia CI Linux/Windows verde sia prova Agent37 documentata, oppure un blocco esterno esplicitamente documentato (ad esempio sandbox/API non disponibile). Un blocco esterno non va etichettato come test superato.

### Regole comuni di esecuzione (restano valide; numerazione storica superata)
1. [ ] Una PR alla volta; non aprire in parallelo modifiche che dipendono da contratti non stabilizzati.
2. [ ] Branch dedicato e PR draft quando il lavoro non è pronto per review.
3. [ ] Test mirati, typecheck e suite completa prima della CI.
4. [ ] CI Linux e Windows: verify, packaging e install-smoke; leggere i log completi.
5. [ ] Nessun merge se i criteri di accettazione della singola scheda non sono dimostrati.
6. [ ] Dopo ogni merge, verificare nuovamente Actions su `main`.
7. [ ] LIVE OFF, SIM/mock/read-only soltanto; nessun ordine con denaro reale.
8. [ ] Nessuna spesa, upgrade a pagamento o accesso a servizi a pagamento senza approvazione.
9. [ ] Aggiornare questa Issue #4 con commit, test, workflow, log, limiti e stato della scheda.
10. [ ] Non dichiarare certificata una capability provider senza evidenza documentata.

**Nota di perimetro:** Dutching e strategie (gruppo 4 della matrice) restano esclusi da questa tranche e non sono inclusi nelle PR #9–#20.


## Chiarimento operativo — Linux CLI e GUI su Agent37 (15/12/2026)

L'utente conferma che il collaudo Linux su Agent37 deve essere orientato all'esecuzione tramite comandi: Linux non richiede un desktop grafico per installazione, gestione dei processi e test delle funzioni backend. Windows mantiene anche la verifica dell'interfaccia grafica tramite desktop.

**Distinzione tecnica obbligatoria**
- Linux può eseguire applicazioni e servizi da terminale; questo non significa che ogni applicazione Electron/GUI abbia un'interfaccia visibile senza display.
- OpenBot è un'applicazione Electron: su Agent37, VPS Debian 12 senza display desktop nativo, l'installazione e i test CLI/headless devono verificare il pacchetto installato, dipendenze, avvio del processo in modalità supportata, servizi/motori, storage persistente, log, exit code, arresto e recupero.
- Le funzioni applicative devono essere provate attraverso interfacce CLI/API o harness di test supportati dal progetto, senza sostituire l'app installata con un semplice script fittizio.
- Se il percorso di avvio Electron richiede un display, usare Xvfb soltanto per smoke test headless e dichiararlo come tale. Non presentarlo come prova di GUI interattiva.
- La GUI interattiva Linux va verificata su un vero ambiente desktop/display disponibile; non è un prerequisito per i test CLI e backend su Agent37.
- Windows deve mantenere sia i test da processo/installer sia quelli GUI reali quando previsti dal test.
- Non installare un desktop su Agent37 solo per rendere possibile il test GUI: nessun cambiamento invasivo o costo senza autorizzazione.

**Gate per ogni PR #9–#20**
- [ ] Scaricare l'artefatto Linux prodotto dallo stesso commit della PR e verificarne versione, architettura e SHA-256.
- [ ] Installare il pacchetto effettivo sulla VPS Agent37 Debian 12 tramite package manager.
- [ ] Eseguire i test CLI/headless supportati e i test delle funzioni specifiche della PR sull'applicazione installata, con storage persistente.
- [ ] Verificare log, exit code, processi, riavvio, arresto e assenza di processi orfani.
- [ ] Distinguere chiaramente test CLI/backend, smoke GUI headless con Xvfb e test GUI interattivo su desktop.
- [ ] Allegare comandi riproducibili, commit SHA, hash artefatto, log e risultati alla PR e riportare l'evidenza in questa Issue.
- [ ] Mantenere CI Linux e Windows obbligatoria. Il test Agent37 non sostituisce la CI e la CI non sostituisce il test Agent37.

**Sicurezza invariata:** LIVE OFF; nessun ordine con denaro reale. Per gli exchange sono ammessi test read-only, sandbox/demo autorizzate e mock esplicitamente dichiarati. Nessun costo o upgrade senza approvazione.


## PR #6 — fix concorrenza idempotenza (15/12/2026)
- [x] La PR #6 ha ricevuto un fix che riserva la chiave anti-duplicato prima della lettura asincrona storage, evitando la race tra due execute simultanei nella stessa istanza.
- [x] Test aggiunto: due execute concorrenti identici → un solo lookup, un solo piazzamento paper e un solo record; provider exchange non chiamato.
- [x] Commit: `42288ae2d4e4bf084e1b42a21d22f00e77b0dbf6` e `ce0e5d5885ceaf23038c240e1975728f94c5fb4d`.
- [x] Test locale Agent37: typecheck PASS, 301/301 test PASS, build precedente PASS; nuova CI verify Linux 301 PASS e Windows 300 PASS + 1 SKIP.
- [ ] Packaging/install-smoke Linux e Windows del nuovo head ancora in corso all'ultimo controllo.
- [ ] Restano da chiudere i gate R6/R7/R8 e la revisione finale R10; il lock in memoria non certifica concorrenza cross-process.

PR #6 resta OPEN / NON MERGIARE. SIM/mock esclusivamente, LIVE OFF, nessun ordine reale.


## PR #6 — packaging e prova reale Agent37 (commit 2ace64f, 15/12/2026)
- [x] Corretto il metadato `homepage` richiesto dal target Debian; la build `.deb` locale Agent37 ora passa.
- [x] Commit esatto `2ace64f16d5cb41ab452a93456706119158bfd6c`: typecheck PASS, 301/301 test PASS, build PASS.
- [x] `.deb` e AppImage x64 costruiti su Agent37. SHA-256 `.deb`: `06d4b12d8be78f297f7caa5de245b9175aa17e9e7b1ee12f6d0c312a0f40efd1`; AppImage: `088ccccc7535065bd4b22bdc082a5904968b322b31d639710e9f47c9b78048dd`.
- [x] `.deb` installato realmente su Debian 12 Agent37: `install ok installed 0.1.0 amd64`; launcher `/usr/bin/openbot` risolto a `/opt/OpenBot/openbot`.
- [x] Avvio e chiusura app installata via Xvfb/Openbox/D-Bus PASS; log di inizializzazione, configurazione browser e shutdown pulito verificati. Ripetizione con profilo XDG temporaneo PASS.
- [ ] CI sul commit `2ace64f`: verify e packaging Linux/Windows PASS; install-smoke Linux/Windows ancora in corso all'ultimo controllo.
- [ ] Restano R6 crash injection, R7 fixture DB legacy reale, R8 integrazione diretta orchestrator/concorrenza multi-process e R10 revisione finale.

Nota: il primo smoke ha scritto/aggiornato cache Chromium e `openbot.db` nel profilo predefinito `/home/node/.config/openbot`; nessun file è stato cancellato. Il test successivo è stato isolato sotto `/tmp/openbot-pr6-xdg`. I test futuri devono usare profili temporanei. Xvfb è smoke headless, non certificazione GUI desktop fisica.

PR #6 OPEN / NON MERGIARE. SIM/mock; LIVE OFF; nessun ordine reale.


## PR #6 — completamento prove R6/R7 (head 55fb689, 15/12/2026)
- [x] Fixture SQLite legacy pre-018 reale: migration 001–017, schema `bets` senza `client_reference`, record PENDING preesistente.
- [x] Migration 018 applicata; ordine e campi legacy preservati; coda di riconciliazione continua a vedere PENDING; DB riaperto correttamente e migration non ripetuta.
- [x] Crash injection con processo figlio: prima del submit (resta PENDING, nessun ordine paper) e dopo la persistenza provider (riavvio riconcilia e recupera ACCEPTED senza duplicare).
- [x] Agent37 sul head `55fb6895da68d40e6802f12713edd0e8fc34a0a0`: typecheck PASS, 304/304 test PASS su 47 file, diff check PASS.
- [x] CI verify Linux 304 PASS; Windows 303 PASS + 1 SKIP.
- [ ] CI packaging/install-smoke Linux e Windows sul nuovo head in corso.
- [ ] R4/R8: resta da provare idempotenza cross-process e concorrenza multi-process. R10: audit npm 17 vulnerabilità ancora aperto (2 moderate, 13 high, 2 critical).

PR #6 OPEN / NON MERGIARE; SIM/mock, LIVE OFF, nessun ordine reale.


## PR #6 — AppOrchestrator, CI e Agent37 sul head c3c4f7e (15/12/2026)
- [x] Test diretto `AppOrchestrator.setOperationMode()`: REAL→SIM avvia lookup immediato; SIM→REAL ferma il timer; bookmaker assente non avvia il ciclo.
- [x] Agent37 sul commit `c3c4f7e67a464b844051206585a5457865f7472e`: typecheck PASS, 306/306 test PASS su 48 file, diff check PASS.
- [x] CI Linux 3/3 PASS: verify 306/306, packaging, install-smoke.
- [x] CI Windows 3/3 PASS: verify 305 PASS + 1 SKIP, packaging, install-smoke.
- [x] Installazione reale `.deb` Agent37 Debian 12; launcher `/usr/bin/openbot`; reinstallazione non ha modificato l'inventario dati preesistente.
- [x] Smoke `.deb` e AppImage su Agent37 con Xvfb e profili XDG temporanei: startup e shutdown pulito PASS. AppImage testato con `--appimage-extract-and-run` perché manca libfuse.so.2 nel container.
- [x] Hash `.deb`: `dbdb7db6e0e5622d9dd847b073990d2be9f0fab07d85d1cbec6341b6fa3d4b92`; AppImage: `4a26218ff7e12ea6f23835ce48555704e4ee579f6cd3005b8682e3e2a3f0f902`.
- [ ] R4: manca prova cross-process; R7: migration legacy test PASS, ma rollback/matrice completa non certificati; R8: AppOrchestrator e scheduler PASS nella stessa istanza, concorrenza multi-process ancora aperta.
- [ ] R10: npm audit ancora 17 vulnerabilità (2 moderate, 13 high, 2 critical); review finale aperta.

PR #6 OPEN / NON MERGIARE. SIM/mock; LIVE OFF; nessun ordine reale.


## PR #6 — aggiornamento R4/R8, R7 e triage R10 (15/12/2026)
- [x] Lock inter-processo applicato a `ExecutionEngine.execute()` e riconciliazione SIM; reload SQLite dopo acquisizione lock; scrittura database atomica.
- [x] Test due processi indipendenti: una sola esecuzione SIM accettata, seconda rifiutata, una sola bet e un solo record provider.
- [x] Full test Agent37: 308 PASS / 1 SKIP; typecheck PASS; suite mirata concorrenza/crash/migrazione/orchestrator 9 PASS.
- [x] Migration 018 transazionale; fixture legacy PASS; errore DDL tardivo dimostra rollback, assenza modifiche parziali e hash del DB invariato.
- [x] Triage npm audit: 17 (2 critical, 13 high, 2 moderate); audit production-only 11 (10 high, 1 moderate). Report `docs/security/npm-audit-2026-12-15.md`.
- [ ] Vulnerabilità non corrette: major Electron 45.7.0, Puppeteer-core 26.2.0 e Vitest 5.1.2 da gestire in PR security #7; fix compatibili Vite/ip-address/source-map-js/ws da applicare e testare.
- [ ] CI packaging/install-smoke su Linux e Windows ancora in corso sul candidato aggiornato.
- [ ] Revisione finale completa del diff e dei log dopo CI.
- Nota di perimetro: il lock certifica i percorsi ordini e riconciliazione SIM, non tutte le scritture generiche del database in scenari multi-processo.
- PR #6 OPEN / NON MERGIARE; LIVE OFF; nessun ordine reale.


### R8 — prova multi-processo della riconciliazione SIM (head b8b6896)
- [x] Due processi indipendenti riconciliano lo stesso ordine PENDING: una sola scansione/riconciliazione complessiva; ordine ACCEPTED e un solo ledger provider.
- [x] Full test Agent37: 309 PASS / 1 SKIP; typecheck e diff check PASS.
- [ ] CI packaging/install-smoke Linux e Windows del nuovo head in corso.


### R4/R8 — protezione globale istanze desktop (head d1d00a2)
- [x] Electron single-instance lock acquisito prima dell'inizializzazione AppOrchestrator/StorageManager; il secondo processo esce prima di poter scrivere dati generici.
- [x] Second-instance event riporta in primo piano la finestra esistente.
- [x] Unit test e smoke test reale Agent37 con due processi Electron e profilo isolato: PASS.
- [x] Aggiunto harness di test duplicazione avvio nei workflow packaging Linux/Windows.
- Perimetro: scritture dell'app desktop single-instance; percorsi ordini/riconciliazione protetti anche da lock file inter-processo. Non si certifica multi-writer generico per processi esterni non cooperanti.
- [ ] CI multipiattaforma sul commit finale in corso.


### R10 — remediation isolata
- [x] PR #7 aperta per aggiornare Electron 45.7.0, Puppeteer Core 26.2.0, Vitest 5.1.2 e dipendenze transitive.
- [x] Lockfile rigenerato con Node 22 in GitHub Actions; npm audit 0 vulnerabilità; typecheck e 270/270 test PASS.
- [x] Aggiunto `npm audit` nei job verify Linux e Windows.
- [ ] Packaging/install-smoke Linux e Windows sul commit finale PR #7 ancora da completare.
- PR #7: https://github.com/zarbopiero963-droid/Openbot_/pull/7
- PR #6 resta isolata dalle modifiche alle dipendenze.


### PR #6 — CI finale confermata (head 9b2b2a9, 15/12/2026)
- [x] Linux 3/3 job PASS: verify 312 PASS / 1 SKIP; packages; install-smoke con .deb, upgrade, startup/shutdown, single-instance, AppImage e purge.
- [x] Windows 3/3 job PASS: verify 311 PASS / 2 SKIP; packages; install-smoke con install/upgrade, startup/shutdown, single-instance, portable e uninstall.
- [x] Smoke single-instance eseguito anche su Agent37 con due processi Electron.
- [x] Diff check pulito; nessuna modifica dipendenze in PR #6; nessun thread review aperto.
- PR #6 resta non mergiata.


### R10 — PR #7 CI finale confermata (head e7950321, 15/12/2026)
- [x] Linux verify PASS: npm audit 0; 270/270 test PASS.
- [x] Linux package PASS; install-smoke PASS (.deb install/upgrade, startup/shutdown, AppImage, purge).
- [x] Windows verify PASS: npm audit 0; 269 PASS / 1 SKIP.
- [x] Windows package PASS; install-smoke PASS (installer, install/upgrade, startup/shutdown, portable, uninstall).
- [x] 3/3 job Linux e 3/3 job Windows verdi sul commit finale.
- [x] `npm audit` permanente aggiunto a entrambi i job verify.
- PR #7 resta non mergiata.








