# RC-D01 — Snapshot SIM eseguibile Magic Markets (difetto getMarketData)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-D01

### 2. Titolo
Snapshot SIM eseguibile Magic Markets (difetto getMarketData)

### 3. Fase
D — Simulatore e realismo

### 4. Priorità
P1 · Classe: OBBLIGATORIO

### 5. Obiettivo
Correggere MagicMarketsProvider.getMarketData perché risolva l’evento corretto dal marketId e fornisca prezzo e size eseguibile (effective.max) per selezione.

### 6. Motivazione
Difetto aperto PR #11 (thread segnato risolto, CodeRabbit non conferma): MagicMarketsProvider.ts:111 usa il segmento sport come id evento Futodds e restituisce il primo mercato; nessuna size. Fonte ufficiale: price_list.effective.max = stake disponibile (llms-full.txt, 19/12/2026).

### 7. Requisiti di origine
D-MAG-1, C-SIMSNAP, A-E02

### 8. Stato attuale (main 4a9feba)
SIM Magic oggi fail-closed per assenza di liquidità.

### 9. Problema da risolvere
Mercato errato o assente in SIM.

### 10. Risultato atteso
Snapshot con id mercato coerente, back/lay disponibili come livelli con size, timestamp lettura.

### 11. Provider interessati
Magic Markets

### 12. File e componenti
src/magicmarkets/MagicMarketsProvider.ts, src/magicmarkets/MagicApi.ts, tests/magicmarkets/*

### 13. Contratti da rispettare
SimulationOrderAdapter: livelli validi o REJECTED; nessuna liquidità inventata (learning CodeRabbit).

### 14. Attività
- Parsing marketId sport|magicEventId|betType
- Lettura offers per evento e mapping price_list
- Livelli multipli se presenti; altrimenti top-of-book dichiarato
- Test con fixture conformi alla spec v2

### 15. Attività escluse
Ordini reali.

### 16. Dipendenze
RC-B03.

### 17. Prerequisiti
Nessuno.

### 18. Rischi
Ritardo dati fino ~4 s (docs): documentare nel modello SIM.

### 19. Compatibilità retroattiva
Nessuna.

### 20. Dati e configurazioni
Nessuna.

### 21. Test unitari
- T-D01-01: getMarketData("fb|123|ml") → atteso: evento 123, selezioni con size
- T-D01-02: price_list vuoto → atteso: REJECTED in SIM (fail-closed)

### 22. Test di integrazione
- T-D01-04: Ordine paper Magic con size 50 e stake 80 → atteso: parziale 50, residuo 30

### 23. Test di regressione
- T-D01-03: Test SIM esistenti → atteso: PASS

### 24. Test negativi
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 25. Test di sicurezza
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 26. Test SIM
Sì: fixture deterministiche.
- T-D01-04: Ordine paper Magic con size 50 e stake 80 → atteso: parziale 50, residuo 30

### 27. Sandbox
Nessuna sandbox ufficiale (NOT FOUND).

### 28. REAL read-only
Lettura offers con API key dell’utente inserita in app: CONDIZIONATA (RC-P06).

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Matcher SIM su artefatto isolato con fixture. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- Mapping corretto 100% fixture
- Nessuna size inventata

### 35. Evidenze richieste
Test, CI. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Decisione del proprietario del 20/12/2026 (disposizione finale): Magic Markets: funzionalità tecniche e simulazione offline mantenute; nessuna automazione su account reali in contrasto con ToS 27.1 e 5.7; verifica o autorizzazione ufficiale richiesta prima della certificazione REAL.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
SIM Magic attendibile (top-of-book o profondità reale).

## Attuazione (22/12/2026, DT-023)

- `getMarketData` legge ogni volta `GET /v2/offers/` per un solo mercato e restituisce tutti i livelli con quantità in USDT. Senza partita collegata, offerta, quantità leggibile o risposta, l'ordine paper è rifiutato.
- L'esempio «fb|123|ml» di T-D01-01 non ha un lato (`for` o `against`): il test usa `for,h`, e un tipo senza lato è rifiutato.
- Estensioni dichiarate (§13.2), senza le quali i prezzi della simulazione sarebbero stati sbagliati:
  - il simulatore abbinava un BACK ai prezzi LAY e viceversa, per tutte le case;
  - il prezzo di `against` era letto come quota LAY;
  - il LAY reale su Magic ora è rifiutato prima dell'invio, perché quota e stake non erano convertite (FU-D01-A);
  - la griglia dei risultati si chiede sempre per il lato `for`.
- Dopo la revisione (giro 1): un LAY reale di una versione precedente si chiude solo con il risultato della casa, o con quello dichiarato dall'operatore (giro 2); il LAY reale è fermato prima di scrivere una riga nello storico.
- Chiusura: PR #108, merge `19587f8` (22/12/2026), giro 3 APPROVED su `ad1ddee`; Agent37 69/69; post-merge PASS (rapporto c7961192536).
