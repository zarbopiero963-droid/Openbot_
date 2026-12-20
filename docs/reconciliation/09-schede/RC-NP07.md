# RC-NP07 — Next Play: corse di cavalli e levrieri — catalogo, anteprima, invio, ricevuta per request_id, riconciliazione e contabilità

Scheda Next Play (16-nextplay.md §10), collegata alla Issue #4 e all'issue #81. LIVE OFF. REAL OFF. Budget reale 0 €. Nessuna chiave reale usata nei test.

### 1. Identificativo
RC-NP07

### 2. Titolo
Next Play: corse di cavalli e levrieri — catalogo, anteprima, invio, ricevuta per request_id, riconciliazione e contabilità

### 3. Fase
H — Integrazione specifica provider

### 4. Priorità
P1 · Classe: OBBLIGATORIO

### 5. Obiettivo
Implementare le 5 operazioni documentate delle corse (GET /exchange/racing/{sport}, preview, invio, GET bets/{uuid} con request_id, reconcile) per horses e greyhounds, con contratti separati da quelli degli altri sport.

### 6. Motivazione
Disposizione aggiuntiva del proprietario del 20/12/2026 (16-nextplay.md §13) §4.

### 7. Requisiti di origine
Disposizione aggiuntiva del proprietario del 20/12/2026 (16-nextplay.md §13) §2 e §4; guida e OpenAPI (Race con status, expires_at, lay_expires_at, quote e lay_quote; Runner con out, odds_milli, quote, lay_milli, lay_quote, lay_capacity; RaceBet.side enum [back, lay] ma RacePreview.side solo [lay] e guida che parla di anteprima del Contra; number come testo; 404 sul request_id sconosciuto).

### 8. Stato attuale (main 221d3d3)
Assente.

### 9. Problema da risolvere
Le corse hanno identificatori, lati, capacità e scadenze proprie: applicare le regole del calcio o di Betfair sarebbe errato. Il lato BACK è un'ambiguità del provider: ammesso da RaceBet e suggerito da Runner.odds_milli/quote e Race.expires_at, ma senza anteprima documentata (RacePreview solo lay).

### 10. Risultato atteso
Catalogo corse con orario di partenza, partecipanti, quota e capacità; anteprima e invio Contra; BACK NON VERIFICATO (nessun invio, neppure in SIM come verificabile, finché il provider non ne documenta anteprima e semantica); ricevuta per request_id; reconcile; liquidazione e contabilità dalla ricevuta. Runner.out e Race.status sono presenti ma con semantica non documentata: out = true o status diverso dai valori osservati → nessun ordine, comportamento NON VERIFICATO.

### 11. Provider interessati
Next Play Exchange (famiglia: API REST ufficiale con chiave personale, AGENTS.md §3.1). Nessun altro provider viene modificato; regressione su tutti gli esistenti.

### 12. File e componenti
src/nextplay/racing/* (tipi, servizio, mapping); NextPlayProvider; UI corse; contabilità RC-L01.

### 13. Contratti da rispettare
AGENTS.md §4; RC-G01, RC-G02, RC-B02…B04, RC-C01; contratto corse distinto (nessuna riutilizzazione implicita di regole calcio o Betfair).

### 14. Attività
Catalogo; selezione per race_id e number; anteprima entro lay_expires_at; invio con idempotenza persistita; consultazione per request_id; reconcile; storico con product=racing marcato NON VERIFICATO (la guida dice anche che la chiave non dà accesso allo storico corse): la riconciliazione si basa sulle ricevute per request_id; capability BACK = NON VERIFICATO (ambiguità del provider), non NOT_SUPPORTED_BY_PROVIDER.

### 15. Attività escluse
Invio reale; semantica inventata di ritiri (out), stati di corsa o liquidazione; sorgenti dati non autorizzate.

### 16. Dipendenze
RC-NP06, RC-NP03.

### 17. Prerequisiti
RC-NP06 mergiata.

### 18. Rischi
Runner.out e Race.status presenti nello schema 2.1.0 senza semantica documentata; storico corse contraddittorio nella guida: qualsiasi comportamento resta NON VERIFICATO.

### 19. Compatibilità retroattiva
Additiva: nessuna modifica di stati, transizioni o schemi esistenti oltre colonne o tabelle nuove.

### 20. Dati e configurazioni
Strutture additive per corse e partecipanti.

### 21. Test unitari
Parser Race e Runner (inclusi out, status, odds_milli, quote); number come testo; lay_capacity e limiti Racing (min/max minor); lato BACK trattato come NON VERIFICATO (bloccato, motivo esplicito).

### 22. Test di integrazione
Ciclo completo horses e greyhounds con mock; 404 sul request_id; crash e recovery con reconcile.

### 23. Test di regressione
Suite completa; provider esistenti e schede RC-NP precedenti invariati.

### 24. Test negativi
Quota scaduta; capacità superata; corsa partita o assente; sport non in {horses, greyhounds}.

### 25. Test di sicurezza
Mutation test sull'idempotenza e sull'ACCEPTED senza ricevuta.

### 26. Test SIM
Corse in SIM (RC-NP08) con 0 POST verso il provider.

### 27. Sandbox
Next Play non documenta alcuna sandbox o demo (16-nextplay.md §4, §9): NOT EXECUTED / BLOCKED, mai PASS.

### 28. REAL read-only
NOT EXECUTED: vietato dai vincoli permanenti (nessun accesso a conti reali, neppure in lettura). Solo in RC-NP05, se il proprietario lo autorizza.

### 29. Linux
CI Linux (verify, linux-packages, linux-install-smoke) verde al primo tentativo sullo SHA finale.

### 30. Windows
CI Windows (verify, windows-packages, windows-install-smoke) verde al primo tentativo sullo SHA finale.

### 31. Agent37
Installazione isolata dell'artefatto dello SHA esatto se richiesta dalla CI del progetto: avvio, arresto, riavvio e persistenza; nessuna chiave reale.

### 32. Installazione
Smoke test di installazione e aggiornamento esistenti.

### 33. Crash/restart
Obbligatorio.

### 34. Criteri di accettazione misurabili
5/5 operazioni corse con test positivo e negativo per entrambi gli sport; 0 regole del calcio applicate alle corse (test dedicato); 0 doppi invii.

### 35. Evidenze richieste
Output dei test, controprove sul codice precedente, log CI redatti.

### 36. Condizioni di blocco
Contratto corse ambiguo → NON VERIFICATO e nessun ordine.

### 37. Procedura di rollback
Revert del merge commit tramite PR dedicata. Nessuna migrazione distruttiva: le colonne e le impostazioni aggiunte sono additive e ignorate dal codice precedente.

### 38. Revisione indipendente
Sessione indipendente, rapporto completo con tutti i finding in un giro, verifiche mirate in seguito; esito APPROVED sullo SHA finale (AGENTS.md §12.3).

### 39. Condizioni di merge
Criteri di accettazione PASS; nessun blocker; revisione APPROVED sullo SHA finale; CI obbligatoria verde; nessun conflitto; documentazione (16-nextplay.md, matrice §7, #81, #4) coerente.

### 40. Verifiche post-merge
CI su main del merge commit verde; matrice di copertura e conteggi aggiornati; rapporto §10 nella PR, nella #4 e nella #81.

### 41. Funzionalità sbloccate
RC-NP08.

