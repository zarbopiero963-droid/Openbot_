# RC-G06 — Prova di adattamento multi-operatore: adapter pilota 96EX offline tramite UNAE (UNAE §5, passo 6)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-G06

### 2. Titolo
Prova di adattamento multi-operatore: adapter pilota 96EX offline tramite UNAE (UNAE §5, passo 6)

### 3. Fase
G — Contratti comuni exchange

### 4. Priorità
P1 · Classe: OBBLIGATORIO

### 5. Obiettivo
Dimostrare offline, con dati sintetici e fixture autorizzate, che l’architettura UNAE integra 96EX (operatore senza API pubblica) senza modificare il core e senza regressioni su Betfair.

### 6. Motivazione
Requisito vincolante "Universal Network Adapter Engine" (#4 c7744061730): §5 prova multi-operatore e passo 6 della sequenza (adapter pilota); non coperto dalla prima versione della roadmap (rilievo M-3 della revisione indipendente).

### 7. Requisiti di origine
A-UNAE-PILOT, A-UNAE-01..10

### 8. Stato attuale (main 4a9feba)
Adapter Betional e 96EX scritti a mano; nessuna prova di integrazione tramite UNAE.

### 9. Problema da risolvere
Generalità dell’architettura non dimostrata.

### 10. Risultato atteso
Adapter pilota 96EX (scelto dal proprietario il 20/12/2026) costruito offline con Builder/Registry/Runtime su fixture sintetiche o autorizzate; diff del core = 0 righe; suite Betfair invariata.

### 11. Provider interessati
96EX (pilota scelto dal proprietario), Betfair (regressione); alternativa documentata: Betional

### 12. File e componenti
src/<provider pilota>/*, src/browser/*, tests/contract/*

### 13. Contratti da rispettare
RC-G02, RC-G04, RC-G05; AGENTS.md §3.2.

### 14. Attività
- Fixture sintetiche/autorizzate 96EX (nessuna sessione reale)
- Costruzione dell’adapter pilota con Adapter Builder (RC-G05) sul registry (RC-G04)
- Riutilizzo del motore comune (ExecutionEngine, riconciliazione, contratto RC-G02)
- Isolamento dei provider e indipendenza degli adapter
- Gestione degli errori e separazione SIM/REAL
- Verifica del criterio T-G06-03 (core invariato) e regressione Betfair

### 15. Attività escluse
Uso REAL (bloccato dai termini: Betional T&C 7.3; 96EX non verificati).

### 16. Dipendenze
RC-G05.

### 17. Prerequisiti
Decisione del proprietario del 20/12/2026 (disposizione finale): operatore pilota = 96EX; prova iniziale offline con dati sintetici e fixture autorizzate; qualsiasi prova autenticata subordinata alla verifica dei termini e ad autorizzazione espressa. Se 96EX risulta definitivamente incompatibile: documentare il motivo e proporre Betional, senza aggirare restrizioni.

### 18. Rischi
Endpoint interni instabili: change detector RC-G04.

### 19. Compatibilità retroattiva
L’adapter esistente resta disponibile fino alla parità contrattuale.

### 20. Dati e configurazioni
Nessuna.

### 21. Test unitari
- T-G06-04: Replay di fixture registrate dell’operatore pilota → atteso: risultati deterministici
- T-G06-05: Isolamento: istanza pilota 96EX e istanza Betfair nello stesso processo → atteso: nessuno stato condiviso (cache, sessione, account key) tra adapter
- T-G06-06: Gestione errori: payload 96EX malformato o sessione assente nelle fixture → atteso: esito fail-closed (UNKNOWN o capability BLOCKED), nessuna eccezione non gestita
- T-G06-07: Separazione SIM/REAL con adapter pilota in modalità SIMULATION → atteso: 0 chiamate mutative verso trasporto reale (spy)
- T-G06-08: Riutilizzo del motore comune: ordine paper 96EX tramite ExecutionEngine → atteso: stessi stati e stessa idempotenza degli altri provider

### 22. Test di integrazione
- T-G06-01: Suite contrattuale RC-G02 sull’adapter pilota → atteso: PASS per capability dichiarate; UNSUPPORTED esplicito per le altre

### 23. Test di regressione
- T-G06-02: Suite Betfair completa → atteso: PASS senza modifiche ai test
- T-G06-03: git diff della PR su src/execution, src/storage, src/types → atteso: 0 righe modificate (core invariato)

### 24. Test negativi
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 25. Test di sicurezza
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 26. Test SIM
Fixture/replay.

### 27. Sandbox
Nessuna sandbox (operatori senza API pubbliche).

### 28. REAL read-only
Non richiesto (termini).

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Suite contrattuale sull’artefatto isolato, nessuna rete reale. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- Core invariato (0 righe)
- Suite contrattuale PASS
- Regressione Betfair PASS

### 35. Evidenze richieste
Diff, test, CI. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
96EX definitivamente incompatibile: rapporto motivato e proposta Betional al proprietario.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Estensione UNAE agli altri operatori (RC-H07, RC-H08).

### Follow-up integrati (registro 18)

Voci aggiunte dalla PR di RC-G03; fanno parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-G03-A** (BLOCKED: serve un'autorizzazione di sola lettura) — Registrazione di una sessione reale. Test: T-G06-FU-01.
- **FU-G03-D** — Indirizzi con un numero di versione e nomi di mercato. Test: T-G06-FU-02.
- **FU-G04-A** (voce aggiunta dalla PR di RC-G04; BLOCKED: stessa autorizzazione) — Schemi confrontati con risposte vere. Test: T-G06-FU-03.
