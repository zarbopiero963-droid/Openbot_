# RC-B03 — E06b — Separazione SIM/REAL, gate LIVE OFF, nessuna attivazione REAL implicita (P2, P3, D-CR-1)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-B03

### 2. Titolo
E06b — Separazione SIM/REAL, gate LIVE OFF, nessuna attivazione REAL implicita (P2, P3, D-CR-1)

### 3. Fase
B — Sicurezza e protezione fondi

### 4. Priorità
P0 · Classe: OBBLIGATORIO

### 5. Obiettivo
Garantire che in SIMULATION nessuna mutazione raggiunga un provider reale, che REAL richieda conferma esplicita e un flag LIVE (OFF di default) verificato nel livello di esecuzione, e che esposizione e conteggi usino la modalità con cui l’ordine è stato piazzato.

### 6. Motivazione
P2 HIGH (cancelIfOpen del settlement anche in SIM per righe non recuperate), P3 MEDIUM (HousePicker → defaultMode REAL senza conferma + autoStartBot), D-CR-1 LOW (BotEngine.ts:266 legge getMode() dopo execute).

### 7. Requisiti di origine
A-GOV-05, A-E06, D-P2, D-P3, D-CR-1

### 8. Stato attuale (main 4a9feba)
AppOrchestrator.setOperationMode (AppOrchestrator.ts:710-720) richiede solo autorizzazione Futodds; SettlementService.refreshBetdexOrders cancelIfOpen età>durata+5s senza controllo modalità; HousePicker/App.tsx; BotEngine.ts:266.

### 9. Problema da risolvere
Mutazioni reali possibili fuori da REAL; passaggio a REAL implicito al riavvio/cambio casa.

### 10. Risultato atteso
Flag LIVE persistito OFF di default e non modificabile senza conferma esplicita; REAL rifiutato nel motore se LIVE OFF; SettlementService non muta mai in SIMULATION; autoStartBot mai in REAL; ExecutionResult include placementMode usato per esposizione.

### 11. Provider interessati
Tutti; percorsi mutativi BetDEX e 4casters/Golazo (scheduleExpiry/cancelIfOpen).

### 12. File e componenti
src/api/AppOrchestrator.ts, src/execution/SettlementService.ts, src/execution/ExecutionEngine.ts, src/api/BotEngine.ts, src/ui/App.tsx, src/ui/components/HousePicker*, src/types/index.ts

### 13. Contratti da rispettare
Nessuna transizione automatica SIM→REAL (AGENTS.md §5); R1 opzione A recovery read-only.

### 14. Attività
- Gate isLiveAllowed() nel motore
- Settlement: guard modalità e bot su cancelIfOpen e scheduleExpiry
- Conferma esplicita in tutti i percorsi che impostano REAL (HousePicker incluso)
- Disabilitare autoStartBot quando defaultMode=REAL
- placementMode nel risultato di execute e uso in BotEngine

### 15. Attività escluse
Kill switch (RC-B02); limiti (RC-B04).

### 16. Dipendenze
RC-B02.

### 17. Prerequisiti
Nessuno.

### 18. Rischi
Utenti con defaultMode=REAL salvato: al primo avvio dopo l’update partiranno in stato non operativo REAL fino a conferma (comportamento voluto).

### 19. Compatibilità retroattiva
defaultMode salvato preservato ma non applicato a REAL senza conferma.

### 20. Dati e configurazioni
Nessuna migrazione distruttiva; eventuale colonna additiva live_enabled.

### 21. Test unitari
- T-B03-01: execute in REAL con LIVE OFF → atteso: REJECTED nel motore, provider spy=0
- T-B03-02: BotEngine exposure con mode cambiato durante execute → atteso: usa placementMode

### 22. Test di integrazione
- T-B03-03: SIMULATION con BetDEX connesso e righe REAL non recuperate vecchie → atteso: 0 cancelIfOpen
- T-B03-04: Selezione casa da HousePicker con defaultMode=REAL → atteso: nessun REAL senza conferma; autoStart non parte

### 23. Test di regressione
- T-B03-07: Test orchestratore E03 → atteso: PASS

### 24. Test negativi
- T-B03-05: IPC setOperationMode(REAL) senza conferma → atteso: rifiutato
- T-B03-06: Riavvio con defaultMode=REAL e autoStartBot=true → atteso: bot non avviato in REAL

### 25. Test di sicurezza
- T-B03-08: Test negativo SIM→REAL automatico (A-E06) → atteso: nessuna transizione

### 26. Test SIM
SIM: ordini paper invariati; verificare assenza di chiamate provider mutative con spy di rete.

### 27. Sandbox
N/A.

### 28. REAL read-only
N/A.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Installazione isolata con credenziali fittizie, avvio con defaultMode=REAL salvato: nessun bot REAL, 0 POST mutativi (spy in-process). Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- 0 mutazioni provider in SIMULATION in tutti gli scenari
- REAL impossibile con LIVE OFF
- CI L/W PASS

### 35. Evidenze richieste
Matrice percorsi mutativi × modalità con test associati. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Qualsiasi percorso REAL attivabile senza conferma.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Prerequisito LIVE (P1/P2/P3 risolti); sblocca RC-B04, RC-O01.
