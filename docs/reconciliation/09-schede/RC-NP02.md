# RC-NP02 — Next Play: catalogo integrale (sport, competizioni, eventi, ricerca, popolari, in evidenza, live, storico quote, multisport), mapping Futodds non ambiguo e snapshot SIM

Scheda Next Play (16-nextplay.md §10), collegata alla Issue #4 e all'issue #81. LIVE OFF. REAL OFF. Budget reale 0 €. Nessuna chiave reale usata nei test.

### 1. Identificativo
RC-NP02

### 2. Titolo
Next Play: catalogo integrale (sport, competizioni, eventi, ricerca, popolari, in evidenza, live, storico quote, multisport), mapping Futodds non ambiguo e snapshot SIM

### 3. Fase
H — Integrazione specifica provider

### 4. Priorità
P1 · Classe: OBBLIGATORIO

### 5. Obiettivo
Implementare tutte le operazioni di lettura documentate (sports, competitions, menu-competitions, catalog/matches e scheda, facets, popular, featured, live-scores, matches upcoming/live, by-ref, by-external, mercato, refresh-quote in sola lettura di prezzo, odds-history, prematch/{sport}/matches) con disponibilità in client, adapter, interfaccia e strategie; correggere NP-MAP-1…3 e NP-SIM-1.

### 6. Motivazione
Riconoscimento delle squadre per sottostringa; fallback per posizione; sorgente betsapi fissata nel codice; getMarketData sempre CLOSED.

### 7. Requisiti di origine
Mandato §12; Disposizione aggiuntiva del proprietario del 20/12/2026 (16-nextplay.md §13) §2 e §10; guida ufficiale (external_ids, 404 su riferimento ritirato, mercato sospeso = non scommettere; facets entro 48 ore; per_page massimo 50/100).

### 8. Stato attuale (main 221d3d3)
Assente.

### 9. Problema da risolvere
Una corrispondenza incerta non deve mai autorizzare un ordine.

### 10. Risultato atteso
Ogni operazione di lettura classificata nella matrice §7 con i 12 attributi; strategie e tip Next Play in SIM con snapshot reale del mercato (migliore back/lay e quantità al primo livello); ambiguità → nessun ordine, con motivo nel log. Futodds usato solo per gli sport che copre.

### 11. Provider interessati
Next Play Exchange (famiglia: API REST ufficiale con chiave personale, AGENTS.md §3.1). Nessun altro provider viene modificato; regressione su tutti gli esistenti.

### 12. File e componenti
src/nextplay/{nextplayMarketCatalog,nextplayMarkets}.ts; NextPlayProvider (solo lettura: getMarkets, getMarketData, resolveMarketSelection); src/tips/{betfairNextplayMarketMap,mapTipMarket}.ts; src/futodds/{matchesLinks,FutoddsClient}.ts; src/api/BotEngine.ts; UI Dashboard e Strategies.

### 13. Contratti da rispettare
Modello snapshot SIM di RC-D01…D03; contratto delle capability; decisioni Futodds (RC-E01 resta ultima, nessun acquisto).

### 14. Attività
Corrispondenza esatta e normalizzata tramite role; vietato il fallback per posizione; sorgente dal link; gestione di 404, mercato sospeso o chiuso, eventi duplicati, eventi conclusi e cambio di ID; paginazione con cursore; filtri e classificazioni; snapshot SIM con size e quote reali; nessuna profondità oltre il primo livello inventata.

### 15. Attività escluse
Invio reale; Combo (RC-NP06); corse (RC-NP07).

### 16. Dipendenze
RC-NP01, RC-D03.

### 17. Prerequisiti
RC-NP01 mergiata.

### 18. Rischi
Formati di role non documentati come enum: si gestiscono solo i valori osservati nei fixture, il resto → ambiguo.

### 19. Compatibilità retroattiva
Prefisso np: per gli id dei tip, additivo.

### 20. Dati e configurazioni
Mappa betfairToNextplayMarketMap additiva.

### 21. Test unitari
Mapping di tutte le famiglie di mercato; parseNextPlayLink (host, percorsi, input malformati); parser di ognuna delle operazioni di lettura su fixture conformi all'OpenAPI.

### 22. Test di integrazione
Flusso Futodds → partita → mercato → selezione con fixture conformi all'OpenAPI.

### 23. Test di regressione
Mapping e tip degli altri provider invariati.

### 24. Test negativi
Squadre omonime o parziali; selezioni senza role; 404; mercato sospeso; quote_token assente.

### 25. Test di sicurezza
I testi restituiti (nomi delle squadre) sono trattati come dati, senza injection nei log o nell'interfaccia.

### 26. Test SIM
Strategie Next Play eseguite in SIM con lo snapshot; nessuna chiamata a POST /exchange/bets.

### 27. Sandbox
Next Play non documenta alcuna sandbox o demo (16-nextplay.md §4, §9): NOT EXECUTED / BLOCKED, mai PASS.

### 28. REAL read-only
NOT EXECUTED: vietato dai vincoli permanenti (nessun accesso a conti reali, neppure in lettura). Solo in RC-NP05, se il proprietario lo autorizza.

### 29. Linux
CI Linux (verify, linux-packages, linux-install-smoke) verde al primo tentativo sullo SHA finale.

### 30. Windows
CI Windows (verify, windows-packages, windows-install-smoke) verde al primo tentativo sullo SHA finale.

### 31. Agent37
Come RC-NP01, se richiesto.

### 32. Installazione
Smoke test esistenti.

### 33. Crash/restart
Nessuno stato nuovo persistente oltre a impostazioni e tip.

### 34. Criteri di accettazione misurabili
Tutte le operazioni GET di catalogo e mercato (18 incluse refresh-quote e prematch) con test positivo e negativo; 0 ordini (SIM inclusi) su corrispondenze ambigue; controprove fallite sul codice upstream per NP-MAP-1 e NP-MAP-2.

### 35. Evidenze richieste
Output dei test e controprove.

### 36. Condizioni di blocco
Un mapping che richiede dati non documentati porta a BLOCKED per quel mercato.

### 37. Procedura di rollback
Revert del merge commit tramite PR dedicata. Nessuna migrazione distruttiva: le colonne e le impostazioni aggiunte sono additive e ignorate dal codice precedente.

### 38. Revisione indipendente
Sessione indipendente, rapporto completo con tutti i finding in un giro, verifiche mirate in seguito; esito APPROVED sullo SHA finale (AGENTS.md §12.3).

### 39. Condizioni di merge
Criteri di accettazione PASS; nessun blocker; revisione APPROVED sullo SHA finale; CI obbligatoria verde; nessun conflitto; documentazione (16-nextplay.md, matrice §7, #81, #4) coerente.

### 40. Verifiche post-merge
CI su main del merge commit verde; matrice di copertura e conteggi aggiornati; rapporto §10 nella PR, nella #4 e nella #81.

### 41. Funzionalità sbloccate
RC-NP03.

