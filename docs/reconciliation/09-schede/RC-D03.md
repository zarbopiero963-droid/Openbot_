# RC-D03 — Snapshot SIM eseguibile 4casters/Golazo (orderbook v2)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-D03

### 2. Titolo
Snapshot SIM eseguibile 4casters/Golazo (orderbook v2)

### 3. Fase
D — Simulatore e realismo

### 4. Priorità
P2 · Classe: OBBLIGATORIO

### 5. Obiettivo
Implementare getMarketData con GET /exchange/v2/getOrderbook (docs.4casters.io) per 4casters e Golazo con account separati.

### 6. Motivazione
C-SIMSNAP: placeholder (FourcastersProvider.ts:206).

### 7. Requisiti di origine
C-SIMSNAP, A-E02

### 8. Stato attuale (main 4a9feba)
Placeholder.

### 9. Problema da risolvere
SIM impossibile.

### 10. Risultato atteso
Livelli orderbook con size.

### 11. Provider interessati
4casters, Golazo

### 12. File e componenti
src/fourcasters/*

### 13. Contratti da rispettare
Isolamento account Golazo/4casters.

### 14. Attività
- Client orderbook v2
- Mapping
- Test fixture

### 15. Attività escluse
Ordini.

### 16. Dipendenze
RC-D02.

### 17. Prerequisiti
Host API Golazo da confermare (NON VERIFICATO).

### 18. Rischi
Golazo su host diverso.

### 19. Compatibilità retroattiva
Nessuna.

### 20. Dati e configurazioni
Nessuna.

### 21. Test unitari
- T-D03-01: Fixture orderbook → atteso: livelli

### 22. Test di integrazione
- T-D03-02: Ordine paper → atteso: fill

### 23. Test di regressione
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 24. Test negativi
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 25. Test di sicurezza
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 26. Test SIM
Sì.
- T-D03-02: Ordine paper → atteso: fill

### 27. Sandbox
Nessuna sandbox (solo Production nell’OpenAPI).

### 28. REAL read-only
CONDIZIONATO (RC-P07/P08).

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Fixture. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- Fixture PASS

### 35. Evidenze richieste
Test. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Host Golazo ignoto.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
SIM 4casters/Golazo.

## Attuazione (22/12/2026, DT-025)

- `getMarketData` legge ogni volta il gioco principale (`GET /exchange/getSingleOrderbook`), che dice quale gioco ha il mercato, e le sue offerte (`GET /exchange/v2/getOrderbook`). Vale per 4casters e Golazo, ciascuna con la propria chiave.
- Un'offerta conta solo se indica lo stesso gioco, mercato, linea e lato della lista in cui si trova; le offerte proprie e di prova sono escluse.
- L'ordine paper è rifiutato se la partita non è una sola, il mercato non è aperto, mancano le offerte, l'handicap è dal vivo o una lettura fallisce.
- Prerequisito «host API Golazo»: non verificato qui (G-08, RC-H13). Il codice usa l'host che l'app usa già per Golazo; nessuna nuova equivalenza è dichiarata.
- Non inclusi: ritardo dal vivo e minimo del book (FU-D03-D), arrotondamento del prezzo del segnale (FU-D03-B).
- Chiusura: PR #110, merge `d9c0597` (22/12/2026), giro 2 APPROVED su `417de6f`; Agent37 70/70; post-merge PASS (rapporto c7963706203).
