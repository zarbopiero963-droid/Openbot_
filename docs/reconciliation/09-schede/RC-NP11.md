# RC-NP11 — Next Play: simulatore livello 3 — integrazione di una sandbox, demo o conto virtuale ufficiale, se resa disponibile

Scheda Next Play (16-nextplay.md §10), collegata alla Issue #4 e all'issue #81. LIVE OFF. REAL OFF. Budget reale 0 €. Nessuna chiave reale usata nei test.

### 1. Identificativo
RC-NP11

### 2. Titolo
Next Play: simulatore livello 3 — integrazione di una sandbox, demo o conto virtuale ufficiale, se resa disponibile

### 3. Fase
P — Certificazione operativa

### 4. Priorità
P3 · Classe: CONDIZIONATO

### 5. Obiettivo
Verificare periodicamente la disponibilità di sandbox, demo, testnet, paper trading o conto virtuale ufficiali gratuiti e, se compatibili con i termini, integrarli come terzo livello.

### 6. Motivazione
Disposizione aggiuntiva del proprietario del 20/12/2026 (16-nextplay.md §13) §5 (livello 3).

### 7. Requisiti di origine
Disposizione aggiuntiva del proprietario del 20/12/2026 (16-nextplay.md §13) §5; AGENTS.md §5 (livello 3 ammesso per i test mutativi solo su sandbox ufficiale).

### 8. Stato attuale (main 221d3d3)
Nessun ambiente ufficiale documentato al 20/12/2026 (OpenAPI 2.1.0 e guida).

### 9. Problema da risolvere
Unico modo per provare le operazioni mutative senza denaro reale su infrastruttura del provider.

### 10. Risultato atteso
Verifica documentata a ogni aggiornamento della documentazione ufficiale (hash ed ETag); se disponibile, configurazione separata e test mutativi sulla sandbox.

### 11. Provider interessati
Next Play Exchange (famiglia: API REST ufficiale con chiave personale, AGENTS.md §3.1). Nessun altro provider viene modificato; regressione su tutti gli esistenti.

### 12. File e componenti
Configurazione ambiente sandbox separata; nessuna modifica del percorso REAL.

### 13. Contratti da rispettare
Nessuna registrazione automatica, nessun deposito, nessuna spesa; isolamento di RC-NP08.

### 14. Attività
Controllo periodico della documentazione; in caso positivo: configurazione, test mutativi, certificazione di livello sandbox.

### 15. Attività escluse
Registrazioni, depositi, acquisti; uso di conti reali.

### 16. Dipendenze
RC-NP10.

### 17. Prerequisiti
Sandbox ufficiale gratuita disponibile e consentita.

### 18. Rischi
Sandbox con comportamento diverso dalla produzione: risultati marcati come livello sandbox, mai REAL.

### 19. Compatibilità retroattiva
Additiva: nessuna modifica di stati, transizioni o schemi esistenti oltre colonne o tabelle nuove.

### 20. Dati e configurazioni
Credenziali di sandbox nell'archivio sicuro di RC-B06, separate da quelle reali.

### 21. Test unitari
Selezione dell'ambiente e isolamento delle credenziali.

### 22. Test di integrazione
Ciclo mutativo completo sulla sandbox (se disponibile).

### 23. Test di regressione
Suite completa; provider esistenti e schede RC-NP precedenti invariati.

### 24. Test negativi
Configurazione sandbox che punta all'host di produzione → rifiutata.

### 25. Test di sicurezza
Nessuna credenziale reale usata in sandbox.

### 26. Test SIM
n/a.

### 27. Sandbox
Oggetto della scheda: NOT EXECUTED finché nessuna sandbox ufficiale è documentata.

### 28. REAL read-only
NOT EXECUTED: vietato dai vincoli permanenti (nessun accesso a conti reali, neppure in lettura). Solo in RC-NP05, se il proprietario lo autorizza.

### 29. Linux
CI Linux (verify, linux-packages, linux-install-smoke) verde al primo tentativo sullo SHA finale.

### 30. Windows
CI Windows (verify, windows-packages, windows-install-smoke) verde al primo tentativo sullo SHA finale.

### 31. Agent37
Solo se la sandbox è raggiungibile e autorizzata; altrimenti NOT EXECUTED.

### 32. Installazione
n/a.

### 33. Crash/restart
Come RC-NP03 sulla sandbox.

### 34. Criteri di accettazione misurabili
Esito della ricerca registrato con fonte e hash; se disponibile, ogni operazione mutativa PASS/FAIL sulla sandbox.

### 35. Evidenze richieste
Fonti, hash, log redatti.

### 36. Condizioni di blocco
Assenza di sandbox ufficiale → NOT EXECUTED (non blocca il resto della roadmap).

### 37. Procedura di rollback
Revert del merge commit tramite PR dedicata. Nessuna migrazione distruttiva: le colonne e le impostazioni aggiunte sono additive e ignorate dal codice precedente.

### 38. Revisione indipendente
Sessione indipendente, rapporto completo con tutti i finding in un giro, verifiche mirate in seguito; esito APPROVED sullo SHA finale (AGENTS.md §12.3).

### 39. Condizioni di merge
Criteri di accettazione PASS; nessun blocker; revisione APPROVED sullo SHA finale; CI obbligatoria verde; nessun conflitto; documentazione (16-nextplay.md, matrice §7, #81, #4) coerente.

### 40. Verifiche post-merge
CI su main del merge commit verde; matrice di copertura e conteggi aggiornati; rapporto §10 nella PR, nella #4 e nella #81.

### 41. Funzionalità sbloccate
Nessuna attivazione REAL (resta OFF).

