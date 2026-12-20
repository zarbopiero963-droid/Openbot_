# RC-G01 — Contratto comune di esito incerto: ambiguo → UNKNOWN, mai REJECTED senza evidenza (I-02, I-07)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-G01

### 2. Titolo
Contratto comune di esito incerto: ambiguo → UNKNOWN, mai REJECTED senza evidenza (I-02, I-07)

### 3. Fase
G — Contratti comuni exchange

### 4. Priorità
P0 · Classe: OBBLIGATORIO

### 5. Obiettivo
Introdurre un classificatore comune degli esiti di placement (placeResultStatus) e un servizio di riconciliazione degli ordini incerti usato da tutti gli adapter.

### 6. Motivazione
D-AMB-1..5: diversi adapter trasformano esiti ambigui in REJECTED; un REJECTED senza id esterno non blocca il reinvio (ExecutionEngine.ts:141-146) → rischio doppio ordine. Upstream S2/S3: uncertainOrderReconcile, placeResultStatus (registro I).

### 7. Requisiti di origine
A-GOV-04 (§4 never blindly retry), I-02, I-07, D-AMB-1..5

### 8. Stato attuale (main 4a9feba)
Classificazione per adapter, incoerente.

### 9. Problema da risolvere
Esito ambiguo trattato come rifiuto certo.

### 10. Risultato atteso
Funzione comune: errore di trasporto/timeout/5xx/risposta non interpretabile → UNKNOWN; REJECTED solo con evidenza provider (codice di rifiuto documentato).

### 11. Provider interessati
Tutti

### 12. File e componenti
src/execution/orderLifecycle.ts, src/execution/OrderReconciliationService.ts, src/types/index.ts

### 13. Contratti da rispettare
PENDING/UNKNOWN, idempotenza.

### 14. Attività
- Classificatore comune
- Tabella codici di rifiuto certi per provider (da docs o evidenza)
- Test tabellari

### 15. Attività escluse
Modifiche per adapter (RC-H01..H05).

### 16. Dipendenze
RC-B01 (solo sequenza).

### 17. Prerequisiti
Nessuno.

### 18. Rischi
Più righe UNKNOWN: carico operatore → recovery read-only.

### 19. Compatibilità retroattiva
Nessuna migrazione.

### 20. Dati e configurazioni
Nessuna.

### 21. Test unitari
- T-G01-01: Matrice errori (rete, timeout, 5xx, 4xx documentato, 4xx ignoto) → atteso: UNKNOWN salvo 4xx documentato
- T-G01-02: REJECTED senza evidenza → atteso: impossibile

### 22. Test di integrazione
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 23. Test di regressione
- T-G01-03: E01/E03 → atteso: PASS

### 24. Test negativi
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 25. Test di sicurezza
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 26. Test SIM
SIM invariato.

### 27. Sandbox
N/A.

### 28. REAL read-only
N/A.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Fixture. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- 0 REJECTED senza evidenza nei test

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
RC-H01..RC-H05.
