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
- Impostazioni commissioni per provider/account
- Età massima snapshot operativo di quote e liquidità: 5 s (approvata); non applicata a statistiche Futodds, pre-match e storici
- Timestamp assente o inattendibile: fail-closed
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
- T-D05-02: Snapshot operativo quote/liquidità con età 6 s (soglia 5 s) → atteso: REJECTED [SOGLIA APPROVATA dal proprietario il 20/12/2026; non modificabile autonomamente; non PASS prima dell’esecuzione]
- T-D05-03: Snapshot operativo con età 4 s e requisiti soddisfatti → atteso: accettato [SOGLIA APPROVATA dal proprietario il 20/12/2026; non modificabile autonomamente; non PASS prima dell’esecuzione]
- T-D05-04: Snapshot operativo con età esattamente 5 s → atteso: accettato (limite incluso: età massima 5 s) [SOGLIA APPROVATA dal proprietario il 20/12/2026; non modificabile autonomamente; non PASS prima dell’esecuzione]
- T-D05-05: Snapshot con timestamp assente o non attendibile (futuro, non parsabile) → atteso: REJECTED fail-closed
- T-D05-06: Statistiche Futodds, dati pre-match e storici più vecchi di 5 s → atteso: soglia NON applicata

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
Fixture. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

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

### Follow-up integrati (registro 18)

Voce aggiunta dalla PR di RC-D01; fa parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-D01-D** — Magic Markets: età misurata dalla lettura, con il ritardo della casa; `updated_ts` ha una regola a parte. Test: T-D05-FU-01.

Voce aggiunta dalla PR di RC-D02, con le stesse regole.

- **FU-D02-B** — BetDEX: ritardo degli ordini dal vivo (`inPlayDelay`) nella simulazione. Test: T-D05-FU-02.

Voce aggiunta dalla PR di RC-D03, con le stesse regole.

- **FU-D03-D** — 4casters/Golazo: ritardo dal vivo (`liveDelayMs`) e minimo del book nella simulazione. Test: T-D05-FU-03.

Voce aggiunta dalla PR di RC-D04, con le stesse regole.

- **FU-D04-C** — 96EX e Betional: ritardo degli ordini dal vivo (`betDelay`, `inPlayDelayMs`) e stake minimo nella simulazione. Test: T-D05-FU-04.

## Attuazione (22/12/2026, DT-027)

- **Commissioni:** valore manuale per conto; quello della casa, già esistente, resta il predefinito di ogni conto. L'ordine simulato conserva il conto con cui è stato fatto. Conto distinto per BetDEX, 4casters e Golazo; per le altre case vale quello della casa (FU-D05-C).
- **Età dei prezzi:** massimo 5 s, limite incluso. Senza un orario leggibile, o con un orario futuro, l'ordine paper è rifiutato. La soglia vale solo per quote e quantità.
- **Ritardo dal vivo:** l'ordine aspetta il ritardo pubblicato dalla casa e si abbina sui prezzi riletti dopo. Un ritardo non leggibile o oltre 30 s porta al rifiuto. 96EX e Magic Markets non lo pubblicano: l'ordine lo segnala (FU-D05-A, FU-D05-B).
- **Latenza:** attesa fissa scelta dall'utente, da 0 (predefinita) a 10 s, sommata al ritardo della casa.
- **Fila:** il lock degli ordini va a chi l'ha chiesto prima; con il bot fermato l'ordine ancora in coda e gli altri del ciclo non partono; in SIM i segnali non eseguiti entro 30 s passano per primi al ciclo successivo.
- **Minimi:** stake minimo di Betional e 96EX; su 4casters e Golazo se la controparte rischierebbe meno di 10 USD sull'intero ordine, il resto non resta nel book.
- Nessuna migrazione del database: i campi nuovi sono facoltativi. L'invio degli ordini reali non cambia.
- Chiusura: PR #112, merge `75c733b` (22/12/2026), giro 3 APPROVED su `d864c53`; Agent37 70/70; post-merge PASS (rapporto c7967730896).
