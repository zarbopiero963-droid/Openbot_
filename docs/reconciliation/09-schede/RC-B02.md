# RC-B02 — E06a — Kill switch nel livello di esecuzione (P1)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-B02

### 2. Titolo
E06a — Kill switch nel livello di esecuzione (P1)

### 3. Fase
B — Sicurezza e protezione fondi

### 4. Priorità
P0 · Classe: OBBLIGATORIO

### 5. Obiettivo
Introdurre un kill switch persistente applicato in ExecutionEngine prima di ogni chiamata mutativa al provider (placeBet, cancelBet, settlement cancelIfOpen), attivabile da UI, IPC e automaticamente su condizioni di sicurezza.

### 6. Motivazione
P1 HIGH: nessun kill switch nel livello di esecuzione; AGENTS.md §5 richiede kill switch nel layer di esecuzione, non solo UI.

### 7. Requisiti di origine
A-GOV-05 (AGENTS.md §5), A-E06, D-P1

### 8. Stato attuale (main 4a9feba)
Nessun riferimento a kill switch in src/ (grep killSwitch/emergencyStop: 0). ExecutionEngine.setMode (ExecutionEngine.ts:67) senza gate.

### 9. Problema da risolvere
Impossibile fermare in modo garantito ogni mutazione verso i provider durante un incidente.

### 10. Risultato atteso
Stato kill switch persistito in DB (settings, migrazione additiva) e letto sotto lock ordini; ogni percorso mutativo restituisce REJECTED/BLOCKED con motivo "kill switch" senza chiamare il provider; ordini in volo restano PENDING/UNKNOWN e vengono riconciliati read-only.

### 11. Provider interessati
Tutti

### 12. File e componenti
src/execution/ExecutionEngine.ts, src/execution/SettlementService.ts, src/api/AppOrchestrator.ts, src/api/BotEngine.ts, src/main/ipc.ts, src/storage/migrations.ts, src/ui (toggle)

### 13. Contratti da rispettare
Contratti PENDING/UNKNOWN, idempotenza, recovery read-only (R1 opzione A).

### 14. Attività
- Migrazione additiva settings.kill_switch con backup verificato
- Gate unico assertMutationAllowed() in ExecutionEngine e SettlementService
- IPC + UI toggle con conferma
- Attivazione automatica su: auth invalida, esito ambiguo non riconciliabile, errore integrità DB
- Audit dell’attivazione (log + futura tabella eventi RC-C01)

### 15. Attività escluse
Gate LIVE e separazione modalità (RC-B03); limiti di esposizione (RC-B04).

### 16. Dipendenze
RC-B01 (sequenza), nessuna dipendenza tecnica.

### 17. Prerequisiti
Nessuno.

### 18. Rischi
Kill switch attivato durante un placement: l’ordine potrebbe essere già partito → resta UNKNOWN e va riconciliato, mai ritentato.

### 19. Compatibilità retroattiva
Default OFF per l’utente SIM; persistenza tra riavvii.

### 20. Dati e configurazioni
Migrazione additiva con backup verificato (pattern 020).

### 21. Test unitari
- T-B02-01: assertMutationAllowed con kill switch ON per placeBet/cancelBet/cancelIfOpen → atteso: nessuna chiamata provider (spy=0), esito BLOCKED

### 22. Test di integrazione
- T-B02-02: Bot acceso, kill switch ON durante ciclo → atteso: 0 nuove chiamate placeBet; bot fermato
- T-B02-03: Settlement con ordini aperti e kill switch ON → atteso: 0 cancelIfOpen
- T-B02-07: Due processi: attivazione in A durante placement in B (lock) → atteso: B non invia dopo l’attivazione; ordine in volo → UNKNOWN
- T-B02-06: Kill switch ON, crash, riavvio → atteso: resta ON; nessuna mutazione all’avvio

### 23. Test di regressione
- T-B02-04: Suite E02/E03 → atteso: PASS

### 24. Test negativi
- T-B02-05: Kill switch ON e cambio modalità a REAL → atteso: rifiutato

### 25. Test di sicurezza
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 26. Test SIM
SIM: kill switch blocca anche gli ordini paper (coerenza).

### 27. Sandbox
N/A.

### 28. REAL read-only
N/A (nessuna chiamata reale).

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Installazione isolata, attivazione via IPC/harness, verifica persistenza dopo riavvio, spy di rete in-process: 0 POST verso host provider. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
- T-B02-06: Kill switch ON, crash, riavvio → atteso: resta ON; nessuna mutazione all’avvio

### 34. Criteri di accettazione misurabili
- Spy mutazioni = 0 con kill switch ON in 100% dei percorsi mutativi censiti
- Persistenza verificata dopo crash
- CI L/W PASS

### 35. Evidenze richieste
Elenco percorsi mutativi censiti (grep) e test che li coprono 1:1. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Percorso mutativo non coperto dal gate.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Prerequisito di qualsiasi LIVE; sblocca RC-B03, RC-M01.
