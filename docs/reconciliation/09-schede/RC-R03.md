# RC-R03 — Windows: diagnosi dell’instabilità dell’installer NSIS 0.1.0 (0xC0000005) in windows-install-smoke (FU-CI-NSIS)

Scheda derivata dal censimento dei follow-up (mandato operativo supplementare del proprietario del 21/12/2026, §9: creazione autorizzata delle schede tecniche necessarie). Numerazione 1–62 e schede RC-NP invariate. LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-R03

### 2. Titolo
Windows: diagnosi dell’instabilità dell’installer NSIS 0.1.0 (0xC0000005) in windows-install-smoke (FU-CI-NSIS)

### 3. Fase
R — Follow-up consolidati

### 4. Priorità
P2 · Classe: OBBLIGATORIO

### 5. Obiettivo
Determinare con evidenze riproducibili la causa del crash dell’installer NSIS 0.1.0 (codice −1073741819, 0xC0000005) nel passo «Install 0.1.0 and upgrade to 0.1.1» e correggerla senza indebolire il job.

### 6. Motivazione
FU-CI-NSIS: 5 occorrenze su 161 run «Windows packages» (15/12: 49512431077, 49514776216, 49562850662; 21/12: 50746825986 tentativo 1, 50751818084 tentativo 1 post-merge su main). Ogni occorrenza fa fallire un gate obbligatorio e richiede un rerun, che rischia di nascondere regressioni reali.

### 7. Requisiti di origine
AGENTS.md §9, §13.2 (diagnosi dell’instabilità CI), FU-CI-NSIS

### 8. Stato attuale (main 6798f02)
`.github/workflows/*` windows-install-smoke: installazione silenziosa 0.1.0 seguita da aggiornamento a 0.1.1; il crash avviene prima dell’esecuzione del codice OpenBot.

### 9. Problema da risolvere
Gate Windows non deterministico.

### 10. Risultato atteso
Causa documentata con evidenze (event log, eventuale dump, file di log NSIS) e correzione verificata su un numero di ripetizioni statisticamente significativo; nessun retry automatico aggiunto al job.

### 11. Provider interessati
N/A (packaging Windows)

### 12. File e componenti
.github/workflows/*, configurazione electron-builder/NSIS, script di smoke test

### 13. Contratti da rispettare
Nessun indebolimento dei controlli di installazione, aggiornamento, avvio, chiusura ordinata, istanza singola e disinstallazione.

### 14. Attività
- Workflow diagnostico separato (manuale) che ripete l’installazione e l’aggiornamento N volte su windows-latest raccogliendo event log Application, codice di uscita e log NSIS
- Analisi della causa (es. interferenza con processi residui, antivirus, file in uso, plugin NSIS) e confronto fra tentativi riusciti e falliti
- Correzione minima della causa, se interna al progetto; se esterna (runner), evidenza documentata e mitigazione approvata senza retry cieco
- Test di installazione pulita, aggiornamento, disinstallazione e persistenza dei dati sull’artefatto finale

### 15. Attività escluse
Modifiche funzionali dell’applicazione.

### 16. Dipendenze
Nessuna.

### 17. Prerequisiti
Nessuno.

### 18. Rischi
Causa nel runner GitHub non correggibile dal progetto: documentare, mantenere il job invariato e registrare il rischio residuo (eventuale decisione §13.7 se serve accettarlo).

### 19. Compatibilità retroattiva
Aggiornamento da 0.1.0 a 0.1.1 e dati utente preservati: invariati.

### 20. Dati e configurazioni
Nessuna.

### 21. Test unitari
- T-R03-01: workflow diagnostico con N ≥ 100 cicli install/upgrade → tasso di crash misurato e log raccolti

### 22. Test di integrazione
- T-R03-02: dopo la correzione, N ≥ 100 cicli → 0 crash

### 23. Test di regressione
- T-R03-03: windows-install-smoke invariato (stessi passi e asserzioni) → PASS su 3 run consecutivi al primo tentativo

### 24. Test negativi
- T-R03-04: nessun retry automatico introdotto nei job obbligatori (verifica statica del workflow)

### 25. Test di sicurezza
Nessun test di questa categoria per la scheda.

### 26. Test SIM
SIM non toccato.

### 27. Sandbox
Non applicabile.

### 28. REAL read-only
Non applicabile.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Non richiesto (solo Windows); motivazione nel report.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
T-R03-05: disinstallazione e reinstallazione con dati utente esistenti → dati preservati.

### 34. Criteri di accettazione misurabili
- causa documentata con evidenze
- 0 crash su ≥ 100 cicli dopo la correzione
- 0 retry automatici aggiunti

### 35. Evidenze richieste
Run diagnostici, log sanificati, CI. Report §10.

### 36. Condizioni di blocco
Runner Windows non disponibile → BLOCKED.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; follow-up nuovi registrati in `18-follow-up-register.md` (AGENTS.md §14); una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), chiusura dell’issue, aggiornamento Issue #4, del registro dei follow-up e del conteggio con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Gate Windows deterministico per tutte le PR successive.
