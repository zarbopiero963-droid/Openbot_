# RC-D04 — Profondità multi-livello 96EX e Betional nel simulatore (C-DEPTH)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-D04

### 2. Titolo
Profondità multi-livello 96EX e Betional nel simulatore (C-DEPTH)

### 3. Fase
D — Simulatore e realismo

### 4. Priorità
P2 · Classe: OBBLIGATORIO

### 5. Obiettivo
Estendere l’ingest di 96EX (ex96Parser.ts:216-218) e Betional (betionalMarkets.ts:327-367) a più livelli se il sito li espone; altrimenti dichiarare top-of-book nel risultato SIM.

### 6. Motivazione
C-DEPTH: oggi top-of-book.

### 7. Requisiti di origine
C-DEPTH, A-E02

### 8. Stato attuale (main 4a9feba)
Top-of-book.

### 9. Problema da risolvere
Parziali sovrastimati/sottostimati.

### 10. Risultato atteso
Livelli multipli o flag topOfBookOnly visibile.

### 11. Provider interessati
96EX, Betional

### 12. File e componenti
src/ex96/ex96Parser.ts, src/betional/betionalMarkets.ts, src/execution/SimulationOrderAdapter.ts

### 13. Contratti da rispettare
Nessuna liquidità inventata.

### 14. Attività
- Analisi payload interni (sessione utente)
- Parser livelli
- Flag nel risultato SIM

### 15. Attività escluse
Ordini.

### 16. Dipendenze
RC-D03.

### 17. Prerequisiti
Terms 96EX non verificati (BLOCKED per REAL, non per SIM con fixture).

### 18. Rischi
Payload interni non documentati: change detector (RC-G04).

### 19. Compatibilità retroattiva
Nessuna.

### 20. Dati e configurazioni
Nessuna.

### 21. Test unitari
- T-D04-01: Fixture multi-livello → atteso: livelli ordinati

### 22. Test di integrazione
- T-D04-02: Ordine che attraversa 2 livelli → atteso: fill su 2 livelli

### 23. Test di regressione
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 24. Test negativi
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 25. Test di sicurezza
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 26. Test SIM
Sì.
- T-D04-02: Ordine che attraversa 2 livelli → atteso: fill su 2 livelli

### 27. Sandbox
N/A.

### 28. REAL read-only
CONDIZIONATO.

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
Payload di profondità multi-livello 96EX/Betional non disponibile: il SIM resta top-of-book e la capability è dichiarata BLOCKED. Decisione del proprietario del 20/12/2026: 96EX: termini e documentazione da verificare, REAL BLOCKED; Betional: REAL BLOCKED fino all’autorizzazione dell’operatore (T&C 7.3).

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
SIM 96EX/Betional più realistico.

### Follow-up integrati (registro 18)

Voce aggiunta dalla PR di RC-D01; fa parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-D01-B** — Ordini paper su Betional rifiutati perché l'id della casa non è quello della partita. Test: T-D04-FU-01.

## Attuazione (22/12/2026, DT-026)

- `getMarketData` di 96EX e Betional restituisce tutti i livelli pubblicati, dal migliore. Il flag `topOfBookOnly` non serve: entrambe le case pubblicano già più livelli nei dati che l'app legge.
- Un livello senza quota o quantità non conta; una quota ripetuta conta una volta, con la quantità minore.
- Se la risposta non dice lo stato del mercato, l'ordine paper è rifiutato. Prima lo stato mancante valeva «aperto».
- Betional: lettura nuova a ogni ordine e id della partita Futodds nello snapshot (FU-D01-B). Prima ogni ordine paper su una partita collegata era rifiutato.
- 96EX: prezzi ricevuti da non più di 8 secondi, come prima; la guardia sulle quote vecchie è di RC-D05.
- Il segnale e l'invio degli ordini reali non cambiano.
- Fixture costruite sulla forma che il codice già leggeva, non su risposte reali (FU-D04-A, FU-D04-B, BLOCKED).
- Chiusura: PR #111, merge `71d1940` (22/12/2026), giro 2 APPROVED su `07470df`; Agent37 70/70; post-merge PASS (rapporto c7964759951).
