# RC-M02 — Stabilità prolungata e risorse su Agent37 (CPU, RAM, disco, log)

Scheda di pianificazione collegata alla Issue #4 (riconciliazione generale, punto 11). **Non è un’autorizzazione a implementare**: lo sviluppo riprende solo dopo l’approvazione del proprietario (punto 15). LIVE OFF. Budget reale zero.

### 1. Identificativo
RC-M02

### 2. Titolo
Stabilità prolungata e risorse su Agent37 (CPU, RAM, disco, log)

### 3. Fase
M — Automazione H24

### 4. Priorità
P2 · Classe: OBBLIGATORIO

### 5. Obiettivo
Eseguire e documentare un soak test SIM di durata definita su Agent37 con metriche CPU/RAM/disco e assenza di leak.

### 6. Motivazione
§10 stabilità H24, risorse VPS; GUI lunga mai certificata (PR #1 SIGTRAP allo shutdown).

### 7. Requisiti di origine
A-H24-02, D-GUI-1

### 8. Stato attuale (main 4a9feba)
Solo smoke Xvfb.

### 9. Problema da risolvere
Stabilità non dimostrata.

### 10. Risultato atteso
Report soak con soglie.

### 11. Provider interessati
SIM

### 12. File e componenti
scripts/agent37/*, docs/certification/*

### 13. Contratti da rispettare
Vincoli Agent37.

### 14. Attività
- Script soak
- Metriche
- Report

### 15. Attività escluse
REAL.

### 16. Dipendenze
RC-M01, RC-C04, RC-G05.

### 17. Prerequisiti
Durata e soglie approvate dal proprietario.

### 18. Rischi
Risorse VPS limitate.

### 19. Compatibilità retroattiva
N/A.

### 20. Dati e configurazioni
Profilo temporaneo.

### 21. Test unitari
Nessun test specifico oltre alla suite completa (motivazione: fuori perimetro della scheda).

### 22. Test di integrazione
Nessun test specifico oltre alla suite completa (motivazione: fuori perimetro della scheda).

### 23. Test di regressione
Nessun test specifico oltre alla suite completa (motivazione: fuori perimetro della scheda).

### 24. Test negativi
Nessun test specifico oltre alla suite completa (motivazione: fuori perimetro della scheda).

### 25. Test di sicurezza
Nessun test specifico oltre alla suite completa (motivazione: fuori perimetro della scheda).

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
Sì (oggetto).

### 32. Installazione
install-smoke CI Linux/Windows sull’artefatto della PR.

### 33. Crash/restart
Suite crash-recovery E03 esistente invariata (regressione).

### 34. Criteri di accettazione misurabili
- Soglie approvate rispettate

### 35. Evidenze richieste
Report metriche. Report §10 AGENTS.md con livello di evidenza per capability.

### 36. Condizioni di blocco
Agent37 non disponibile.

### 37. Procedura di rollback
Revert del commit squash su main tramite nuova PR; migrazioni solo additive con backup verificato pre-migrazione, nessun rollback distruttivo dei dati utente; eventuale ripristino da backup solo con conferma del proprietario.

### 38. Revisione indipendente
Obbligatoria in una NUOVA sessione separata dall’implementatore; verifica autonoma di codice, test, CI e evidenze; vietata l’autocertificazione.

### 39. Condizioni di merge
Tutti i gate PASS: typecheck, suite completa, build, npm audit, CI Linux e Windows, packaging, install-smoke, Agent37 dove indicato, revisione indipendente APPROVED, 0 thread aperti; una sola PR di lavoro alla volta; LIVE OFF.

### 40. Verifiche post-merge
Verifica del commit di merge su main, workflow push Linux/Windows completati PASS (inclusi eventuali attempt falliti da riportare), aggiornamento Issue #4 e della scheda con report §10 AGENTS.md.

### 41. Funzionalità sbloccate
Uso stabile su Agent37.
