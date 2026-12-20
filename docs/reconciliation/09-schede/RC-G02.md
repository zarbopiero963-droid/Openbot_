# RC-G02 — E05 — Contratto comune exchange con capability esplicite e suite contrattuale

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-G02

### 2. Titolo
E05 — Contratto comune exchange con capability esplicite e suite contrattuale

### 3. Fase
G — Contratti comuni exchange

### 4. Priorità
P1 · Classe: OBBLIGATORIO

### 5. Obiettivo
Estendere BettingProvider con dichiarazione di capability (supportata/non supportata/bloccata) e definire una suite contrattuale comune eseguibile su ogni adapter con fixture.

### 6. Motivazione
getOpenBets/getBetHistory restituiscono [] in tutti i 6 adapter (Betfair:337/341, Betional:326/330, 96EX:638/642, BetDEX:469/473, Magic:331/335, 4casters:520/524); cancelBet Betfair sempre false (:332); E05 pianificata; PR-K storica (stati CANCEL_PENDING/EXPIRED, error taxonomy, retry solo idempotenti con Retry-After, isolamento account).

### 7. Requisiti di origine
A-E05, A-UNAE-CONTRACT (c7744061730: non supportato ≠ lista vuota), PR-K storica

### 8. Stato attuale (main 4a9feba)
Interfaccia src/types/index.ts:469-490 senza capability.

### 9. Problema da risolvere
Stub indistinguibili da assenza reale di ordini.

### 10. Risultato atteso
capabilities() per adapter; metodi non supportati lanciano UnsupportedCapability; suite contrattuale in tests/contract/.

### 11. Provider interessati
Tutti

### 12. File e componenti
src/types/index.ts, tutti gli adapter, tests/contract/*

### 13. Contratti da rispettare
AGENTS.md §4 (vuoto ≠ assenza).

### 14. Attività
- Tipo Capability e metodo capabilities()
- Error taxonomy comune
- Suite contrattuale parametrica
- Adattare i 6 adapter dichiarando lo stato reale

### 15. Attività escluse
Implementazione delle capability mancanti (RC-H06..H12).

### 16. Dipendenze
RC-G01.

### 17. Prerequisiti
Nessuno.

### 18. Rischi
Chiamanti che si aspettano []: aggiornare chiamanti (settlement/recovery).

### 19. Compatibilità retroattiva
Estensione retrocompatibile.

### 20. Dati e configurazioni
Nessuna.

### 21. Test unitari
- T-G02-02: Chiamata a capability non supportata → atteso: UnsupportedCapability, mai []

### 22. Test di integrazione
- T-G02-01: Suite su 6 adapter con fixture → atteso: ogni capability classificata

### 23. Test di regressione
- T-G02-03: Suite completa → atteso: PASS

### 24. Test negativi
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 25. Test di sicurezza
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 26. Test SIM
Adapter SIM incluso nella suite.

### 27. Sandbox
N/A.

### 28. REAL read-only
N/A.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Suite su artefatto. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- 6/6 adapter con capability dichiarate

### 35. Evidenze richieste
Matrice generata dai test. Report §10 AGENTS.md con livello di evidenza per capability.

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
RC-H06..RC-H12, RC-I01, RC-I02.
