# RC-NP10 — Next Play: integrazione con il motore strategie (singole e multiple), hedging, stop loss e take profit in SIM

Scheda Next Play (16-nextplay.md §10), collegata alla Issue #4 e all'issue #81. LIVE OFF. REAL OFF. Budget reale 0 €. Nessuna chiave reale usata nei test.

### 1. Identificativo
RC-NP10

### 2. Titolo
Next Play: integrazione con il motore strategie (singole e multiple), hedging, stop loss e take profit in SIM

### 3. Fase
F — Strategie

### 4. Priorità
P2 · Classe: OBBLIGATORIO

### 5. Obiettivo
Rendere Next Play utilizzabile dalle strategie manuali e automatiche in SIM, contemporanee e filtrate per sport, competizione e mercato, con hedging, stop loss e take profit simulati solo dove riproducibili.

### 6. Motivazione
Disposizione aggiuntiva del proprietario del 20/12/2026 (16-nextplay.md §13) §8–§9.

### 7. Requisiti di origine
Disposizione aggiuntiva del proprietario del 20/12/2026 (16-nextplay.md §13) §8–§10; RC-F01 e RC-F02 (requisiti preservati).

### 8. Stato attuale (main 221d3d3)
Assente.

### 9. Problema da risolvere
Strategie su un provider senza cancellazione né cashout: le uscite vanno dichiarate solo se eseguibili.

### 10. Risultato atteso
Condizioni di ingresso e uscita, limiti operativi, esposizione, cooldown, filtri quote, dati obsoleti, protezione duplicati, conflitti e storico prestazioni per Next Play; hedging con verifica di lato opposto, opposite_side_blocked (stop senza ritentare), responsabilità, quantità e commissioni; cashout nativo BLOCKED; uscite non supportate dal provider dichiarate come tali.

### 11. Provider interessati
Next Play Exchange (famiglia: API REST ufficiale con chiave personale, AGENTS.md §3.1). Nessun altro provider viene modificato; regressione su tutti gli esistenti.

### 12. File e componenti
Motore strategie di main; adapter Next Play; modulo hedging/SL/TP SIM; UI strategie; storico prestazioni.

### 13. Contratti da rispettare
RC-F01, RC-F02, RC-B04 (limiti aggregati), RC-NP08 (isolamento); nessuna operazione REAL.

### 14. Attività
Registrazione di Next Play nelle strategie; strategie per singole e Combo; operazioni intenzionalmente distinte entro i limiti aggregati; monitoraggio H24 in SIM; mapping Futodds solo per gli sport coperti.

### 15. Attività escluse
Hedging o uscite in REAL; cashout nativo; strategie sulle corse senza sorgente autorizzata.

### 16. Dipendenze
RC-NP09, RC-F01, RC-F02.

### 17. Prerequisiti
RC-NP09 mergiata.

### 18. Rischi
Chiusura dichiarata eseguibile senza supporto del provider: impedita da test negativi.

### 19. Compatibilità retroattiva
Additiva: nessuna modifica di stati, transizioni o schemi esistenti oltre colonne o tabelle nuove.

### 20. Dati e configurazioni
Configurazione strategie additiva.

### 21. Test unitari
Hedging (responsabilità, commissioni, esposizione residua); SL/TP; cooldown; filtri.

### 22. Test di integrazione
Più strategie contemporanee su singole e Combo in SIM; conflitti risolti secondo RC-F01.

### 23. Test di regressione
Suite completa; provider esistenti e schede RC-NP precedenti invariati.

### 24. Test negativi
opposite_side_blocked → stop senza ritentare né cambiare lato; cashout richiesto → BLOCKED; dati obsoleti → nessun ingresso.

### 25. Test di sicurezza
Nessun percorso strategia raggiunge un'operazione finanziaria reale (spy di rete).

### 26. Test SIM
Esecuzione H24 simulata (accelerata) con storico prestazioni coerente con il ledger virtuale.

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
Riavvio con strategie attive e posizioni virtuali aperte → stato coerente, nessun ingresso duplicato.

### 34. Criteri di accettazione misurabili
Requisiti RC-F01 e RC-F02 tutti PASS anche per Next Play; 0 uscite dichiarate eseguibili senza supporto del provider; 0 ingressi duplicati per la stessa intenzione.

### 35. Evidenze richieste
Output dei test, controprove sul codice precedente, log CI redatti.

### 36. Condizioni di blocco
Un requisito di strategia che richiede capacità non documentate → dichiarato non supportato.

### 37. Procedura di rollback
Revert del merge commit tramite PR dedicata. Nessuna migrazione distruttiva: le colonne e le impostazioni aggiunte sono additive e ignorate dal codice precedente.

### 38. Revisione indipendente
Sessione indipendente, rapporto completo con tutti i finding in un giro, verifiche mirate in seguito; esito APPROVED sullo SHA finale (AGENTS.md §12.3).

### 39. Condizioni di merge
Criteri di accettazione PASS; nessun blocker; revisione APPROVED sullo SHA finale; CI obbligatoria verde; nessun conflitto; documentazione (16-nextplay.md, matrice §7, #81, #4) coerente.

### 40. Verifiche post-merge
CI su main del merge commit verde; matrice di copertura e conteggi aggiornati; rapporto §10 nella PR, nella #4 e nella #81.

### 41. Funzionalità sbloccate
RC-NP05 (condizionata), RC-NP11 (condizionata).

