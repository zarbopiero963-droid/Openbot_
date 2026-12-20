# RC-H01 — Betfair: stop al retry cieco su endpoint alternativi e customerRef stabile (D-AMB-3, I-05)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-H01

### 2. Titolo
Betfair: stop al retry cieco su endpoint alternativi e customerRef stabile (D-AMB-3, I-05)

### 3. Fase
H — Integrazione specifica provider

### 4. Priorità
P0 · Classe: OBBLIGATORIO

### 5. Obiettivo
Eliminare il percorso che classifica come REJECTED un esito ambiguo di placement su Betfair internazionale/Brasile e aggiungere lookup read-only prima di qualsiasi nuovo invio.

### 6. Motivazione
D-AMB-3 (src/betfair/BetfairApiExecutor.ts:445-544): su esito non ok passa fino a 6 endpoint di placement alternativi in sequenza; customerRef non lookup-capable.

### 7. Requisiti di origine
A-GOV-04, D-AMB-3

### 8. Stato attuale (main 4a9feba)
src/betfair/BetfairApiExecutor.ts:445-544

### 9. Problema da risolvere
Possibile doppio ordine reale dopo esito ambiguo.

### 10. Risultato atteso
Esito ambiguo → UNKNOWN con reference stabile; riconciliazione read-only; nessun retry cieco.

### 11. Provider interessati
Betfair internazionale/Brasile

### 12. File e componenti
src/betfair/BetfairApiExecutor.ts, tests/betfairinternazionale/*

### 13. Contratti da rispettare
RC-G01; R1 opzione A.

### 14. Attività
- Interrompere la catena dopo il primo invio con esito incerto
- customerRef stabile derivato dal clientReference (I-05)
- Lookup read-only per customerRef tramite endpoint interno della sessione utente se disponibile, altrimenti UNKNOWN
- Documentare quali endpoint sono tentativi pre-invio (sicuri) e quali post-invio

### 15. Attività escluse
Nuove capability (open/history).

### 16. Dipendenze
RC-G01.

### 17. Prerequisiti
RC-B01 (geolocalizzazione) completata.

### 18. Rischi
Lookup non disponibile → UNKNOWN permanente (fail-closed, procedura operatore).

### 19. Compatibilità retroattiva
Nessuna migrazione.

### 20. Dati e configurazioni
Nessuna.

### 21. Test unitari
- T-H01-01: Errore di trasporto dopo invio → atteso: UNKNOWN, nessun secondo invio
- T-H01-02: Risposta ok con id → atteso: ACCEPTED/UNMATCHED come oggi

### 22. Test di integrazione
- T-H01-04: Risposta persa dopo invio (mock) → atteso: UNKNOWN, riconciliato al lookup

### 23. Test di regressione
- T-H01-05: Suite provider → atteso: PASS

### 24. Test negativi
- T-H01-03: Lookup restituisce lista vuota → atteso: UNKNOWN (non REJECTED) salvo prova documentata

### 25. Test di sicurezza
Nessun test specifico oltre alla suite completa (motivazione: fuori perimetro della scheda).

### 26. Test SIM
SIM non toccato.

### 27. Sandbox
Nessuna sandbox ufficiale trovata (19/12/2026). Docs ufficiali Betfair HTTP 403 (BLOCKED).

### 28. REAL read-only
CONDIZIONATO: lookup read-only su account utente autorizzato (RC-P*).

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Artefatto isolato con mock di rete in-process; nessun accesso a Betfair reale.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- 0 secondi invii negli scenari di fault injection
- 100% esiti ambigui → UNKNOWN

### 35. Evidenze richieste
Test, CI, Agent37. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Impossibilità di distinguere invio avvenuto/non avvenuto: tutti post-invio → UNKNOWN.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Sicurezza ordini del provider; prerequisito certificazione.
