# RC-H08 — 96EX: offerte aperte, storico paginato, WebSocket con riconnessione (PR-C storica)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-H08

### 2. Titolo
96EX: offerte aperte, storico paginato, WebSocket con riconnessione (PR-C storica)

### 3. Fase
H — Integrazione specifica provider

### 4. Priorità
P1 · Classe: OBBLIGATORIO

### 5. Obiettivo
Completare per 96EX le capability del contratto comune (RC-G02) supportate dal provider, dichiarando esplicitamente quelle non supportate.

### 6. Motivazione
getOpenBets/getBetHistory [] (Ex96Provider.ts:638/:642); storico limitato 50/7 giorni (PR-C).

### 7. Requisiti di origine
PR-C storica, A-E05

### 8. Stato attuale (main 4a9feba)
getOpenBets/getBetHistory [] (Ex96Provider.ts:638/:642); storico limitato 50/7 giorni (PR-C).

### 9. Problema da risolvere
Capability mancanti o stub che restituiscono liste vuote.

### 10. Risultato atteso
Capability reali o UNSUPPORTED esplicito; nessuna lista vuota come prova di assenza.

### 11. Provider interessati
96EX

### 12. File e componenti
src/ex96/*

### 13. Contratti da rispettare
RC-G02 contratto comune; AGENTS.md §3/§4.

### 14. Attività
- Offerte aperte
- Storico oltre 50/7gg
- WS riconnessione e snapshot
- Quote stale bloccate

### 15. Attività escluse
Mutazioni reali; LIVE.

### 16. Dipendenze
RC-H07, RC-G06

### 17. Prerequisiti
Termini 96EX da leggere (BLOCKED).

### 18. Rischi
Endpoint interni non documentati possono cambiare (RC-G04 change detector).

### 19. Compatibilità retroattiva
Nessuna rottura del contratto BettingProvider esistente (estensione).

### 20. Dati e configurazioni
Nessuna migrazione salvo indicato.

### 21. Test unitari
- T-H08-02: Paginazione/filtri → atteso: tutte le pagine lette o esito inconclusivo esplicito

### 22. Test di integrazione
- T-H08-01: Suite contrattuale comune RC-G02 sull’adapter → atteso: PASS per capability supportate; UNSUPPORTED esplicito per le altre

### 23. Test di regressione
- T-H08-04: Suite provider → atteso: PASS

### 24. Test negativi
- T-H08-03: 401/403/sessione scaduta → atteso: nessun loop; stato auth invalida; fail-closed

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
Decisione del proprietario del 20/12/2026 (disposizione finale): 96EX: recuperare e verificare termini, documentazione e modalità consentite; operazioni REAL BLOCKED fino alla verifica.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Uso singolo di 96EX in SIM e preparazione certificazione.

### Follow-up integrati (registro 18, 21/12/2026)

Estensione dichiarata dalla PR di RC-H05 (#24, DT-008). Le voci sono parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-H05-D** — HTTP 401/403 sull'istantanea read-only pre-invio → NOT_SENT SESSION_UNAVAILABLE senza POST, solo con evidenza che la sessione non avrebbe accettato la POST; altrimenti comportamento di RC-H05 (UNKNOWN). Test: T-H08-FU-01.
- **FU-H05-E** — Helper legacy dell'esito incerto (`isPlaceEvaluateTimeout`, `matchPlaceTimeoutOffer`, `placeTimeoutLocalFromRequest`) non più usati dal provider: rimozione o allineamento al confronto rigoroso di `ex96Uncertain`. Test: T-H08-FU-02.
- **FU-H05-F** — Durata totale dell'istantanea e dei lookup dopo un esito incerto limitata e documentata (oggi GET con timeout predefinito di 20 s: fino a circa 2 minuti di lock nel caso peggiore; revisione #93 o-1). Test: T-H08-FU-03.
