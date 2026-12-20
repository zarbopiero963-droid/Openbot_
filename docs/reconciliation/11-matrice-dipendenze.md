# 11 — Matrice delle dipendenze

| ID | Dipende da | Prerequisiti esterni / decisioni |
|---|---|---|
| RC-B01 | — | DECISIONE DEL PROPRIETARIO su: negazione totale del permesso geolocation oppure consenso esplicito per sessione; trattamento dei User-Agent forzati. |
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
| RC-B05 | RC-B01 | Decisione I-12. |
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
| RC-G06 | RC-G05 | Decisione sull’operatore pilota. |
| RC-H06 | RC-G05 | RC-B01; docs Betfair 403: solo evidenza osservata autorizzata. |
| RC-H07 | RC-H06, RC-G06 | Decisione proprietario su T&C 7.3 per uso automatizzato. |
| RC-H08 | RC-H07, RC-G06 | Termini 96EX da leggere (BLOCKED). |
| RC-H09 | RC-H08 | Conferma ufficiale BetDEX su reference (R3). |
| RC-H10 | RC-H09 | Nessuno. |
| RC-H11 | RC-H10 | Decisione ToS 27.1. |
| RC-H12 | RC-H11 | Lettura dei termini 4casters (4casters.io/rules) sull’uso automatizzato. |
| RC-H13 | RC-H12 | Host API Golazo confermato. |
| RC-F01 | RC-B04 | Decisione politica conflitti. |
| RC-F02 | RC-F01 | Nessuno. |
| RC-I01 | RC-G02, RC-H12 | Nessuno. |
| RC-I02 | RC-I01 | Nessuno. |
| RC-L01 | RC-C02, RC-I02 | Nessuno. |
| RC-M01 | RC-B03, RC-A01 | Nessuno. |
| RC-N01 | RC-B05 | Nessuno. |
| RC-N02 | RC-N01 | Nessuno. |
| RC-M02 | RC-M01, RC-C04, RC-G05 | Approvazione delle soglie proposte (decisione 8). |
| RC-O01 | RC-B04, RC-C03, RC-D05, RC-F01, RC-L01 | Nessuno. |
| RC-E01 | RC-O01 | Approvazione proprietario alla ripresa. |
| RC-H14 | RC-H06 | Account italiano dell’utente e verifica termini; docs Betfair 403. |
| RC-P01 | RC-B01, RC-H01, RC-H06, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 | Nessuna richiesta di geolocalizzazione emulata (RC-B01); login manuale. |
| RC-P02 | RC-B01, RC-H14, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 | Requisiti regolatori italiani verificati. |
| RC-P03 | RC-H02, RC-H07, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 | Pre-autorizzazione Betional o decisione del proprietario (T&C 7.3). |
| RC-P04 | RC-H05, RC-H08, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 | Termini 96EX letti. |
| RC-P05 | RC-H09, RC-H10, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 | R3 confermato (#14); accesso API (≥ $500/settimana) disponibile. |
| RC-P06 | RC-H03, RC-D01, RC-H11, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 | Decisione ToS 27.1 e 5.7; nessun deposito (operazione finanziaria non autorizzata). |
| RC-P07 | RC-H04, RC-D03, RC-H12, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 | Termini 4casters letti. |
| RC-P08 | RC-H04, RC-D03, RC-H13, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 | Host API Golazo confermato (RC-H13). |
| RC-P09 | RC-H09, RC-H10, RC-G05, RC-N03 | Autorizzazione esplicita e credenziali sandbox (requisiti di accesso da verificare). |
| RC-P10 | RC-P01, RC-P03, RC-P04, RC-P05, RC-P06, RC-P07, RC-P08, RC-O01 | Approvazione esplicita del proprietario e budget (oggi zero). |
| RC-Q01 | RC-O01 | Approvazione proprietario. |
| RC-Q02 | RC-O01 | Approvazione proprietario. |
| RC-Q03 | RC-O01 | Approvazione proprietario. |
| RC-Q04 | RC-O01 | Approvazione proprietario. |

## Controllo automatico
- Schede: 62; archi di dipendenza: 133
- Violazioni di ordine o cicli: 0

