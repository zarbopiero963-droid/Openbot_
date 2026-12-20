# RC-D05 — Commissioni per provider/account e guardia quote obsolete/latenza nel SIM

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-D05

### 2. Titolo
Commissioni per provider/account e guardia quote obsolete/latenza nel SIM

### 3. Fase
D — Simulatore e realismo

### 4. Priorità
P2 · Classe: OBBLIGATORIO

### 5. Obiettivo
Configurare commissioni per provider/account (manuale, nessuna acquisizione automatica) e rifiutare snapshot più vecchi di una soglia; modellare latenza configurabile.

### 6. Motivazione
C-COMM (#4 c16-19, c24); requisito §9 latenza/quote obsolete.

### 7. Requisiti di origine
C-COMM, A-E02

### 8. Stato attuale (main 4a9feba)
Commissione manuale singola; snapshot letto fresco con timeout 3 s (SimulationOrderAdapter.ts:8,72-84).

### 9. Problema da risolvere
P&L SIM non per provider.

### 10. Risultato atteso
Tabella commissioni per provider/account; soglia età.

### 11. Provider interessati
Tutti

### 12. File e componenti
src/execution/betSettlementMath.ts, src/execution/SimulationOrderAdapter.ts, settings

### 13. Contratti da rispettare
Commissione Magic 0% da ToS 11.1 (configurabile).

### 14. Attività
- Impostazioni per provider/account
- Soglia età snapshot
- Latenza simulata deterministica

### 15. Attività escluse
Fee reali da API.

### 16. Dipendenze
RC-D04.

### 17. Prerequisiti
Nessuno.

### 18. Rischi
Valori errati inseriti dall’utente: validazione.

### 19. Compatibilità retroattiva
Commissione esistente migrata come default.

### 20. Dati e configurazioni
Migrazione additiva.

### 21. Test unitari
- T-D05-01: Commissione 2% su vincita lorda 10,00 → atteso: P&L netto 9,80
- T-D05-02: Snapshot con età 6 s e soglia 5 s → atteso: REJECTED [SOGLIA PROPOSTA, da approvare dal proprietario (decisione 8): finché non approvata il test è BLOCKED]
- T-D05-03: Snapshot con età 4 s e soglia 5 s → atteso: accettato

### 22. Test di integrazione
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 23. Test di regressione
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 24. Test negativi
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 25. Test di sicurezza
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 26. Test SIM
Sì.

### 27. Sandbox
N/A.

### 28. REAL read-only
N/A.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Fixture.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- P&L corretto 100% casi

### 35. Evidenze richieste
Test. Report §10 AGENTS.md con livello di evidenza per capability.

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
SIM realistico per provider.
