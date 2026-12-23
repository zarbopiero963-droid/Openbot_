# RC-G04 — API Discovery, Protocol Analyzer, Schema Registry e Change Detector (UNAE moduli 3–5, 8)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-G04

### 2. Titolo
API Discovery, Protocol Analyzer, Schema Registry e Change Detector (UNAE moduli 3–5, 8)

### 3. Fase
G — Contratti comuni exchange

### 4. Priorità
P2 · Classe: OBBLIGATORIO

### 5. Obiettivo
Catalogare gli endpoint interni osservati per provider con schema versionato e rilevare cambi di schema che devono disattivare in modo fail-closed le capability interessate.

### 6. Motivazione
Requisito UNAE (#4 c7744061730).

### 7. Requisiti di origine
A-UNAE-03, A-UNAE-04, A-UNAE-05, A-UNAE-08

### 8. Stato attuale (main 4a9feba)
Assente.

### 9. Problema da risolvere
Cambi silenziosi dei siti rompono gli adapter.

### 10. Risultato atteso
Registry versionato in repo; change detector che marca capability BLOCKED.

### 11. Provider interessati
Famiglia §3.2

### 12. File e componenti
src/browser/*, docs/providers/*

### 13. Contratti da rispettare
Nessun endpoint inventato.

### 14. Attività
- API Discovery: catalogo degli endpoint osservati (metodo, percorso, parametri, frequenza) dalla registrazione opt-in RC-G03, senza endpoint inventati
- Protocol Analyzer: classificazione per endpoint di modello di autenticazione/sessione, idempotenza, paginazione, codici di errore e canale (HTTP/WS)
- Schema Registry versionato in repo
- Validazione runtime dei payload
- Change Detector: disattivazione fail-closed delle capability su drift

### 15. Attività escluse
Generazione automatica di adapter.

### 16. Dipendenze
RC-G03.

### 17. Prerequisiti
Nessuno.

### 18. Rischi
Falsi positivi: soglie.

### 19. Compatibilità retroattiva
Nessuna.

### 20. Dati e configurazioni
Nessuna.

### 21. Test unitari
- T-G04-01: Payload con campo mancante → atteso: capability BLOCKED, ordini fail-closed
- T-G04-02: Discovery su fixture registrate di 2 provider → atteso: catalogo endpoint deterministico, 0 endpoint non osservati
- T-G04-03: Protocol Analyzer su fixture con sessione cookie e con API key → atteso: modello di autenticazione e paginazione classificati correttamente per 100% degli endpoint della fixture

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
Validazione su sessione utente se autorizzata.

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
- Drift rilevato in 100% fixture alterate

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
RC-G05.

### Follow-up integrati (registro 18)

Voci aggiunte dalla PR di RC-G03; fanno parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-G03-B** — Traffico di worker, riquadri di altri siti e altre schede. Test: T-G04-FU-01.
- **FU-G03-C** — Testi liberi da rileggere prima di diventare fixture o catalogo. Test: T-G04-FU-02.

## Attuazione (23/12/2026, DT-029)

- **Catalogo e analisi (moduli 3–4):** `scripts/discovery/catalog.mjs` legge una registrazione, senza rete, ed elenca solo gli indirizzi osservati: canale, metodo, parametri, frequenza, autenticazione, idempotenza, paginazione, codici di errore e forma delle risposte, mai i valori. Elenca a parte gli indirizzi usati dal codice e non visti.
- **Registro degli schemi (modulo 5):** `src/schema/registry.ts`, con una versione per indirizzo; elenco leggibile in `docs/providers/registro-schemi.md`. Uno schema cambiato senza nuova versione fa fallire la suite.
- **Cambio di formato (modulo 8):** la risposta senza un campo necessario rende BLOCKED le capability collegate e nessun nuovo ordine REAL parte verso quella casa (`SCHEMA_CHANGED`). Le letture continuano; sblocca solo una risposta che mostra di nuovo corretto quel campo. La cancellazione non è mai bloccata.
- **Estensione dichiarata (§13.2):** `src/schema/` e gli adapter di Betfair, Betional e 96EX, oltre ai file previsti: il controllo agisce dove la risposta è letta e dove l'ordine parte.
- **REAL read-only (sezione 28):** NOT EXECUTED, nessuna autorizzazione (FU-G04-A).
