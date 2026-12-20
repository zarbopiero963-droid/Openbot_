# RC-B06 — Redazione centralizzata dei segreti e token Futodds fuori dagli URL

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-B06

### 2. Titolo
Redazione centralizzata dei segreti e token Futodds fuori dagli URL

### 3. Fase
B — Sicurezza e protezione fondi

### 4. Priorità
P2 · Classe: OBBLIGATORIO

### 5. Obiettivo
Centralizzare la redazione di token, cookie, API key e query sensibili in logger, diagnostica e report; usare l’header Authorization Bearer per Futodds dove supportato.

### 6. Motivazione
FutoddsApi.ts:12-14 mette api_token in query string (Issue #13: Bearer supportato); redazione oggi locale (redactTipUrl).

### 7. Requisiti di origine
A-GOV-06 (AGENTS.md §6), A-UNAE-02 (Sensitive Data Redaction), D-SEC-3

### 8. Stato attuale (main 4a9feba)
FutoddsApi non logga l’URL; TipsService usa redactTipUrl; nessun redattore centrale.

### 9. Problema da risolvere
Token in URL esposto a proxy/cronologia; rischio di regressione futura nei log.

### 10. Risultato atteso
Logger applica redazione centrale (pattern token/api_token/apiKey/Authorization/cookie); Futodds via header.

### 11. Provider interessati
Futodds, tutti i provider

### 12. File e componenti
src/logging/index.ts, src/futodds/FutoddsApi.ts, src/tips/*, src/config/index.ts

### 13. Contratti da rispettare
Nessun segreto in log/fixture/artefatti (§6).

### 14. Attività
- Modulo redact() unico + uso nel logger
- Futodds: Authorization Bearer, rimozione api_token dalla query (verifica compatibilità con piano Free)
- Test che iniettano segreti in ogni sink di log

### 15. Attività escluse
Network recorder (RC-G03).

### 16. Dipendenze
RC-B05.

### 17. Prerequisiti
Conferma documentale Futodds Bearer (Issue #13).

### 18. Rischi
Endpoint che accetta solo query token: fallback documentato.

### 19. Compatibilità retroattiva
Configurazioni endpoint con api_token esistenti ripulite in lettura (già: config/index.ts:21-29).

### 20. Dati e configurazioni
Nessuna.

### 21. Test unitari
- T-B06-01: logger con messaggio contenente api_token=SECRET → atteso: SECRET assente dall’output
- T-B06-02: buildFutoddsUrl → atteso: nessun api_token in URL

### 22. Test di integrazione
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 23. Test di regressione
- T-B06-04: TipsService → atteso: PASS

### 24. Test negativi
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 25. Test di sicurezza
- T-B06-03: Scansione artefatti test/log CI per pattern segreti → atteso: 0 occorrenze

### 26. Test SIM
N/A.

### 27. Sandbox
N/A.

### 28. REAL read-only
Futodds read-only con token dell’utente inserito in app (mai in chat), se autorizzato.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Log dell’artefatto installato privi di segreti fittizi iniettati. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- 0 segreti nei log in tutti i test di iniezione

### 35. Evidenze richieste
Output test, grep log CI. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Futodds non supporta Bearer: documentare e mantenere redazione.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
RC-G03, RC-E01.
