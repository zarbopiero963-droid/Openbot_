# RC-M01 — Supervisione H24: watchdog, riconnessione, notifica auto-stop, bootstrap asincrono (I-09, I-10)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-M01

### 2. Titolo
Supervisione H24: watchdog, riconnessione, notifica auto-stop, bootstrap asincrono (I-09, I-10)

### 3. Fase
M — Automazione H24

### 4. Priorità
P2 · Classe: OBBLIGATORIO

### 5. Obiettivo
Mantenere il bot operativo in sicurezza H24: riconnessione sessioni, watchdog, notifica bot:auto-stopped, bootstrap asincrono con bookmakerBootGeneration.

### 6. Motivazione
Registro I: I-09 (fase M), I-10 (adattare con E06).

### 7. Requisiti di origine
A-H24-01, I-09, I-10

### 8. Stato attuale (main 4a9feba)
Assente/parziale.

### 9. Problema da risolvere
Arresti silenziosi.

### 10. Risultato atteso
Stati salute esposti, notifiche, ripresa solo in SIM o REAL confermato.

### 11. Provider interessati
Tutti

### 12. File e componenti
src/api/AppOrchestrator.ts, src/api/BotEngine.ts, src/main/*

### 13. Contratti da rispettare
Nessuna ripresa REAL automatica (RC-B03).

### 14. Attività
- Watchdog
- Notifica UI/Telegram
- Bootstrap asincrono

### 15. Attività escluse
Autostart OS (RC-N02).

### 16. Dipendenze
RC-B03, RC-A01.

### 17. Prerequisiti
Nessuno.

### 18. Rischi
Loop di riconnessione: backoff.

### 19. Compatibilità retroattiva
Invariata.

### 20. Dati e configurazioni
Nessuna.

### 21. Test unitari
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 22. Test di integrazione
- T-M01-01: Perdita rete 5 min → atteso: bot sospeso, ripresa senza duplicati
- T-M01-02: Crash durante bootstrap → atteso: nessun ordine duplicato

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
Test di soak breve su artefatto isolato con rete simulata. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
- T-M01-02: Crash durante bootstrap → atteso: nessun ordine duplicato

### 34. Criteri di accettazione misurabili
- 0 duplicati
- Notifica entro 30 s

### 35. Evidenze richieste
Test, Agent37. Report §10 AGENTS.md con livello di evidenza per capability.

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
RC-M02.

### Follow-up integrati (registro 18, 21/12/2026)

Estensione dichiarata dalla PR straordinaria di riconciliazione dei follow-up (DT-006). Le voci sono parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-N03-A** — Notifica dell'avvio fallito per lock (diagnosi principale in RC-N02). Test: T-N02-FU-02 (in RC-N02).
- **FU-B02-A** — Notifica Telegram dell'attivazione del kill switch (manuale, automatica o da un altro processo) con il motivo, senza segreti e senza ritardare il blocco. Test: T-M01-FU-01.
- **FU-A01-A** — Avvio senza rete: ripetere la verifica Futodds e, dopo la conferma, l'auto-avvio del bot una sola volta e solo in SIM. Test: T-M01-FU-02.

Voci aggiunte dalla PR di RC-B06; fanno parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-B06-F** — Tempo massimo delle letture Magic e rimozione della credenziale durante una verifica bloccata. Test: T-M01-FU-03.

Voci aggiunte dalla PR di RC-C01; fanno parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-C01-B** — Durata delle scritture con lo storico di un anno. Test: T-M01-FU-04.

Voci aggiunte dalla PR di RC-C02; fanno parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-C02-C** — Notifica Telegram con la parte abbinata di un ordine REAL. Test: T-M01-FU-05.

Voci aggiunte dalla PR di RC-G04; fanno parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-G04-B** — Notifica del blocco degli ordini per un cambio di formato di una casa, e dello sblocco. Test: T-M01-FU-06.
