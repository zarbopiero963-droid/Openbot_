# 11 — Matrice delle dipendenze

Regola di certificazione (decisione del proprietario del 20/12/2026, n-1): nessun provider può essere dichiarato certificato LIVE senza la propria certificazione read-only precedente; RC-P10 dipende da RC-P01…RC-P08, inclusa RC-P02 (Betfair Italia, condizionata a RC-H14).

| ID | Dipende da | Prerequisiti esterni / decisioni |
|---|---|---|
| RC-B01 | — | Decisione del proprietario del 20/12/2026 (disposizione finale): APPROVATA la rimozione completa della geolocalizzazione artificiale; nessun prerequisito residuo. RC-B01 è la prima PR di sviluppo. |
| RC-N03 | — | Nessuno: la diagnosi parte dalle evidenze già disponibili (run 49818264509 attempt 1, 50543392983 attempt 1, 49678678874) e da una riproduzione attiva su un branch diagnostico non destinato al merge (come caabfa1 nella PR #12). |
| RC-G01 | RC-B01 | Nessuno. |
| RC-H01 | RC-G01 | RC-B01 (geolocalizzazione) completata. |
| RC-H02 | RC-G01 | Nessuno. |
| RC-H03 | RC-G01 | Nessuno. |
| RC-H04 | RC-G01 | Nessuno. |
| RC-H05 | RC-G01 | Nessuno. |
| RC-B02 | RC-B01 | Nessuno. |
| RC-B03 | RC-B02 | Nessuno. |
| RC-B04 | RC-B03 | Nessuno. |
| RC-A01 | RC-B03 | Nessuno. |
| RC-B05 | RC-B01 | Decisione del proprietario del 20/12/2026 (disposizione finale): I-12: DevTools disabilitati per impostazione predefinita nelle versioni di produzione e disponibili negli ambienti di sviluppo e diagnostica autorizzati. I-14: nessun codice affiliato; collegamenti ufficiali diretti; licenze e attribuzioni preservate. |
| RC-B06 | RC-B05 | Conferma documentale Futodds Bearer (Issue #13). |
| RC-C01 | RC-B06 | Nessuno. |
| RC-C02 | RC-C01 | Nessuno. |
| RC-C03 | RC-C01 | Nessuno. |
| RC-C04 | RC-B06 | Nessuno. |
| RC-G02 | RC-G01 | Nessuno. |
| RC-D01 | RC-B03 | Nessuno. |
| RC-D02 | RC-D01 | Conferma endpoint prezzi nell’OpenAPI (lettura verbatim). |
| RC-D03 | RC-D02 | Host API Golazo da confermare (NON VERIFICATO). |
| RC-D04 | RC-D03 | Terms 96EX non verificati (BLOCKED per REAL, non per SIM con fixture). |
| RC-D05 | RC-D04 | Nessuno. |
| RC-G03 | RC-B06 | Nessuno. |
| RC-G04 | RC-G03 | Nessuno. |
| RC-G05 | RC-G04 | Accesso Agent37 (Composio) disponibile. |
| RC-G06 | RC-G05 | Decisione del proprietario del 20/12/2026 (disposizione finale): operatore pilota = 96EX; prova iniziale offline con dati sintetici e fixture autorizzate; qualsiasi prova autenticata subordinata alla verifica dei termini e ad autorizzazione espressa. Se 96EX risulta definitivamente incompatibile: documentare il motivo e proporre Betional, senza aggirare restrizioni. |
| RC-H06 | RC-G05 | RC-B01. Decisione del proprietario del 20/12/2026 (disposizione finale): recuperare la documentazione ufficiale Betfair mediante fonti autorizzate; se resta inaccessibile, i requisiti che ne dipendono restano BLOCKED (si procede solo con evidenza osservata autorizzata). |
| RC-H07 | RC-H06, RC-G06 | Decisione del proprietario del 20/12/2026: Betional mantenuta; sviluppo offline, mock, SIM e test locali autorizzati; uso automatizzato REAL BLOCKED fino all’autorizzazione dell’operatore (T&C 7.3). |
| RC-H08 | RC-H07, RC-G06 | Termini 96EX da leggere (BLOCKED). |
| RC-H09 | RC-H08 | Conferma ufficiale BetDEX su reference (R3). |
| RC-H10 | RC-H09 | Nessuno. |
| RC-H11 | RC-H10 | Decisione del proprietario del 20/12/2026: Magic Markets: funzionalità tecniche e SIM offline; nessuna automazione su account reali (ToS 27.1 e 5.7); verifica o autorizzazione ufficiale prima della certificazione REAL. |
| RC-H12 | RC-H11 | Decisione del proprietario del 20/12/2026 (disposizione finale): acquisire e verificare i termini ufficiali e le condizioni di utilizzo delle API 4casters; le funzionalità REAL restano subordinate alle autorizzazioni applicabili. |
| RC-H13 | RC-H12 | Host API Golazo confermato. |
| RC-F01 | RC-B04 | Decisione del proprietario del 20/12/2026 (disposizione finale): approvata la politica di protezione configurabile descritta nelle attività. |
| RC-F02 | RC-F01 | Nessuno. |
| RC-I01 | RC-G02, RC-H12 | Nessuno. |
| RC-I02 | RC-I01 | Nessuno. |
| RC-L01 | RC-C02, RC-I02 | Nessuno. |
| RC-M01 | RC-B03, RC-A01 | Nessuno. |
| RC-N01 | RC-B05 | Nessuno. |
| RC-N02 | RC-N01 | Nessuno. |
| RC-M02 | RC-M01, RC-C04, RC-G05 | Decisione del proprietario del 20/12/2026 (disposizione finale): soglie approvate come criteri iniziali di collaudo. |
| RC-O01 | RC-B04, RC-C03, RC-D05, RC-F01, RC-L01 | Nessuno. |
| RC-Q01 | RC-O01 | Approvata dal proprietario il 20/12/2026 (#4 7886217962); ordine dopo RC-O01, prima di RC-E01. |
| RC-Q02 | RC-O01 | Approvata dal proprietario il 20/12/2026 (#4 7886217962); ordine dopo RC-O01, prima di RC-E01. Cashout automatico: solo dati sintetici e SIM. |
| RC-Q03 | RC-O01 | Approvata dal proprietario il 20/12/2026 (#4 7886217962); ordine dopo RC-O01, prima di RC-E01. Solo dati sintetici e SIM. |
| RC-Q04 | RC-O01 | Approvata dal proprietario il 20/12/2026 (#4 7886217962); ordine dopo RC-O01, prima di RC-E01. |
| RC-E01 | RC-O01 | Decisione del proprietario del 20/12/2026 (disposizione finale): piano API Free, budget zero, massimo 1 richiesta/s e 100/giorno, nessun abbonamento, nessuna esposizione di credenziali; resta a fine roadmap, da non anticipare. |
| RC-H14 | RC-H06 | Decisione del proprietario del 20/12/2026 (disposizione finale): Betfair Italia configurazione distinta da Betfair internazionale; documentazione ufficiale da fonti autorizzate; account italiano dell’utente solo con autorizzazione espressa. |
| RC-P01 | RC-B01, RC-H01, RC-H06, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 | Nessuna richiesta di geolocalizzazione emulata (RC-B01); login manuale. |
| RC-P02 | RC-B01, RC-H14, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 | Requisiti regolatori italiani verificati. |
| RC-P03 | RC-H02, RC-H07, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 | Decisione del proprietario del 20/12/2026 (disposizione finale): automazione REAL BLOCKED fino all’autorizzazione dell’operatore Betional (T&C 7.3); nessuna autenticazione su account reali senza autorizzazione espressa. |
| RC-P04 | RC-H05, RC-H08, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 | Decisione del proprietario del 20/12/2026 (disposizione finale): termini e documentazione 96EX verificati; REAL BLOCKED fino ad allora. |
| RC-P05 | RC-H09, RC-H10, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 | Decisione del proprietario del 20/12/2026 (disposizione finale): nessuna spesa/volume per il requisito $500/settimana: REAL read-only BetDEX BLOCKED finché l’accesso non è ottenibile senza spesa; reference compatibile (#14) obbligatorio. |
| RC-P06 | RC-H03, RC-R01, RC-D01, RC-H11, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 | Decisione del proprietario del 20/12/2026 (disposizione finale): verifica o autorizzazione ufficiale di Magic Markets (ToS 27.1 e 5.7) prima di qualsiasi certificazione REAL; nessun deposito. |
| RC-P07 | RC-H04, RC-D03, RC-H12, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 | Termini 4casters letti. |
| RC-P08 | RC-H04, RC-D03, RC-H13, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 | Host API Golazo confermato (RC-H13). |
| RC-P09 | RC-H09, RC-H10, RC-G05, RC-N03 | Decisione del proprietario del 20/12/2026 (disposizione finale): solo sandbox ufficiale gratuita, ove disponibile e consentita, senza fondi reali; altrimenti NOT EXECUTED e si prosegue con mock e SIM. |
| RC-P10 | RC-P01, RC-P02, RC-P03, RC-P04, RC-P05, RC-P06, RC-P07, RC-P08, RC-O01, RC-R02 | Approvazione esplicita del proprietario e budget (oggi zero). |
| RC-NP00 | — | Nessuno: solo documentazione. |
| RC-NP01 | RC-G02, RC-B03, RC-B05, RC-B06 | Nessuno (backend basic_text: decisione presa il 20/12/2026, opzione A, rifiuto; archivio di RC-B06). |
| RC-NP02 | RC-NP01, RC-D03 | Nessuno. |
| RC-NP03 | RC-NP02, RC-G01, RC-B02, RC-B04, RC-C01 | Nessuno. |
| RC-NP04 | RC-NP03, RC-C02, RC-L01 | Nessuno. |
| RC-NP05 | RC-NP04, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 | Autorizzazione del proprietario all'accesso REAL in sola lettura con la chiave personale; nessuna sandbox ufficiale (mutativo escluso). |
| RC-NP06 | RC-NP04, RC-NP03 | Nessuno. |
| RC-NP07 | RC-NP06, RC-NP03 | Nessuno. |
| RC-NP08 | RC-NP07, RC-D05 | Nessuno. |
| RC-NP09 | RC-NP08 | Predisposizione: nessuno. Uso con dati autentici: autorizzazione separata del proprietario alle letture autenticate (tutte le operazioni richiedono la chiave personale). |
| RC-NP10 | RC-NP09, RC-F01, RC-F02 | Nessuno. |
| RC-NP11 | RC-NP10 | Disponibilità di una sandbox, demo o conto virtuale ufficiale gratuito (oggi assente). |
| RC-R01 | RC-H03 | Nessuno per l'implementazione (documentazione ufficiale Magic già acquisita in RC-H03). REAL: ToS 27.1/5.7 (G-04), via RC-P06. |
| RC-R03 | — | Nessuno: runner Windows di GitHub Actions; nessun retry nei job obbligatori. |
| RC-R02 | RC-C01, RC-H05, RC-R01 | Nessuno (solo SIM/mock; nessuna lettura reale). |

## Controllo automatico
- Schede: 77 (62 originarie + 12 RC-NP + 3 RC-R); archi di dipendenza: 171 (165 + 4 delle schede R + 2 verso le certificazioni: RC-P06 → RC-R01, RC-P10 → RC-R02)
- Violazioni di ordine o cicli: 0 (ordine verificato con le schede RC-NP e RC-R inserite nei punti di 08-roadmap.md)
- Dal 21/12/2026 la verifica è automatica in CI: `scripts/reconciliation/check-registers.mjs` (esistenza, assenza di cicli, rispetto dell'ordine cronologico, coerenza tra schede e roadmap).

