# 08 — Roadmap definitiva proposta (fasi A–Q)

Sequenza tecnica proposta, in attesa di revisione indipendente e approvazione del proprietario. Una sola PR di lavoro alla volta. Le fasi sono organizzative; l’ordine segue le dipendenze reali e le decisioni approvate (#13 Futodds a fine roadmap; P1/P2/P3 prima di qualsiasi LIVE; R1 opzione A).

| # | ID | Fase | Priorità | Classe | Titolo | Dipende da | Issue |
|---|---|---|---|---|---|---|---|
| 1 | RC-B01 | B | P0 | OBBLIGATORIO | Rimozione della falsificazione di geolocalizzazione Betfair (D-GEO-1) | — | #18 |
| 2 | RC-G01 | G | P0 | OBBLIGATORIO | Contratto comune di esito incerto: ambiguo → UNKNOWN, mai REJECTED senza evidenza (I-02, I-07) | RC-B01 | #19 |
| 3 | RC-H01 | H | P0 | OBBLIGATORIO | Betfair: stop al retry cieco su endpoint alternativi e customerRef stabile (D-AMB-3, I-05) | RC-G01 | #20 |
| 4 | RC-H02 | H | P0 | OBBLIGATORIO | Betional: esito incerto → UNKNOWN con lookup (D-AMB-1, I-03 adattato) | RC-G01 | #21 |
| 5 | RC-H03 | H | P0 | OBBLIGATORIO | Magic Markets: request_uuid stabile e lookup tracked/{uuid} (D-AMB-2, I-04) | RC-G01 | #22 |
| 6 | RC-H04 | H | P0 | OBBLIGATORIO | 4casters/Golazo: lista vuota del lookup non equivale a REJECTED (D-AMB-4) | RC-G01 | #23 |
| 7 | RC-H05 | H | P0 | OBBLIGATORIO | 96EX: classificazione completa degli esiti ambigui (D-AMB-5) | RC-G01 | #24 |
| 8 | RC-B02 | B | P0 | OBBLIGATORIO | E06a — Kill switch nel livello di esecuzione (P1) | RC-B01 | #25 |
| 9 | RC-B03 | B | P0 | OBBLIGATORIO | E06b — Separazione SIM/REAL, gate LIVE OFF, nessuna attivazione REAL implicita (P2, P3, D-CR-1) | RC-B02 | #26 |
| 10 | RC-B04 | B | P1 | OBBLIGATORIO | E06c — Limiti operativi applicati nel motore al confine adapter | RC-B03 | #27 |
| 11 | RC-A01 | A | P2 | OBBLIGATORIO | AuthManager: errori transitori non revocano la sessione (I-08) | RC-B03 | #28 |
| 12 | RC-B05 | B | P2 | OBBLIGATORIO | Hardening Electron e decisione sul menu DevTools (D-SEC-2, I-12) | RC-B01 | #29 |
| 13 | RC-B06 | B | P2 | OBBLIGATORIO | Redazione centralizzata dei segreti e token Futodds fuori dagli URL | RC-B05 | #30 |
| 14 | RC-C01 | C | P1 | OBBLIGATORIO | Registro eventi ordine append-only (audit trail, C-AUD-1) | RC-B06 | #31 |
| 15 | RC-C02 | C | P1 | OBBLIGATORIO | R4 — Quantità abbinata nelle righe REAL (Issue #15) | RC-C01 | #15 |
| 16 | RC-C03 | C | P2 | OBBLIGATORIO | Serializzazione settlement/recovery e limiti N3/N4 (R7) | RC-C01 | #32 |
| 17 | RC-C04 | C | P2 | OBBLIGATORIO | Backup/ripristino operatore e log persistenti con rotazione (C-BKP-1, C-LOG-1) | RC-B06 | #33 |
| 18 | RC-G02 | G | P1 | OBBLIGATORIO | E05 — Contratto comune exchange con capability esplicite e suite contrattuale | RC-G01 | #34 |
| 19 | RC-D01 | D | P1 | OBBLIGATORIO | Snapshot SIM eseguibile Magic Markets (difetto getMarketData) | RC-B03 | #35 |
| 20 | RC-D02 | D | P2 | OBBLIGATORIO | Snapshot SIM eseguibile BetDEX | RC-D01 | #36 |
| 21 | RC-D03 | D | P2 | OBBLIGATORIO | Snapshot SIM eseguibile 4casters/Golazo (orderbook v2) | RC-D02 | #37 |
| 22 | RC-D04 | D | P2 | OBBLIGATORIO | Profondità multi-livello 96EX e Betional nel simulatore (C-DEPTH) | RC-D03 | #38 |
| 23 | RC-D05 | D | P2 | OBBLIGATORIO | Commissioni per provider/account e guardia quote obsolete/latenza nel SIM | RC-D04 | #39 |
| 24 | RC-G03 | G | P2 | OBBLIGATORIO | Universal Network Recorder con redazione e replay (UNAE moduli 1–2, PR-E storica) | RC-B06 | #40 |
| 25 | RC-G04 | G | P2 | OBBLIGATORIO | API Discovery, Schema Registry e Change Detector (UNAE moduli 3–5, 8) | RC-G03 | #41 |
| 26 | RC-G05 | G | P2 | OBBLIGATORIO | Adapter Runtime/Isolation e Certification Center con harness Agent37 versionato (UNAE 6–7, 10; PR-F storica) | RC-G04 | #42 |
| 27 | RC-H06 | H | P1 | OBBLIGATORIO | Betfair: cancelBet, ordini aperti, storico e settlement via sessione utente (PR-A storica) | RC-G05 | #43 |
| 28 | RC-H07 | H | P1 | OBBLIGATORIO | Betional: ordini aperti, storico, posizioni, cancellazione parziale (PR-B storica) | RC-H06 | #44 |
| 29 | RC-H08 | H | P1 | OBBLIGATORIO | 96EX: offerte aperte, storico paginato, WebSocket con riconnessione (PR-C storica) | RC-H07 | #45 |
| 30 | RC-H09 | H | P1 | OBBLIGATORIO | BetDEX: R3/R5/P4 — reference ufficiale, lookup paginato/filtrato, procedura UNKNOWN legacy (Issue #14) | RC-H08 | #14 |
| 31 | RC-H10 | H | P1 | OBBLIGATORIO | BetDEX: completamento contratto (aperti, storico, settlement, fee) e riconciliazione dopo salvataggio credenziali (PR-G, R6) | RC-H09 | #46 |
| 32 | RC-H11 | H | P1 | OBBLIGATORIO | Magic Markets: completamento contratto (lista ordini, updates 70 min, posizione, heartbeat valutato) (PR-J) | RC-H10 | #47 |
| 33 | RC-H12 | H | P1 | OBBLIGATORIO | 4casters: completamento contratto (401/403 senza loop, storico, posizioni, settlement, fee, paginazione) (PR-H) | RC-H11 | #48 |
| 34 | RC-H13 | H | P1 | OBBLIGATORIO | Golazo: provider e account distinti, matrice di compatibilità endpoint vs 4casters, isolamento (PR-I) | RC-H12 | #49 |
| 35 | RC-F01 | F | P1 | OBBLIGATORIO | Strategie: dati obsoleti, conflitti tra strategie, cooldown persistente (C-STALE-1, C-CONFL-1, C-COOL-1) | RC-B04 | #50 |
| 36 | RC-F02 | F | P2 | OBBLIGATORIO | Dutching BACK/LAY e calcolo liability | RC-F01 | #51 |
| 37 | RC-I01 | I | P2 | OBBLIGATORIO | Modifica ordine e risposte fuori sequenza (E01 residuo) | RC-G02, RC-H12 | #52 |
| 38 | RC-I02 | I | P2 | OBBLIGATORIO | Posizioni aperte, P&L e responsabilità aggregati per account | RC-I01 | #53 |
| 39 | RC-L01 | L | P2 | OBBLIGATORIO | Contabilità: saldo, commissioni, settlement, void/rimborsi e storico riconciliati | RC-C02, RC-I02 | #54 |
| 40 | RC-M01 | M | P2 | OBBLIGATORIO | Supervisione H24: watchdog, riconnessione, notifica auto-stop, bootstrap asincrono (I-09, I-10) | RC-B03, RC-A01 | #55 |
| 41 | RC-N01 | N | P2 | OBBLIGATORIO | Chrome/Chromium: individuazione, avvio, sessioni, processi residui, Linux/Windows (#20 storica, I-11) | RC-B05 | #56 |
| 42 | RC-N02 | N | P3 | OBBLIGATORIO | Autostart, aggiornamento senza perdita configurazioni, AppImage libfuse2 | RC-N01 | #57 |
| 43 | RC-M02 | M | P2 | OBBLIGATORIO | Stabilità prolungata e risorse su Agent37 (CPU, RAM, disco, log) | RC-M01, RC-C04, RC-G05 | #58 |
| 44 | RC-O01 | O | P1 | OBBLIGATORIO | E07 — End-to-end SIM completo Linux/Windows | RC-B04, RC-C03, RC-D05, RC-F01, RC-L01 | #59 |
| 45 | RC-E01 | E | P3 | OBBLIGATORIO | Futodds: piano endpoint, cache/dedup/consumi/429 e indicatori (Issue #13, fine roadmap) | RC-O01 | #13 |
| 46 | RC-H14 | H | P2 | CONDIZIONATO | Betfair Italia: classificazione, accesso e adapter dedicato (oggi NON implementata) | RC-H06 | #60 |
| 47 | RC-N03 | N | P1 | CONDIZIONATO | N2 — Instabilità e2e Windows: diagnosi definitiva (Issue #16) | — | #16 |
| 48 | RC-P01 | P | P3 | CONDIZIONATO | Certificazione REAL read-only Betfair internazionale | RC-G05, RC-B02, RC-B03 | #61 |
| 49 | RC-P02 | P | P3 | CONDIZIONATO | Certificazione REAL read-only Betfair Italia | RC-G05, RC-B02, RC-B03 | #62 |
| 50 | RC-P03 | P | P3 | CONDIZIONATO | Certificazione REAL read-only Betional | RC-G05, RC-B02, RC-B03 | #63 |
| 51 | RC-P04 | P | P3 | CONDIZIONATO | Certificazione REAL read-only 96EX | RC-G05, RC-B02, RC-B03 | #64 |
| 52 | RC-P05 | P | P3 | CONDIZIONATO | Certificazione REAL read-only BetDEX | RC-G05, RC-B02, RC-B03 | #65 |
| 53 | RC-P06 | P | P3 | CONDIZIONATO | Certificazione REAL read-only Magic Markets | RC-G05, RC-B02, RC-B03 | #66 |
| 54 | RC-P07 | P | P3 | CONDIZIONATO | Certificazione REAL read-only 4casters | RC-G05, RC-B02, RC-B03 | #67 |
| 55 | RC-P08 | P | P3 | CONDIZIONATO | Certificazione REAL read-only Golazo | RC-G05, RC-B02, RC-B03 | #68 |
| 56 | RC-P09 | P | P3 | CONDIZIONATO | BetDEX sandbox: test mutativi su ambiente ufficiale | RC-H09, RC-H10, RC-G05 | #69 |
| 57 | RC-P10 | P | P3 | CONDIZIONATO | Pianificazione certificazione LIVE futura (solo documento, nessuna esecuzione) | RC-O01 | #70 |
| 58 | RC-Q01 | Q | P3 | OPZIONALE | Restyle UI dall’upstream (I-13) | RC-O01 | #71 |
| 59 | RC-Q02 | Q | P3 | OPZIONALE | Cashout e hedging dove supportati | RC-O01 | #72 |
| 60 | RC-Q03 | Q | P3 | OPZIONALE | Stop loss e take profit | RC-O01 | #73 |
| 61 | RC-Q04 | Q | P3 | OPZIONALE | Lint (ESLint) in CI | RC-O01 | #74 |

## Per fase

- **A — Fondamenta e correzioni residue** (1): RC-A01
- **B — Sicurezza e protezione fondi** (6): RC-B01, RC-B02, RC-B03, RC-B04, RC-B05, RC-B06
- **C — Database, persistenza e recovery** (4): RC-C01, RC-C02, RC-C03, RC-C04
- **D — Simulatore e realismo** (5): RC-D01, RC-D02, RC-D03, RC-D04, RC-D05
- **E — Futodds e mapping** (1): RC-E01
- **F — Motore strategie** (2): RC-F01, RC-F02
- **G — Contratti comuni exchange** (5): RC-G01, RC-G02, RC-G03, RC-G04, RC-G05
- **H — Integrazione specifica provider** (14): RC-H01, RC-H02, RC-H03, RC-H04, RC-H05, RC-H06, RC-H07, RC-H08, RC-H09, RC-H10, RC-H11, RC-H12, RC-H13, RC-H14
- **I — Gestione ordini e posizioni** (2): RC-I01, RC-I02
- **L — Contabilità e riconciliazione** (1): RC-L01
- **M — Automazione H24** (2): RC-M01, RC-M02
- **N — Linux, Windows e packaging** (3): RC-N01, RC-N02, RC-N03
- **O — Test end-to-end** (1): RC-O01
- **P — Certificazione operativa** (10): RC-P01, RC-P02, RC-P03, RC-P04, RC-P05, RC-P06, RC-P07, RC-P08, RC-P09, RC-P10
- **Q — Funzionalità opzionali** (4): RC-Q01, RC-Q02, RC-Q03, RC-Q04

Nota fase A: le rettifiche documentali (D-DOC-1, omissione post-merge E02, discrepanze di conteggio) sono eseguite nella PR documentale di riconciliazione stessa, quindi senza scheda separata.
