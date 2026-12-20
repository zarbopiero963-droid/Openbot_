# RC-B05 — Hardening Electron e decisione sul menu DevTools (D-SEC-2, I-12)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-B05

### 2. Titolo
Hardening Electron e decisione sul menu DevTools (D-SEC-2, I-12)

### 3. Fase
B — Sicurezza e protezione fondi

### 4. Priorità
P2 · Classe: OBBLIGATORIO

### 5. Obiettivo
Ridurre la superficie di attacco delle viste browser provider e dell’IPC.

### 6. Motivazione
BrowserView Betfair con sandbox:false (BrowserManager.ts:313-315); upstream S3 introduce menu con toggleDevTools/reload in produzione (I-12, da decidere).

### 7. Requisiti di origine
A-SEC-01, D-SEC-2, I-12

### 8. Stato attuale (main 4a9feba)
Finestra principale sandbox:true (window.ts:15-19); BrowserView provider sandbox:false; origin check con includes.

### 9. Problema da risolvere
Contenuto web provider eseguito senza sandbox del renderer.

### 10. Risultato atteso
sandbox:true dove compatibile (o motivazione documentata e test), validazione mittente IPC, nessun DevTools in build di produzione salvo decisione contraria.

### 11. Provider interessati
Betfair, Betional, 96EX (viste browser)

### 12. File e componenti
src/browser/BrowserManager.ts, src/main/ipc.ts, src/main/window.ts, src/preload/*

### 13. Contratti da rispettare
AGENTS.md §6 non indebolire sicurezza.

### 14. Attività
- Abilitare sandbox nelle BrowserView e verificare il funzionamento delle funzioni esistenti
- Validare senderFrame/origin in ipcMain handler
- Decisione proprietario su I-12 e implementazione coerente

### 15. Attività escluse
Rimozione geolocalizzazione (RC-B01).

### 16. Dipendenze
RC-B01.

### 17. Prerequisiti
Decisione I-12.

### 18. Rischi
Funzioni browser che dipendono da preload non sandboxato: da riscrivere con contextBridge.

### 19. Compatibilità retroattiva
Sessioni/partizioni invariate.

### 20. Dati e configurazioni
Nessuna.

### 21. Test unitari
- T-B05-01: ipc handler con sender non autorizzato → atteso: rifiutato

### 22. Test di integrazione
- T-B05-02: BrowserView creata con webPreferences → atteso: sandbox=true, contextIsolation=true, nodeIntegration=false

### 23. Test di regressione
- T-B05-04: Suite browser → atteso: PASS

### 24. Test negativi
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 25. Test di sicurezza
- T-B05-03: Build produzione: menu senza toggleDevTools → atteso: assente (se decisione = rimuovere)

### 26. Test SIM
N/A.

### 27. Sandbox
N/A.

### 28. REAL read-only
Verifica manuale utente del login (nessuna credenziale in chat).

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Avvio artefatto isolato sotto Xvfb, verifica webPreferences via log diagnostico.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- webPreferences conformi in 100% delle viste
- Test IPC negativi PASS

### 35. Evidenze richieste
Log, CI, Agent37. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Funzionalità provider incompatibile con sandbox senza alternativa: documentare e chiedere decisione.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
RC-G03.
