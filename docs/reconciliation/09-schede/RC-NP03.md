# RC-NP03 — Next Play: ciclo ordini sicuro (idempotenza persistita, UNKNOWN, reconcile, recovery, ordini aperti, capability)

Scheda Next Play (16-nextplay.md §10), collegata alla Issue #4 e all'issue #81. LIVE OFF. REAL OFF. Budget reale 0 €. Nessuna chiave reale usata nei test.

### 1. Identificativo
RC-NP03

### 2. Titolo
Next Play: ciclo ordini sicuro (idempotenza persistita, UNKNOWN, reconcile, recovery, ordini aperti, capability)

### 3. Fase
H — Integrazione specifica provider

### 4. Priorità
P1 · Classe: OBBLIGATORIO

### 5. Obiettivo
Integrare anteprima, aggiornamento quote, invio e riconciliazione delle scommesse singole BACK e LAY (calcio e vincente pre-match multisport) nel ciclo ordini di main, correggendo NP-ORD-1…8 e NP-F14; NP-ORD-9 resta un limite ufficiale dichiarato.

### 6. Motivazione
La chiave di idempotenza non viene persistita prima dell'invio; reinvio con una chiave nuova; ACCEPTED senza ricevuta; getOpenBets stub; 422 sconosciuti e 401/403 non fermano l'operazione.

### 7. Requisiti di origine
Mandato §9, §10; guida ufficiale ('única por intenção, persistida antes do envio'; reconcile; not_placed chiude; nessuna cancellazione); AGENTS.md §4.

### 8. Stato attuale (main 221d3d3)
Assente.

### 9. Problema da risolvere
Nessun doppio ordine e nessun esito inventato per una scommessa incerta.

### 10. Risultato atteso
Intenzione → riga PENDING con chiave di idempotenza derivata dal client reference stabile, persistita prima del POST → esito ACCEPTED solo con ricevuta matched; esito incerto → UNKNOWN con riconciliazione; not_placed → chiusura; nessun reinvio automatico.

### 11. Provider interessati
Next Play Exchange (famiglia: API REST ufficiale con chiave personale, AGENTS.md §3.1). Nessun altro provider viene modificato; regressione su tutti gli esistenti.

### 12. File e componenti
NextPlayProvider (placeBet, reconcile, readBet, getOpenBets); integrazione con ExecutionEngine e OrderReconciliationService di main (E03); SettlementService (solo lo stato dell'ordine); capability dell'interfaccia.

### 13. Contratti da rispettare
AGENTS.md §4; RC-G01 (contratto dell'esito incerto, pollReconcileLookup); RC-G02 (capability: cancel, partialFill = NOT_SUPPORTED_BY_PROVIDER); kill switch RC-B02; limiti RC-B04; audit trail RC-C01; LIVE OFF.

### 14. Attività
Chiave persistita; anteprima entro scadenza (quote_expires_at), prezzo e termini; quote scadute → nuova anteprima o refresh-quote, fresh_quote confrontata con i limiti autorizzati; invio solo in modalità consentita (test con mock); UNKNOWN su timeout, rete o 5xx; reconcile con la chiave originale; codici 422 per gruppo, con quelli sconosciuti → stop; opposite_side_blocked, stake_out_of_range e insufficient_balance → stop dell'intenzione senza dividere né cambiare lato; 429 → attesa; ordini aperti con paginazione completa; recovery al riavvio; cancellazione non disponibile, dichiarata.

### 15. Attività escluse
Ordini reali; Combo (RC-NP06); corse (RC-NP07); cashout (BLOCKED: nessun endpoint documentato); settlement (RC-NP04).

### 16. Dipendenze
RC-NP02, RC-G01, RC-B02, RC-B04, RC-C01.

### 17. Prerequisiti
Schede dipendenti mergiate.

### 18. Rischi
Semantica di pending con conferma ritardata (confirm_deadline_at) da rispettare senza promozioni premature.

### 19. Compatibilità retroattiva
Riutilizzo degli stati esistenti (PENDING, UNKNOWN, ACCEPTED, REJECTED); nessuna nuova transizione.

### 20. Dati e configurazioni
Nessuna migrazione distruttiva; idempotency key salvata nei campi di riferimento esistenti o in colonne additive.

### 21. Test unitari
Ogni esito: 201 pending o matched, 422 per gruppo, 429, 500, timeout dopo l'invio, risposta malformata, reconcile placed, not_placed, irrisolto.

### 22. Test di integrazione
Crash fra la persistenza e il POST, e fra il POST e la risposta → recovery tramite reconcile senza secondo invio; due strategie distinte sullo stesso mercato → due intenzioni, due chiavi.

### 23. Test di regressione
Suite e2e di riconciliazione di main; altri provider invariati.

### 24. Test negativi
Lista vuota o troncata degli ordini aperti ≠ nessun ordine; cancelBet mai riportata come riuscita; nessun ACCEPTED senza ricevuta.

### 25. Test di sicurezza
Mutation test: rimuovere la persistenza della chiave, rigenerarla al ritentativo, accettare senza ricevuta → i test devono fallire.

### 26. Test SIM
Ciclo completo in SIM; isolamento SIM/REAL (nessuna chiamata POST in SIM).

### 27. Sandbox
Next Play non documenta alcuna sandbox o demo (16-nextplay.md §4, §9): NOT EXECUTED / BLOCKED, mai PASS.

### 28. REAL read-only
NOT EXECUTED: vietato dai vincoli permanenti (nessun accesso a conti reali, neppure in lettura). Solo in RC-NP05, se il proprietario lo autorizza.

### 29. Linux
CI Linux (verify, linux-packages, linux-install-smoke) verde al primo tentativo sullo SHA finale.

### 30. Windows
CI Windows (verify, windows-packages, windows-install-smoke) verde al primo tentativo sullo SHA finale.

### 31. Agent37
Installazione isolata dell'artefatto dello SHA esatto: avvio, arresto, persistenza e riavvio con un ordine UNKNOWN simulato.

### 32. Installazione
Smoke test esistenti.

### 33. Crash/restart
Obbligatorio (vedi test di integrazione).

### 34. Criteri di accettazione misurabili
0 doppi invii su 100% degli scenari di fallimento simulati; ogni nuovo test fallisce sul codice upstream o precedente.

### 35. Evidenze richieste
Output dei test, controprove, log redatti.

### 36. Condizioni di blocco
Ambiguità contrattuale non risolvibile dalla documentazione → stato incerto mantenuto, segnalazione al proprietario.

### 37. Procedura di rollback
Revert del merge commit tramite PR dedicata. Nessuna migrazione distruttiva: le colonne e le impostazioni aggiunte sono additive e ignorate dal codice precedente.

### 38. Revisione indipendente
Sessione indipendente, rapporto completo con tutti i finding in un giro, verifiche mirate in seguito; esito APPROVED sullo SHA finale (AGENTS.md §12.3).

### 39. Condizioni di merge
Criteri di accettazione PASS; nessun blocker; revisione APPROVED sullo SHA finale; CI obbligatoria verde; nessun conflitto; documentazione (16-nextplay.md, matrice §7, #81, #4) coerente.

### 40. Verifiche post-merge
CI su main del merge commit verde; matrice di copertura e conteggi aggiornati; rapporto §10 nella PR, nella #4 e nella #81.

### 41. Funzionalità sbloccate
RC-NP04.

