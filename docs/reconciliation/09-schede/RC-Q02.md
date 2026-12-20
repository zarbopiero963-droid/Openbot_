# RC-Q02 — Cashout totale/parziale, manuale/automatico, e hedging dove supportati e consentiti (automatico: solo dati sintetici e SIM)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15) — approvazione concessa il 20/12/2026 (Issue #4, commento 7886217962), esecuzione secondo l’ordine della roadmap. Sviluppo e prove delle uscite automatiche solo con dati sintetici e SIM; nessun accesso a conti reali, nessuna operazione reale. LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-Q02

### 2. Titolo
Cashout totale/parziale, manuale/automatico, e hedging dove supportati e consentiti (automatico: solo dati sintetici e SIM)

### 3. Fase
Q — Funzionalità aggiuntive approvate

### 4. Priorità
P3 · Classe: OBBLIGATORIO (decisione del proprietario 20/12/2026, Issue #4 commento 7886217962)

### 5. Obiettivo
Cashout totale e parziale, manuale e automatico; hedging e distribuzione del risultato tra esiti; anteprima economica e verifica della liquidità, dove supportati e consentiti dal provider (es. Magic Markets: cashout solo calcio secondo la documentazione).

### 6. Motivazione
Matrice §7; approvata come obbligatoria il 20/12/2026. Vincolo: il cashout automatico è un’uscita automatica, quindi solo dati sintetici e SIM.

### 7. Requisiti di origine
Requisito approvato dal proprietario il 20/12/2026 (Issue #4, commento 7886217962)

### 8. Stato attuale (main 4a9feba)
Assente.

### 9. Problema da risolvere
Funzione approvata come obbligatoria (Decisione del proprietario del 20/12/2026, Issue #4 commento 7886217962) con il perimetro di §5; nessun ampliamento oltre tale perimetro.

### 10. Risultato atteso
Cashout (totale/parziale, manuale/automatico) e hedging con distribuzione del risultato, anteprima economica e verifica della liquidità, disponibili solo dove il provider li supporta e consente; capability non supportate dichiarate esplicitamente. Uscite automatiche certificate solo a livello mock/SIM.

### 11. Provider interessati
Vari

### 12. File e componenti
Da individuare nella PR dedicata, prima dell’implementazione (fase di baseline).

### 13. Contratti da rispettare
Contratti ordini comuni (AGENTS.md §4): cashout (totale/parziale, manuale/automatico) e hedging sono invii di ordini e devono riusare i contratti approvati — stati PENDING/UNKNOWN, customerRef/riferimento client stabile e idempotenza, quantità parziali/abbinate, cancellazione, nessun retry cieco dopo timeout o risposta persa (lookup read-only e riconciliazione prima di qualsiasi nuovo invio), nessuna promozione ad ACCEPTED/REJECTED senza evidenza del provider, storico di audit. Semantiche specifiche del provider (precisione, tipi d’ordine, commissioni, regolamento) preservate. Limiti di stake/esposizione, kill-switch, isolamento account e separazione delle modalità applicati nel livello di esecuzione, non solo nell’interfaccia (AGENTS.md §5). Nessuna modifica dei contratti comuni oltre il perimetro approvato.

### 14. Attività
- Prima dell’implementazione: completare criteri (§34) e test specifici (§21–25, T-Q02-xx) entro il perimetro di §5
- Implementazione nel solo perimetro di §5

### 15. Attività escluse
Tutto il resto.

### 16. Dipendenze
RC-O01.

### 17. Prerequisiti
Approvata (Decisione del proprietario del 20/12/2026, Issue #4 commento 7886217962); RC-O01 completata.

### 18. Rischi
Scope creep; doppio cashout/hedge per retry o risposta persa; cashout parziale su quantità non aggiornata (abbinamenti parziali); liquidità o prezzo cambiati tra anteprima e invio; capability non supportata o non consentita dal provider presentata come disponibile; cashout automatico attivato fuori da SIM; esposizione o limiti superati dall’ordine di copertura.

### 19. Compatibilità retroattiva
Da completare prima dell’implementazione: nessuna regressione degli ordini e delle posizioni esistenti; funzionalità disattivata per impostazione predefinita.

### 20. Dati e configurazioni
Da completare prima dell’implementazione: impostazioni (e, per RC-Q03, contatori dei limiti giornalieri) persistite con migrazioni solo additive; nessun dato utente alterato.

### 21. Test unitari
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 22. Test di integrazione
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 23. Test di regressione
- T-Q02-01: Suite completa → atteso: PASS

### 24. Test negativi
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 25. Test di sicurezza
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 26. Test SIM
Obbligatori: tutte le uscite automatiche verificate solo con dati sintetici e SIM; scenari da completare prima dell’implementazione (incluse risposte perse, esiti PENDING/UNKNOWN, abbinamenti parziali, riavvio).

### 27. Sandbox
N/A.

### 28. REAL read-only
N/A.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
Da valutare. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- Da completare prima dell’implementazione, come richiesto dalla decisione; devono coprire integralmente il perimetro di §5

### 35. Evidenze richieste
Da completare prima dell’implementazione. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Prerequisiti non soddisfatti, capability non supportata o non consentita dal provider (BLOCKED), o necessità di uscire dal perimetro di §5. Qualsiasi prova di uscita automatica fuori da dati sintetici/SIM.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Funzionalità del perimetro di §5 (decisione del 20/12/2026).
