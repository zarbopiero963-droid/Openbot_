# RC-R02 — Gestione manuale assistita degli ordini incerti con evidenze, conferma dell’operatore e audit (FU-G01-M)

Scheda derivata dal censimento dei follow-up (mandato operativo supplementare del proprietario del 21/12/2026, §9: creazione autorizzata delle schede tecniche necessarie). Numerazione 1–62 e schede RC-NP invariate. LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-R02

### 2. Titolo
Gestione manuale assistita degli ordini incerti con evidenze, conferma dell’operatore e audit (FU-G01-M)

### 3. Fase
R — Follow-up consolidati

### 4. Priorità
P1 · Classe: OBBLIGATORIO

### 5. Obiettivo
Dare all’operatore un percorso sicuro e verificabile per risolvere le righe UNKNOWN e PENDING che la riconciliazione automatica non può risolvere, senza mai cancellare arbitrariamente un’esposizione potenzialmente reale.

### 6. Motivazione
FU-G01-M (decisione del proprietario su M-2 della #83: opzione 1 implementata, opzione 3 esclusa da RC-G01 e da realizzare separatamente). Raccoglie FU-G01-B (righe REJECTED legacy senza evidenza), FU-G01-C (eccezione in lettura pre-invio → UNKNOWN), FU-H02-B (Betional senza riconciliazione al riavvio), FU-H05-A (96EX senza riconciliazione al riavvio, PR di RC-H05), FU-R01-A e FU-R01-B (Magic Markets: ordine purgato upstream con tracked 404, conto non più configurato; PR di RC-R01), FU-H01-D (lookup Betfair per customerRef BLOCKED) e P4 (UNKNOWN legacy BetDEX).

### 7. Requisiti di origine
A-GOV-04, C-AUD-1, FU-G01-M, FU-G01-B, FU-G01-C, FU-H02-B, FU-H05-A, FU-R01-A, FU-R01-B, FU-H01-D, P4

### 8. Stato attuale (main 6798f02)
Nessun percorso operatore: le righe UNKNOWN/PENDING bloccano il reinvio e restano nell’esposizione (`getOpenExposure`, `getOpenBetsCount`) per sempre.

### 9. Problema da risolvere
Esposizione fantasma che può saturare `maxExposure`/`maxOpenBets`; nessuna risoluzione documentata delle righe non riconciliabili.

### 10. Risultato atteso
- Vista operatore delle righe UNKNOWN/PENDING con evidenze disponibili (riferimento, esiti dei lookup, log)
- Risoluzione solo con: evidenza del provider letta in sola lettura, oppure conferma esplicita e motivata dell’operatore con doppio passaggio
- Ogni risoluzione scritta nell’audit append-only (RC-C01) con autore, data, motivazione, evidenza e stato precedente
- Nessuna azione mutativa verso il provider; nessuna cancellazione della riga; l’esposizione si riduce solo con evidenza o conferma registrata
- Inventario read-only delle righe REAL REJECTED legacy senza evidenza (FU-G01-B), marcate in modo additivo come «da verificare» senza riclassificare i dati finanziari

### 11. Provider interessati
Tutti (Betfair, Betional, Magic Markets, 4casters, Golazo, 96EX, BetDEX; Next Play quando implementato)

### 12. File e componenti
src/execution/*, src/storage/* (solo colonne o tabelle additive), IPC e UI (pannello operatore), tests/*

### 13. Contratti da rispettare
RC-G01 (UNKNOWN mai promosso senza evidenza); RC-C01 (audit append-only); AGENTS.md §4–§6; nessuna modifica incompatibile di contratti o stati (eventuale nuovo stato solo additivo, motivato in decisione tecnica).

### 14. Attività
- Modello della risoluzione assistita (stati di destinazione ammessi, evidenze richieste) e decisione tecnica nel registro 17
- IPC e pannello operatore con conferma esplicita e motivazione obbligatoria
- Scrittura in audit append-only e protezione contro risoluzioni concorrenti
- Inventario read-only e marcatura additiva delle righe REJECTED legacy senza evidenza (FU-G01-B) con backup verificato
- Classificazione NOT_SENT dimostrabile per eccezioni sollevate nei soli passi read-only prima dell’invio (FU-G01-C), provider per provider

### 15. Attività escluse
Riconciliazione automatica per provider (RC-R01, RC-H06…H13); cancellazione o chiusura di ordini sul provider.

### 16. Dipendenze
RC-C01, RC-H05, RC-R01.

### 17. Prerequisiti
RC-C01 (audit append-only) mergiata.

### 18. Rischi
Una conferma errata dell’operatore può sottostimare l’esposizione: mitigata da doppio passaggio, motivazione obbligatoria, audit e reversibilità della risoluzione (nuovo evento, mai cancellazione).

### 19. Compatibilità retroattiva
Migrazione additiva con backup verificato; database precedenti leggibili; nessuna riclassificazione automatica dei dati storici.

### 20. Dati e configurazioni
Nessuna configurazione nuova obbligatoria.

### 21. Test unitari
- T-R02-01: risoluzione senza evidenza né conferma → rifiutata, stato invariato
- T-R02-02: conferma dell’operatore con motivazione → evento di audit con autore, data, evidenza e stato precedente

### 22. Test di integrazione
- T-R02-03: riga UNKNOWN risolta con evidenza read-only del provider (mock) → stato aggiornato, esposizione ricalcolata, audit scritto

### 23. Test di regressione
- T-R02-04: suite E02/E03, RC-G01, RC-H01…H03 invariate

### 24. Test negativi
- T-R02-05: tentativo di azzerare l’esposizione cancellando la riga → impossibile (nessuna API di cancellazione)
- T-R02-06: righe REJECTED legacy senza evidenza → inventariate e marcate, nessuna riclassificazione automatica, nessun reinvio

### 25. Test di sicurezza
T-R02-07: risoluzioni concorrenti della stessa riga (due finestre o due processi) → una sola applicata, l’altra rifiutata con audit.

### 26. Test SIM
T-R02-08: in SIMULATION la stessa procedura opera solo sul ledger SIM, mai su righe REAL.

### 27. Sandbox
Non applicabile.

### 28. REAL read-only
CONDIZIONATO: evidenze read-only reali solo nelle schede RC-P* autorizzate.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Avvio dell’artefatto installato in isolamento, verifica della migrazione additiva e del database riutilizzato (integrità), nessun dato utente toccato.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Riavvio durante una risoluzione: l’evento è atomico (applicato o assente), nessuno stato intermedio.

### 34. Criteri di accettazione misurabili
- 0 risoluzioni senza evidenza o conferma registrata
- 0 cancellazioni di righe
- 100% delle risoluzioni presenti nell’audit
- controprova: i nuovi test falliscono su main

### 35. Evidenze richieste
Test, controprova, migrazione con backup verificato, CI, Agent37. Report §10.

### 36. Condizioni di blocco
Nessun accesso a conti reali; nessuna operazione mutativa verso i provider.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; follow-up nuovi registrati in `18-follow-up-register.md` (AGENTS.md §14); una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), chiusura dell’issue, aggiornamento Issue #4, del registro dei follow-up e del conteggio con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Uscita sicura dagli UNKNOWN permanenti; prerequisito operativo di qualsiasi uso REAL futuro.

## Attuazione (22/12/2026, DT-019)

- Le risoluzioni stanno in una tabella propria, `order_resolutions`, append-only come `order_events` ma senza scadenza. Ogni risoluzione e ogni rifiuto lasciano anche un evento nello storico dell'ordine.
- Nessuno stato nuovo. Un ordine dichiarato inesistente diventa VOIDED con risultato 0, non REJECTED: non consente mai un reinvio.
- Le righe REAL REJECTED senza evidenza sono marcate dalla migrazione 024 nella colonna `review_mark`; la marca blocca anche il reinvio.
- La casa si interroga con la nostra referenza (Magic Markets, BetDEX, 4casters, Golazo) o con il numero dell'ordine scritto dall'operatore (Betfair, Betional, 96EX, e Magic Markets dopo la purga).
- T-R02-09 aggiunto per FU-G01-C.
- Dopo la revisione della #104: un ordine chiuso vale come evidenza solo se la risposta della casa esclude un abbinamento, per BetDEX e Magic Markets anche nella riconciliazione automatica; una vecchia recusa risolta come ordine esistente si riapre incerta (UNKNOWN), mai rifiutata; le due forme del numero Betfair sono lo stesso ordine; è registrato anche il rifiuto di una proposta sostituita, già usata o di una casa non più selezionata.
- Settlement e piazzamento: FU-R02-C e FU-R02-E → RC-C03, FU-R02-D → RC-C02.
- Limiti: FU-R02-A (campi Betfair non osservati su dati reali), FU-R02-B (serve la modalità REAL).
