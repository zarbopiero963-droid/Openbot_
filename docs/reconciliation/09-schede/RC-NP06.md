# RC-NP06 — Next Play: Combo (multiple) — anteprima, invio, consultazione, riconciliazione, liquidazione e contabilità

Scheda Next Play (16-nextplay.md §10), collegata alla Issue #4 e all'issue #81. LIVE OFF. REAL OFF. Budget reale 0 €. Nessuna chiave reale usata nei test.

### 1. Identificativo
RC-NP06

### 2. Titolo
Next Play: Combo (multiple) — anteprima, invio, consultazione, riconciliazione, liquidazione e contabilità

### 3. Fase
H — Integrazione specifica provider

### 4. Priorità
P1 · Classe: OBBLIGATORIO

### 5. Obiettivo
Implementare integralmente il ciclo documentato delle Combo (POST /user/me/bet-multiples/preview, POST /user/me/bet-multiples, GET /user/me/bet-multiples/{uuid}, POST /user/me/bet-multiples/reconcile) con costruzione manuale e predisposizione per le strategie.

### 6. Motivazione
Disposizione aggiuntiva del proprietario del 20/12/2026 (16-nextplay.md §13) §3: Combo approvate come requisito obbligatorio; l'OpenBot originale non le implementa.

### 7. Requisiti di origine
Disposizione aggiuntiva del proprietario del 20/12/2026 (16-nextplay.md §13) §2–§3; guida ufficiale (selezioni A favore di partite diverse; quote_token della prévia; ricotazione con fresh_preview; multiple_selection_unavailable; min_legs/max_legs, min/max stake).

### 8. Stato attuale (main 221d3d3)
Assente.

### 9. Problema da risolvere
Una Combo è un unico ordine con più gambe: idempotenza, esito incerto e liquidazione non possono essere ricavati dalle singole.

### 10. Risultato atteso
Schedina Combo con aggiunta e rimozione delle selezioni prima dell'invio; validazione documentata (gambe minime e massime, partite diverse, solo BACK); quota complessiva, importo, vincita potenziale e scadenza dall'anteprima ufficiale (nessun calcolo inventato); invio con chiave di idempotenza persistita; UNKNOWN → reconcile; liquidazione e contabilità solo secondo la ricevuta del provider; regole di annullamento non documentate → NON VERIFICATO.

### 11. Provider interessati
Next Play Exchange (famiglia: API REST ufficiale con chiave personale, AGENTS.md §3.1). Nessun altro provider viene modificato; regressione su tutti gli esistenti.

### 12. File e componenti
src/nextplay/combo/* (tipi, costruttore, validatore, servizio); NextPlayProvider; modello ordine multi-gamba additivo; UI schedina; interfaccia strategie (solo predisposizione); contabilità RC-L01.

### 13. Contratti da rispettare
AGENTS.md §4; RC-G01, RC-G02 (cancellazione e parziale non supportati), RC-B02, RC-B03, RC-B04, RC-C01; contratto ordini di main senza appiattire la Combo su una singola.

### 14. Attività
Costruttore e validatore; anteprima; ricotazione con conferma dei nuovi valori entro i limiti autorizzati; invio; consultazione; reconcile; selezione indisponibile → nuova anteprima; storico tramite filtro product=combo; contabilità; capability dichiarate.

### 15. Attività escluse
Invio reale; regole di liquidazione non documentate. Le gambe corsa ({race_id, number, quote}) ammesse dallo schema ComboPreview/ComboBet sono nel perimetro, con regole di compatibilità NON VERIFICATE finché non documentate (anche il significato di Racing.combo_internal).

### 16. Dipendenze
RC-NP04, RC-NP03.

### 17. Prerequisiti
RC-NP04 mergiata.

### 18. Rischi
Regole di annullamento parziale di una gamba non documentate: mantenute NON VERIFICATE, nessun P&L stimato come se fosse certo.

### 19. Compatibilità retroattiva
Additiva: nessuna modifica di stati, transizioni o schemi esistenti oltre colonne o tabelle nuove.

### 20. Dati e configurazioni
Tabelle o colonne additive per le gambe; nessuna migrazione distruttiva.

### 21. Test unitari
Validatore (gambe minime e massime, stessa partita, lato LAY rifiutato); calcolo esposto solo dall'anteprima; parser di ricevuta e reconcile.

### 22. Test di integrazione
Ciclo completo con mock conforme all'OpenAPI; crash fra persistenza e POST e fra POST e risposta → reconcile senza secondo invio.

### 23. Test di regressione
Suite completa; provider esistenti e schede RC-NP precedenti invariati.

### 24. Test negativi
multiple_selection_unavailable; quote_token scaduto; fresh_preview fuori limite → stop; codice sconosciuto → stop.

### 25. Test di sicurezza
Mutation test: chiave rigenerata al ritentativo, ACCEPTED senza ricevuta → test falliti.

### 26. Test SIM
Combo in SIM (RC-NP08): 0 POST verso il provider.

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
Obbligatorio (vedi test di integrazione).

### 34. Criteri di accettazione misurabili
4/4 operazioni Combo con test positivo e negativo; 0 doppi invii negli scenari di guasto; ogni regola di liquidazione citata con la fonte o marcata NON VERIFICATO.

### 35. Evidenze richieste
Output dei test, controprove sul codice precedente, log CI redatti.

### 36. Condizioni di blocco
Contratto Combo ambiguo e non risolvibile dalla documentazione → stato incerto mantenuto, segnalazione al proprietario.

### 37. Procedura di rollback
Revert del merge commit tramite PR dedicata. Nessuna migrazione distruttiva: le colonne e le impostazioni aggiunte sono additive e ignorate dal codice precedente.

### 38. Revisione indipendente
Sessione indipendente, rapporto completo con tutti i finding in un giro, verifiche mirate in seguito; esito APPROVED sullo SHA finale (AGENTS.md §12.3).

### 39. Condizioni di merge
Criteri di accettazione PASS; nessun blocker; revisione APPROVED sullo SHA finale; CI obbligatoria verde; nessun conflitto; documentazione (16-nextplay.md, matrice §7, #81, #4) coerente.

### 40. Verifiche post-merge
CI su main del merge commit verde; matrice di copertura e conteggi aggiornati; rapporto §10 nella PR, nella #4 e nella #81.

### 41. Funzionalità sbloccate
RC-NP07.

