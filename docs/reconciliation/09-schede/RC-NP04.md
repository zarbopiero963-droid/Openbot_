# RC-NP04 — Next Play: settlement, saldo, esposizione e P&L riconciliati

Scheda Next Play (16-nextplay.md §10), collegata alla Issue #4 e all'issue #81. LIVE OFF. REAL OFF. Budget reale 0 €. Nessuna chiave reale usata nei test.

### 1. Identificativo
RC-NP04

### 2. Titolo
Next Play: settlement, saldo, esposizione e P&L riconciliati

### 3. Fase
L — Contabilità e riconciliazione

### 4. Priorità
P2 · Classe: OBBLIGATORIO

### 5. Obiettivo
Sincronizzazione completa e versionata delle scommesse e contabilità precisa, correggendo NP-ACC-1…5 (incluse le correzioni dopo il settlement).

### 6. Motivazione
Prefetch limitato a 6 pagine; profit null con settlement_scope=position; arrotondamento ai centesimi; esposizione ignorata.

### 7. Requisiti di origine
Guida ufficiale (since inclusivo, cursore, server_time, sovrapposizione, settlement_generation, correction); mandato §10, §11.

### 8. Stato attuale (main 221d3d3)
Assente.

### 9. Problema da risolvere
P&L e saldo affidabili e ricostruibili.

### 10. Risultato atteso
SETTLED solo con profit_minor valorizzato; scope position gestito in modo esplicito; correzioni applicate per generazione; importi in minor interi; esposizione letta dal provider.

### 11. Provider interessati
Next Play Exchange (famiglia: API REST ufficiale con chiave personale, AGENTS.md §3.1). Nessun altro provider viene modificato; regressione su tutti gli esistenti.

### 12. File e componenti
NextPlayProvider (listBets, getBetHistory); SettlementService; contabilità (RC-L01).

### 13. Contratti da rispettare
RC-C02 (quantità abbinata), RC-L01, RC-C03 (serializzazione settlement e recovery).

### 14. Attività
Paginazione completa con cursore; checkpoint server_time salvato solo a lettura completata; sovrapposizione; aggiornamento per updated_at e settlement_generation; ricalcolo dopo correzioni; saldo ed esposizione. Filtro product (all, single, combo, racing) della cronologia come infrastruttura comune di sincronizzazione; la contabilità specifica di Combo e corse è in RC-NP06 e RC-NP07.

### 15. Attività escluse
Combo e corse; cashout.

### 16. Dipendenze
RC-NP03, RC-C02, RC-L01.

### 17. Prerequisiti
Schede dipendenti mergiate.

### 18. Rischi
Correzioni di risultato dopo il settlement: le transizioni devono seguire il contratto di main senza perdere lo storico.

### 19. Compatibilità retroattiva
Colonne additive per i minor, se necessarie.

### 20. Dati e configurazioni
Nessuna alterazione dei dati esistenti.

### 21. Test unitari
won, lost, void, canceled; profit null aperto o position; correzione con settlement_generation crescente; precisione dei minor.

### 22. Test di integrazione
Più pagine con has_more; interruzione a metà lettura → checkpoint non avanzato.

### 23. Test di regressione
Settlement degli altri provider invariato.

### 24. Test negativi
Pagina malformata; 429 durante la sincronizzazione; liste incomplete ≠ assenza.

### 25. Test di sicurezza
Nessun importo o segreto nei log oltre il necessario.

### 26. Test SIM
Settlement SIM coerente con il modello di main.

### 27. Sandbox
Next Play non documenta alcuna sandbox o demo (16-nextplay.md §4, §9): NOT EXECUTED / BLOCKED, mai PASS.

### 28. REAL read-only
NOT EXECUTED: vietato dai vincoli permanenti (nessun accesso a conti reali, neppure in lettura). Solo in RC-NP05, se il proprietario lo autorizza.

### 29. Linux
CI Linux (verify, linux-packages, linux-install-smoke) verde al primo tentativo sullo SHA finale.

### 30. Windows
CI Windows (verify, windows-packages, windows-install-smoke) verde al primo tentativo sullo SHA finale.

### 31. Agent37
Come RC-NP03, se richiesto.

### 32. Installazione
Smoke test esistenti.

### 33. Crash/restart
Ripresa della sincronizzazione dal checkpoint precedente.

### 34. Criteri di accettazione misurabili
Saldo e P&L ricostruiti senza scarti dai fixture in minor; controprove sulle correzioni.

### 35. Evidenze richieste
Output dei test, controprove.

### 36. Condizioni di blocco
Semantica di settlement_scope=position non chiarita dalla documentazione → la riga resta aperta e marcata, nessun P&L inventato.

### 37. Procedura di rollback
Revert del merge commit tramite PR dedicata. Nessuna migrazione distruttiva: le colonne e le impostazioni aggiunte sono additive e ignorate dal codice precedente.

### 38. Revisione indipendente
Sessione indipendente, rapporto completo con tutti i finding in un giro, verifiche mirate in seguito; esito APPROVED sullo SHA finale (AGENTS.md §12.3).

### 39. Condizioni di merge
Criteri di accettazione PASS; nessun blocker; revisione APPROVED sullo SHA finale; CI obbligatoria verde; nessun conflitto; documentazione (16-nextplay.md, matrice §7, #81, #4) coerente.

### 40. Verifiche post-merge
CI su main del merge commit verde; matrice di copertura e conteggi aggiornati; rapporto §10 nella PR, nella #4 e nella #81.

### 41. Funzionalità sbloccate
RC-NP06, RC-NP07, RC-NP08 e RC-NP05 (condizionata).

