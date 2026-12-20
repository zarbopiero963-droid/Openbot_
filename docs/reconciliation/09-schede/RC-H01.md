# RC-H01 — Betfair: stop agli invii multipli (endpoint e trasporti), nessun esito senza betId, customerRef stabile (D-AMB-3, D-AMB-6, I-05)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-H01

### 2. Titolo
Betfair: stop agli invii multipli (endpoint e trasporti), nessun esito senza betId, customerRef stabile (D-AMB-3, D-AMB-6, I-05)

### 3. Fase
H — Integrazione specifica provider

### 4. Priorità
P0 · Classe: OBBLIGATORIO

### 5. Obiettivo
Eliminare il percorso che classifica come REJECTED un esito ambiguo di placement su Betfair internazionale/Brasile e aggiungere lookup read-only prima di qualsiasi nuovo invio.

### 6. Motivazione
D-AMB-3 (src/betfair/BetfairApiExecutor.ts:440-483 e :152-174): per lo stesso ordine vengono tentati in sequenza fino a 5 endpoint di placement (4 solo per il sito BR: etx-json-rpc-place, etx-json-rpc-placeOrders, etx-placeOrders-rest, etx-json-rpc-aping; 1 globale: ero-global-placeOrders) e ogni tentativo passa da fetchWithSession, che su esito !ok ripete la STESSA POST su fino a 3 trasporti (Chrome esterno :157-159, pagina :168-170, partizione :173): fino a 15 POST (BR) o 3 (internazionale) per un solo ordine, anche dopo un timeout successivo all’accettazione lato server. D-AMB-6 (:496-527): l’esito viene promosso ad ACCEPTED/UNMATCHED anche senza betId ("Ordem enviada — betId pendente"), contro AGENTS.md §4.

### 7. Requisiti di origine
A-GOV-04, D-AMB-3, D-AMB-6, I-05

### 8. Stato attuale (main 4a9feba)
src/betfair/BetfairApiExecutor.ts:152-174 (fetchWithSession, 3 trasporti), :440-483 (5 endpoint), :483-527 (ciclo e promozione senza betId).

### 9. Problema da risolvere
Possibile doppio ordine reale dopo esito ambiguo.

### 10. Risultato atteso
Esito ambiguo → UNKNOWN con reference stabile; riconciliazione read-only; nessun retry cieco.

### 11. Provider interessati
Betfair internazionale/Brasile

### 12. File e componenti
src/betfair/BetfairApiExecutor.ts (placeOrder e fetchWithSession), src/betfair/BetfairProvider.ts, tests/betfair/*

### 13. Contratti da rispettare
RC-G01; R1 opzione A.

### 14. Attività
- Per le POST mutative: un solo trasporto per invio; nessun fallback di trasporto dopo che la richiesta può essere stata ricevuta (fetchWithSession resta invariato per le letture)
- Interrompere la catena di endpoint dopo il primo invio con esito incerto; endpoint successivi ammessi solo se l’errore precedente prova il mancato invio (es. errore di costruzione richiesta, sessione assente prima dell’invio)
- Esito senza betId → PENDING/UNKNOWN, mai ACCEPTED/UNMATCHED
- customerRef stabile derivato dal clientReference (I-05)
- Lookup read-only per customerRef tramite endpoint interno della sessione utente se disponibile, altrimenti UNKNOWN
- Documentare quali errori sono pre-invio (sicuri) e quali post-invio

### 15. Attività escluse
Nuove capability (open/history).

### 16. Dipendenze
RC-G01.

### 17. Prerequisiti
RC-B01 (geolocalizzazione) completata.

### 18. Rischi
Lookup non disponibile → UNKNOWN permanente (fail-closed, procedura operatore).

### 19. Compatibilità retroattiva
Nessuna migrazione.

### 20. Dati e configurazioni
Nessuna.

### 21. Test unitari
- T-H01-01: Primo trasporto con timeout su POST di placement → atteso: UNKNOWN; 0 POST sugli altri trasporti (spy per trasporto)
- T-H01-02: Primo endpoint con esito non ok post-invio (sito BR) → atteso: UNKNOWN; 0 POST sugli altri 4 endpoint
- T-H01-03: Risposta ok senza betId → atteso: PENDING/UNKNOWN, mai ACCEPTED/UNMATCHED
- T-H01-04: Errore pre-invio provato (sessione assente) → atteso: fallback consentito e registrato
- T-H01-05: Matrice 5 endpoint × 3 trasporti (15 combinazioni) con esito incerto sul primo invio → atteso: esattamente 1 trasmissione per ordine in ognuna delle 15 combinazioni
- T-H01-06: Errore HTTP 5xx dopo l’invio → atteso: UNKNOWN, nessun nuovo invio automatico
- T-H01-07: Mancanza di conferma (risposta vuota o non interpretabile) → atteso: UNKNOWN, mai ACCEPTED

### 22. Test di integrazione
- T-H01-08: Risposta persa dopo l’accettazione lato server (mock) su ciascuno dei 3 trasporti → atteso: esattamente 1 POST totale per ordine; stato UNKNOWN
- T-H01-11: Crash del processo durante l’invio, poi riavvio → atteso: ordine UNKNOWN/PENDING riconciliato read-only; 0 reinvii; 0 ordini duplicati

### 23. Test di regressione
- T-H01-10: Letture tramite fetchWithSession (saldo, mercati) → atteso: fallback di trasporto invariato e PASS

### 24. Test negativi
- T-H01-09: Lookup per customerRef non disponibile → atteso: UNKNOWN (fail-closed), nessun reinvio

### 25. Test di sicurezza
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 26. Test SIM
SIM non toccato.

### 27. Sandbox
Nessuna sandbox ufficiale trovata (19/12/2026). Docs ufficiali Betfair HTTP 403 (BLOCKED).

### 28. REAL read-only
CONDIZIONATO: lookup read-only su account utente autorizzato (RC-P*).

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Artefatto isolato con mock di rete in-process; nessun accesso a Betfair reale. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
- T-H01-11: Crash del processo durante l’invio, poi riavvio → atteso: ordine UNKNOWN/PENDING riconciliato read-only; 0 reinvii; 0 ordini duplicati

### 34. Criteri di accettazione misurabili
- Numero di POST di placement per ordine = 1 in 100% degli scenari di fault injection (prima: fino a 15)
- 0 esiti ACCEPTED/UNMATCHED senza betId

### 35. Evidenze richieste
Test, CI, Agent37. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Impossibilità di distinguere invio avvenuto/non avvenuto: tutti post-invio → UNKNOWN.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Sicurezza ordini del provider; prerequisito certificazione.
