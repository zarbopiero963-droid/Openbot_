# RC-NP00 — Next Play: acquisizione upstream S4, audit, documentazione ufficiale e matrice di copertura

Scheda Next Play (16-nextplay.md §10), collegata alla Issue #4 e all'issue #81. LIVE OFF. REAL OFF. Budget reale 0 €. Nessuna chiave reale usata nei test.

### 1. Identificativo
RC-NP00

### 2. Titolo
Next Play: acquisizione upstream S4, audit, documentazione ufficiale e matrice di copertura

### 3. Fase
G — Contratti comuni exchange (censimento provider)

### 4. Priorità
P1 · Classe: OBBLIGATORIO

### 5. Obiettivo
Registrare provenienza e integrità dello ZIP S4, confronto a 3 vie S3/S4/main, audit dei componenti, documentazione ufficiale, matrice di copertura, difetti e piano delle schede.

### 6. Motivazione
Mandato del proprietario del 20/12/2026 (Next Play). AGENTS.md §7 e §8.

### 7. Requisiti di origine
Mandato Next Play §4–§9, §17, §20, §23; registro I (procedura I-1).

### 8. Stato attuale (main 221d3d3)
Nessun riferimento a Next Play in main.

### 9. Problema da risolvere
Integrare un nuovo provider senza perdere le correzioni del fork e senza ereditare difetti upstream.

### 10. Risultato atteso
docs/reconciliation/16-nextplay.md; registro I aggiornato (S4, I-17, I-18); schede RC-NP00…NP05; roadmap e conteggi aggiornati. Integrazione della disposizione aggiuntiva (§13): schede RC-NP06…NP11, requisiti delle credenziali in RC-B06 e RC-NP01, matrice per operazione estesa ai 12 attributi richiesti.

### 11. Provider interessati
Next Play Exchange (famiglia: API REST ufficiale con chiave personale, AGENTS.md §3.1). Nessun altro provider viene modificato; regressione su tutti gli esistenti.

### 12. File e componenti
Solo documentazione: docs/reconciliation/{16-nextplay.md, 04-registri-A-I.md, 08-roadmap.md, 13-conteggio-pr.md, README.md, 09-schede/RC-NP0*.md}.

### 13. Contratti da rispettare
AGENTS.md §7 (import upstream), §10 (rapporto), §11; nessuna modifica di AGENTS.md.

### 14. Attività
Verifica di hash e commit; manifest; diff S3→S4; audit dei 9+2 file e delle 22 modifiche trasversali; lettura di OpenAPI e guida; matrice; difetti; schede; licenza.

### 15. Attività escluse
Qualsiasi import o esecuzione di codice upstream; uso di chiavi reali; pubblicazione dello ZIP o della documentazione integrale.

### 16. Dipendenze
Nessuna.

### 17. Prerequisiti
ZIP S4 fornito dal proprietario; S3 su Agent37.

### 18. Rischi
Documentazione ufficiale modificata dopo il 20/12/2026: hash ed ETag registrati.

### 19. Compatibilità retroattiva
Solo documenti.

### 20. Dati e configurazioni
Nessun dato utente toccato.

### 21. Test unitari
n/a (documentale).

### 22. Test di integrazione
n/a.

### 23. Test di regressione
CI completa invariata, verde.

### 24. Test negativi
n/a.

### 25. Test di sicurezza
Ricerca di segreti nello ZIP: nessuno.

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
Copie della documentazione ufficiale in /home/node/upstream-audit/nextplay-docs-20261220 (sha256 verificati). Nessuna installazione.

### 32. Installazione
n/a.

### 33. Crash/restart
n/a.

### 34. Criteri di accettazione misurabili
Conteggi del confronto riproducibili (231 = 137 + 74 + 20); 33 operazioni OpenAPI su 32 percorsi censite; 12 test upstream contati; ogni difetto con evidenza e scheda assegnata; totali della roadmap coerenti.

### 35. Evidenze richieste
sha256 di ZIP e documenti; manifest; diff S3→S4 (+430/−7).

### 36. Condizioni di blocco
Repository upstream inaccessibile: commit non verificabile (G-10), dichiarato.

### 37. Procedura di rollback
Revert del merge commit tramite PR dedicata. Nessuna migrazione distruttiva: le colonne e le impostazioni aggiunte sono additive e ignorate dal codice precedente.

### 38. Revisione indipendente
Sessione indipendente, rapporto completo con tutti i finding in un giro, verifiche mirate in seguito; esito APPROVED sullo SHA finale (AGENTS.md §12.3).

### 39. Condizioni di merge
Criteri di accettazione PASS; nessun blocker; revisione APPROVED sullo SHA finale; CI obbligatoria verde; nessun conflitto; documentazione (16-nextplay.md, matrice §7, #81, #4) coerente.

### 40. Verifiche post-merge
CI su main del merge commit verde; matrice di copertura e conteggi aggiornati; rapporto §10 nella PR, nella #4 e nella #81.

### 41. Funzionalità sbloccate
RC-NP01 e, tramite le dipendenze, RC-NP02…NP11.

