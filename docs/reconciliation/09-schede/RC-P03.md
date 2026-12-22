# RC-P03 — Certificazione REAL read-only Betional

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-P03

### 2. Titolo
Certificazione REAL read-only Betional

### 3. Fase
P — Certificazione operativa

### 4. Priorità
P3 · Classe: CONDIZIONATO

### 5. Obiettivo
Verificare con l’account dell’utente, login manuale e solo letture: autenticazione, saldo, mercati, quote, ordini aperti e storico su Betional.

### 6. Motivazione
AGENTS.md §5 livello 4; nessuna certificazione REAL ancora eseguita.

### 7. Requisiti di origine
A-GOV-05, A-CERT

### 8. Stato attuale (main 4a9feba)
Livello massimo raggiunto: unit/mock (+SIM dove supportato).

### 9. Problema da risolvere
Integrazione non certificata.

### 10. Risultato atteso
Report livello 4 con capability PASS/FAIL/BLOCKED.

### 11. Provider interessati
Betional

### 12. File e componenti
scripts/agent37/*, docs/certification/*

### 13. Contratti da rispettare
Nessuna mutazione; nessun segreto in report.

### 14. Attività
- Checklist 8 passi (PR-F)
- Esecuzione con utente
- Report sanitizzato

### 15. Attività escluse
Ordini reali, cancellazioni, depositi.

### 16. Dipendenze
RC-H02, RC-H07, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03.

### 17. Prerequisiti
Decisione del proprietario del 20/12/2026 (disposizione finale): automazione REAL BLOCKED fino all’autorizzazione dell’operatore Betional (T&C 7.3); nessuna autenticazione su account reali senza autorizzazione espressa.

### 18. Rischi
Uso di credenziali reali: solo nell’app, mai in chat.

### 19. Compatibilità retroattiva
N/A.

### 20. Dati e configurazioni
Profilo dedicato.

### 21. Test unitari
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 22. Test di integrazione
- T-P03-01: /api/positions vs posizioni nella GUI Betional → atteso: stesso numero di posizioni e stessi importi
- T-P03-02: Storico paginato (RC-H07) per un intervallo di 7 giorni → atteso: numero di righe = GUI
- T-P03-03: Spy di rete su tutta la sessione di certificazione → atteso: 0 richieste mutative (POST/PUT/DELETE) salvo quelle di autenticazione documentate

### 23. Test di regressione
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 24. Test negativi
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 25. Test di sicurezza
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 26. Test SIM
Prerequisito.

### 27. Sandbox
Vedi registro F.

### 28. REAL read-only
Oggetto della scheda.
- T-P03-01: /api/positions vs posizioni nella GUI Betional → atteso: stesso numero di posizioni e stessi importi
- T-P03-02: Storico paginato (RC-H07) per un intervallo di 7 giorni → atteso: numero di righe = GUI
- T-P03-03: Spy di rete su tutta la sessione di certificazione → atteso: 0 richieste mutative (POST/PUT/DELETE) salvo quelle di autenticazione documentate

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Esecuzione su artefatto dedicato, guardia rete con allowlist sola lettura. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- Tutti i confronti con differenza 0 o BLOCKED motivato
- 0 richieste mutative non documentate

### 35. Evidenze richieste
Report sanitizzato. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Decisione del proprietario del 20/12/2026 (disposizione finale): automazione REAL BLOCKED fino all’autorizzazione dell’operatore Betional (T&C 7.3); nessuna autenticazione su account reali senza autorizzazione espressa.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Uso reale read-only di Betional.

### Follow-up integrati (registro 18)

Voce aggiunta dalla PR di RC-D04; fa parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-D04-B** — Formato reale dei livelli di prezzo (`status` di mercato e runner, `availableAmount` per LAY). Test: T-P03-FU-01.
