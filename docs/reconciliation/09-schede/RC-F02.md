# RC-F02 — Dutching BACK/LAY e calcolo liability

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-F02

### 2. Titolo
Dutching BACK/LAY e calcolo liability

### 3. Fase
F — Motore strategie

### 4. Priorità
P2 · Classe: OBBLIGATORIO

### 5. Obiettivo
Implementare il dutching BACK/LAY con calcolo stake e liability, rispettando limiti e idempotenza per gruppo di ordini.

### 6. Motivazione
Requisito MOT §4 (#4 body), gruppo test 4 escluso dalla tranche E01–E07 ma non dal progetto; dutching assente nel codice.

### 7. Requisiti di origine
A-MOT-DUTCH

### 8. Stato attuale (main 4a9feba)
Assente (grep dutch: 0).

### 9. Problema da risolvere
Funzione richiesta mancante.

### 10. Risultato atteso
Calcolo e invio SIM di gruppi dutching con gestione parziali.

### 11. Provider interessati
Tutti (SIM prima)

### 12. File e componenti
src/strategies/*, src/execution/*

### 13. Contratti da rispettare
Idempotenza per gruppo; limiti RC-B04.

### 14. Attività
- Calcolatore
- Gruppo ordini con reference stabile
- Parziali e rollback logico (nessuna cancellazione reale automatica)

### 15. Attività escluse
REAL.

### 16. Dipendenze
RC-F01.

### 17. Prerequisiti
Nessuno.

### 18. Rischi
Parziali asimmetrici: esposizione da monitorare.

### 19. Compatibilità retroattiva
Nuova funzione.

### 20. Dati e configurazioni
Additiva.

### 21. Test unitari
- T-F02-01: Dutching 3 selezioni → atteso: profitto uguale ±0.01

### 22. Test di integrazione
- T-F02-02: Gruppo con un ordine parziale → atteso: esposizione corretta

### 23. Test di regressione
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 24. Test negativi
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 25. Test di sicurezza
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 26. Test SIM
Sì.
- T-F02-02: Gruppo con un ordine parziale → atteso: esposizione corretta

### 27. Sandbox
N/A.

### 28. REAL read-only
N/A.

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
- Calcoli corretti

### 35. Evidenze richieste
Test. Report §10 AGENTS.md con livello di evidenza per capability.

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
Strategie dutching.
