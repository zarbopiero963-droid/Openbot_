# RC-NP05 — Next Play: certificazione REAL read-only (nessuna sandbox ufficiale; mutativo escluso)

Scheda Next Play (16-nextplay.md §10), collegata alla Issue #4 e all'issue #81. LIVE OFF. REAL OFF. Budget reale 0 €. Nessuna chiave reale usata nei test.

### 1. Identificativo
RC-NP05

### 2. Titolo
Next Play: certificazione REAL read-only (nessuna sandbox ufficiale; mutativo escluso)

### 3. Fase
P — Certificazione operativa

### 4. Priorità
P3 · Classe: CONDIZIONATO

### 5. Obiettivo
Verificare in sola lettura, con la chiave del titolare, partite, mercati, saldo, ricevute e liste, senza alcuna operazione mutativa.

### 6. Motivazione
Nessuna sandbox ufficiale; unit test e SIM non certificano l'integrazione reale (AGENTS.md §5).

### 7. Requisiti di origine
Mandato §16; AGENTS.md §5, §8.

### 8. Stato attuale (main 221d3d3)
BLOCKED: accesso a conti reali vietato, anche in lettura.

### 9. Problema da risolvere
Prova autentica dei contratti di lettura.

### 10. Risultato atteso
Livello AUTHENTIC_READ_ONLY per le capability di lettura; il mutativo resta BLOCKED.

### 11. Provider interessati
Next Play Exchange (famiglia: API REST ufficiale con chiave personale, AGENTS.md §3.1). Nessun altro provider viene modificato; regressione su tutti gli esistenti.

### 12. File e componenti
Nessuna modifica funzionale prevista; script di verifica in sola lettura.

### 13. Contratti da rispettare
LIVE OFF; la chiave inserita dal titolare direttamente nell'applicazione, mai in chat; nessun POST di invio.

### 14. Attività
Checklist di lettura; confronto con i fixture; registrazione redatta.

### 15. Attività escluse
Qualsiasi invio (singole, Combo, corse) e prelievi; attivazione REAL. Le letture comprendono le ricevute di Combo e corse.

### 16. Dipendenze
RC-NP04, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03.

### 17. Prerequisiti
Autorizzazione separata e specifica del proprietario per ogni lettura autenticata (16-nextplay.md §13.5).

### 18. Rischi
Esposizione della chiave: rischio mitigato da RC-NP01 e RC-B06.

### 19. Compatibilità retroattiva
n/a.

### 20. Dati e configurazioni
Nessuna modifica dei dati del conto.

### 21. Test unitari
n/a.

### 22. Test di integrazione
Letture autentiche.

### 23. Test di regressione
n/a.

### 24. Test negativi
Chiave revocata → 401 → stop.

### 25. Test di sicurezza
Nessun segreto nei log o nelle evidenze.

### 26. Test SIM
n/a.

### 27. Sandbox
Next Play non documenta alcuna sandbox o demo (16-nextplay.md §4, §9): NOT EXECUTED / BLOCKED, mai PASS.

### 28. REAL read-only
NOT EXECUTED: vietato dai vincoli permanenti (nessun accesso a conti reali, neppure in lettura). Solo in RC-NP05, se il proprietario lo autorizza.

### 29. Linux
CI Linux (verify, linux-packages, linux-install-smoke) verde al primo tentativo sullo SHA finale.

### 30. Windows
CI Windows (verify, windows-packages, windows-install-smoke) verde al primo tentativo sullo SHA finale.

### 31. Agent37
Solo se la chiave è disponibile in modo sicuro e autorizzato su Agent37; altrimenti NOT EXECUTED.

### 32. Installazione
n/a.

### 33. Crash/restart
n/a.

### 34. Criteri di accettazione misurabili
Ogni capability di lettura PASS, FAIL, BLOCKED o NOT EXECUTED, con evidenza redatta.

### 35. Evidenze richieste
Log redatti, hash.

### 36. Condizioni di blocco
Assenza di autorizzazione o della chiave → BLOCKED.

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

