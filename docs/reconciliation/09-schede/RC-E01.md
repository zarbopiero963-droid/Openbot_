# RC-E01 — Futodds: piano endpoint, cache/dedup/consumi/429 e indicatori (Issue #13, fine roadmap)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-E01 (scheda esistente: Issue #13)

### 2. Titolo
Futodds: piano endpoint, cache/dedup/consumi/429 e indicatori (Issue #13, fine roadmap)

### 3. Fase
E — Futodds e mapping

### 4. Priorità
P3 · Classe: OBBLIGATORIO

### 5. Obiettivo
Come Issue #13: estendere l’uso dei 45 endpoint GET Futodds compatibili con il piano Free (1 req/s, 100/giorno), con cache, deduplica e gestione 429.

### 6. Motivazione
Issue #13 (pianificata a fine roadmap per decisione del proprietario).

### 7. Requisiti di origine
#13

### 8. Stato attuale (main 4a9feba)
Usati 3 endpoint (matches-betfair-live/upcoming, matches-links).

### 9. Problema da risolvere
Vedi #13.

### 10. Risultato atteso
Vedi #13.

### 11. Provider interessati
Futodds

### 12. File e componenti
src/futodds/*

### 13. Contratti da rispettare
Nessun piano a pagamento.

### 14. Attività
- Come Issue #13
- Preservare la documentazione dei 45 endpoint
- Preservare AI Big Data Query, automazioni CSV e integrazione API diretta esistente
- Recupero dei 97 indicatori (da verificare)
- Inventario storico dei 511 componenti (da verificare)

### 15. Attività escluse
Piani Premium/Ultra.

### 16. Dipendenze
RC-O01.

### 17. Prerequisiti
Decisione del proprietario del 20/12/2026 (disposizione finale): piano API Free, budget zero, massimo 1 richiesta/s e 100/giorno, nessun abbonamento, nessuna esposizione di credenziali; resta a fine roadmap, da non anticipare.

### 18. Rischi
Quota giornaliera.

### 19. Compatibilità retroattiva
N/A.

### 20. Dati e configurazioni
Cache.

### 21. Test unitari
- T-E01-01: 429 con Retry-After → atteso: backoff
- T-E01-02: Quota 100/giorno → atteso: mai superata

### 22. Test di integrazione
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 23. Test di regressione
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 24. Test negativi
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 25. Test di sicurezza
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 26. Test SIM
N/A.

### 27. Sandbox
N/A.

### 28. REAL read-only
Token utente inserito in app.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Endpoint simulato. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- Quota rispettata

### 35. Evidenze richieste
Test. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Piano Free insufficiente.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Dati Futodds estesi.

### Follow-up integrati (registro 18)

Voci aggiunte dalla PR di RC-B06; fanno parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-B06-C** — Verifica reale del token Futodds nell'intestazione sui tre endpoint, con autorizzazione del proprietario. Test: T-E01-FU-01.
