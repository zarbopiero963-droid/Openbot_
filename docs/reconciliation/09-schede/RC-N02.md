# RC-N02 — Autostart, aggiornamento senza perdita configurazioni, AppImage libfuse2

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-N02

### 2. Titolo
Autostart, aggiornamento senza perdita configurazioni, AppImage libfuse2

### 3. Fase
N — Linux, Windows e packaging

### 4. Priorità
P3 · Classe: OBBLIGATORIO

### 5. Obiettivo
Aggiungere autostart opzionale (OFF di default), test di upgrade con configurazioni/DB reali di prova e documentare/gestire AppImage senza libfuse2.

### 6. Motivazione
C-AUTO-1 (nessun setLoginItemSettings); upgrade testato 0.1.0→0.1.1 (PR #2/#5); AppImage richiede --appimage-extract-and-run su Agent37.

### 7. Requisiti di origine
A-DIST-L, A-DIST-W, C-AUTO-1

### 8. Stato attuale (main 4a9feba)
Vedi motivazione.

### 9. Problema da risolvere
Traguardi installazione/aggiornamento parziali.

### 10. Risultato atteso
Autostart opzionale; matrice upgrade; docs AppImage.

### 11. Provider interessati
N/A

### 12. File e componenti
electron-builder config, src/main/*, .github/workflows/*, docs

### 13. Contratti da rispettare
Nessun avvio REAL automatico (RC-B03).

### 14. Attività
- Autostart OFF di default
- Upgrade con DB di prova e settings
- Docs libfuse2

### 15. Attività escluse
Firma codice (decisione).

### 16. Dipendenze
RC-N01.

### 17. Prerequisiti
Nessuno.

### 18. Rischi
Autostart + REAL: escluso dal gate.

### 19. Compatibilità retroattiva
Profilo utente preservato.

### 20. Dati e configurazioni
Upgrade non distruttivo.

### 21. Test unitari
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 22. Test di integrazione
- T-N02-04: AppImage extract-and-run → atteso: avvio ok
- T-N02-01: Upgrade deb/NSIS con DB di prova → atteso: DB/config preservati, integrity_check ok
- T-N02-02: Aggiornamento 0.1.x→versione corrente con impostazioni personalizzate → atteso: impostazioni identiche dopo l’aggiornamento
- T-N02-03: Downgrade alla versione precedente dopo l’aggiornamento → atteso: avvio OK o rifiuto esplicito documentato, nessuna perdita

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
N/A.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.
- T-N02-04: AppImage extract-and-run → atteso: avvio ok

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Upgrade isolato su Agent37. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
- T-N02-01: Upgrade deb/NSIS con DB di prova → atteso: DB/config preservati, integrity_check ok
- T-N02-02: Aggiornamento 0.1.x→versione corrente con impostazioni personalizzate → atteso: impostazioni identiche dopo l’aggiornamento
- T-N02-03: Downgrade alla versione precedente dopo l’aggiornamento → atteso: avvio OK o rifiuto esplicito documentato, nessuna perdita

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- Dati preservati 100%

### 35. Evidenze richieste
CI, Agent37. Report §10 AGENTS.md con livello di evidenza per capability.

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
Installazione/aggiornamento senza perdita.

### Follow-up integrati (registro 18, 21/12/2026)

Estensione dichiarata dalla PR straordinaria di riconciliazione dei follow-up (DT-006). Le voci sono parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-N03-A** — Lock di avvio openbot.db.order.lock: diagnosi e messaggio all'utente per lock stale con PID riassegnato o EPERM/EACCES/EBUSY permanente (attesa fino a 120 s, poi initialized false); nessuna perdita di dati (o-2 della revisione #80). Test: T-N02-FU-02.
- **FU-N03-C** — Il test fresh-install del lock deve fallire se il lock precede mkdir (o-4 della revisione #80). Test: T-N02-FU-01.
- **FU-R03-A** — RC-R03 ha portato il solo packaging Windows a electron-builder 26.12.1 (correzione del template NSIS, DT-010); il packaging Linux resta su 26.0.12. Allineare le versioni, o registrarne il motivo, con verifica completa di deb e AppImage in CI e su Agent37. Test: T-N02-FU-03.
- **FU-R03-B** — I comandi di packaging usano `npx --yes electron-builder@X`: le dipendenze transitive sono risolte all'ultima versione pubblicata a ogni build (404 transitorio su `ip-address@10.7.8` nei run 50912600690/50912614312; rischio di filiera sugli artefatti). Portare electron-builder in `devDependencies` bloccato da `package-lock.json` (npm ci) per Linux e Windows. Test: T-N02-FU-04.
- **FU-B05-C** — Fuse Electron nei pacchetti (`--inspect`, `NODE_OPTIONS`, `ELECTRON_RUN_AS_NODE`), con un metodo alternativo per certificare l'artefatto. Test: T-N02-FU-05.

Voci aggiunte dalla PR di RC-B06; fanno parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-B06-E** — Raccolta e controllo dei log dell'app portable in CI. Test: T-N02-FU-06.

Voci aggiunte dalla PR di RC-R02; fanno parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-C01-D** — Limite di 15 minuti di windows-install-smoke troppo vicino alla durata su un runner lento. Test: T-N02-FU-07.

Voci aggiunte dalla PR di RC-C03; fanno parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-C03-A** — Scritture diverse dagli ordini (impostazioni, strategie, partite) fuori dal lock tra processi. Test: T-N02-FU-08.

Voci aggiunte dalla PR di RC-C04; fanno parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-C04-A** — Copie del database fatte prima dell'aggiornamento: eliminarle dall'interfaccia, con conferma. Test: T-N02-FU-09.
