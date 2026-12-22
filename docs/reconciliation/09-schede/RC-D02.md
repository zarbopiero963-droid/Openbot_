# RC-D02 — Snapshot SIM eseguibile BetDEX

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-D02

### 2. Titolo
Snapshot SIM eseguibile BetDEX

### 3. Fase
D — Simulatore e realismo

### 4. Priorità
P2 · Classe: OBBLIGATORIO

### 5. Obiettivo
Implementare getMarketData BetDEX con prezzi e liquidità reali dalla Integration API (oggi placeholder CLOSED, BetdexProvider.ts:235).

### 6. Motivazione
C-SIMSNAP: BetDEX SIM non supportato (fail-closed).

### 7. Requisiti di origine
C-SIMSNAP, A-E02

### 8. Stato attuale (main 4a9feba)
Placeholder.

### 9. Problema da risolvere
SIM BetDEX impossibile.

### 10. Risultato atteso
Snapshot con livelli e size documentati nell’OpenAPI.

### 11. Provider interessati
BetDEX

### 12. File e componenti
src/betdex/BetdexProvider.ts, src/betdex/BetdexApi.ts

### 13. Contratti da rispettare
Rate limit 5000 req/min (developers.betdex.com).

### 14. Attività
- Endpoint prezzi da OpenAPI v0.1
- Mapping market/outcome
- Test fixture

### 15. Attività escluse
Ordini.

### 16. Dipendenze
RC-D01 (pattern).

### 17. Prerequisiti
Conferma endpoint prezzi nell’OpenAPI (lettura verbatim).

### 18. Rischi
Endpoint prezzi non documentato: BLOCKED.

### 19. Compatibilità retroattiva
Nessuna.

### 20. Dati e configurazioni
Nessuna.

### 21. Test unitari
- T-D02-01: Fixture prezzi BetDEX → atteso: livelli con size

### 22. Test di integrazione
- T-D02-02: Ordine paper parziale → atteso: fill corretti

### 23. Test di regressione
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 24. Test negativi
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 25. Test di sicurezza
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 26. Test SIM
Sì.
- T-D02-02: Ordine paper parziale → atteso: fill corretti

### 27. Sandbox
Decisione del proprietario del 20/12/2026 (disposizione finale): nessuna spesa o volume di trading per il requisito di $500/settimana; autorizzate esclusivamente sandbox ufficiali gratuite, ove disponibili e consentite, senza fondi reali; altrimenti mock deterministici e SIM.

### 28. REAL read-only
CONDIZIONATO (RC-P05).

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Fixture su artefatto. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- Fixture 100% PASS

### 35. Evidenze richieste
Test. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Endpoint prezzi non documentato.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
SIM BetDEX.

## Attuazione (22/12/2026, DT-024)

- Prerequisito verificato: l'OpenAPI 0.1 documenta `GET /market-prices` (`side`, `outcomeId`, `price`, `amount`); le FAQ confermano che la quantità è la stake di chi punta a favore.
- `getMarketData` legge ogni volta il mercato (`GET /markets?ids=…`) e i prezzi (`GET /market-prices`) e restituisce tutti i livelli dei due lati, solo per l'esito dell'ordine.
- L'ordine paper è rifiutato se la partita non è una sola, il mercato è di un altro evento, non è aperto o non è in USDC, se mancano prezzi o quantità, o se una lettura fallisce.
- Non incluso: il ritardo degli ordini dal vivo (FU-D02-B).
- Chiusura: PR #109, merge `2263594` (22/12/2026), giro 2 APPROVED su `1a1650c`; Agent37 70/70; post-merge PASS (rapporto c7962576588).
