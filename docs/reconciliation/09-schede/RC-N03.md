# RC-N03 — N2 — Instabilità e2e Windows: diagnosi definitiva (Issue #16)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-N03 (scheda esistente: Issue #16)

### 2. Titolo
N2 — Instabilità e2e Windows: diagnosi definitiva (Issue #16)

### 3. Fase
N — Linux, Windows e packaging

### 4. Priorità
P1 · Classe: CONDIZIONATO

### 5. Obiettivo
Diagnosticare e correggere o spiegare in modo verificabile i fallimenti intermittenti dei test e2e su Windows.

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
- Raccolta diagnostica al prossimo fallimento (log, timing, EPERM)
- Ipotesi verificate una per volta
- Correzione

### 15. Attività escluse
Aumento timeout senza diagnosi.

### 16. Dipendenze
Nessuna.

### 17. Prerequisiti
Nuovo fallimento osservato o riproduzione.

### 18. Rischi
Non riproducibile: resta CONDIZIONATO.

### 19. Compatibilità retroattiva
N/A.

### 20. Dati e configurazioni
N/A.

### 21. Test unitari
Nessun test specifico oltre alla suite completa (motivazione: fuori perimetro della scheda).

### 22. Test di integrazione
Nessun test specifico oltre alla suite completa (motivazione: fuori perimetro della scheda).

### 23. Test di regressione
Nessun test specifico oltre alla suite completa (motivazione: fuori perimetro della scheda).

### 24. Test negativi
Nessun test specifico oltre alla suite completa (motivazione: fuori perimetro della scheda).

### 25. Test di sicurezza
Nessun test specifico oltre alla suite completa (motivazione: fuori perimetro della scheda).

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
- T-N03-01: Ripetizione suite e2e 50 volte su runner Windows → atteso: 0 fallimenti dopo la correzione

### 31. Agent37
N/A (Windows).

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- Causa documentata con evidenza

### 35. Evidenze richieste
Log run. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Nessuna riproduzione.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Chiusura #16; condizione 7 pre-REAL.
