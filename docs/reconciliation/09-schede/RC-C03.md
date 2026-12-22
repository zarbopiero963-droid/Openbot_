# RC-C03 — Serializzazione settlement/recovery e limiti N3/N4 (R7)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-C03

### 2. Titolo
Serializzazione settlement/recovery e limiti N3/N4 (R7)

### 3. Fase
C — Database, persistenza e recovery

### 4. Priorità
P2 · Classe: OBBLIGATORIO

### 5. Obiettivo
Serializzare sotto lo stesso lock ordini il settlement e la recovery delle righe REAL PENDING con id esterno; definire la politica dei marcatori recovered_at (N4) e del backfill status_message (N3).

### 6. Motivazione
R7 LOW residuo (ultima scrittura vince), N3/N4 limiti documentati in #4 c34.

### 7. Requisiti di origine
D-R7, D-N3, D-N4

### 8. Stato attuale (main 4a9feba)
Settlement senza lock su alcune letture; marcatore read-only permanente; downgrade ignora il marcatore.

### 9. Problema da risolvere
Corse rare tra settlement e recovery.

### 10. Risultato atteso
Lock unico; test di concorrenza; decisione documentata su N3/N4.

### 11. Provider interessati
BetDEX, 4casters/Golazo

### 12. File e componenti
src/execution/SettlementService.ts, src/execution/OrderReconciliationService.ts, src/storage/index.ts

### 13. Contratti da rispettare
R1 opzione A (recovery read-only).

### 14. Attività
- withOrderExecutionLock nel settlement
- Test due processi
- Documento decisione N3/N4

### 15. Attività escluse
Nuove capability.

### 16. Dipendenze
RC-C01.

### 17. Prerequisiti
Nessuno.

### 18. Rischi
Contesa lock: misurare latenza.

### 19. Compatibilità retroattiva
Invariata.

### 20. Dati e configurazioni
Nessuna migrazione salvo decisione N4.

### 21. Test unitari
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 22. Test di integrazione
- T-C03-01: Settlement e recovery simultanei sulla stessa riga → atteso: stato finale deterministico, 1 sola transizione per evento

### 23. Test di regressione
- T-C03-02: E03 → atteso: PASS

### 24. Test negativi
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 25. Test di sicurezza
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 26. Test SIM
N/A.

### 27. Sandbox
N/A.

### 28. REAL read-only
N/A.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Test cross-process su artefatto isolato. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- 0 transizioni perse in 1000 iterazioni di stress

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
RC-O01.

## Follow-up integrati

Voci aggiunte dalla PR di RC-C01; fanno parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-C01-C** — Eventi dei timer di cancellazione scritti fuori dal lock. Test: T-C03-FU-01.
- **FU-R02-C** — Ordine chiuso dal settlement con quantità abbinata assente (aggiunto dalla PR di RC-R02). Test: T-C03-FU-02.
- **FU-R02-E** — Magic Markets: ordine aperto che diventa LAPSED quando la lettura fallisce (aggiunto dalla PR di RC-R02). Test: T-C03-FU-03.
- **FU-C02-A** — Riga REAL con residuo aperto che la casa non restituisce più: segnalarla e renderla risolvibile (aggiunto dalla PR di RC-C02). Test: T-C03-FU-04.
- **FU-C02-B** — 96EX: ordine abbinato e liquidato ad app chiusa, senza parte abbinata all'ultima lettura (aggiunto dalla PR di RC-C02). Test: T-C03-FU-05.

## Attuazione (22/12/2026, DT-021)

- Il settlement scrive in un solo punto, sotto il lock degli ordini: ricarica la riga e non scrive se è cambiata dopo la sua lettura. Al ciclo successivo decide di nuovo. Risultato e quantità sono una sola scrittura.
- Anche gli eventi delle richieste ai provider passano dal lock. Una cancellazione attende al massimo 250 ms, poi parte.
- N3 e N4: limiti accettati, nessuna migrazione.
- Latenza misurata sul codice compilato, 1000 iterazioni: la coppia settlement e recovery più lenta ha richiesto da 56 a 99 ms secondo l'esecuzione, con un database quasi vuoto. Ogni scrittura ricarica il file, quindi il tempo cresce con il database (revisione #106: 20 righe su 11,8 MB in 1565 ms, contro 622 ms prima). Per questo una riga senza novità non è più riscritta.
- Componenti in più rispetto al punto 12, per i follow-up integrati: adattatori Magic Markets, 96EX, 4casters e Betfair, `OrderResolutionService` e il pannello «Ordens a verificar».
- Fuori ambito: scritture diverse dagli ordini (FU-C03-A → RC-N02).
- Chiusura: PR #106, merge `cf5dfc9` (22/12/2026), giro 4 APPROVED su `05d47cc`; Agent37 69/69; post-merge PASS (rapporto c7956576056).
