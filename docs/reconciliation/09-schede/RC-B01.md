# RC-B01 — Rimozione della falsificazione di geolocalizzazione Betfair (D-GEO-1)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-B01

### 2. Titolo
Rimozione della falsificazione di geolocalizzazione Betfair (D-GEO-1)

### 3. Fase
B — Sicurezza e protezione fondi

### 4. Priorità
P0 · Classe: OBBLIGATORIO

### 5. Obiettivo
Eliminare ogni override di geolocalizzazione e ogni concessione automatica del permesso geolocation nelle sessioni browser Betfair, così che il sito riceva solo la posizione reale fornita dal sistema con il consenso dell’utente.

### 6. Motivazione
AGENTS.md §3.2 vieta di aggirare restrizioni geografiche; il codice imposta coordinate fisse di San Paolo indipendentemente dalla posizione reale (D-GEO-1, CRITICAL).

### 7. Requisiti di origine
A-GOV-03 (AGENTS.md §3.2), A-GOV-11 (§11 stop conditions), D-GEO-1

### 8. Stato attuale (main 4a9feba)
src/browser/betfairGeolocation.ts:4-8,28-40 (CDP Emulation.setGeolocationOverride San Paolo; permesso geolocation auto-concesso a origin che contiene "betfair"); BrowserManager.ts:323; externalChrome.ts:191-203; handleGeolocationRequiredPage ritenta 5 volte. Importato in 28cacd9, identico upstream S1/S3.

### 9. Problema da risolvere
Possibile elusione di controlli geografici del provider; rischio legale/contrattuale e di blocco account.

### 10. Risultato atteso
Nessuna chiamata Emulation.setGeolocationOverride nel codice; permesso geolocation gestito dal prompt/consenso esplicito o negato; pagina "geolocation-required" mostrata all’utente senza tentativi automatici; capability Betfair marcata BLOCKED se il sito richiede una posizione non disponibile.

### 11. Provider interessati
Betfair internazionale (betfair.com), Betfair Brasile (betfair.bet.br), Betfair Italia (futura)

### 12. File e componenti
src/browser/betfairGeolocation.ts, src/browser/BrowserManager.ts, src/browser/externalChrome.ts, src/betfair/betfairSite.ts (User-Agent forzati, solo valutazione), tests/browser/*

### 13. Contratti da rispettare
AGENTS.md §3.2 (sessione autenticata dall’utente, nessun bypass); fail-closed §5.

### 14. Attività
- Rimuovere SAO_PAULO_GEO, applyGeolocationOverride (betfairGeolocation.ts) e applyGeolocation (externalChrome.ts:191-203), inclusi overridePermissions (externalChrome.ts:184)
- Usare esclusivamente la localizzazione autentica e i normali controlli del provider: nessuna concessione automatica del permesso geolocation
- Pagina "geolocation-required" mostrata all’utente senza tentativi automatici; capability BLOCKED
- Ricerca su tutto il repository di impostazioni equivalenti (Emulation.*, setGeolocationOverride, overridePermissions, coordinate fisse, timezone/locale forzati) e rimozione
- Confronto origin esatto (hostname in allowlist) al posto di includes("betfair")
- Betfair internazionale e Betfair Italia come configurazioni distinte (nessuna condivisione implicita)
- Valutazione documentata dei User-Agent forzati (betfairSite.ts:7-15)
- Nessun aggiramento di restrizioni geografiche, MFA, CAPTCHA o controlli dell’operatore

### 15. Attività escluse
Modifiche al flusso ordini, al login o ai domini supportati; nessuna nuova capability.

### 16. Dipendenze
Nessuna (prima PR della sequenza).

### 17. Prerequisiti
Decisione del proprietario del 20/12/2026 (disposizione finale): APPROVATA la rimozione completa della geolocalizzazione artificiale; nessun prerequisito residuo. RC-B01 è la prima PR di sviluppo.

### 18. Rischi
Il sito Betfair può smettere di funzionare dove richiede la posizione: atteso e corretto (BLOCKED, non aggirato).

### 19. Compatibilità retroattiva
Le sessioni salvate restano; nessuna migrazione dati.

### 20. Dati e configurazioni
Nessun dato utente modificato; partizione sessione invariata.

### 21. Test unitari
- T-B01-01: Nessun export/uso di setGeolocationOverride (test statico su sorgenti src/) → atteso: 0 occorrenze
- T-B01-02: Permission handler: geolocation da origin non allowlisted → atteso: negato
- T-B01-03: Permission handler: origin "evilbetfair.example" → atteso: negato (match esatto hostname)
- T-B01-04: Configurazione Betfair internazionale e Betfair Italia → atteso: domini, partizioni e impostazioni distinti

### 22. Test di integrazione
- T-B01-05: BrowserManager.ensureView con webContents mock → atteso: debugger.attach/sendCommand Emulation.* mai invocati
- T-B01-06: Pagina geolocation-required simulata → atteso: nessun reload automatico; stato BLOCKED + log

### 23. Test di regressione
- T-B01-07: Suite browser/betfair esistente → atteso: PASS invariata salvo test che asserivano l’override, aggiornati con motivazione

### 24. Test negativi
- T-B01-08: Richiesta geolocation da iframe terzo → atteso: negata

### 25. Test di sicurezza
- T-B01-09: Ricerca nel bundle buildato (out/) di "setGeolocationOverride" → atteso: 0 occorrenze
- T-B01-10: Ricerca nel repository di Emulation.*, overridePermissions, coordinate fisse e timezone/locale forzati → atteso: 0 occorrenze (escluso codice di test che verifica l’assenza)

### 26. Test SIM
N/A (nessun impatto sul simulatore).

### 27. Sandbox
N/A (Betfair: nessuna sandbox verificata; docs 403).

### 28. REAL read-only
NON richiesto; eventuale verifica manuale dell’utente sul proprio account, senza bypass.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Installazione isolata dell’artefatto (XDG temporaneo, sysroot) e grep del bundle installato: 0 occorrenze override; nessun avvio contro Betfair reale. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- 0 occorrenze di Emulation.setGeolocationOverride in src/ e nel bundle
- Test permission handler 3/3 PASS
- Suite completa PASS Linux+Windows

### 35. Evidenze richieste
Diff, output grep su sorgenti e bundle, log test, run CI, report Agent37. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Qualsiasi impostazione equivalente non rimovibile senza modificare il perimetro: stop ed escalation.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Ripresa delle schede Betfair (RC-H01, RC-H06, RC-H14; certificazioni RC-P01 e RC-P02) in conformità.
