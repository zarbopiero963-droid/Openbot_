# RC-N01 — Chrome/Chromium: individuazione, avvio, sessioni, processi residui, Linux/Windows (#20 storica, I-11)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-N01

### 2. Titolo
Chrome/Chromium: individuazione, avvio, sessioni, processi residui, Linux/Windows (#20 storica, I-11)

### 3. Fase
N — Linux, Windows e packaging

### 4. Priorità
P2 · Classe: OBBLIGATORIO

### 5. Obiettivo
Rendere affidabile l’uso di Chrome/Chromium esterno (puppeteer-core) su Linux e Windows, con selezione eseguibile configurabile (I-11).

### 6. Motivazione
Scheda storica #20 (#4 body); upstream I-11 chromeExecutable.

### 7. Requisiti di origine
A-CHR-01, I-11

### 8. Stato attuale (main 4a9feba)
src/browser/externalChrome.ts.

### 9. Problema da risolvere
Avvio non deterministico tra OS.

### 10. Risultato atteso
Individuazione, configurazione, chiusura pulita senza processi residui.

### 11. Provider interessati
Betfair (externalChrome)

### 12. File e componenti
src/browser/externalChrome.ts, settings, docs

### 13. Contratti da rispettare
RC-B01 (nessun override geolocalizzazione).

### 14. Attività
- chromeExecutable configurabile
- Chiusura processi
- Docs troubleshooting

### 15. Attività escluse
Nuovi provider.

### 16. Dipendenze
RC-B05.

### 17. Prerequisiti
Nessuno.

### 18. Rischi
Versioni Chrome diverse.

### 19. Compatibilità retroattiva
Config invariata.

### 20. Dati e configurazioni
Nessuna.

### 21. Test unitari
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 22. Test di integrazione
- T-N01-01: Avvio/chiusura 20 cicli → atteso: 0 processi residui
- T-N01-02: Avvio/chiusura 20 cicli → atteso: 0 processi residui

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
Login manuale utente.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.
- T-N01-01: Avvio/chiusura 20 cicli → atteso: 0 processi residui

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.
- T-N01-02: Avvio/chiusura 20 cicli → atteso: 0 processi residui

### 31. Agent37
Avvio Chromium headless su artefatto isolato. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- 0 processi residui

### 35. Evidenze richieste
CI L/W. Report §10 AGENTS.md con livello di evidenza per capability.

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
Stabilità browser.

### Follow-up integrati (registro 18)

Voci aggiunte dalla PR di RC-B05; fanno parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-B05-A** — Salvataggio delle credenziali con Chrome che segnala l'automazione: prova con Chrome reale su una pagina locale e messaggi allineati. Test: T-N01-FU-01.
- **FU-B05-B** — User agent fisso nelle pagine Betfair: usare quello del browser installato o registrarne il motivo. Test: T-N01-FU-02.
- **FU-B05-D** — Login non confermato: il motivo mostrato non deve dipendere da una richiesta non collegata rifiutata dalla casa. Test: T-N01-FU-03.
- **FU-B05-E** — Betfair: nessuna richiesta da una pagina rifiutata, anche se lo stato è ancora `connected`. Test: T-N01-FU-04.
- **FU-B06-B** — Profili Chrome delle case su Linux senza portachiavi: permessi e avviso. Test: T-N01-FU-05.
