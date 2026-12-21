# RC-R01 — Magic Markets: riconciliazione al riavvio degli ordini UNKNOWN tramite request_uuid e tracked/{uuid} (FU-H03-A)

Scheda derivata dal censimento dei follow-up (mandato operativo supplementare del proprietario del 21/12/2026, §9: creazione autorizzata delle schede tecniche necessarie). Numerazione 1–62 e schede RC-NP invariate. LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-R01

### 2. Titolo
Magic Markets: riconciliazione al riavvio degli ordini UNKNOWN tramite request_uuid e tracked/{uuid} (FU-H03-A)

### 3. Fase
R — Follow-up consolidati

### 4. Priorità
P1 · Classe: OBBLIGATORIO

### 5. Obiettivo
Risolvere dopo un riavvio, in sola lettura, le righe Magic Markets REAL rimaste UNKNOWN dopo un esito incerto, usando il riferimento del cliente persistito (request_uuid) e l’endpoint ufficiale `GET /v2/orders/tracked/{uuid}/`.

### 6. Motivazione
FU-H03-A (revisione #87, o-4; DT-005). RC-H03 risolve l’esito incerto solo durante il placement; al riavvio `OrderReconciliationService` restituisce `unsupported` per Magic Markets e la riga resta UNKNOWN per sempre, con esposizione bloccata. L’endpoint ufficiale esiste ed è documentato (llms-full.txt, sha256 15cd4184…8bd9).

### 7. Requisiti di origine
A-GOV-04, D-AMB-2, FU-H03-A

### 8. Stato attuale (main 6798f02)
`src/execution/OrderReconciliationService.ts` (REAL schedulato solo per BetDEX); `src/magicmarkets/MagicApi.ts` `getTrackedOrder` (RC-H03); test `tests/magicmarkets/magicUncertainRestart.test.ts` dimostra UNKNOWN persistente senza reinvio.

### 9. Problema da risolvere
Ordini Magic UNKNOWN non riconciliati automaticamente dopo un crash o un riavvio.

### 10. Risultato atteso
Righe UNKNOWN Magic con riferimento valido → ACCEPTED/UNMATCHED/stato mappato se `tracked` risponde 200; restano UNKNOWN con 404, 400, 401/403, 5xx, rete o risposta ambigua; mai un nuovo invio; mai REJECTED dal solo lookup.

### 11. Provider interessati
Magic Markets

### 12. File e componenti
src/magicmarkets/MagicMarketsProvider.ts (`findOrdersByClientReference` o equivalente `OrderReferenceLookup`), src/execution/OrderReconciliationService.ts (scheduling REAL per Magic), tests/magicmarkets/*, tests/execution/*

### 13. Contratti da rispettare
RC-G01 (contratto UNKNOWN; `pollReconcileLookup`); DT-005; AGENTS.md §4; nessuna modifica di schema o stati.

### 14. Attività
- `OrderReferenceLookup` Magic basato su `getTrackedOrder(request_uuid)` con normalizzazione `magicRequestUuid`
- Scheduling REAL per Magic nel servizio di riconciliazione, con lo stesso perimetro di BetDEX (account, modalità, limiti)
- Mappatura dello stato dell’ordine trovato con le regole di RC-H03 (reconciled al placement → UNKNOWN resta valido solo per il placement; nel recupero usare le regole di settlement esistenti)
- Nessuna cancellazione, chiusura o reinvio automatico durante la riconciliazione
- Registro dell’esito (log senza segreti) e aggiornamento del registro dei follow-up

### 15. Attività escluse
Gestione manuale assistita (RC-R02); lista ordini, updates, posizione e heartbeat (RC-H11).

### 16. Dipendenze
RC-H03 (completata, PR #87).

### 17. Prerequisiti
Nessuno.

### 18. Rischi
Lookup non disponibile o ambiguo → UNKNOWN invariato (fail-closed). Ordini purgati upstream dopo alcuni giorni → 404 non prova l’assenza: resta UNKNOWN (procedura operatore, RC-R02).

### 19. Compatibilità retroattiva
Nessuna migrazione; righe legacy con riferimento non UUID → nessun lookup, UNKNOWN invariato.

### 20. Dati e configurazioni
Nessuna.

### 21. Test unitari
- T-R01-01: riga UNKNOWN con request_uuid valido e tracked 200 → stato mappato, betId = order_id, 0 POST
- T-R01-02: tracked 404 / 400 / 401 / 403 / 5xx / rete → resta UNKNOWN, nessun REJECTED

### 22. Test di integrazione
- T-R01-03: engine + storage reali, crash dopo esito incerto, riavvio → riconciliazione read-only, 0 reinvii, 0 duplicati

### 23. Test di regressione
- T-R01-04: suite di riconciliazione BetDEX e RC-H03 invariate

### 24. Test negativi
- T-R01-05: riferimento legacy non UUID o mancante → nessuna chiamata, UNKNOWN invariato

### 25. Test di sicurezza
T-R01-06 (concorrenza/sicurezza): riconciliazione concorrente con un nuovo segnale della stessa strategia → nessun invio finché la riga è UNKNOWN; log privi di chiave API.

### 26. Test SIM
SIM non toccato (REAL schedulato solo con modalità REAL).

### 27. Sandbox
Nessuna sandbox ufficiale documentata (NOT FOUND).

### 28. REAL read-only
CONDIZIONATO: solo in RC-P06, con autorizzazione e conformità ToS 27.1/5.7 (G-04).

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Harness in-process sull’artefatto installato in isolamento (livello 1 su artefatto, `fetch` simulato) con conteggio esatto di POST e GET; controprova sul bundle di main. Regole Agent37 invariate (decisione del 20/12/2026).

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Crash dopo POST incerto e riavvio: oggetto principale della scheda (T-R01-03).

### 34. Criteri di accettazione misurabili
- 0 POST durante la riconciliazione in tutti gli scenari
- 100% delle risposte non 200 → UNKNOWN invariato
- controprova: i nuovi test falliscono su main 6798f02

### 35. Evidenze richieste
Test, controprova, CI, Agent37 (livello 1 su artefatto). Report §10 con livello di evidenza per capability.

### 36. Condizioni di blocco
Certificazione REAL condizionata a G-04 (ToS 27.1/5.7) e a RC-P06; nessun accesso a conti reali.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; follow-up nuovi registrati in `18-follow-up-register.md` (AGENTS.md §14); una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), chiusura dell’issue, aggiornamento Issue #4, del registro dei follow-up e del conteggio con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Riduzione delle righe UNKNOWN permanenti Magic; prerequisito di RC-P06.
