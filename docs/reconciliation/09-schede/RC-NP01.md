# RC-NP01 — Next Play: fondazioni sicure (client API, chiave, impostazioni, IPC, registrazione con capability dichiarate), senza ordini

Scheda Next Play (16-nextplay.md §10), collegata alla Issue #4 e all'issue #81. LIVE OFF. REAL OFF. Budget reale 0 €. Nessuna chiave reale usata nei test.

### 1. Identificativo
RC-NP01

### 2. Titolo
Next Play: fondazioni sicure (client API, chiave, impostazioni, IPC, registrazione con capability dichiarate), senza ordini

### 3. Fase
H — Integrazione specifica provider

### 4. Priorità
P1 · Classe: OBBLIGATORIO

### 5. Obiettivo
Importare in modo selettivo tipi, unità, client API, key store, impostazioni, IPC, UI della chiave e registrazione della casa, correggendo NP-SEC-1…4, NP-ORD-6 e NP-ACC-3. L'invio di ordini resta disabilitato.

### 6. Motivazione
16-nextplay.md §6: chiave inviabile a host arbitrari; cifratura debole su Linux headless; 401/403 non fermano il bot; saldo in cache dopo un errore.

### 7. Requisiti di origine
Mandato §6, §11, §13; guida ufficiale (Bearer, HTTPS, nessun redirect, nessun altro host); AGENTS.md §5, §6.

### 8. Stato attuale (main 221d3d3)
Assente.

### 9. Problema da risolvere
Base sicura e isolata per le schede successive.

### 10. Risultato atteso
Casa nextplay selezionabile; chiave salvata solo cifrata; capability dichiarate (lettura sì; invio, cancellazione e abbinamento parziale no) e visibili nell'interfaccia.

### 11. Provider interessati
Next Play Exchange (famiglia: API REST ufficiale con chiave personale, AGENTS.md §3.1). Nessun altro provider viene modificato; regressione su tutti gli esistenti.

### 12. File e componenti
src/nextplay/{types,nextplayUnits,NextPlayApi,NextPlayApiKeyStore,index}.ts; src/types/{houses,index}.ts; src/config/index.ts; src/api/{AppOrchestrator,activeProvider}.ts; src/main/ipc.ts; src/preload/index.ts; src/ui/global.d.ts; src/ui/pages/{SettingsPage,HousePicker}.tsx; alias in electron.vite/tsconfig/vitest.

### 13. Contratti da rispettare
Archivio sicuro delle credenziali di RC-B06 (politica universale, opzione A approvata il 20/12/2026): RC-NP01 lo usa e non ne duplica la logica. Contratto capability RC-G02; gate SIM/REAL RC-B03; nessun link di affiliazione (I-14, I-18); licenza MIT con avviso conservato.

### 14. Attività
Host fisso nextplay.exchange (URL base non modificabile dal renderer); chiave salvata solo tramite l'archivio sicuro di RC-B06: rifiuto su basic_text o su backend non protetto, senza alcun avviso sostitutivo; su VPS headless e Agent37 chiave iniettata a runtime o tenuta solo in memoria secondo RC-B06; rate limiter con i limiti ufficiali; Retry-After; stop del provider e notifica su 401/403; saldo sconosciuto → fail-closed; messaggi del server redatti; client con le 33 operazioni tipizzate (nessuna invocabile dal renderer senza il gate di RC-B03).

### 15. Attività escluse
Invio, anteprima e riconciliazione (RC-NP03); catalogo e mapping (RC-NP02); settlement (RC-NP04); Combo (RC-NP06); corse (RC-NP07); simulatore (RC-NP08, RC-NP09).

### 16. Dipendenze
RC-G02, RC-B03, RC-B05, RC-B06.

### 17. Prerequisiti
Schede dipendenti mergiate.

### 18. Rischi
Divergenza dei 12 file di main da S3: integrazione manuale riga per riga.

### 19. Compatibilità retroattiva
Impostazioni additive (mappa mercati Next Play); nessuna modifica per le altre case.

### 20. Dati e configurazioni
Nessun file della chiave in chiaro; la chiave è un riferimento all'archivio sicuro di RC-B06. Nessun dato esistente alterato.

### 21. Test unitari
Unità e precisione (milli e minor, arrotondamenti); client: Bearer, redirect bloccato, timeout, 429/Retry-After, 5xx su GET, 401/403 → stop, host diverso rifiutato.

### 22. Test di integrazione
Salvataggio, recupero e revoca della chiave tramite IPC con safeStorage simulato; il renderer non riceve mai la chiave.

### 23. Test di regressione
Suite completa; tutti i provider esistenti invariati.

### 24. Test negativi
Backend basic_text o archivio non affidabile → salvataggio rifiutato e chiave non usabile, con la procedura sicura indicata; chiave vuota; JSON malformato; saldo fallito → stato sconosciuto.

### 25. Test di sicurezza
Nessun segreto in log, IPC verso il renderer, report o pacchetti; mutation test sul controllo dell'host e sul fail-closed della cifratura.

### 26. Test SIM
Selezione della casa in SIMULATION senza alcuna chiamata mutativa.

### 27. Sandbox
Next Play non documenta alcuna sandbox o demo (16-nextplay.md §4, §9): NOT EXECUTED / BLOCKED, mai PASS.

### 28. REAL read-only
NOT EXECUTED: vietato dai vincoli permanenti (nessun accesso a conti reali, neppure in lettura). Solo in RC-NP05, se il proprietario lo autorizza.

### 29. Linux
CI Linux (verify, linux-packages, linux-install-smoke) verde al primo tentativo sullo SHA finale.

### 30. Windows
CI Windows (verify, windows-packages, windows-install-smoke) verde al primo tentativo sullo SHA finale.

### 31. Agent37
Installazione isolata dell'artefatto dello SHA esatto, se richiesta dalla CI del progetto: avvio, arresto, persistenza della configurazione.

### 32. Installazione
Smoke test di installazione e aggiornamento esistenti.

### 33. Crash/restart
Chiave persistente dopo il riavvio; nessuna perdita di configurazione.

### 34. Criteri di accettazione misurabili
Tutti i test nuovi falliscono sul codice precedente (controprova); 0 segreti nei log; host non consentito = 0 richieste inviate.

### 35. Evidenze richieste
Output dei test, diff, log CI, controprove.

### 36. Condizioni di blocco
Nessun archivio sicuro disponibile sulla piattaforma → credenziale non usabile (BLOCKED con procedura), mai fallback in chiaro.

### 37. Procedura di rollback
Revert del merge commit tramite PR dedicata. Nessuna migrazione distruttiva: le colonne e le impostazioni aggiunte sono additive e ignorate dal codice precedente.

### 38. Revisione indipendente
Sessione indipendente, rapporto completo con tutti i finding in un giro, verifiche mirate in seguito; esito APPROVED sullo SHA finale (AGENTS.md §12.3).

### 39. Condizioni di merge
Criteri di accettazione PASS; nessun blocker; revisione APPROVED sullo SHA finale; CI obbligatoria verde; nessun conflitto; documentazione (16-nextplay.md, matrice §7, #81, #4) coerente.

### 40. Verifiche post-merge
CI su main del merge commit verde; matrice di copertura e conteggi aggiornati; rapporto §10 nella PR, nella #4 e nella #81.

### 41. Funzionalità sbloccate
RC-NP02.

