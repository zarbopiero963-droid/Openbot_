# RC-P10 — Pianificazione certificazione LIVE futura (solo documento, nessuna esecuzione)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-P10

### 2. Titolo
Pianificazione certificazione LIVE futura (solo documento, nessuna esecuzione)

### 3. Fase
P — Certificazione operativa

### 4. Priorità
P3 · Classe: CONDIZIONATO

### 5. Obiettivo
Definire criteri, limiti e procedura di una futura certificazione LIVE, senza eseguirla.

### 6. Motivazione
Mandato §14: test LIVE solo pianificati.

### 7. Requisiti di origine
A-GOV-05

### 8. Stato attuale (main 4a9feba)
N/A.

### 9. Problema da risolvere
Nessun piano.

### 10. Risultato atteso
Documento approvabile.

### 11. Provider interessati
Tutti

### 12. File e componenti
docs/certification/live-plan.md

### 13. Contratti da rispettare
LIVE OFF; budget zero.

### 14. Attività
- Documento di piano
- Regola: nessun provider può essere dichiarato certificato LIVE senza la propria certificazione read-only precedente (RC-P01…P08); Betfair Italia resta condizionata a RC-H14 tramite RC-P02

### 15. Attività escluse
Qualsiasi esecuzione.

### 16. Dipendenze
RC-P01, RC-P02, RC-P03, RC-P04, RC-P05, RC-P06, RC-P07, RC-P08, RC-O01, RC-R02 (tutte le schede B incluse tramite queste).

### 17. Prerequisiti
Approvazione esplicita del proprietario e budget (oggi zero).

### 18. Rischi
N/A.

### 19. Compatibilità retroattiva
N/A.

### 20. Dati e configurazioni
N/A.

### 21. Test unitari
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 22. Test di integrazione
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 23. Test di regressione
- T-P10-01: Revisione indipendente del piano → atteso: APPROVED
- T-P10-02: Verifica nel piano: ogni provider candidato al LIVE ha la propria certificazione read-only PASS (Betfair Italia: RC-P02 dopo RC-H14) → atteso: nessun provider senza read-only proprio nel piano LIVE
- T-P10-03: Checklist LIVE: kill switch, limiti, L4 PASS, budget approvato → atteso: tutti i prerequisiti verificati; NESSUNA esecuzione in questa fase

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

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
N/A. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- Piano approvato

### 35. Evidenze richieste
Documento. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Budget zero; LIVE non autorizzato.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Eventuale futura operatività.
