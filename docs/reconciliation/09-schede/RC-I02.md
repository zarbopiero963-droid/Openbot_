# RC-I02 — Posizioni aperte, P&L e responsabilità aggregati per account

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-I02

### 2. Titolo
Posizioni aperte, P&L e responsabilità aggregati per account

### 3. Fase
I — Gestione ordini e posizioni

### 4. Priorità
P2 · Classe: OBBLIGATORIO

### 5. Obiettivo
Mostrare e calcolare posizioni aperte, P&L e liability per account/provider da dati provider (dove supportato) e locali.

### 6. Motivazione
Matrice §7 "Gestione posizioni"; getOpenBets stub.

### 7. Requisiti di origine
A-POS-01

### 8. Stato attuale (main 4a9feba)
Esposizione solo locale (BotEngine).

### 9. Problema da risolvere
Nessuna vista posizioni affidabile.

### 10. Risultato atteso
Servizio posizioni con fonte dichiarata (provider/locale).

### 11. Provider interessati
Tutti

### 12. File e componenti
src/execution/*, src/ui/*

### 13. Contratti da rispettare
RC-G02.

### 14. Attività
- Servizio posizioni
- UI
- Confronto locale vs provider

### 15. Attività escluse
Cashout/hedging (Q).

### 16. Dipendenze
RC-I01.

### 17. Prerequisiti
Nessuno.

### 18. Rischi
Divergenze: segnalate, non corrette automaticamente.

### 19. Compatibilità retroattiva
Nuovo.

### 20. Dati e configurazioni
Nessuna.

### 21. Test unitari
- T-I02-01: Parziali multipli BACK/LAY → atteso: liability corretta

### 22. Test di integrazione
- T-I02-02: Divergenza locale/provider → atteso: alert, nessuna mutazione

### 23. Test di regressione
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 24. Test negativi
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 25. Test di sicurezza
Nessun test di questa categoria per la scheda; i test della scheda sono elencati nelle altre sezioni 21–25.

### 26. Test SIM
Sì.

### 27. Sandbox
N/A.

### 28. REAL read-only
CONDIZIONATO.

### 29. Linux
CI Linux: typecheck, suite completa, build, npm audit, packaging deb/AppImage, install-smoke.

### 30. Windows
CI Windows: suite completa, build, NSIS/portable, install-smoke.

### 31. Agent37
SIM. Regole Agent37 (decisione del 20/12/2026): artefatto dell’esatto commit; installazione isolata quando applicabile; avvio, arresto, persistenza e riavvio; protezione dell’installazione esistente; nessuna modifica dei dati utente; distinguere estrazione, installazione, esecuzione compilata, mock, SIM, sandbox, REAL read-only e REAL operativo; limiti gVisor, libfuse2 e GUI documentati; verifica impossibile = BLOCKED o NOT EXECUTED.

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- Calcoli corretti 100%

### 35. Evidenze richieste
Test. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Nessuno.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Traguardo posizioni.

### Follow-up integrati (registro 18)

Le voci sono parte dell'ambito e dei criteri di accettazione di questa scheda. Dettagli: `../18-follow-up-register.md`.

- **FU-B04-C** — La tabella bets non registra il conto. Esposizione e risultato del giorno sono sommati per casa e modalità: con più conti della stessa casa i limiti di esposizione sono più severi, ma l'utile di un conto può coprire la perdita di un altro nel limite di perdita giornaliera. Test: T-I02-FU-01.
