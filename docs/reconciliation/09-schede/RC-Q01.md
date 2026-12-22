# RC-Q01 — Restyling selettivo dell’interfaccia originale, con conservazione di personalizzazioni, dati e flussi (I-13)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15) — approvazione concessa il 20/12/2026 (Issue #4, commento 7886217962), esecuzione secondo l’ordine della roadmap. LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-Q01

### 2. Titolo
Restyling selettivo dell’interfaccia originale, con conservazione di personalizzazioni, dati e flussi (I-13)

### 3. Fase
Q — Funzionalità aggiuntive approvate

### 4. Priorità
P3 · Classe: OBBLIGATORIO (decisione del proprietario 20/12/2026, Issue #4 commento 7886217962)

### 5. Obiettivo
Restyling selettivo dell’interfaccia originale (upstream S3, registro I-13), con conservazione delle personalizzazioni OpenBot, dei dati e dei flussi utente.

### 6. Motivazione
Registro I: I-13 (approvato come obbligatorio il 20/12/2026).

### 7. Requisiti di origine
Requisito approvato dal proprietario il 20/12/2026 (Issue #4, commento 7886217962)

### 8. Stato attuale (main 4a9feba)
Assente.

### 9. Problema da risolvere
Funzione approvata come obbligatoria (Decisione del proprietario del 20/12/2026, Issue #4 commento 7886217962) con il perimetro di §5; nessun ampliamento oltre tale perimetro.

### 10. Risultato atteso
Interfaccia allineata in modo selettivo al restyling originale; personalizzazioni OpenBot, dati e flussi utente invariati; nessuna modifica a logica ordini o contratti.

### 11. Provider interessati
Vari

### 12. File e componenti
Da individuare nella PR dedicata, prima dell’implementazione (fase di baseline).

### 13. Contratti da rispettare
Nessun impatto su contratti ordini.

### 14. Attività
- Prima dell’implementazione: completare criteri (§34) e test specifici (§21–25, T-Q01-xx) entro il perimetro di §5
- Implementazione nel solo perimetro di §5

### 15. Attività escluse
Tutto il resto.

### 16. Dipendenze
RC-O01.

### 17. Prerequisiti
Approvata (Decisione del proprietario del 20/12/2026, Issue #4 commento 7886217962); RC-O01 completata.

### 18. Rischi
Scope creep.

### 19. Compatibilità retroattiva
Da valutare.

### 20. Dati e configurazioni
Da valutare.

### 21. Test unitari
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 22. Test di integrazione
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 23. Test di regressione
- T-Q01-01: Suite completa → atteso: PASS

### 24. Test negativi
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 25. Test di sicurezza
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 26. Test SIM
Da valutare.

### 27. Sandbox
N/A.

### 28. REAL read-only
N/A.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Da valutare. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- Da completare prima dell’implementazione, come richiesto dalla decisione; devono coprire integralmente il perimetro di §5

### 35. Evidenze richieste
Da completare prima dell’implementazione. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Prerequisiti non soddisfatti, capability non supportata o non consentita dal provider (BLOCKED), o necessità di uscire dal perimetro di §5.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Funzionalità del perimetro di §5 (decisione del 20/12/2026).

### Follow-up integrati (registro 18)

Le voci sono parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-B04-B** — I sei limiti sono mostrati in sola lettura: per cambiarli occorre modificare le impostazioni salvate. La UI deve permetterne la modifica con validazione. Test: T-Q01-FU-01.

Voci aggiunte dalla PR di RC-B06; fanno parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-B06-G** — Test automatico dell'aggiornamento del riquadro delle credenziali. Test: T-Q01-FU-02.

Voci aggiunte dalla PR di RC-C01; fanno parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-C01-A** — Vista di sola lettura per gli eventi degli ordini rimossi, del kill switch, del LIVE e delle modalità. Test: T-Q01-FU-03.

Voci aggiunte dalla PR di RC-R02; fanno parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-R02-B** — Risoluzione di un ordine REAL incerto con LIVE spento. Test: T-Q01-FU-04.

Voci aggiunte dalla PR di RC-C04; fanno parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-C04-B** — Token nel percorso di un indirizzo non riconoscibile dalla forma. Test: T-Q01-FU-05.
- **FU-C04-C** — Annullare una richiesta di ripristino già confermata. Test: T-Q01-FU-06.
