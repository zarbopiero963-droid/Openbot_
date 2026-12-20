# RC-N03 — N2 — Instabilità e2e Windows: diagnosi definitiva (Issue #16)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-N03 (scheda esistente: Issue #16)

### 2. Titolo
N2 — Instabilità e2e Windows: diagnosi definitiva (Issue #16)

### 3. Fase
N — Linux, Windows e packaging

### 4. Priorità
P0 · Classe: OBBLIGATORIO

### 5. Obiettivo
Diagnosticare attivamente e correggere, o spiegare in modo verificabile, i fallimenti intermittenti dei test e2e su Windows (N2 e casi collegati), prima delle altre PR che usano la CI Windows come gate e prima di qualsiasi certificazione REAL (condizioni 4 e 7 dell’autorizzazione N2).

### 6. Motivazione
N2 (#16) e evidenze aggiuntive: run 49818264509 attempt 1 (TestTimeoutError 5000 ms, e2e:181, post-merge E02 su main ae2fe87, omesso nel body #4), run 49678678874 EPERM rename (E02), run 50543392983 attempt 1 (N2). Causa NON DETERMINATA.

### 7. Requisiti di origine
D-N2, #16, D-WIN-1

### 8. Stato attuale (main 4a9feba)
Issue #16 aperta.

### 9. Problema da risolvere
Rischio residuo accettato solo per E03 (autorizzazione condizionata).

### 10. Risultato atteso
Causa determinata con evidenza o spiegazione verificabile; nessun test indebolito/disabilitato.

### 11. Provider interessati
N/A

### 12. File e componenti
tests/e2e/*, src/storage/database.ts (persist rename)

### 13. Contratti da rispettare
Condizione 5 autorizzazione N2: nessun test eliminato/indebolito.

### 14. Attività
- Raccolta delle evidenze esistenti (job 153493321951, job N2 di 50543392983, 49678678874)
- Diagnosi attiva su branch non destinato al merge, senza attendere nuovi fallimenti spontanei: timeout, concorrenza, locking, persistenza, errori del filesystem, EPERM e riavvio
- Loop diagnostico con strumentazione (timing, codici di errore, stato dei lock e dei file temporanei)
- Ipotesi verificate una per volta; nessuna ipotesi classificata come causa senza evidenza riproducibile
- Correzione della causa o spiegazione verificabile approvata dal proprietario
- Nessuna asserzione indebolita, nessun retry che nasconda fallimenti, nessun test eliminato o disabilitato

### 15. Attività escluse
Aumento timeout senza diagnosi.

### 16. Dipendenze
Nessuna.

### 17. Prerequisiti
Nessuno: la diagnosi parte dalle evidenze già disponibili (run 49818264509 attempt 1, 50543392983 attempt 1, 49678678874) e da una riproduzione attiva su un branch diagnostico non destinato al merge (come caabfa1 nella PR #12).

### 18. Rischi
Fallimento non riprodotto dopo il loop diagnostico: rapporto con le evidenze al proprietario; la #16 resta aperta; nessuna riclassificazione della scheda (resta OBBLIGATORIA P0, decisione G-13). Rischio che una correzione mascheri il problema: vietati retry che nascondano fallimenti; qualsiasi retry di renameSync su EPERM/EBUSY è ammesso solo dopo la diagnosi e con test che rendano visibile l’esito.

### 19. Compatibilità retroattiva
N/A.

### 20. Dati e configurazioni
N/A.

### 21. Test unitari
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 22. Test di integrazione
- T-N03-05: Iniezione controllata di EPERM e ritardi su rename/persist durante e2e cross-process (branch diagnostico) → atteso: comportamento osservato e registrato; l’applicazione resta fail-closed
- T-N03-01: Loop diagnostico: 500 iterazioni della suite e2e cross-process su runner Windows, prima della correzione → atteso: numero di fallimenti e firme di errore registrati (baseline)
- T-N03-02: Stesso loop dopo la correzione → atteso: 0 fallimenti su 500 iterazioni

### 23. Test di regressione
- T-N03-03: Suite completa Linux e Windows → atteso: PASS al primo attempt su 3 run consecutivi

### 24. Test negativi
- T-N03-04: Diff della correzione: test rimossi, skip aggiunti, asserzioni indebolite, timeout aumentati senza motivazione diagnostica o retry aggiunti ai test → atteso: 0 occorrenze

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

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.
- T-N03-01: Loop diagnostico: 500 iterazioni della suite e2e cross-process su runner Windows, prima della correzione → atteso: numero di fallimenti e firme di errore registrati (baseline)
- T-N03-02: Stesso loop dopo la correzione → atteso: 0 fallimenti su 500 iterazioni

### 31. Agent37
N/A (Windows). Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- Causa documentata con evidenza riproducibile, oppure spiegazione verificabile approvata dal proprietario
- 0/500 fallimenti dopo la correzione
- Nessun test indebolito (diff verificato)

### 35. Evidenze richieste
Log run. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Se dopo 500 iterazioni del loop diagnostico non si osserva alcun fallimento: rapporto con le evidenze al proprietario, che decide (la Issue #16 resta aperta, condizione 4).

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Gate CI Windows affidabile per tutte le PR successive; chiusura della #16; prerequisito delle certificazioni RC-P*.
