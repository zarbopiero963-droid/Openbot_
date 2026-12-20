# RC-NP09 — Next Play: simulatore livello 2 — dati autentici in sola lettura con portafoglio virtuale (predisposizione tecnica)

Scheda Next Play (16-nextplay.md §10), collegata alla Issue #4 e all'issue #81. LIVE OFF. REAL OFF. Budget reale 0 €. Nessuna chiave reale usata nei test.

### 1. Identificativo
RC-NP09

### 2. Titolo
Next Play: simulatore livello 2 — dati autentici in sola lettura con portafoglio virtuale (predisposizione tecnica)

### 3. Fase
D — Simulatore

### 4. Priorità
P2 · Classe: OBBLIGATORIO (predisposizione); uso con dati autentici CONDIZIONATO

### 5. Obiettivo
Collegare il motore di RC-NP08 a una sorgente di eventi, mercati, quote, risultati e sospensioni autentici, mantenendo virtuali saldo, stake, responsabilità, ordini, posizioni, commissioni, movimenti e P&L.

### 6. Motivazione
Disposizione aggiuntiva del proprietario del 20/12/2026 (16-nextplay.md §13) §5 (livello 2): predisposizione tecnica autorizzata da subito; letture autenticate soggette ad autorizzazione separata.

### 7. Requisiti di origine
Disposizione aggiuntiva del proprietario del 20/12/2026 (16-nextplay.md §13) §5–§7; OpenAPI 2.1.0: tutte le 33 operazioni richiedono la chiave personale (security globale BettingKey), quindi non esistono dati pubblici senza autenticazione.

### 8. Stato attuale (main 221d3d3)
Assente.

### 9. Problema da risolvere
Usare dati autentici senza alcun effetto finanziario e senza accedere al conto finché il proprietario non autorizza.

### 10. Risultato atteso
Client di sola lettura separato (solo operazioni classificate di lettura da RC-NP08); sorgente intercambiabile fixture/replay/autentica; in assenza di autorizzazione la sorgente autentica è disattivata e la modalità è NOT EXECUTED; anteprime autentiche disattivate finché non confermate come non finanziarie, consentite e autorizzate.

### 11. Provider interessati
Next Play Exchange (famiglia: API REST ufficiale con chiave personale, AGENTS.md §3.1). Nessun altro provider viene modificato; regressione su tutti gli esistenti.

### 12. File e componenti
src/nextplay/sim/source/* (sorgente fixture, replay, autentica in sola lettura); configurazione separata; UI indicatore della sorgente.

### 13. Contratti da rispettare
RC-NP08 (isolamento); RC-B06 (credenziali); AGENTS.md §5 (livello 4 solo con autorizzazione).

### 14. Attività
Client di lettura con allowlist di operazioni GET; refresh dei dati con i limiti ufficiali; dati obsoleti → nessuna esecuzione simulata; registrazione dei dati usati per il replay (solo se consentito dai termini).

### 15. Attività escluse
Qualsiasi lettura autenticata senza autorizzazione separata; lettura di saldo o scommesse del conto reale; invio.

### 16. Dipendenze
RC-NP08.

### 17. Prerequisiti
RC-NP08 mergiata; per l'uso reale: autorizzazione specifica del proprietario e RC-NP05.

### 18. Rischi
La chiave abilita anche operazioni finanziarie: mitigato dall'allowlist del client di lettura e dal blocco di trasporto di RC-NP08.

### 19. Compatibilità retroattiva
Additiva: nessuna modifica di stati, transizioni o schemi esistenti oltre colonne o tabelle nuove.

### 20. Dati e configurazioni
Configurazione additiva; dati autentici memorizzati solo nell'ambito SIM.

### 21. Test unitari
Allowlist del client di lettura (solo GET classificate); dati obsoleti; cambio di sorgente.

### 22. Test di integrazione
Replay di sessioni registrate da fixture conformi all'OpenAPI con portafoglio virtuale.

### 23. Test di regressione
Suite completa; provider esistenti e schede RC-NP precedenti invariati.

### 24. Test negativi
Tentativo di POST di invio, reconcile, preview o refresh-quote dal client di lettura → rifiutato prima del trasporto; sorgente autentica senza autorizzazione → disattivata.

### 25. Test di sicurezza
Mutation test sull'allowlist; nessuna chiave nei log o nei dati registrati.

### 26. Test SIM
Portafoglio virtuale invariato dal saldo reale (nessuna lettura di /user/me/balance in SIM).

### 27. Sandbox
Next Play non documenta alcuna sandbox o demo (16-nextplay.md §4, §9): NOT EXECUTED / BLOCKED, mai PASS.

### 28. REAL read-only
Predisposizione verificata con fixture; esecuzione con dati autentici NOT EXECUTED finché il proprietario non autorizza le letture autenticate.

### 29. Linux
CI Linux (verify, linux-packages, linux-install-smoke) verde al primo tentativo sullo SHA finale.

### 30. Windows
CI Windows (verify, windows-packages, windows-install-smoke) verde al primo tentativo sullo SHA finale.

### 31. Agent37
Installazione isolata dell'artefatto dello SHA esatto se richiesta dalla CI del progetto: avvio, arresto, riavvio e persistenza; nessuna chiave reale.

### 32. Installazione
Smoke test di installazione e aggiornamento esistenti.

### 33. Crash/restart
Ripresa della sorgente e del ledger virtuale dopo il riavvio.

### 34. Criteri di accettazione misurabili
0 operazioni non GET emesse dal client di lettura nei test; uso autentico marcato NOT EXECUTED senza autorizzazione.

### 35. Evidenze richieste
Output dei test, controprove sul codice precedente, log CI redatti.

### 36. Condizioni di blocco
Termini del provider che vietano l'uso dei dati per la simulazione o la registrazione → BLOCKED per quell'uso.

### 37. Procedura di rollback
Revert del merge commit tramite PR dedicata. Nessuna migrazione distruttiva: le colonne e le impostazioni aggiunte sono additive e ignorate dal codice precedente.

### 38. Revisione indipendente
Sessione indipendente, rapporto completo con tutti i finding in un giro, verifiche mirate in seguito; esito APPROVED sullo SHA finale (AGENTS.md §12.3).

### 39. Condizioni di merge
Criteri di accettazione PASS; nessun blocker; revisione APPROVED sullo SHA finale; CI obbligatoria verde; nessun conflitto; documentazione (16-nextplay.md, matrice §7, #81, #4) coerente.

### 40. Verifiche post-merge
CI su main del merge commit verde; matrice di copertura e conteggi aggiornati; rapporto §10 nella PR, nella #4 e nella #81.

### 41. Funzionalità sbloccate
RC-NP10.

