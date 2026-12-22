# RC-C02 — R4 — Quantità abbinata nelle righe REAL (Issue #15)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-C02 (scheda esistente: Issue #15)

### 2. Titolo
R4 — Quantità abbinata nelle righe REAL (Issue #15)

### 3. Fase
C — Database, persistenza e recovery

### 4. Priorità
P1 · Classe: OBBLIGATORIO

### 5. Obiettivo
Persistire separatamente quantità richiesta, abbinata, cancellata e residua per gli ordini REAL e usarle in statistiche, ROI ed esposizione.

### 6. Motivazione
R4 MEDIUM: stake richiesto al posto della quantità abbinata (tabella R1–R8, #4 c7875450902).

### 7. Requisiti di origine
D-R4, #15

### 8. Stato attuale (main 4a9feba)
Come descritto in #15.

### 9. Problema da risolvere
Statistiche e ROI incoerenti.

### 10. Risultato atteso
Colonne additive e calcoli corretti; esposizione basata sulla quantità abbinata + residuo aperto.

### 11. Provider interessati
BetDEX, 4casters/Golazo (lookup esistenti), poi tutti

### 12. File e componenti
src/storage/migrations.ts, src/storage/index.ts, src/execution/SettlementService.ts, src/execution/betSettlementMath.ts, UI statistiche

### 13. Contratti da rispettare
Contratto quantità parziali E02/E03.

### 14. Attività
- Migrazione additiva con backup
- Aggiornamento recovery/settlement
- Statistiche

### 15. Attività escluse
Contabilità completa (RC-L01).

### 16. Dipendenze
RC-C01.

### 17. Prerequisiti
Nessuno.

### 18. Rischi
Righe storiche senza dati: marcate "quantità non nota".

### 19. Compatibilità retroattiva
Righe esistenti preservate.

### 20. Dati e configurazioni
Backup verificato.

### 21. Test unitari
- T-C02-01: Parziale 5/8 REAL → atteso: matched=5, residuo=3, ROI su 5

### 22. Test di integrazione
- T-C02-03: Migrazione DB legacy → atteso: dati preservati

### 23. Test di regressione
- T-C02-02: Settlement E03 → atteso: PASS

### 24. Test negativi
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 25. Test di sicurezza
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 26. Test SIM
SIM già separa le quantità (simulation_execution_details).

### 27. Sandbox
N/A.

### 28. REAL read-only
N/A.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Upgrade DB di prova. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- Statistiche coerenti in 100% dei casi di test

### 35. Evidenze richieste
Test, CI. Report §10 AGENTS.md con livello di evidenza per capability.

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
RC-L01.

### Follow-up integrati (registro 18, 21/12/2026)

Estensione dichiarata dalla PR straordinaria di riconciliazione dei follow-up (DT-006). Le voci sono parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-H02-C** — Ordine Betional adottato dal lookup e parzialmente abbinato: la riga ACCEPTED deve portare quantità abbinata e residuo aperto separati, con esposizione = abbinato + residuo aperto, coerente dopo il riavvio (o-6 della revisione #86 giro 2). Test: T-C02-FU-01.
- **FU-R01-D** — Ordine Magic Markets `partial_void` con parte abbinata: `classifyMagicOrder` lo classifica VOIDED e il refresh di liquidazione lo applica anche alle righe ACCEPTED recuperate da RC-R01, togliendo la parte abbinata dall'esposizione prima della liquidazione (o-1 della revisione #94 giro 1). Correggere la classificazione nel piazzamento, nel recupero e nel refresh, mantenendo l'esposizione abbinata fino alla liquidazione. Test: T-C02-FU-02.
- **FU-B04-A** — Le righe REAL hanno una sola quantità e una sola quota. Per un LAY abbinato in parte a una quota migliore il residuo aperto conta alla quota abbinata; per un ordine take_only con esito incerto conta la quota del segnale, non quella inviata. La riconciliazione aggiorna quota e quantità solo in SIM, quindi il valore resta errato fino alla liquidazione (O-1 della revisione #98 giro 1). L'esposizione usata dai limiti può quindi essere inferiore a quella reale. L'ordine stesso non supera mai il limite: l'adapter controlla il prezzo inviato. Test: T-C02-FU-03.
- **FU-B04-D** — Un ordine Betfair chiuso come LAPSED o CANCELLED dopo un abbinamento parziale ha matchedStake maggiore di zero, ma mapOrderSnapshotToStatus ignora la quantità: la riga diventa LAPSED o CANCELLED, con risultato 0, e la parte abbinata esce dall'esposizione e dalla perdita del giorno. 96EX gestisce già il caso (mapOfferState). Comportamento preesistente. Test: T-C02-FU-04.
- **FU-R02-D** — Esito chiuso al piazzamento salvato anche senza quantità abbinata, per Magic Markets, Betional, 4casters e Golazo (aggiunto dalla PR di RC-R02). Test: T-C02-FU-05.

## Attuazione (22/12/2026, DT-020)

- Migrazione 025, additiva e con backup verificato: `limit_odds` (prezzo inviato), `matched_stake`, `matched_odds`, `remaining_stake`. `stake` resta la quantità richiesta; la parte cancellata è la differenza. Le righe storiche restano senza quantità e contano per intero.
- I trigger dello storico di RC-C01 sono ricreati con le nuove colonne: ogni cambio di quantità è un evento.
- Non esisteva una pagina di statistiche: i totali e il ROI, sulla sola parte abbinata, sono nello storico, separati per SIM e REAL. Le righe liquidate senza quantità nota sono escluse e contate a parte.
- L'idempotenza e il numero degli invii non cambiano.
- Fuori ambito: quantità assente nel settlement (FU-R02-C) e lettura Magic fallita (FU-R02-E) → RC-C03. Nuovi: FU-C02-A e FU-C02-B → RC-C03, FU-C02-C → RC-M01.
- Chiusura: PR #105, merge `aecae35` (22/12/2026), giro 4 APPROVED su `466fc7e`; Agent37 69/69; post-merge PASS (rapporto c7951100027).
