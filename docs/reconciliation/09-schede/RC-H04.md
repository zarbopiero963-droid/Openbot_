# RC-H04 — 4casters/Golazo: lista vuota del lookup non equivale a REJECTED (D-AMB-4)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-H04

### 2. Titolo
4casters/Golazo: lista vuota del lookup non equivale a REJECTED (D-AMB-4)

### 3. Fase
H — Integrazione specifica provider

### 4. Priorità
P0 · Classe: OBBLIGATORIO

### 5. Obiettivo
Eliminare il percorso che classifica come REJECTED un esito ambiguo di placement su 4casters, Golazo e aggiungere lookup read-only prima di qualsiasi nuovo invio.

### 6. Motivazione
D-AMB-4 (src/fourcasters/FourcastersProvider.ts:415-436): status 0/≥500 → attesa 2 s e betsByReference; lista vuota → REJECTED. Docs: userReference non dichiarato univoco; il lookup è per gameID.

### 7. Requisiti di origine
A-GOV-04, D-AMB-4

### 8. Stato attuale (main 4a9feba)
src/fourcasters/FourcastersProvider.ts:415-436

### 9. Problema da risolvere
Possibile doppio ordine reale dopo esito ambiguo.

### 10. Risultato atteso
Esito ambiguo → UNKNOWN con reference stabile; riconciliazione read-only; nessun retry cieco.

### 11. Provider interessati
4casters, Golazo

### 12. File e componenti
src/fourcasters/FourcastersProvider.ts, tests/4casters/*

### 13. Contratti da rispettare
RC-G01; R1 opzione A.

### 14. Attività
- Lista vuota → UNKNOWN con nuovi tentativi read-only temporizzati
- Considerare il ritardo di matching live 0,5–10 s (docs)
- Verifica identità completa sui match

### 15. Attività escluse
Nuove capability (open/history).

### 16. Dipendenze
RC-G01.

### 17. Prerequisiti
Nessuno.

### 18. Rischi
Lookup non disponibile → UNKNOWN permanente (fail-closed, procedura operatore).

### 19. Compatibilità retroattiva
Nessuna migrazione.

### 20. Dati e configurazioni
Nessuna.

### 21. Test unitari
- T-H04-01: Errore di trasporto dopo invio → atteso: UNKNOWN, nessun secondo invio
- T-H04-02: Risposta ok con id → atteso: ACCEPTED/UNMATCHED come oggi

### 22. Test di integrazione
- T-H04-04: Risposta persa dopo invio (mock) → atteso: UNKNOWN, riconciliato al lookup

### 23. Test di regressione
- T-H04-05: Suite provider → atteso: PASS

### 24. Test negativi
- T-H04-03: Lookup restituisce lista vuota → atteso: UNKNOWN (non REJECTED) salvo prova documentata

### 25. Test di sicurezza
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 26. Test SIM
SIM non toccato.

### 27. Sandbox
Nessuna sandbox (OpenAPI: solo Production).

### 28. REAL read-only
CONDIZIONATO: lookup read-only su account utente autorizzato (RC-P*).

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Mock su artefatto isolato. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- 0 secondi invii negli scenari di fault injection
- 100% esiti ambigui → UNKNOWN

### 35. Evidenze richieste
Test, CI, Agent37. Report §10 AGENTS.md con livello di evidenza per capability.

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
Sicurezza ordini del provider; prerequisito certificazione.
