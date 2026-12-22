# RC-P09 — BetDEX sandbox: test mutativi su ambiente ufficiale

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-P09

### 2. Titolo
BetDEX sandbox: test mutativi su ambiente ufficiale

### 3. Fase
P — Certificazione operativa

### 4. Priorità
P3 · Classe: CONDIZIONATO

### 5. Obiettivo
Eseguire placement/cancel/lookup su sandbox.api.btdx.io per certificare il lifecycle (livello 3).

### 6. Motivazione
Sandbox ufficiale documentata (developers.betdex.com).

### 7. Requisiti di origine
A-GOV-05, #14

### 8. Stato attuale (main 4a9feba)
Mai eseguito.

### 9. Problema da risolvere
Lifecycle non certificato.

### 10. Risultato atteso
Report livello 3.

### 11. Provider interessati
BetDEX

### 12. File e componenti
scripts/*, docs/certification/*

### 13. Contratti da rispettare
Solo sandbox autorizzata.

### 14. Attività
- Credenziali sandbox nell’app
- Suite lifecycle
- Report

### 15. Attività escluse
Produzione.

### 16. Dipendenze
RC-H09, RC-H10, RC-G05, RC-N03.

### 17. Prerequisiti
Decisione del proprietario del 20/12/2026 (disposizione finale): solo sandbox ufficiale gratuita, ove disponibile e consentita, senza fondi reali; altrimenti NOT EXECUTED e si prosegue con mock e SIM.

### 18. Rischi
Requisiti accesso API.

### 19. Compatibilità retroattiva
N/A.

### 20. Dati e configurazioni
N/A.

### 21. Test unitari
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 22. Test di integrazione
- T-P09-01: Place/cancel/lookup by reference → atteso: stati coerenti, nessun duplicato

### 23. Test di regressione
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 24. Test negativi
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 25. Test di sicurezza
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 26. Test SIM
Prerequisito.

### 27. Sandbox
Oggetto.
- T-P09-01: Place/cancel/lookup by reference → atteso: stati coerenti, nessun duplicato

### 28. REAL read-only
N/A.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Runner isolato. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- Lifecycle PASS

### 35. Evidenze richieste
Report. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Sandbox non gratuita, non disponibile o non consentita.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Livello 3 BetDEX.

### Follow-up integrati (registro 18)

Voce aggiunta dalla PR di RC-D02; fa parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-D02-A** — Formato reale di mercati e prezzi (`currencyId`, stato, verso di `side`). Test: T-P09-FU-01.
