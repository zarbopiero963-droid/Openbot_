# RC-B04 — E06c — Limiti operativi applicati nel motore al confine adapter

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-B04

### 2. Titolo
E06c — Limiti operativi applicati nel motore al confine adapter

### 3. Fase
B — Sicurezza e protezione fondi

### 4. Priorità
P1 · Classe: OBBLIGATORIO

### 5. Obiettivo
Applicare stake massimo, esposizione massima per account/provider, numero ordini aperti e perdita giornaliera nel livello di esecuzione, immediatamente prima della chiamata adapter, sotto lock ordini.

### 6. Motivazione
AGENTS.md §5 (limiti nel layer di esecuzione); gap E06 "limiti RiskManager da provare al confine adapter".

### 7. Requisiti di origine
A-GOV-05, A-E06

### 8. Stato attuale (main 4a9feba)
RiskManager.check chiamato in BotEngine (BotEngine.ts:238-246) prima di execute; nessun controllo nel motore per chiamate manuali/IPC.

### 9. Problema da risolvere
Ordini avviati fuori dal ciclo bot (o con stato concorrente) non passano dai limiti.

### 10. Risultato atteso
ExecutionEngine.execute rifiuta ordini oltre limite con esposizione calcolata dal DB sotto lock (non da contatori in memoria).

### 11. Provider interessati
Tutti

### 12. File e componenti
src/execution/ExecutionEngine.ts, src/execution/RiskManager.ts, src/storage/index.ts, src/api/BotEngine.ts

### 13. Contratti da rispettare
Esposizione = liability con quantità abbinata (R4/#15 quando disponibile; fino ad allora stake richiesto, conservativo).

### 14. Attività
- Spostare/duplicare il controllo limiti nel motore
- Calcolo esposizione da DB sotto withOrderExecutionLock
- Limiti per account/provider separati (isolamento account)
- Messaggi di rifiuto auditabili

### 15. Attività escluse
Kill switch, modalità.

### 16. Dipendenze
RC-B03.

### 17. Prerequisiti
Nessuno.

### 18. Rischi
Doppio controllo incoerente BotEngine/motore: il motore è autorevole.

### 19. Compatibilità retroattiva
Impostazioni limiti esistenti riusate.

### 20. Dati e configurazioni
Nessuna migrazione.

### 21. Test unitari
- T-B04-01: Ordine oltre stake massimo via execute diretto → atteso: REJECTED, provider spy=0
- T-B04-02: Esposizione LAY parziale + nuovo ordine → atteso: limite rispettato

### 22. Test di integrazione
- T-B04-03: Due processi che piazzano contemporaneamente oltre il limite aggregato → atteso: al più uno accettato

### 23. Test di regressione
- T-B04-05: RiskManager tests → atteso: PASS

### 24. Test negativi
- T-B04-04: Limiti mancanti/NaN in configurazione → atteso: fail-closed: REJECTED

### 25. Test di sicurezza
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 26. Test SIM
SIM: limiti applicati identicamente.

### 27. Sandbox
N/A.

### 28. REAL read-only
N/A.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Installazione isolata; scenario due istanze bloccate da single-instance + test cross-process in CI. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- Nessun ordine oltre limite in 100% dei test
- Fail-closed su configurazione incompleta

### 35. Evidenze richieste
Log test, CI. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Esposizione non calcolabile in modo autorevole.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Prerequisito LIVE; sblocca RC-O01.
