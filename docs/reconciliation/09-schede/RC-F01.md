# RC-F01 — Strategie: dati obsoleti, conflitti tra strategie, cooldown persistente (C-STALE-1, C-CONFL-1, C-COOL-1)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-F01

### 2. Titolo
Strategie: dati obsoleti, conflitti tra strategie, cooldown persistente (C-STALE-1, C-CONFL-1, C-COOL-1)

### 3. Fase
F — Motore strategie

### 4. Priorità
P1 · Classe: OBBLIGATORIO

### 5. Obiettivo
Bloccare segnali su dati Futodds più vecchi di una soglia, gestire strategie diverse sullo stesso mercato/selezione (anche lati opposti) e rendere il cooldown persistente al riavvio.

### 6. Motivazione
StrategyEngine.ts:46-210 cooldown in memoria (azzerato :59); nessun controllo età; idempotenza per strategia consente ordini concorrenti di strategie diverse.

### 7. Requisiti di origine
A-STR-01, C-STALE-1, C-CONFL-1, C-COOL-1

### 8. Stato attuale (main 4a9feba)
Vedi motivazione.

### 9. Problema da risolvere
Ordini su dati stantii o in conflitto.

### 10. Risultato atteso
Soglia età configurabile; politica conflitti (blocco/priorità) decisa dal proprietario; cooldown in DB.

### 11. Provider interessati
Tutti

### 12. File e componenti
src/strategies/StrategyEngine.ts, src/api/BotEngine.ts, src/storage/*

### 13. Contratti da rispettare
Idempotenza esistente.

### 14. Attività
- Età dato
- Politica conflitti
- Persistenza cooldown

### 15. Attività escluse
Dutching (RC-F02).

### 16. Dipendenze
RC-B04.

### 17. Prerequisiti
Decisione politica conflitti.

### 18. Rischi
Blocchi eccessivi: logging motivazioni.

### 19. Compatibilità retroattiva
Strategie esistenti invariate.

### 20. Dati e configurazioni
Migrazione additiva.

### 21. Test unitari
- T-F01-01: Dato vecchio → atteso: nessun segnale
- T-F01-02: Due strategie lati opposti stessa selezione → atteso: politica applicata

### 22. Test di integrazione
- T-F01-03: Cooldown dopo riavvio → atteso: rispettato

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
SIM su artefatto.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
- T-F01-03: Cooldown dopo riavvio → atteso: rispettato

### 34. Criteri di accettazione misurabili
- Tutti i casi PASS

### 35. Evidenze richieste
Test. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Decisione mancante.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Strategie contemporanee sicure.
