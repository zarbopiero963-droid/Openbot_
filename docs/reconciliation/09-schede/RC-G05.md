# RC-G05 — Adapter Builder, Adapter Runtime/Isolation e Certification Center con harness Agent37 versionato (UNAE 6, 7, 10; PR-F storica)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-G05

### 2. Titolo
Adapter Builder, Adapter Runtime/Isolation e Certification Center con harness Agent37 versionato (UNAE 6, 7, 10; PR-F storica)

### 3. Fase
G — Contratti comuni exchange

### 4. Priorità
P2 · Classe: OBBLIGATORIO

### 5. Obiettivo
Isolare per account/provider le istanze adapter e versionare nel repository l’harness di certificazione Agent37 (oggi fuori repo, E03), con matrice di accesso reale in 8 passi e report standard; eseguire la verifica Agent37 dell’artefatto main corrente (deviazione PR #17).

### 6. Motivazione
Harness E03 non versionato (#4 c36, 4ª rev); deviazione Agent37 PR #17 NOT EXECUTED; PR-F storica.

### 7. Requisiti di origine
A-UNAE-06, A-UNAE-07, A-UNAE-10, A-AGENT37, D-DEV-17

### 8. Stato attuale (main 4a9feba)
Harness esterno, non riproducibile da terzi.

### 9. Problema da risolvere
Certificazioni non ripetibili.

### 10. Risultato atteso
scripts/agent37/ con install isolata (XDG temporaneo, sysroot, nessun /opt/OpenBot), guardia rete, report.

### 11. Provider interessati
Tutti

### 12. File e componenti
scripts/agent37/*, docs/certification/*

### 13. Contratti da rispettare
Vincoli Agent37 (no /opt/OpenBot, no DB utente, no credenziali reali).

### 14. Attività
- Adapter Builder: scheletro di adapter generato dal registry (RC-G04) con dichiarazione di capability (RC-G02), senza logica di ordine generata automaticamente
- Versionare harness
- Isolamento account (chiave account in ogni stato)
- Report standard
- Esecuzione su artefatto main

### 15. Attività escluse
Esecuzioni REAL.

### 16. Dipendenze
RC-G04.

### 17. Prerequisiti
Accesso Agent37 (Composio) disponibile.

### 18. Rischi
gVisor: limiti (R8).

### 19. Compatibilità retroattiva
Nessuna.

### 20. Dati e configurazioni
Solo directory temporanee.

### 21. Test unitari
- T-G05-03: Adapter Builder da registry di prova → atteso: adapter compilabile che supera la suite contrattuale dichiarando UNSUPPORTED le capability assenti

### 22. Test di integrazione
- T-G05-01: Install isolata artefatto main → atteso: PASS, /opt/OpenBot invariato (sha app.asar)

### 23. Test di regressione
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 24. Test negativi
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 25. Test di sicurezza
- T-G05-02: Guardia rete → atteso: 0 connessioni verso host provider

### 26. Test SIM
SIM su artefatto.

### 27. Sandbox
N/A.

### 28. REAL read-only
N/A.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
È l’oggetto della scheda. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
- T-G05-01: Install isolata artefatto main → atteso: PASS, /opt/OpenBot invariato (sha app.asar)

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- Harness eseguibile da sessione indipendente
- Integrità host verificata

### 35. Evidenze richieste
Report Agent37. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Agent37 non raggiungibile.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Tutte le certificazioni RC-P*.

### Follow-up integrati (registro 18, 21/12/2026)

Estensione dichiarata dalla PR straordinaria di riconciliazione dei follow-up (DT-006). Le voci sono parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-H01-B** — Ogni scenario dell'harness di certificazione asserisce il numero esatto di POST (r-2 della revisione #85; Magic già corretto nella #87). Test: T-G05-FU-01.
- **FU-H01-C** — Harness portabile su Windows: cartella dati da os.tmpdir() (r-3 della revisione #85). Test: T-G05-FU-02.
- **FU-A37-A** — Script Agent37 versionato nel repository, con controllo dello spazio libero e pulizia automatica della cartella run. Test: T-G05-FU-03.
- **FU-G02-C** — Harness RC-H01…H05 rossi dal blocco LIVE di RC-B03: aprire il gate nel solo database temporaneo ed eseguirli in CI (aggiunto dalla PR di RC-G02). Test: T-G05-FU-04.
