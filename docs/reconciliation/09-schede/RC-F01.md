# RC-F01 — Protezione configurabile contro ordini duplicati e conflitti tra strategie; dati obsoleti; cooldown persistente (C-STALE-1, C-CONFL-1, C-COOL-1)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-F01

### 2. Titolo
Protezione configurabile contro ordini duplicati e conflitti tra strategie; dati obsoleti; cooldown persistente (C-STALE-1, C-CONFL-1, C-COOL-1)

### 3. Fase
F — Motore strategie

### 4. Priorità
P1 · Classe: OBBLIGATORIO

### 5. Obiettivo
Impedire duplicazioni involontarie e coordinare strategie concorrenti con una politica configurabile, persistente, valida dopo crash/riavvio e tra processi, senza impedire operazioni intenzionalmente distinte e autorizzate.

### 6. Motivazione
StrategyEngine.ts:46-210 cooldown in memoria (azzerato :59); nessun controllo età; idempotenza per strategia consente ordini concorrenti di strategie diverse.

### 7. Requisiti di origine
A-STR-01, C-STALE-1, C-CONFL-1, C-COOL-1

### 8. Stato attuale (main 4a9feba)
Vedi motivazione.

### 9. Problema da risolvere
Ordini su dati stantii o in conflitto.

### 10. Risultato atteso
Soglia di età configurabile; politica configurabile anti-duplicazione e conflitti approvata il 20/12/2026 (default: nessuna duplicazione involontaria; priorità, esclusività, cumulo autorizzato, hedging, cashout e operazioni opposte solo se configurati esplicitamente); protezione e cooldown persistenti in DB.

### 11. Provider interessati
Tutti

### 12. File e componenti
src/strategies/StrategyEngine.ts, src/api/BotEngine.ts, src/storage/*

### 13. Contratti da rispettare
Idempotenza esistente.

### 14. Attività
- Chiave di conflitto: provider, account, evento, mercato, selezione, direzione, modalità
- Considerare ordini aperti, parzialmente abbinati, PENDING e UNKNOWN
- Protezione persistente in DB sotto withOrderExecutionLock (crash, riavvio, più processi)
- Limiti di esposizione aggregati (RC-B04) applicati anche tra strategie
- Registrazione di ogni conflitto e decisione (RC-C01)
- Configurazioni esplicite: priorità tra strategie; esclusività per evento, mercato, selezione; cumulo intenzionale autorizzato; hedging; cashout; operazioni opposte intenzionali
- Nessuna strategia può aggirare rischio o anti-duplicato
- Età massima dei dati operativi e cooldown persistente al riavvio

### 15. Attività escluse
Dutching (RC-F02); implementazione di cashout/hedging (RC-Q02): qui solo la politica di autorizzazione.

### 16. Dipendenze
RC-B04.

### 17. Prerequisiti
Decisione del proprietario del 20/12/2026 (disposizione finale): approvata la politica di protezione configurabile descritta nelle attività.

### 18. Rischi
Blocchi eccessivi: logging motivazioni.

### 19. Compatibilità retroattiva
Strategie esistenti invariate.

### 20. Dati e configurazioni
Migrazione additiva.

### 21. Test unitari
- T-F01-01: Due strategie, stessa chiave di conflitto, default → atteso: secondo ordine bloccato e conflitto registrato
- T-F01-02: Ordine esistente PENDING/UNKNOWN/parziale con stessa chiave → atteso: nuovo ordine bloccato
- T-F01-03: Esclusività per evento attiva → atteso: nessun secondo ordine sull’evento da altra strategia
- T-F01-04: Priorità configurata A>B, segnali contemporanei → atteso: eseguito solo A
- T-F01-05: Cumulo intenzionale autorizzato esplicitamente → atteso: ordine consentito entro limiti aggregati
- T-F01-06: Operazione opposta intenzionale (hedging) autorizzata → atteso: consentita e registrata; senza autorizzazione bloccata
- T-F01-07: Dato operativo più vecchio della soglia → atteso: nessun segnale

### 22. Test di integrazione
- T-F01-09: Due processi con strategie in conflitto simultanee → atteso: al più un ordine piazzato
- T-F01-08: Protezione e cooldown dopo crash e riavvio → atteso: conflitto ancora rilevato; cooldown rispettato

### 23. Test di regressione
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 24. Test negativi
- T-F01-10: Strategia configurata per ignorare rischio o anti-duplicato → atteso: configurazione rifiutata

### 25. Test di sicurezza
- T-F01-11: Limite di esposizione aggregato superato da strategie diverse → atteso: ordine rifiutato

### 26. Test SIM
Sì.

### 27. Sandbox
N/A.

### 28. REAL read-only
N/A.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
SIM su artefatto. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
- T-F01-08: Protezione e cooldown dopo crash e riavvio → atteso: conflitto ancora rilevato; cooldown rispettato

### 34. Criteri di accettazione misurabili
- 0 duplicati involontari in tutti gli scenari
- 100% conflitti registrati con decisione
- Operazioni intenzionali autorizzate non bloccate

### 35. Evidenze richieste
Test. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Nessuna decisione mancante (politica approvata il 20/12/2026). Blocco solo se un requisito della politica entra in conflitto con il contratto comune: stop ed escalation al proprietario.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Strategie contemporanee sicure.
