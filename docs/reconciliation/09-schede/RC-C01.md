# RC-C01 — Registro eventi ordine append-only (audit trail, C-AUD-1)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-C01

### 2. Titolo
Registro eventi ordine append-only (audit trail, C-AUD-1)

### 3. Fase
C — Database, persistenza e recovery

### 4. Priorità
P1 · Classe: OBBLIGATORIO

### 5. Obiettivo
Registrare in una tabella append-only ogni transizione di stato ordine, richiesta/risposta provider (sanitizzata), decisione di riconciliazione, attivazione kill switch e cambio modalità.

### 6. Motivazione
AGENTS.md §4 richiede audit history; E03 prevedeva "persistenza e integrità registro eventi/audit"; oggi le righe bets sono aggiornate in place e i log sono solo in memoria (logging/index.ts:40-86).

### 7. Requisiti di origine
A-GOV-04 (§4 audit history), A-E03-AUD, C-AUD-1, A-UNAE-09 (PR-D storica)

### 8. Stato attuale (main 4a9feba)
Tabelle migrations.ts: nessuna tabella eventi; bets update in place.

### 9. Problema da risolvere
Impossibile ricostruire a posteriori la storia di un ordine o dimostrare l’assenza di duplicati.

### 10. Risultato atteso
Tabella order_events (id, bet_id, client_reference, mode, bookmaker, account_key, from_status, to_status, source, payload_sanitized, created_at) scritta nella stessa transazione delle transizioni; nessun UPDATE/DELETE.

### 11. Provider interessati
Tutti

### 12. File e componenti
src/storage/migrations.ts, src/storage/index.ts, src/execution/*, src/api/AppOrchestrator.ts

### 13. Contratti da rispettare
Migrazioni additive con backup verificato; redazione segreti (RC-B06).

### 14. Attività
- Migrazione additiva 021 con backup
- Scrittura transazionale a ogni transizione
- Trigger SQLite che impediscono UPDATE/DELETE
- Vista UI di sola lettura (storico ordine)

### 15. Attività escluse
Contabilità (RC-L01).

### 16. Dipendenze
RC-B06.

### 17. Prerequisiti
Nessuno.

### 18. Rischi
Crescita DB: retention configurabile solo per payload, mai per eventi di stato.

### 19. Compatibilità retroattiva
Righe esistenti senza storia: evento sintetico "baseline" alla migrazione.

### 20. Dati e configurazioni
Backup verificato pre-migrazione (pattern database.ts:229-262).

### 21. Test unitari
- T-C01-01: Ogni transizione E02/E03 → atteso: 1 evento per transizione nella stessa transazione

### 22. Test di integrazione
- T-C01-02: Crash tra transizione ed evento (fault injection) → atteso: entrambi o nessuno
- T-C01-05: Migrazione su DB legacy 019/020 → atteso: backup creato e verificato, eventi baseline
- T-C01-06: Reinstallazione della versione precedente su DB migrato 021 (copia di prova) → atteso: avvio OK, tabella eventi ignorata, nessuna perdita di dati

### 23. Test di regressione
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 24. Test negativi
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 25. Test di sicurezza
- T-C01-03: UPDATE/DELETE su order_events → atteso: rifiutato dal trigger
- T-C01-04: payload con segreti → atteso: redatti

### 26. Test SIM
SIM: eventi registrati per ordini paper.

### 27. Sandbox
N/A.

### 28. REAL read-only
N/A.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Upgrade di un DB di prova (copia, mai il DB utente) con l’artefatto isolato; integrity_check OK. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
- T-C01-06: Reinstallazione della versione precedente su DB migrato 021 (copia di prova) → atteso: avvio OK, tabella eventi ignorata, nessuna perdita di dati

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- 100% transizioni con evento
- 0 UPDATE/DELETE possibili

### 35. Evidenze richieste
Test, dump schema, CI. Report §10 AGENTS.md con livello di evidenza per capability.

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
RC-L01, RC-P*, RC-G02.

## Attuazione (22/12/2026, DT-018)

- La migrazione è la **023**: 021 e 022 erano già usate dal kill switch e dal LIVE quando la scheda è stata eseguita.
- Il payload sta nella tabella `order_event_payloads`, legata a `order_events` dall'ID dell'evento. In una colonna di `order_events` la scadenza dei soli payload (sezione 18) avrebbe richiesto un UPDATE, vietato dalla sezione 10.
- `order_events` ha due colonne in più: `event_type` e `outcome`.
- La scadenza dei payload è un valore unico nel codice (365 giorni); il database rifiuta comunque l'eliminazione di quelli degli ultimi 30 giorni.
- Le cancellazioni automatiche sono registrate negli adattatori, nel punto dell'invio, con `src/execution/orderAudit.ts` (revisione 1 della #103).
