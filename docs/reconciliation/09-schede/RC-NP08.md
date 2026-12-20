# RC-NP08 — Next Play: simulatore ad alta fedeltà livello 1 (dati sintetici e replay), ledger virtuale e isolamento SIM/REAL

Scheda Next Play (16-nextplay.md §10), collegata alla Issue #4 e all'issue #81. LIVE OFF. REAL OFF. Budget reale 0 €. Nessuna chiave reale usata nei test.

### 1. Identificativo
RC-NP08

### 2. Titolo
Next Play: simulatore ad alta fedeltà livello 1 (dati sintetici e replay), ledger virtuale e isolamento SIM/REAL

### 3. Fase
D — Simulatore

### 4. Priorità
P1 · Classe: OBBLIGATORIO

### 5. Obiettivo
Motore di simulazione Next Play deterministico per singole, Combo e corse, con ledger virtuale separato, classificazione della fedeltà e blocco degli endpoint finanziari prima della trasmissione.

### 6. Motivazione
Disposizione aggiuntiva del proprietario del 20/12/2026 (16-nextplay.md §13) §5 (livello 1), §6, §7.

### 7. Requisiti di origine
Disposizione aggiuntiva del proprietario del 20/12/2026 (16-nextplay.md §13) §5–§7; AGENTS.md §5; RC-D01…D05.

### 8. Stato attuale (main 221d3d3)
Assente.

### 9. Problema da risolvere
Provare l'intero sistema senza denaro reale, senza inventare liquidità, probabilità di esecuzione o profondità.

### 10. Risultato atteso
Saldo virtuale iniziale configurabile; disponibile, impegnato ed esposizione; responsabilità BACK/LAY; quote in milli e importi in minor; commissioni dai campi documentati; limiti min/max; scadenza delle quote; latenza configurabile; mercati sospesi e chiusi; rifiuti; PENDING, UNKNOWN e conferma ritardata (confirmation_delay_seconds); settlement, rimborsi e correzioni; persistenza, riavvio e crash recovery. Ogni esito porta un'etichetta di fedeltà: VERIFICABILE, STIMATA, SINTETICA o NON SIMULABILE, mostrata in interfaccia e nei report. Esecuzione solo entro la quantità al primo livello pubblicata; abbinamento parziale non documentato → NON SIMULABILE.

### 11. Provider interessati
Next Play Exchange (famiglia: API REST ufficiale con chiave personale, AGENTS.md §3.1). Nessun altro provider viene modificato; regressione su tutti gli esistenti.

### 12. File e componenti
src/nextplay/sim/* (motore, scenari, replay, ledger virtuale); classificatore degli endpoint per effetto; database o ambito logico SIM separato; UI etichette di fedeltà; report.

### 13. Contratti da rispettare
Modello SIM di main (RC-D01…D05); gate SIM/REAL RC-B03 nel livello di esecuzione; ledger SIM separato dalla contabilità REAL (RC-L01).

### 14. Attività
Classificazione delle 33 operazioni per effetto reale (lettura, anteprima non finanziaria dichiarata dalla guida, mutativa finanziaria); blocco a livello di trasporto di ogni operazione mutativa in SIMULATION; identificatori, registri e credenziali separati; scenari riproducibili con seme; replay di risposte consentite dai fixture; nessun passaggio automatico a REAL.

### 15. Attività escluse
Dati autentici (RC-NP09); hedging e strategie (RC-NP10); cashout (BLOCKED).

### 16. Dipendenze
RC-NP07, RC-D05.

### 17. Prerequisiti
RC-NP07 mergiata.

### 18. Rischi
Fedeltà sopravvalutata: mitigata dall'etichetta obbligatoria su ogni esito e dal divieto di liquidità inventata.

### 19. Compatibilità retroattiva
Additiva: nessuna modifica di stati, transizioni o schemi esistenti oltre colonne o tabelle nuove.

### 20. Dati e configurazioni
Ambito SIM separato e additivo; saldo virtuale configurabile; nessun dato REAL letto o modificato.

### 21. Test unitari
Ledger (responsabilità BACK/LAY, commissioni, rimborsi, correzioni); scadenza quote; limiti; etichette di fedeltà.

### 22. Test di integrazione
Scenari riproducibili end-to-end per singole, Combo e corse; stesso seme → stesso risultato.

### 23. Test di regressione
Suite completa; provider esistenti e schede RC-NP precedenti invariati.

### 24. Test negativi
Ogni operazione mutativa invocata in SIMULATION → bloccata prima del trasporto (spy di rete: 0 richieste); quota presente ma quantità assente → nessuna esecuzione.

### 25. Test di sicurezza
Mutation test sul gate SIM/REAL e sul classificatore; nessuna credenziale REAL accessibile dal motore SIM.

### 26. Test SIM
Copertura del §6 della disposizione con una riga per requisito nella matrice §7.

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
Crash con ordini PENDING e UNKNOWN simulati → ripresa coerente del ledger virtuale.

### 34. Criteri di accettazione misurabili
0 richieste di rete mutative in SIMULATION su tutti i test; 100% degli esiti con etichetta di fedeltà; ledger virtuale bilanciato al centesimo di minor in tutti gli scenari.

### 35. Evidenze richieste
Output dei test, controprove sul codice precedente, log CI redatti.

### 36. Condizioni di blocco
Un requisito del §6 non riproducibile con i dati documentati → NON SIMULABILE dichiarato, mai stimato in silenzio.

### 37. Procedura di rollback
Revert del merge commit tramite PR dedicata. Nessuna migrazione distruttiva: le colonne e le impostazioni aggiunte sono additive e ignorate dal codice precedente.

### 38. Revisione indipendente
Sessione indipendente, rapporto completo con tutti i finding in un giro, verifiche mirate in seguito; esito APPROVED sullo SHA finale (AGENTS.md §12.3).

### 39. Condizioni di merge
Criteri di accettazione PASS; nessun blocker; revisione APPROVED sullo SHA finale; CI obbligatoria verde; nessun conflitto; documentazione (16-nextplay.md, matrice §7, #81, #4) coerente.

### 40. Verifiche post-merge
CI su main del merge commit verde; matrice di copertura e conteggi aggiornati; rapporto §10 nella PR, nella #4 e nella #81.

### 41. Funzionalità sbloccate
RC-NP09, RC-NP10.

