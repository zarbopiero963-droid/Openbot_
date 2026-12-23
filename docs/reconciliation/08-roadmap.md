# 08 — Roadmap definitiva (fasi A–R)

Sequenza tecnica approvata condizionatamente dal proprietario il 20/12/2026 (disposizione finale; merge della PR #75 subordinato alla terza revisione indipendente). Una sola PR di lavoro alla volta. Le fasi sono organizzative; l’ordine segue le dipendenze reali e le decisioni approvate (#13 Futodds a fine roadmap; P1/P2/P3 prima di qualsiasi LIVE; R1 opzione A).

Decisione del proprietario del 20/12/2026 (Issue #4, commento 7886217962): RC-Q01…RC-Q04 (#71–#74) diventano OBBLIGATORIE e autorizzate; ordine RC-O01 → RC-Q01 → RC-Q02 → RC-Q03 → RC-Q04 → RC-E01 (Futodds resta l’ultima obbligatoria). Uscite automatiche (cashout automatico di RC-Q02 e regole di RC-Q03): sviluppo e prove solo con dati sintetici e SIM. Totale 62 = 51 obbligatorie + 11 condizionate + 0 opzionali.

Regola di certificazione (decisione del proprietario del 20/12/2026, n-1): nessun provider può essere dichiarato certificato LIVE senza la propria certificazione read-only precedente; RC-P10 dipende da RC-P01…RC-P08, inclusa RC-P02 (Betfair Italia, condizionata a RC-H14).

| # | ID | Fase | Priorità | Classe | Titolo | Dipende da | Issue |
|---|---|---|---|---|---|---|---|
| 1 | RC-B01 | B | P0 | OBBLIGATORIO | Rimozione della falsificazione di geolocalizzazione Betfair (D-GEO-1) | — | #18 |
| 2 | RC-N03 | N | P0 | OBBLIGATORIO | N2 — Instabilità e2e Windows: diagnosi definitiva (Issue #16) | — | #16 |
| 3 | RC-G01 | G | P0 | OBBLIGATORIO | Contratto comune di esito incerto: ambiguo → UNKNOWN, mai REJECTED senza evidenza (I-02, I-07) | RC-B01 | #19 |
| 4 | RC-H01 | H | P0 | OBBLIGATORIO | Betfair: stop agli invii multipli (endpoint e trasporti), nessun esito senza betId, customerRef stabile (D-AMB-3, D-AMB-6, I-05) | RC-G01 | #20 |
| 5 | RC-H02 | H | P0 | OBBLIGATORIO | Betional: esito incerto → UNKNOWN con lookup (D-AMB-1, I-03 adattato) | RC-G01 | #21 |
| 6 | RC-H03 | H | P0 | OBBLIGATORIO | Magic Markets: request_uuid stabile e lookup tracked/{uuid} (D-AMB-2, I-04) | RC-G01 | #22 |
| 7 | RC-H04 | H | P0 | OBBLIGATORIO | 4casters/Golazo: lista vuota del lookup non equivale a REJECTED (D-AMB-4) | RC-G01 | #23 |
| 8 | RC-H05 | H | P0 | OBBLIGATORIO | 96EX: classificazione completa degli esiti ambigui (D-AMB-5) | RC-G01 | #24 |
| 9 | RC-B02 | B | P0 | OBBLIGATORIO | E06a — Kill switch nel livello di esecuzione (P1) | RC-B01 | #25 |
| 10 | RC-B03 | B | P0 | OBBLIGATORIO | E06b — Separazione SIM/REAL, gate LIVE OFF, nessuna attivazione REAL implicita (P2, P3, D-CR-1) | RC-B02 | #26 |
| 11 | RC-B04 | B | P1 | OBBLIGATORIO | E06c — Limiti operativi applicati nel motore al confine adapter | RC-B03 | #27 |
| 12 | RC-A01 | A | P2 | OBBLIGATORIO | AuthManager: errori transitori non revocano la sessione (I-08) | RC-B03 | #28 |
| 13 | RC-B05 | B | P2 | OBBLIGATORIO | Hardening Electron; DevTools disabilitati in produzione; link ufficiali senza affiliazione (D-SEC-2, I-12, I-14) | RC-B01 | #29 |
| 14 | RC-B06 | B | P2 | OBBLIGATORIO | Redazione centralizzata dei segreti, archivio sicuro delle credenziali senza fallback basic_text e token Futodds fuori dagli URL | RC-B05 | #30 |
| 15 | RC-C01 | C | P1 | OBBLIGATORIO | Registro eventi ordine append-only (audit trail, C-AUD-1) | RC-B06 | #31 |
| 16 | RC-C02 | C | P1 | OBBLIGATORIO | R4 — Quantità abbinata nelle righe REAL (Issue #15) | RC-C01 | #15 |
| 17 | RC-C03 | C | P2 | OBBLIGATORIO | Serializzazione settlement/recovery e limiti N3/N4 (R7) | RC-C01 | #32 |
| 18 | RC-C04 | C | P2 | OBBLIGATORIO | Backup/ripristino operatore e log persistenti con rotazione (C-BKP-1, C-LOG-1) | RC-B06 | #33 |
| 19 | RC-G02 | G | P1 | OBBLIGATORIO | E05 — Contratto comune exchange con capability esplicite e suite contrattuale | RC-G01 | #34 |
| 20 | RC-D01 | D | P1 | OBBLIGATORIO | Snapshot SIM eseguibile Magic Markets (difetto getMarketData) | RC-B03 | #35 |
| 21 | RC-D02 | D | P2 | OBBLIGATORIO | Snapshot SIM eseguibile BetDEX | RC-D01 | #36 |
| 22 | RC-D03 | D | P2 | OBBLIGATORIO | Snapshot SIM eseguibile 4casters/Golazo (orderbook v2) | RC-D02 | #37 |
| 23 | RC-D04 | D | P2 | OBBLIGATORIO | Profondità multi-livello 96EX e Betional nel simulatore (C-DEPTH) | RC-D03 | #38 |
| 24 | RC-D05 | D | P2 | OBBLIGATORIO | Commissioni per provider/account e guardia quote obsolete/latenza nel SIM | RC-D04 | #39 |
| 25 | RC-G03 | G | P2 | OBBLIGATORIO | Universal Network Recorder con redazione e replay (UNAE moduli 1–2, PR-E storica) | RC-B06 | #40 |
| 26 | RC-G04 | G | P2 | OBBLIGATORIO | API Discovery, Protocol Analyzer, Schema Registry e Change Detector (UNAE moduli 3–5, 8) | RC-G03 | #41 |
| 27 | RC-G05 | G | P2 | OBBLIGATORIO | Adapter Builder, Adapter Runtime/Isolation e Certification Center con harness Agent37 versionato (UNAE 6, 7, 10; PR-F storica) | RC-G04 | #42 |
| 28 | RC-G06 | G | P1 | OBBLIGATORIO | Prova di adattamento multi-operatore: adapter pilota 96EX offline tramite UNAE (UNAE §5, passo 6) | RC-G05 | #76 |
| 29 | RC-H06 | H | P1 | OBBLIGATORIO | Betfair: cancelBet, ordini aperti, storico e settlement via sessione utente (PR-A storica) | RC-G05 | #43 |
| 30 | RC-H07 | H | P1 | OBBLIGATORIO | Betional: ordini aperti, storico, posizioni, cancellazione parziale (PR-B storica) | RC-H06, RC-G06 | #44 |
| 31 | RC-H08 | H | P1 | OBBLIGATORIO | 96EX: offerte aperte, storico paginato, WebSocket con riconnessione (PR-C storica) | RC-H07, RC-G06 | #45 |
| 32 | RC-H09 | H | P1 | OBBLIGATORIO | BetDEX: R3/R5/P4 — reference ufficiale, lookup paginato/filtrato, procedura UNKNOWN legacy (Issue #14) | RC-H08 | #14 |
| 33 | RC-H10 | H | P1 | OBBLIGATORIO | BetDEX: completamento contratto (aperti, storico, settlement, fee) e riconciliazione dopo salvataggio credenziali (PR-G, R6) | RC-H09 | #46 |
| 34 | RC-H11 | H | P1 | OBBLIGATORIO | Magic Markets: completamento contratto (lista ordini, updates 70 min, posizione, heartbeat valutato) (PR-J) | RC-H10 | #47 |
| 35 | RC-H12 | H | P1 | OBBLIGATORIO | 4casters: completamento contratto (401/403 senza loop, storico, posizioni, settlement, fee, paginazione) (PR-H) | RC-H11 | #48 |
| 36 | RC-H13 | H | P1 | OBBLIGATORIO | Golazo: provider e account distinti, matrice di compatibilità endpoint vs 4casters, isolamento (PR-I) | RC-H12 | #49 |
| 37 | RC-F01 | F | P1 | OBBLIGATORIO | Protezione configurabile contro ordini duplicati e conflitti tra strategie; dati obsoleti; cooldown persistente (C-STALE-1, C-CONFL-1, C-COOL-1) | RC-B04 | #50 |
| 38 | RC-F02 | F | P2 | OBBLIGATORIO | Dutching BACK/LAY e calcolo liability | RC-F01 | #51 |
| 39 | RC-I01 | I | P2 | OBBLIGATORIO | Modifica ordine e risposte fuori sequenza (E01 residuo) | RC-G02, RC-H12 | #52 |
| 40 | RC-I02 | I | P2 | OBBLIGATORIO | Posizioni aperte, P&L e responsabilità aggregati per account | RC-I01 | #53 |
| 41 | RC-L01 | L | P2 | OBBLIGATORIO | Contabilità: saldo, commissioni, settlement, void/rimborsi e storico riconciliati | RC-C02, RC-I02 | #54 |
| 42 | RC-M01 | M | P2 | OBBLIGATORIO | Supervisione H24: watchdog, riconnessione, notifica auto-stop, bootstrap asincrono (I-09, I-10) | RC-B03, RC-A01 | #55 |
| 43 | RC-N01 | N | P2 | OBBLIGATORIO | Chrome/Chromium: individuazione, avvio, sessioni, processi residui, Linux/Windows (#20 storica, I-11) | RC-B05 | #56 |
| 44 | RC-N02 | N | P3 | OBBLIGATORIO | Autostart, aggiornamento senza perdita configurazioni, AppImage libfuse2 | RC-N01 | #57 |
| 45 | RC-M02 | M | P2 | OBBLIGATORIO | Stabilità prolungata e risorse su Agent37 (CPU, RAM, disco, log) | RC-M01, RC-C04, RC-G05 | #58 |
| 46 | RC-O01 | O | P1 | OBBLIGATORIO | E07 — End-to-end SIM completo Linux/Windows | RC-B04, RC-C03, RC-D05, RC-F01, RC-L01 | #59 |
| 47 | RC-Q01 | Q | P3 | OBBLIGATORIO | Restyling selettivo dell’interfaccia originale, con conservazione di personalizzazioni, dati e flussi (I-13) | RC-O01 | #71 |
| 48 | RC-Q02 | Q | P3 | OBBLIGATORIO | Cashout totale/parziale, manuale/automatico, e hedging dove supportati e consentiti (automatico: solo dati sintetici e SIM) | RC-O01 | #72 |
| 49 | RC-Q03 | Q | P3 | OBBLIGATORIO | Stop loss, take profit e trailing (solo dati sintetici e SIM) | RC-O01 | #73 |
| 50 | RC-Q04 | Q | P3 | OBBLIGATORIO | Lint (ESLint) in CI | RC-O01 | #74 |
| 51 | RC-E01 | E | P3 | OBBLIGATORIO | Futodds: piano endpoint, cache/dedup/consumi/429 e indicatori (Issue #13, fine roadmap) | RC-O01 | #13 |
| 52 | RC-H14 | H | P2 | CONDIZIONATO | Betfair Italia: classificazione, accesso e adapter dedicato (oggi NON implementata) | RC-H06 | #60 |
| 53 | RC-P01 | P | P3 | CONDIZIONATO | Certificazione REAL read-only Betfair internazionale | RC-B01, RC-H01, RC-H06, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 | #61 |
| 54 | RC-P02 | P | P3 | CONDIZIONATO | Certificazione REAL read-only Betfair Italia | RC-B01, RC-H14, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 | #62 |
| 55 | RC-P03 | P | P3 | CONDIZIONATO | Certificazione REAL read-only Betional | RC-H02, RC-H07, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 | #63 |
| 56 | RC-P04 | P | P3 | CONDIZIONATO | Certificazione REAL read-only 96EX | RC-H05, RC-H08, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 | #64 |
| 57 | RC-P05 | P | P3 | CONDIZIONATO | Certificazione REAL read-only BetDEX | RC-H09, RC-H10, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 | #65 |
| 58 | RC-P06 | P | P3 | CONDIZIONATO | Certificazione REAL read-only Magic Markets | RC-H03, RC-R01, RC-D01, RC-H11, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 | #66 |
| 59 | RC-P07 | P | P3 | CONDIZIONATO | Certificazione REAL read-only 4casters | RC-H04, RC-D03, RC-H12, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 | #67 |
| 60 | RC-P08 | P | P3 | CONDIZIONATO | Certificazione REAL read-only Golazo | RC-H04, RC-D03, RC-H13, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 | #68 |
| 61 | RC-P09 | P | P3 | CONDIZIONATO | BetDEX sandbox: test mutativi su ambiente ufficiale | RC-H09, RC-H10, RC-G05, RC-N03 | #69 |
| 62 | RC-P10 | P | P3 | CONDIZIONATO | Pianificazione certificazione LIVE futura (solo documento, nessuna esecuzione) | RC-P01, RC-P02, RC-P03, RC-P04, RC-P05, RC-P06, RC-P07, RC-P08, RC-O01, RC-R02 | #70 |

## Schede Next Play (mandato del proprietario del 20/12/2026)

La numerazione 1–62 resta invariata. Le schede Next Play hanno identificativi dedicati e si inseriscono nell'ordine nei punti indicati. Dettagli: `16-nextplay.md`.

| ID | Fase | Priorità | Classe | Titolo | Inserimento nell'ordine | Dipende da | Issue |
|---|---|---|---|---|---|---|---|
| RC-NP00 | G | P1 | OBBLIGATORIO | Next Play: acquisizione upstream S4, audit, documentazione ufficiale e matrice di copertura | dopo RC-N03 (2), prima di RC-G01 (3) | — | #81 |
| RC-NP01 | H | P1 | OBBLIGATORIO | Next Play: fondazioni sicure senza ordini (chiave nell'archivio di RC-B06) | dopo RC-H13 (36) | RC-G02, RC-B03, RC-B05, RC-B06 | #81 |
| RC-NP02 | H | P1 | OBBLIGATORIO | Next Play: catalogo integrale, mapping Futodds non ambiguo, snapshot SIM | dopo RC-NP01 | RC-NP01, RC-D03 | #81 |
| RC-NP03 | H | P1 | OBBLIGATORIO | Next Play: ciclo ordini sicuro delle singole BACK/LAY e capability | dopo RC-NP02, prima di RC-F01 (37) | RC-NP02, RC-G01, RC-B02, RC-B04, RC-C01 | #81 |
| RC-NP04 | L | P2 | OBBLIGATORIO | Next Play: settlement, saldo, esposizione e P&L | dopo RC-L01 (41), prima di RC-M01 (42) | RC-NP03, RC-C02, RC-L01 | #81 |
| RC-NP05 | P | P3 | CONDIZIONATO | Next Play: certificazione REAL read-only | dopo RC-P09 (61), prima di RC-P10 (62) | RC-NP04, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03 | #81 |
| RC-NP06 | H | P1 | OBBLIGATORIO | Next Play: Combo (multiple) | dopo RC-NP04 | RC-NP04, RC-NP03 | #81 |
| RC-NP07 | H | P1 | OBBLIGATORIO | Next Play: corse di cavalli e levrieri | dopo RC-NP06 | RC-NP06, RC-NP03 | #81 |
| RC-NP08 | D | P1 | OBBLIGATORIO | Next Play: simulatore livello 1, ledger virtuale, isolamento SIM/REAL | dopo RC-NP07 | RC-NP07, RC-D05 | #81 |
| RC-NP09 | D | P2 | OBBLIGATORIO | Next Play: simulatore livello 2 con dati autentici in sola lettura (predisposizione) | dopo RC-NP08 | RC-NP08 | #81 |
| RC-NP10 | F | P2 | OBBLIGATORIO | Next Play: strategie, hedging, stop loss e take profit in SIM | dopo RC-NP09, prima di RC-M01 (42) | RC-NP09, RC-F01, RC-F02 | #81 |
| RC-NP11 | P | P3 | CONDIZIONATO | Next Play: simulatore livello 3 (sandbox ufficiale, se disponibile) | dopo RC-NP05, prima di RC-P10 (62) | RC-NP10 | #81 |

Ordine cronologico aggiornato: vedi «Ordine cronologico completo» più sotto (sostituisce la sequenza abbreviata del 20/12/2026). Le schede RC-NP06…NP11 derivano dalla disposizione aggiuntiva del proprietario del 20/12/2026 (`16-nextplay.md` §13).

RC-P10 (piano LIVE, solo documento) non dipende da RC-NP05: la regola n-1 resta valida, quindi nessun provider è dichiarabile LIVE senza la propria certificazione read-only, Next Play compresa.

## Schede R — Follow-up consolidati (PR straordinaria di riconciliazione del 21/12/2026)

Schede create dal censimento dei follow-up su mandato del proprietario del 21/12/2026 («ti autorizzo a creare e inserire autonomamente le nuove schede tecniche necessarie», testo integrale nella Issue #4, commento 7911910123; decisione tecnica DT-006). RC-R02 copre anche FU-G01-B, FU-G01-C, FU-H02-B e FU-H01-D (registro 18). La numerazione 1–62 e gli identificativi Next Play restano invariati. Registro dei follow-up: `18-follow-up-register.md`.

| ID | Fase | Priorità | Classe | Titolo | Inserimento nell'ordine | Dipende da | Issue |
|---|---|---|---|---|---|---|---|
| RC-R01 | R | P1 | OBBLIGATORIO | Magic Markets: riconciliazione al riavvio degli ordini UNKNOWN tramite request_uuid e tracked/{uuid} (FU-H03-A) | dopo RC-H05 (8), prima di RC-B02 (9) | RC-H03 | #88 |
| RC-R03 | R | P2 | OBBLIGATORIO | Windows: diagnosi dell’instabilità dell’installer NSIS 0.1.0 (0xC0000005) in windows-install-smoke (FU-CI-NSIS) | dopo RC-R01, prima di RC-B02 (9) | — | #90 |
| RC-R02 | R | P1 | OBBLIGATORIO | Gestione manuale assistita degli ordini incerti con evidenze, conferma dell’operatore e audit (FU-G01-M) | dopo RC-C01 (15), prima di RC-C02 (16) | RC-C01, RC-H05, RC-R01 | #89 |

Motivazione della collocazione (DT-006): RC-R01 riusa direttamente il lookup consegnato da RC-H03 e chiude un UNKNOWN permanente di un provider REST; va completata prima del kill switch e del gate SIM/REAL perché questi presuppongono uno stato degli ordini riconciliato. RC-R03 rende affidabile il gate Windows richiesto da ogni PR successiva; non ha dipendenze ed è anticipata per ridurre i tentativi ripetuti. RC-R02 richiede l'audit append-only di RC-C01 per registrare la conferma dell'operatore e precede RC-C02, che modifica le stesse righe REAL.

## Ordine cronologico completo (77 schede; barrate le completate)

~~RC-B01~~ → ~~RC-N03~~ → ~~RC-NP00~~ → ~~RC-G01~~ → ~~RC-H01~~ → ~~RC-H02~~ → ~~RC-H03~~ → ~~RC-H04~~ → ~~RC-H05~~ → ~~RC-R01~~ → ~~RC-R03~~ → ~~RC-B02~~ → ~~RC-B03~~ → ~~RC-B04~~ → ~~RC-A01~~ → ~~RC-B05~~ → ~~RC-B06~~ → ~~RC-C01~~ → ~~RC-R02~~ → ~~RC-C02~~ → ~~RC-C03~~ → ~~RC-C04~~ → ~~RC-G02~~ → ~~RC-D01~~ → ~~RC-D02~~ → ~~RC-D03~~ → ~~RC-D04~~ → ~~RC-D05~~ → ~~RC-G03~~ → RC-G04 → RC-G05 → RC-G06 → RC-H06 → RC-H07 → RC-H08 → RC-H09 → RC-H10 → RC-H11 → RC-H12 → RC-H13 → RC-NP01 → RC-NP02 → RC-NP03 → RC-F01 → RC-F02 → RC-I01 → RC-I02 → RC-L01 → RC-NP04 → RC-NP06 → RC-NP07 → RC-NP08 → RC-NP09 → RC-NP10 → RC-M01 → RC-N01 → RC-N02 → RC-M02 → RC-O01 → RC-Q01 → RC-Q02 → RC-Q03 → RC-Q04 → RC-E01 → RC-H14 → RC-P01 → RC-P02 → RC-P03 → RC-P04 → RC-P05 → RC-P06 → RC-P07 → RC-P08 → RC-P09 → RC-NP05 → RC-NP11 → RC-P10

## Per fase

- **A — Fondamenta e correzioni residue** (1): RC-A01
- **B — Sicurezza e protezione fondi** (6): RC-B01, RC-B02, RC-B03, RC-B04, RC-B05, RC-B06
- **C — Database, persistenza e recovery** (4): RC-C01, RC-C02, RC-C03, RC-C04
- **D — Simulatore e realismo** (5 + 2 NP): RC-D01, RC-D02, RC-D03, RC-D04, RC-D05, RC-NP08, RC-NP09
- **E — Futodds e mapping** (1): RC-E01
- **F — Motore strategie** (2 + 1 NP): RC-F01, RC-F02, RC-NP10
- **G — Contratti comuni exchange** (6 + 1 NP): RC-G01, RC-G02, RC-G03, RC-G04, RC-G05, RC-G06, RC-NP00
- **H — Integrazione specifica provider** (14): RC-H01, RC-H02, RC-H03, RC-H04, RC-H05, RC-H06, RC-H07, RC-H08, RC-H09, RC-H10, RC-H11, RC-H12, RC-H13, RC-H14; Next Play (5): RC-NP01, RC-NP02, RC-NP03, RC-NP06, RC-NP07
- **I — Gestione ordini e posizioni** (2): RC-I01, RC-I02
- **L — Contabilità e riconciliazione** (1 + 1 NP): RC-L01, RC-NP04
- **M — Automazione H24** (2): RC-M01, RC-M02
- **N — Linux, Windows e packaging** (3): RC-N03, RC-N01, RC-N02
- **O — Test end-to-end** (1): RC-O01
- **P — Certificazione operativa** (10): RC-P01, RC-P02, RC-P03, RC-P04, RC-P05, RC-P06, RC-P07, RC-P08, RC-P09, RC-P10; Next Play (2): RC-NP05, RC-NP11
- **Q — Funzionalità aggiuntive approvate (obbligatorie dal 20/12/2026)** (4): RC-Q01, RC-Q02, RC-Q03, RC-Q04
- **R — Follow-up consolidati (21/12/2026)** (3): RC-R01, RC-R02, RC-R03

Nota fase A: le rettifiche documentali (D-DOC-1, omissione post-merge E02, discrepanze di conteggio) sono eseguite nella PR documentale di riconciliazione stessa, quindi senza scheda separata.
