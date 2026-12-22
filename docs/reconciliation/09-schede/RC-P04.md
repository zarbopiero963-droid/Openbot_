# RC-P04 — Certificazione REAL read-only 96EX

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-P04

### 2. Titolo
Certificazione REAL read-only 96EX

### 3. Fase
P — Certificazione operativa

### 4. Priorità
P3 · Classe: CONDIZIONATO

### 5. Obiettivo
Verificare con l’account dell’utente, login manuale e solo letture: autenticazione, saldo, mercati, quote, ordini aperti e storico su 96EX.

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
96EX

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
RC-H05, RC-H08, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03.

### 17. Prerequisiti
Decisione del proprietario del 20/12/2026 (disposizione finale): termini e documentazione 96EX verificati; REAL BLOCKED fino ad allora.

### 18. Rischi
Uso di credenziali reali: solo nell’app, mai in chat.

### 19. Compatibilità retroattiva
N/A.

### 20. Dati e configurazioni
Profilo dedicato.

### 21. Test unitari
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 22. Test di integrazione
- T-P04-01: Offerte aperte 96EX vs GUI → atteso: stesso numero e stessi id
- T-P04-02: Storico oltre 50 voci / 7 giorni (RC-H08) → atteso: tutte le pagine lette, numero = GUI
- T-P04-03: Spy di rete su tutta la sessione di certificazione → atteso: 0 richieste mutative (POST/PUT/DELETE) salvo quelle di autenticazione documentate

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
- T-P04-01: Offerte aperte 96EX vs GUI → atteso: stesso numero e stessi id
- T-P04-02: Storico oltre 50 voci / 7 giorni (RC-H08) → atteso: tutte le pagine lette, numero = GUI
- T-P04-03: Spy di rete su tutta la sessione di certificazione → atteso: 0 richieste mutative (POST/PUT/DELETE) salvo quelle di autenticazione documentate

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
Decisione del proprietario del 20/12/2026 (disposizione finale): termini e documentazione 96EX verificati; REAL BLOCKED fino ad allora.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Uso reale read-only di 96EX.

### Follow-up integrati (registro 18, 21/12/2026)

Dalla PR di RC-H05 (#24, DT-008). Voci BLOCKED finché la lettura reale non è autorizzata. Dettagli: `../18-follow-up-register.md`.

- **FU-H05-B** — Misura del rischio residuo di adozione di un'offerta identica altrui tra istantanea e lookup (nessun riferimento del cliente su 96EX); accettazione del proprietario nel piano RC-P10 prima di qualsiasi uso REAL. Test: T-P04-01.
- **FU-H05-C** — Forma, paginazione (`size=50`, `last`, `totalElements`) e filtri (`betsType=unmatched`/`matched`) della lista `myBets` osservati sul servizio reale. Test: T-P04-01, T-P04-02.

Voce aggiunta dalla PR di RC-D04, con le stesse regole.

- **FU-D04-A** — Formato reale dei livelli di prezzo (messaggi completi o parziali, `amount`, `marketDefinition.status`, `bettingEnabled`, `enabled`, `locked`). Test: T-P04-FU-01.

Voce aggiunta dalla PR di RC-D05, con le stesse regole.

- **FU-D05-A** — Ritardo degli ordini dal vivo, oggi non pubblicato prima dell'ordine. Test: T-P04-FU-02.
