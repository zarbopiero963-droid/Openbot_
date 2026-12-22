# RC-H12 — 4casters: completamento contratto (401/403 senza loop, storico, posizioni, settlement, fee, paginazione) (PR-H)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-H12

### 2. Titolo
4casters: completamento contratto (401/403 senza loop, storico, posizioni, settlement, fee, paginazione) (PR-H)

### 3. Fase
H — Integrazione specifica provider

### 4. Priorità
P1 · Classe: OBBLIGATORIO

### 5. Obiettivo
Completare per 4casters le capability del contratto comune (RC-G02) supportate dal provider, dichiarando esplicitamente quelle non supportate.

### 6. Motivazione
getOpenBets/getBetHistory [] (FourcastersProvider.ts:520/:524); API Key importata in PR #17.

### 7. Requisiti di origine
PR-H storica, A-E05, D-LOW-1, D-LOW-2

### 8. Stato attuale (main 4a9feba)
getOpenBets/getBetHistory [] (FourcastersProvider.ts:520/:524); API Key importata in PR #17.

### 9. Problema da risolvere
Capability mancanti o stub che restituiscono liste vuote.

### 10. Risultato atteso
Capability reali o UNSUPPORTED esplicito; nessuna lista vuota come prova di assenza.

### 11. Provider interessati
4casters

### 12. File e componenti
src/fourcasters/*

### 13. Contratti da rispettare
RC-G02 contratto comune; AGENTS.md §3/§4.

### 14. Attività
- Storico/posizioni
- Cancel by reference (coda 15/s, 423 durante cancel-all)
- Rate limit 20 ordini/s
- Termini su bot da leggere (4casters.io/rules)
- LOW-1 (PR #17): test automatico del ripristino in storeFourcastersCredentials (AppOrchestrator.ts:1104)
- LOW-2 (PR #17): documentazione 4casters con gli endpoint di trading utilizzabili con la API Key (fonte ufficiale da citare con URL e data)

### 15. Attività escluse
Mutazioni reali; LIVE.

### 16. Dipendenze
RC-H11

### 17. Prerequisiti
Decisione del proprietario del 20/12/2026 (disposizione finale): acquisire e verificare i termini ufficiali e le condizioni di utilizzo delle API 4casters; le funzionalità REAL restano subordinate alle autorizzazioni applicabili.

### 18. Rischi
Endpoint interni non documentati possono cambiare (RC-G04 change detector).

### 19. Compatibilità retroattiva
Nessuna rottura del contratto BettingProvider esistente (estensione).

### 20. Dati e configurazioni
Nessuna migrazione salvo indicato.

### 21. Test unitari
- T-H12-02: Paginazione/filtri → atteso: tutte le pagine lette o esito inconclusivo esplicito
- T-H12-03: LOW-1: storeFourcastersCredentials con errore di salvataggio dopo la cancellazione delle credenziali precedenti → atteso: credenziali precedenti ripristinate; nessun segreto nei log

### 22. Test di integrazione
- T-H12-01: Suite contrattuale comune RC-G02 sull’adapter → atteso: PASS per capability supportate; UNSUPPORTED esplicito per le altre

### 23. Test di regressione
- T-H12-05: Suite provider → atteso: PASS

### 24. Test negativi
- T-H12-04: 401/403/sessione scaduta → atteso: nessun loop; stato auth invalida; fail-closed

### 25. Test di sicurezza
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 26. Test SIM
Fixture contrattuali.

### 27. Sandbox
Nessuna sandbox ufficiale trovata (19/12/2026).

### 28. REAL read-only
CONDIZIONATO: certificazione read-only RC-P* con account dell’utente, login manuale, nessuna mutazione.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Suite contrattuale con fixture sull’artefatto isolato; nessuna rete reale. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- 100% capability classificate
- 0 metodi che restituiscono [] senza capability

### 35. Evidenze richieste
Matrice capability aggiornata (docs/reconciliation/05). Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Termini 4casters non letti o che vietano l’automazione: stop per le parti REAL (AGENTS.md §11); le parti difensive e la documentazione restano eseguibili.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Uso singolo di 4casters in SIM e preparazione certificazione.

### Follow-up integrati (registro 18, 21/12/2026)

Estensione dichiarata dalla PR di RC-H04 (#23, DT-007). Le voci sono parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-H04-A** — Riconciliazione REAL al riavvio: `findOrdersByClientReference` deve fornire l'identità completa (evento, mercato, selezione, lato, stake richiesta), altrimenti un ordine trovato resta «mismatch». Test: T-H12-FU-01.
- **FU-H04-B** — `errorType` per ordine: codice certo solo con garanzia documentata di non inserimento e lookup vuoto. Test: T-H12-FU-02.
- **FU-H04-C** — Durata totale dei lookup dopo un esito incerto limitata e documentata. Test: T-H12-FU-03.
- **FU-H04-E** — `rejected_order_too_small` (valore assente dallo schema ErrorType documentato): RC-H04 ha rimosso il reinvio automatico «só tomar» (revisione #92, M-1); l'errore resta UNKNOWN. Classificarlo come rifiuto certo solo con fonte documentata e lookup vuoto; mai reinvio automatico. Test: T-H12-FU-04.
- **FU-H04-F** — 401/403 al place con API key: oggi UNKNOWN dopo il lookup; NOT_SENT solo con garanzia documentata che l'autenticazione precede l'elaborazione. Test: T-H12-FU-05.
- **FU-B02-B** — Con il login legacy (utente e password) un token scaduto dà 401 al place o al cancel e attiva il kill switch, che richiede lo sblocco manuale. Rinnovare la sessione prima dell'invio e attivare solo se il rifiuto riguarda un token appena rinnovato; mai reinvio dell'ordine. Test: T-H12-FU-06.
- **FU-D03-B** — Prezzo del segnale arrotondato a due decimali: l'ordine limite può non prendere l'offerta da cui nasce; limite di prezzo di «só tomar» diverso tra REAL e SIM. Test: T-H12-FU-07.
- **FU-D03-C** — Segnale e «só tomar» contano le offerte proprie (`createdBy`) e di prova (`mockOrder`). Test: T-H12-FU-08.
- **FU-D03-E** — Il segnale di handicap va bloccato anche quando è il gioco del 1° tempo o quello principale a essere dal vivo. Test: T-H12-FU-09.

Voce aggiunta dalla PR di RC-D05, con le stesse regole.

- **FU-D05-D** — Minimo di 10 USD a carico della controparte: arrotondamento al limite nel percorso REAL. Test: T-H12-FU-10.
