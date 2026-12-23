# RC-G03 — Universal Network Recorder con redazione e replay (UNAE moduli 1–2, PR-E storica)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-G03

### 2. Titolo
Universal Network Recorder con redazione e replay (UNAE moduli 1–2, PR-E storica)

### 3. Fase
G — Contratti comuni exchange

### 4. Priorità
P2 · Classe: OBBLIGATORIO

### 5. Obiettivo
Registrare opt-in traffico HTTP/WS delle sessioni browser provider con redazione obbligatoria dei dati sensibili e retention, e permettere replay deterministico nei test.

### 6. Motivazione
Requisito architetturale vincolante "Universal Network Adapter Engine" (#4 c7744061730) e PR-E storica (#4 c7744185847).

### 7. Requisiti di origine
A-UNAE-01, A-UNAE-02

### 8. Stato attuale (main 4a9feba)
Diagnostica Betfair parziale (betfair:diagnostic-entry, AppOrchestrator.ts:180-185).

### 9. Problema da risolvere
Nessuna base verificabile per adapter browser.

### 10. Risultato atteso
Recorder opt-in, redazione centralizzata (RC-B06), replay fixture.

### 11. Provider interessati
Betfair, Betional, 96EX (famiglia §3.2)

### 12. File e componenti
src/browser/*, src/logging/*, tests/fixtures/network/*

### 13. Contratti da rispettare
AGENTS.md §3.2 (nessuno scraping indiscriminato, nessun segreto in fixture).

### 14. Attività
- Recorder CDP opt-in
- Redazione cookie/token/header
- Retention
- Replay in vitest

### 15. Attività escluse
Discovery automatica (RC-G04).

### 16. Dipendenze
RC-B06.

### 17. Prerequisiti
Nessuno.

### 18. Rischi
Fixture con dati personali: redazione + revisione.

### 19. Compatibilità retroattiva
Disattivo di default.

### 20. Dati e configurazioni
File in profilo utente, retention limitata.

### 21. Test unitari
- T-G03-02: Replay fixture → atteso: risposte deterministiche

### 22. Test di integrazione
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 23. Test di regressione
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 24. Test negativi
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 25. Test di sicurezza
- T-G03-01: Registrazione con cookie/token sintetici → atteso: redatti al 100%

### 26. Test SIM
N/A.

### 27. Sandbox
N/A.

### 28. REAL read-only
Registrazione solo su sessione dell’utente, login manuale, se autorizzata.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Recorder su sito locale di test. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- 0 segreti nelle fixture

### 35. Evidenze richieste
Scansione fixture. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Nessuno.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
RC-G04, RC-H06..H08.

## Attuazione (22/12/2026, DT-028)

- **Registratore:** uno solo per Betfair, Betional e 96EX, disattivo finché l'utente non lo avvia. HTTP e WebSocket della scheda della casa, solo sui suoi domini ufficiali. Ascolta soltanto: nessuna richiesta è modificata, ripetuta o inviata.
- **Redazione:** quella di RC-B06, più severa: dati personali e del conto, valori opachi, e segreti già visti nella stessa registrazione. Degli header si conserva il nome; il valore solo per un elenco chiuso. Di un login restano indirizzo e stato.
- **Conservazione:** 10 file, 14 giorni, 100 MB; cancellazione dall'interfaccia. In memoria 1000 voci e 20 MB; durata massima 2 ore. L'interfaccia riceve solo voci rilette con tutti i segreti riconosciuti fino a quel momento.
- **Replay:** `tests/helpers/networkReplay.ts` risponde dalle registrazioni; una richiesta non registrata è un errore. Tre fixture sintetiche, con scansione dei segreti nella suite.
- **REAL read-only (sezione 28):** NOT EXECUTED, nessuna autorizzazione (FU-G03-A).
- Chiusura: PR #113, merge `ecc4495` (23/12/2026), giro 5 APPROVED su `a95e301`; Agent37 63/63; post-merge PASS (rapporto c7973395659).
