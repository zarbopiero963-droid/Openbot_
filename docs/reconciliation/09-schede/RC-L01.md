# RC-L01 — Contabilità: saldo, commissioni, settlement, void/rimborsi e storico riconciliati

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-L01

### 2. Titolo
Contabilità: saldo, commissioni, settlement, void/rimborsi e storico riconciliati

### 3. Fase
L — Contabilità e riconciliazione

### 4. Priorità
P2 · Classe: OBBLIGATORIO

### 5. Obiettivo
Riconciliare saldo locale e provider con commissioni, settlement, annullamenti e rimborsi; report storico per account.

### 6. Motivazione
Matrice §7; R4; commenti E02 su commissioni.

### 7. Requisiti di origine
A-ACC-01, D-R4

### 8. Stato attuale (main 4a9feba)
Settlement per provider (SettlementService.ts, 931 righe); nessuna riconciliazione saldo.

### 9. Problema da risolvere
Saldo non verificabile.

### 10. Risultato atteso
Report riconciliazione con differenze spiegate.

### 11. Provider interessati
Tutti

### 12. File e componenti
src/execution/SettlementService.ts, betSettlementMath.ts, storage, UI

### 13. Contratti da rispettare
Eventi RC-C01.

### 14. Attività
- Ledger contabile
- Riconciliazione saldo
- Report

### 15. Attività escluse
Fiscalità.

### 16. Dipendenze
RC-C02, RC-I02.

### 17. Prerequisiti
Nessuno.

### 18. Rischi
Fee non documentate (BLOCKED per provider).

### 19. Compatibilità retroattiva
Nuovo.

### 20. Dati e configurazioni
Additiva.

### 21. Test unitari
- T-L01-01: Void dopo settlement → atteso: storno corretto

### 22. Test di integrazione
- T-L01-02: Saldo SIM dopo 100 ordini → atteso: = somma ledger

### 23. Test di regressione
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 24. Test negativi
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 25. Test di sicurezza
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 26. Test SIM
Sì.

### 27. Sandbox
N/A.

### 28. REAL read-only
CONDIZIONATO.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
SIM. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- Differenza 0 in SIM

### 35. Evidenze richieste
Test. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Fee non documentate.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Traguardo contabilità.

### Follow-up integrati (registro 18)

Voce aggiunta dalla PR di RC-D05; fa parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-D05-C** — Commissione del conto per Betfair, Betional, 96EX e Magic Markets. Test: T-L01-FU-01.
