# RC-A01 — AuthManager: errori transitori non revocano la sessione (I-08)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-A01

### 2. Titolo
AuthManager: errori transitori non revocano la sessione (I-08)

### 3. Fase
A — Fondamenta e correzioni residue

### 4. Priorità
P2 · Classe: OBBLIGATORIO

### 5. Obiettivo
Distinguere errori transitori (rete, 429, 5xx) da errori di autorizzazione nella verifica Futodds, mantenendo fail-closed per i nuovi ordini durante l’incertezza.

### 6. Motivazione
Su main un errore di rete revoca l’autorizzazione e ferma il bot; upstream S3 tratta 429/5xx/rete come transient (registro I, I-08).

### 7. Requisiti di origine
I-08, A-H24-01

### 8. Stato attuale (main 4a9feba)
src/auth/AuthManager.ts (main) senza classificazione transient.

### 9. Problema da risolvere
Arresti del bot per glitch di rete (H24).

### 10. Risultato atteso
Errore transitorio → stato "verifica sospesa": nessun nuovo ordine, nessuna revoca; retry con backoff; 401/403 → revoca.

### 11. Provider interessati
Futodds

### 12. File e componenti
src/auth/AuthManager.ts, tests/auth/*

### 13. Contratti da rispettare
Fail-closed §5: nessun nuovo ordine se l’autorizzazione non è confermata.

### 14. Attività
- Importare/adattare la classificazione transient da S3 (test upstream authManagerTransient come riferimento, non copiato alla cieca)
- Backoff limitato
- Nessun ordine durante sospensione

### 15. Attività escluse
Notifica auto-stop (RC-M01).

### 16. Dipendenze
RC-B03.

### 17. Prerequisiti
Nessuno.

### 18. Rischi
Sospensione prolungata nasconde revoca reale: timeout massimo poi revoca.

### 19. Compatibilità retroattiva
Token salvato invariato.

### 20. Dati e configurazioni
Nessuna.

### 21. Test unitari
- T-A01-01: Verifica con errore di rete → atteso: sessione mantenuta, nuovi ordini bloccati
- T-A01-02: 429 con Retry-After → atteso: backoff rispettato
- T-A01-03: 401 → atteso: revoca

### 22. Test di integrazione
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 23. Test di regressione
- T-A01-05: Auth tests → atteso: PASS

### 24. Test negativi
- T-A01-04: Transient oltre timeout massimo → atteso: revoca e stop

### 25. Test di sicurezza
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 26. Test SIM
SIM: bot non piazza durante sospensione.

### 27. Sandbox
N/A.

### 28. REAL read-only
N/A.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Artefatto isolato con endpoint Futodds simulato locale (nessuna rete esterna). Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- 3/3 classi di errore gestite come da specifica

### 35. Evidenze richieste
Test, CI. Report §10 AGENTS.md con livello di evidenza per capability.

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
RC-M01.
