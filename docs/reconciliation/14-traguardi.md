# 14 — Traguardi operativi

Stati: Disponibile · Parzialmente disponibile · Implementato ma non certificato · Da implementare · Bloccato da condizioni esterne.

| Traguardo | Stato attuale | Dopo la PR |
|---|---|---|
| Installare OpenBot su Linux | Disponibile (deb/AppImage, CI install-smoke; GUI su desktop fisico non certificata) | RC-M02 per la stabilità prolungata |
| Installare su Windows con doppio click | Disponibile in CI (NSIS/portable, install-smoke); installazione con GUI su desktop Windows fisico NON certificata | RC-N02 |
| Aggiornare senza perdere le configurazioni | Parzialmente disponibile (upgrade 0.1.0→0.1.1 testato) | RC-N02 |
| Collegare Futodds | Disponibile (token protetto dal sistema o fornito all'avvio, inviato nell'intestazione) | RC-E01 (verifica reale, consumi) |
| Ricevere dati affidabili in tempo reale | Parzialmente disponibile (polling, nessun controllo di età) | RC-F01, RC-D05 (età massima snapshot operativo 5 s, approvata il 20/12/2026) |
| Creare e modificare strategie | Disponibile | — |
| Simulare realisticamente gli ordini | Parziale: Betfair multi-livello; Magic, BetDEX, 4casters, Golazo, 96EX e Betional multi-livello, livello 1 (RC-D01…D04) | RC-O01 (età dei prezzi, ritardo e commissioni: RC-D05, `75c733b`, #112) |
| Gestire strategie contemporanee | Parzialmente disponibile (nessuna politica sui conflitti) | RC-F01 (politica configurabile anti-duplicazione e conflitti approvata il 20/12/2026) |
| Usare singolarmente ciascun exchange | In SIM: dopo la scheda H e la scheda D del provider. In REAL: bloccato da condizioni esterne | H/D del provider; RC-P* |
| Recuperare ordini dopo un crash | Implementato ma non certificato (L1): riconciliazione automatica BetDEX e 4casters (4casters/Golazo: esito incerto risolto nella stessa esecuzione dal lookup per userReference, RC-H04; ordine trovato al riavvio in RC-H12); Magic Markets: riconciliazione automatica read-only al riavvio tramite tracked/{request_uuid} (RC-R01, #94; 404 o errore → UNKNOWN); Betfair, Betional e 96EX: esito incerto persistito come UNKNOWN senza reinvio dopo il riavvio (RC-H01, RC-H02, RC-H05), risoluzione assistita dall'operatore (RC-R02, #104, DT-019) | RC-R01, RC-R02, RC-H12, RC-C03 |
| Gestire abbinamenti parziali | Implementato in SIM (L2); REAL implementato ma non certificato (L1): quantità richiesta, abbinata e aperta separate (RC-C02, #105, DT-020) | RC-C02 |
| Gestire il cashout dove supportato | Da implementare (obbligatorio dal 20/12/2026) | RC-Q02 |
| Gestire posizioni e responsabilità | Parzialmente disponibile (esposizione locale) | RC-I02 |
| Verificare saldo e contabilità | Parzialmente disponibile | RC-L01 |
| Eseguire automazioni H24 | Da implementare | RC-M01, RC-M02 |
| Usare OpenBot stabilmente su Agent37 | Implementato ma non certificato | RC-M02 |
| Completare la certificazione di ciascun provider | Bloccato da condizioni esterne (registro G) | RC-P01..P09 |
| Condizioni tecniche per una futura operatività reale | Da implementare | Tutte le schede B, RC-O01, RC-N03, L4 dei provider, RC-P10, più l'approvazione del proprietario e un budget |

## Traguardi Next Play (mandato e disposizione aggiuntiva del 20/12/2026; `16-nextplay.md` §13)

| Traguardo | Stato attuale | Dopo la PR |
|---|---|---|
| Configurare la chiave Next Play in modo sicuro (anche su VPS headless) | Da implementare | RC-B06 (archivio universale, nessun fallback `basic_text`), RC-NP01 |
| Consultare catalogo, eventi, mercati, quote, live e storico quote | Da implementare | RC-NP02 |
| Simulare scommesse singole BACK/LAY con ciclo ordini sicuro | Da implementare | RC-NP02 (snapshot), RC-NP03 |
| Simulare Combo e corse di cavalli e levrieri | Da implementare | RC-NP06, RC-NP07 |
| Simulatore ad alta fedeltà con portafoglio virtuale ed etichette di fedeltà | Da implementare | RC-NP08 (livello 1) |
| Usare partite e quote autentiche con portafoglio virtuale | Bloccato da condizioni esterne (autorizzazione separata alle letture autenticate; tutte le operazioni richiedono la chiave) | RC-NP09 (predisposizione), poi autorizzazione del proprietario |
| Strategie, hedging, stop loss e take profit Next Play in SIM | Da implementare | RC-NP10 |
| Cashout nativo Next Play | Bloccato: nessun endpoint documentato | — |
| Sandbox ufficiale Next Play | Bloccato: non documentata | RC-NP11 (verifica periodica) |
| Certificazione REAL read-only Next Play | Bloccato da condizioni esterne | RC-NP05 |
