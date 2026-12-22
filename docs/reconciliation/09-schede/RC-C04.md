# RC-C04 — Backup/ripristino operatore e log persistenti con rotazione (C-BKP-1, C-LOG-1)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-C04

### 2. Titolo
Backup/ripristino operatore e log persistenti con rotazione (C-BKP-1, C-LOG-1)

### 3. Fase
C — Database, persistenza e recovery

### 4. Priorità
P2 · Classe: OBBLIGATORIO

### 5. Obiettivo
Fornire backup e ripristino verificati del DB su richiesta e programmati, e log su file con rotazione e redazione per l’analisi H24.

### 6. Motivazione
Backup solo pre-migrazione (database.ts:229-262); log solo in memoria, 1000 voci (logging/index.ts:40-86).

### 7. Requisiti di origine
A-PLAT-BKP, A-PLAT-LOG, C-BKP-1, C-LOG-1

### 8. Stato attuale (main 4a9feba)
Backup solo pre-migrazione (database.ts:229-262). Log in memoria, 1000 voci (logging/index.ts:40-86). Esistono già la tabella logs (migrations.ts:155-167) e storage.saveLog (storage/index.ts:1153), senza chiamanti.

### 9. Problema da risolvere
Perdita di diagnostica dopo crash; nessun ripristino guidato.

### 10. Risultato atteso
Comando/IPC backup con integrity_check; ripristino solo con app ferma e conferma; log file ruotati per dimensione/numero, redatti.

### 11. Provider interessati
N/A

### 12. File e componenti
src/storage/database.ts, src/logging/index.ts, src/main/*, src/ui (impostazioni)

### 13. Contratti da rispettare
Nessuna modifica distruttiva ai dati utente (§6).

### 14. Attività
- Decidere e documentare se riusare la tabella logs/saveLog esistenti o sostituirle con file ruotati (nessuno schema nuovo senza motivazione)
- Backup on-demand e pianificato
- Ripristino con verifica
- Logger su file con rotazione

### 15. Attività escluse
Migrazioni schema.

### 16. Dipendenze
RC-B06.

### 17. Prerequisiti
Nessuno.

### 18. Rischi
Ripristino accidentale: doppia conferma, backup del DB corrente prima del ripristino.

### 19. Compatibilità retroattiva
Percorsi XDG invariati.

### 20. Dati e configurazioni
Backup in sottocartella del profilo.

### 21. Test unitari
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 22. Test di integrazione
- T-C04-01: Backup→corruzione simulata→ripristino → atteso: DB identico, integrity_check ok
- T-C04-02: Rotazione log con scrittura continua di 100 MB → atteso: al massimo 5 file, ≤ 10 MB per file, totale ≤ 50 MB [SOGLIA APPROVATA dal proprietario il 20/12/2026; non modificabile autonomamente; non PASS prima dell’esecuzione]

### 23. Test di regressione
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 24. Test negativi
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 25. Test di sicurezza
- T-C04-03: Segreti nei log su file → atteso: assenti

### 26. Test SIM
N/A.

### 27. Sandbox
N/A.

### 28. REAL read-only
N/A.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Backup/ripristino su profilo XDG temporaneo dell’artefatto installato. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- Rotazione: con 100 MB scritti al massimo 5 file, ≤ 10 MB ciascuno, totale ≤ 50 MB (soglia approvata il 20/12/2026; non PASS prima dell’esecuzione)
- Ripristino bit-identico (integrity_check ok)
- 0 segreti nei log su file

### 35. Evidenze richieste
Test, Agent37. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Agent37 non disponibile: i test su Agent37 risultano BLOCKED o NOT EXECUTED (G-11), mai PASS.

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

### Follow-up integrati (registro 18)

Voci aggiunte dalla PR di RC-B06; fanno parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-B06-A** — Token negli indirizzi CSV delle dicas: nessuna copia in chiaro nel database e nei backup. Test: T-C04-FU-01.
- **FU-B06-D** — Oscurare i messaggi già scritti nel database dalle versioni precedenti. Test: T-C04-FU-02.

Voci aggiunte dalla PR di RC-C03; fanno parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-C03-B** — Liquidazione avviata da dentro il lock degli ordini. Test: T-C04-FU-03.
- **FU-C03-C** — File del database perso mentre l'app è aperta: avviso e recupero degli ordini. Test: T-C04-FU-04.

## Attuazione (22/12/2026, DT-022)

- Copie in `backups/` nella cartella dati: una automatica al giorno (ultime 7) e su richiesta, ognuna riletta e controllata con `integrity_check`.
- Ripristino in due tempi: richiesta con la frase «RESTAURAR» a bot fermo, sostituzione al prossimo avvio prima di aprire il database. Prima si copiano i dati attuali; dopo, kill switch attivo e LIVE spento.
- «Bit-identico»: il file sostituito è identico alla copia. Cambia solo per quanto segue: LIVE spento, se nella copia era acceso, ed evento del kill switch.
- Log in `logs/`: 5 file, 10 MB ciascuno, 50 MB in tutto. La tabella `logs` resta, senza uso; `saveLog`, senza chiamanti, è rimosso.
- Scostamento dal punto 15 (nessuna migrazione dello schema): la 026 cambia solo dati e non lo schema; la chiede il criterio di FU-B06-D.
- Componenti in più rispetto al punto 12, per i follow-up integrati: `src/tips`, `src/secrets`, `src/execution/killSwitch.ts`.
- Chiusura: PR #107, merge `9d4a318` (22/12/2026), giro 3 APPROVED su `d225d7f`; Agent37 83/83; post-merge PASS (rapporto c7959111671).
