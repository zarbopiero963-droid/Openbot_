# RC-O01 — E07 — End-to-end SIM completo Linux/Windows

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-O01

### 2. Titolo
E07 — End-to-end SIM completo Linux/Windows

### 3. Fase
O — Test end-to-end

### 4. Priorità
P1 · Classe: OBBLIGATORIO

### 5. Obiettivo
Verificare la catena Futodds → strategia → segnale → mapping → controlli → esecuzione SIM → matching → monitoraggio → settlement → contabilità, con crash/riavvio e kill switch.

### 6. Motivazione
E07 (#4 body).

### 7. Requisiti di origine
A-E07

### 8. Stato attuale (main 4a9feba)
Non iniziata.

### 9. Problema da risolvere
Catena mai verificata end-to-end.

### 10. Risultato atteso
Suite e2e deterministica con dati Futodds registrati.

### 11. Provider interessati
SIM su dati di tutti i provider con snapshot certificati

### 12. File e componenti
tests/e2e/*

### 13. Contratti da rispettare
LIVE OFF.

### 14. Attività
- Fixture Futodds registrate
- Scenari parziali/timeout/crash/kill switch
- CI L/W

### 15. Attività escluse
REAL.

### 16. Dipendenze
RC-B04, RC-C03, RC-D05, RC-F01, RC-L01.

### 17. Prerequisiti
Nessuno.

### 18. Rischi
Flakiness Windows (RC-N03).

### 19. Compatibilità retroattiva
N/A.

### 20. Dati e configurazioni
Profili temporanei.

### 21. Test unitari
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 22. Test di integrazione
- T-O01-01: Catena completa con parziale e settlement → atteso: contabilità coerente
- T-O01-02: Crash durante placement → atteso: nessun duplicato, UNKNOWN riconciliato
- T-O01-03: Kill switch durante ciclo → atteso: 0 mutazioni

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
N/A.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
E2E SIM su artefatto installato. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- 100% scenari PASS su L e W

### 35. Evidenze richieste
CI, Agent37. Report §10 AGENTS.md con livello di evidenza per capability.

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
Traguardo simulazione realistica end-to-end.

### Follow-up integrati (registro 18, 21/12/2026)

Estensione dichiarata dalla PR straordinaria di riconciliazione dei follow-up (DT-006). Le voci sono parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-N03-B** — Processi figli della suite e2e cross-process terminati in afterEach; commento sul timeout corretto (o-3 della revisione #80). Test: T-O01-FU-01.
