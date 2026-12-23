# 01 — Rapporto generale di riconciliazione OpenBot

**Snapshot:** `main` 4a9feba (19/12/2026). **Mandato:** "Disposizione aggiuntiva vincolante — riconciliazione generale e roadmap definitiva" (Issue #4, sequenza in 15 punti; punti 9–13).

**Natura del documento:** PR esclusivamente documentale. Nessuna modifica funzionale. LIVE OFF. Budget reale zero. Nessuna operazione finanziaria.

**Stato:** revisione indipendente 1 CHANGES REQUESTED (corretta), revisione 2 APPROVED con 2 osservazioni minori (n-1, n-2, corrette). Il proprietario ha approvato condizionatamente roadmap e PR #75 il 20/12/2026 (disposizione finale); le decisioni sono registrate sotto. **Il merge resta subordinato alla terza revisione indipendente** e alla CI Linux e Windows PASS sullo stesso commit finale. Non è un'autocertificazione.

## Consegne (mandato §19)

| # | Consegna | File |
|---|---|---|
| 1 | Rapporto generale | `README.md` (questo file) |
| 2 | Inventario repository | `02-inventario-repository.md` |
| 3 | Inventario fonti | `03-inventario-fonti.md` |
| 4 | Registri A–I | `04-registri-A-I.md` (D in `07`, F in `05`, H in `08`/`09`) |
| 5 | Matrice funzionale exchange | `05-matrice-exchange.md` |
| 6 | Matrice requisiti/codice/test | `06-matrice-requisiti-codice-test.md` |
| 7 | Difetti e regressioni | `07-difetti-regressioni.md` |
| 8 | Roadmap definitiva (approvata condizionatamente il 20/12/2026) | `08-roadmap.md` |
| 9 | Schede PR (41 campi) | `09-schede/RC-*.md`; issue #18–#74 e #76 (58 nuove) e #13, #14, #15, #16 (esistenti, aggiornate con commento) collegate alla #4; mappatura in `08-roadmap.md` |
| 10 | Test Master Plan | `10-test-master-plan.md` |
| 11 | Matrice dipendenze | `11-matrice-dipendenze.md` |
| 12 | Piano certificazione | `12-piano-certificazione.md` |
| 13 | Conteggio PR | `13-conteggio-pr.md` |
| 14 | Traguardi operativi | `14-traguardi.md` |
| 15 | Revisione indipendente | `15-revisione-indipendente.md` (da compilare a cura del revisore) |
| 16 | Aggiornamento Issue #4 | commento di riepilogo sulla #4 e checkpoint 1–3 |
| 17 | Next Play Exchange: upstream S4, audit, matrice di copertura, schede RC-NP00…NP11 (mandato e disposizione aggiuntiva del 20/12/2026), archivio credenziali in RC-B06 | `16-nextplay.md`; `09-schede/RC-NP0*.md`; issue #81 |
| 18 | Registro permanente delle decisioni tecniche autonome (AGENTS.md §13.5), distinte dalle decisioni del proprietario (Registro A, Issue #4) | `17-registro-decisioni-tecniche.md` |
| 19 | Registro permanente dei follow-up (AGENTS.md §14), schede RC-R01…R03, controllo automatico dei registri (PR straordinaria del 21/12/2026) | `18-follow-up-register.md`; `09-schede/RC-R0*.md`; `scripts/reconciliation/check-registers.mjs`; archivio del corpo della #4 in `archivio/` |
| 20 | Matrice delle capability degli adapter, generata dai test (RC-G02) | `19-matrice-capability.md`; `tests/contract/providerContract.test.ts` |

## Risultati principali

1. **D-GEO-1 (CRITICAL, conformità):** il browser Betfair falsifica la geolocalizzazione (coordinate di San Paolo) e concede automaticamente il permesso geolocation.
   - Viola AGENTS.md §3.2.
   - Il codice è preesistente (import 28cacd9, presente anche negli snapshot upstream).
   - Serve una decisione del proprietario. Destinazione: RC-B01, prima PR della sequenza proposta.
2. **D-AMB-1..6 (HIGH/MEDIUM):** cinque adapter trasformano esiti ambigui in REJECTED o ritentano alla cieca. Betfair invia la stessa POST fino a 15 volte (5 endpoint × 3 trasporti; corretto dopo la revisione 1) e promuove ad ACCEPTED anche senza betId (D-AMB-6).
   - Un REJECTED senza id esterno non blocca un reinvio, quindi c'è rischio di doppio ordine reale.
   - Destinazione: RC-G01, RC-H01..H05.
3. **P1/P2/P3** erano aperti alla data della riconciliazione: kill switch assente, mutazioni in SIM, REAL implicito. Sono prerequisiti di qualsiasi LIVE (RC-B02..B04). P1 è corretto dalla PR di RC-B02 (21/12/2026); P2 e P3 sono corretti dalla PR di RC-B03 (22/12/2026); i limiti nel motore sono applicati dalla PR di RC-B04 (#98, merge `64207d7`, 22/12/2026).
4. **Capability stub:** `getOpenBets` e `getBetHistory` restituiscono `[]` in tutti i 6 adapter; `cancelBet` di Betfair restituisce sempre false; Betfair Italia non è implementata (RC-G02, RC-H06..H14). Dal 22/12/2026 (RC-G02, PR #102, merge `3d7bf51`) le funzioni mancanti lanciano `UnsupportedCapability`; restano da implementare (RC-H06..H14).
5. **Simulatore:**
   - la direzione dei prezzi è corretta (BACK → quota più alta, LAY → quota più bassa);
   - dei 20 rilievi CodeRabbit della PR #11, 18 sono corretti e 2 aperti; uno dei due è D-CR-1;
   - snapshot SIM: Magic era difettoso e BetDEX e 4casters/Golazo erano placeholder; corretti da RC-D01, RC-D02 e RC-D03 (livello 1). RC-D04 porta 96EX e Betional a più livelli. RC-D05 aggiunge età massima dei prezzi, ritardo degli ordini e commissione del conto (livello 1).
6. **Termini dei provider:**
   - Betional T&C 7.3 vieta i bot salvo pre-autorizzazione;
   - Magic ToS 27.1 vieta il software automatico;
   - BetDEX richiede ≥ $500/settimana per l'API reale;
   - Betfair docs: HTTP 403;
   - 96EX: termini non accessibili.

   Tutti questi punti sono registrati come blocchi o decisioni (Registro G).
7. **Upstream (Registro I):** 16 voci con decisione. Tra quelle da importare o adattare per la sicurezza degli ordini: I-02..I-08.
8. **Reporting rettificato:**
   - il post-merge E02 su Windows era FAIL all'attempt 1 (D-REP-1, evidenza per #16);
   - la direzione dei prezzi in due commenti era invertita (D-DOC-1).

## Conteggio PR (dettaglio in `13`)

| Classe | PR |
|---|---|
| Obbligatorie | 51 |
| Opzionali | 0 |
| Condizionate | 11 |
| **Totale complessivo** | **62** |

Le PR già mergiate sono 12; le PR di lavoro aperte sono 0 (situazione alla data della riconciliazione). Avanzamento successivo della roadmap: `13-conteggio-pr.md`, sezione "Avanzamento" (RC-B01 completata con la PR #77, RC-N03 con la PR #80). Con le 12 schede Next Play (mandato e disposizione aggiuntiva del 20/12/2026) il totale sale a 74 (61 obbligatorie, 13 condizionate); residue 72. Con le 3 schede R della PR straordinaria di riconciliazione dei follow-up (21/12/2026, DT-006) il totale sale a 77 (64 obbligatorie, 13 condizionate); al 21/12/2026 sono completate 7 schede e ne restano 70 (57 obbligatorie + 13 condizionate). Valori sempre aggiornati: `13-conteggio-pr.md`, verificati in CI da `scripts/reconciliation/check-registers.mjs`; follow-up: `18-follow-up-register.md`.

## Controllo di completezza (§17)

Tabella storica alla data della riconciliazione (20/12/2026). Dal 21/12/2026 la coerenza di schede, dipendenze, test, conteggi e follow-up è verificata automaticamente in CI (`scripts/reconciliation/check-registers.mjs`).

| Controllo | Esito |
|---|---|
| Fonti GitHub censite | 17/17 elementi, 67/67 commenti, 13/13 review, 18/18 review comment, 22/22 commenti bot, 248/248 run |
| File del repository censiti | 251/251 |
| Provider con audit documentale | 9/9 tentati: 6 con fonti ufficiali lette, 3 BLOCKED o parziali (Betfair, 96EX, Futodds via #13) |
| Requisiti del Registro A con stato | 30/30 |
| Requisiti non completi con destinazione | 26/26 |
| Lacune C con PR | 15/15 |
| Difetti D aperti con PR | 28/28; difetti Next Play NP-* con scheda: 21/21 (`16-nextplay.md` §6) |
| Schede con 41 campi | 74/74: 62 originarie (verifica automatica nel generatore) + 12 RC-NP (generatore dedicato) |
| Schede con test propri (sezioni 21–25) | 74/74 |
| Test con criterio misurabile definitivo | 315/315: 244 originari + 6 RC-B06 (archivio credenziali) + 65 T-NP (7 con soglia approvata dal proprietario il 20/12/2026; nessuna soglia in attesa) |
| Dipendenze circolari o fuori ordine | 0 su 74 schede e 165 archi (verifica automatica in `11`) |
| Somme PR | 61 + 0 + 13 = 74 (62 originarie: 51 + 0 + 11; più 12 RC-NP: 10 + 0 + 2; dal 20/12/2026, prima 56 + 0 + 12 e 47 + 4 + 11) |

**Limiti dichiarati:**
- le pagine ufficiali Betfair non sono accessibili;
- di llms-full.txt di Magic sono stati letti ~80k caratteri su 156k;
- il codice è stato verificato staticamente, senza esecuzioni reali.

Il completamento dell'audit **non** equivale al completamento del software.

## Correzioni dopo la revisione indipendente 1 (commento #4 7877360489, CHANGES REQUESTED)

| Rilievo | Correzione |
|---|---|
| B-1 | RC-N03 (N2) OBBLIGATORIA, seconda nella sequenza, con diagnosi attiva; dipendenza di tutte le RC-P*; RC-P05 dipende da RC-H09 (R3) |
| M-1 | D-AMB-3 corretto (5 endpoint × 3 trasporti, fino a 15 POST); nuovo D-AMB-6 (ACCEPTED senza betId); RC-H01 riscritta con test per trasporto |
| M-2 | D-LOW-1, D-LOW-2 (e D-GOL-KEY) registrati, destinazione RC-H12/RC-P08 |
| M-3 | RC-G04 con API Discovery e Protocol Analyzer; RC-G05 con Adapter Builder; nuova RC-G06 (adapter pilota multi-operatore) |
| M-4 | Dipendenze delle RC-P* allineate al piano di certificazione |
| M-5 | Test propri in tutte le schede; RC-P01…P08 con verifiche specifiche per provider |
| M-6 | Soglie esplicite; quelle da decidere marcate PROPOSTA e BLOCKED (approvate dal proprietario il 20/12/2026); test documentali non automatizzabili |
| m-1 | Run falliti: 77 + 2 = 79 |
| m-2 | Contabilità CodeRabbit: 20 rilievi, 18 corretti, 2 aperti |
| m-3 | RC-C04 considera la tabella logs e saveLog esistenti |
| m-4 | RC-H12 con condizione di blocco sui termini 4casters |
| m-5 | Magic ToS 5.7 registrata |
| m-6 | Riserva sulla GUI Windows su desktop fisico |

## Decisioni del proprietario del 20/12/2026 (disposizione finale) e loro registrazione

| Punto | Decisione | Dove è registrata |
|---|---|---|
| n-1 | RC-P02 tra i prerequisiti di RC-P10; nessun provider certificato LIVE senza la propria certificazione read-only; Betfair Italia condizionata a RC-H14 | RC-P10 (#70), `11`, `12`, `10` (T-P10 nuovo) |
| n-2 | D-CR-1: "1 dei 20" rilievi CodeRabbit (18 corretti, 2 aperti) | `07`, questo file |
| G-01 / RC-B01 | Rimozione completa della geolocalizzazione artificiale; verifica di impostazioni equivalenti (overridePermissions, Emulation.*); Betfair internazionale e Italia distinte; RC-B01 prima PR | RC-B01 (#18), `04` G-01, `07` D-GEO-1 |
| G-02…G-09 | Decisioni per provider; nessun operatore eliminato | `04` Registro G, `05` F-0bis, schede H e P |
| RC-G06 | Pilota 96EX, offline con dati sintetici e fixture autorizzate; alternativa Betional documentata | RC-G06 (#76) |
| G-11 Agent37 | Deviazione PR #17 accettata solo per quella PR; regole future | `04` A-AGENT37 e G-11, `07` D-DEV-17, campo Agent37 di tutte le schede, `12` |
| I-12 / I-14 | DevTools disabilitati in produzione, disponibili in sviluppo/diagnostica autorizzati; nessun link affiliato, link ufficiali diretti | `04` Registro I, RC-B05 (#29) |
| RC-F01 | Politica configurabile anti-duplicazione e conflitti | RC-F01 (#50) |
| Soglie | T-C04-02, T-D05-02/03/04, T-M02-01/02/03 approvate come criteri iniziali; non modificabili autonomamente; non PASS prima dell’esecuzione | RC-C04, RC-D05, RC-M02, `10` |
| G-12 Futodds | Piano Free; #13 a fine roadmap; contenuti da preservare | RC-E01 (#13), `04` G-12 |
| G-13 / RC-N03 | Obbligatoria, P0, seconda PR; diagnosi attiva; causa NON DETERMINATA | RC-N03 (#16), `04` G-13 |
| D-AMB-1..6 | Massima priorità; RC-H01 copre 5 endpoint, 3 percorsi, 15 trasmissioni, timeout, risposta persa, errore HTTP, risposta senza betId, mancanza di conferma, crash durante l’invio, duplicati | RC-H01 (#20) |

### Storico dei conteggi

| Dato | Prima versione (90cca37) | Dopo la revisione 1 (1cfc199) | Disposizione finale (PR #75) | Decisione 20/12, Q01..Q04 obbligatorie | Mandato Next Play, 20/12 | Schede R, 21/12 | RC-H04, 21/12 | RC-H05, 21/12 | RC-R01, 21/12 | RC-R03, 21/12 | RC-B02, 21/12 | RC-B03, 22/12 | RC-B04, 22/12 | RC-A01, 22/12 | RC-B05, 22/12 | RC-G02, 22/12 | RC-B06, 22/12 | RC-C01, 22/12 | RC-R02, 22/12 | RC-C02, 22/12 | RC-C03, 22/12 | RC-C04, 22/12 | RC-D01, 22/12 | RC-D02, 22/12 | RC-D03, 22/12 | RC-D04, 22/12 | RC-D05, 22/12 | RC-G03, 22/12 | Attuale (RC-G04, 23/12) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| PR totali (obbligatorie / opzionali / condizionate) | 61 (45 / 4 / 12) | 62 (47 / 4 / 11) | 62 (47 / 4 / 11) | 62 (51 / 0 / 11) | 74 (61 / 0 / 13): 62 originarie + 12 RC-NP | 77 (64 / 0 / 13): + 3 RC-R | 77 (invariato) | 77 (invariato) | 77 (invariato) | 77 (invariato) | 77 (invariato) | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato |
| Test pianificati | 181 | 217 (212 definitivi, 5 con soglia proposta) | 244 (tutti definitivi; 7 con soglia approvata) | 244 (invariato) | 315 (244 + 6 RC-B06 + 65 T-NP) | 347 (+ 19 T-R + 13 test dei follow-up) | 352 (+ 5 T-H12-FU) | 355 (+ 3 T-H08-FU) | 356 (+ 1 T-C02-FU) | 358 (+ 2 T-N02-FU) | 360 (+ T-M01-FU-01, T-H12-FU-06) | invariato | 364 (+ T-C02-FU-03, T-C02-FU-04, T-Q01-FU-01, T-I02-FU-01) | 365 (+ T-M01-FU-02) | 370 (+ T-N01-FU-01…04, T-N02-FU-05) | 373 (+ T-H06-FU-03, T-H07-FU-02, T-G05-FU-04) | 380 (+ T-C04-FU-01, T-N01-FU-05, T-E01-FU-01, T-C04-FU-02, T-N02-FU-06, T-M01-FU-03, T-Q01-FU-02) | 383 (+ T-Q01-FU-03, T-M01-FU-04, T-C03-FU-01) | 389 (+ T-N02-FU-07, T-Q01-FU-04, T-R02-09, T-C03-FU-02, T-C02-FU-05, T-C03-FU-03) | 392 (+ T-C03-FU-04, T-C03-FU-05, T-M01-FU-05) | 395 (+ T-N02-FU-08, T-C04-FU-03, T-C04-FU-04) | 398 (+ T-N02-FU-09, T-Q01-FU-05, T-Q01-FU-06) | 402 (+ T-H11-FU-02, T-D04-FU-01, T-P06-FU-01, T-D05-FU-01) | 404 (+ T-P09-FU-01, T-D05-FU-02) | 409 (+ T-P07-FU-01, T-H12-FU-07, T-H12-FU-08, T-D05-FU-03, T-H12-FU-09) | 412 (+ T-P04-FU-01, T-P03-FU-01, T-D05-FU-04) | 416 (+ T-P04-FU-02, T-P06-FU-02, T-L01-FU-01, T-H12-FU-10) | 420 (+ T-G04-FU-01, T-G04-FU-02, T-G06-FU-01, T-G06-FU-02) | 422 (+ T-G06-FU-03, T-M01-FU-06) |
| Schede / issue nuove / issue preesistenti aggiornate | 61 / 57 / 4 | 62 / 58 / 4 | 62 / 58 / 4 | 62 / 58 / 4 (invariato) | 74 / 59 (+#81, unica issue per le 12 schede RC-NP) / 4 | 77 / 62 (+#88, #89, #90) / 4 | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato | invariato |
| Requisiti con destinazione / difetti con PR | 25/25 / 24/24 | 26/26 / 28/28 | 26/26 / 28/28 | invariato | 26/26 / 28/28 + 21/21 NP-* | invariato; follow-up censiti: 47 (`18`) | invariato; follow-up: 53 (+ FU-H04-A…F) | invariato; follow-up: 59 (+ FU-H05-A…F) | invariato; follow-up: 63 (+ FU-R01-A…D) | invariato; follow-up: 65 (+ FU-R03-A, FU-R03-B) | invariato; follow-up: 67 (+ FU-B02-A, FU-B02-B) | invariato | invariato; follow-up: 71 (+ FU-B04-A…D) | invariato; follow-up: 72 (+ FU-A01-A) | invariato; follow-up: 77 (+ FU-B05-A…E) | invariato; follow-up: 80 (+ FU-G02-A…C) | invariato; follow-up: 87 (+ FU-B06-A…G) | invariato; follow-up: 90 (+ FU-C01-A…C) | invariato; follow-up: 96 (+ FU-C01-D, FU-R02-A…E) | invariato; follow-up: 99 (+ FU-C02-A…C) | invariato; follow-up: 102 (+ FU-C03-A…C) | invariato; follow-up: 105 (+ FU-C04-A…C) | invariato; follow-up: 109 (+ FU-D01-A…D) | invariato; follow-up: 111 (+ FU-D02-A, FU-D02-B) | invariato; follow-up: 116 (+ FU-D03-A…E) | invariato; follow-up: 119 (+ FU-D04-A…C) | invariato; follow-up: 123 (+ FU-D05-A…D) | invariato; follow-up: 127 (+ FU-G03-A…D) | invariato; follow-up: 129 (+ FU-G04-A, FU-G04-B) |
| Run CI falliti / rilievi CodeRabbit | 77 / 14 (13 corretti, 1 aperto: conteggio incompleto, rettificato da m-2) | 79 / 20 (18 corretti, 2 aperti) | 79 / 20 (18 corretti, 2 aperti) | invariato | invariato | 341 run censiti, 83 tentativi falliti (censimento del 21/12/2026) | — | — | — | invariato; FU-CI-NSIS risolto (DT-010) | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — |

I 27 test aggiunti dopo la revisione 2 derivano dalla disposizione finale (RC-B01, RC-B05, RC-D05, RC-F01, RC-G06, RC-H01, RC-H13, RC-N03, RC-P10). Nessuna nuova PR è stata creata.

## Correzioni dopo la revisione indipendente 3 (PR #75 commento 7885483261, CHANGES REQUESTED)

| Rilievo | Correzione |
|---|---|
| M-1 | RC-N03 §18 riscritta: fallimento non riprodotto → rapporto al proprietario, #16 aperta, nessuna riclassificazione; retry di renameSync solo dopo diagnosi e con test che ne rendano visibile l’esito. Scheda ripubblicata sulla #16, con nota che dichiara superate le "Attività di chiusura" passive del body |
| m-1 | RC-F01 §10/§36, RC-G06 §10, RC-H07 §17, RC-H11 §17 e `11` allineati alle decisioni (nessuna "decisione mancante") |
| m-2 | Testo della regola n-1 aggiunto in testa a `08` e `11` |
| m-3 | Tabella di corrispondenza degli ID di test qui sotto: gli ID dei test **non sono stabili tra versioni**; fa fede la versione del commit citato |
| m-4 | RC-C04: criterio §34 con la soglia approvata; condizione di blocco "Agent37 non disponibile → BLOCKED/NOT EXECUTED" (riportata anche in T-C04-02) |
| m-5 | RC-B01 §41: schede Betfair RC-H01, RC-H06, RC-H14 (RC-P01, RC-P02) |
| m-6 | RC-D04 §36: ripristinato "payload di profondità non disponibile" accanto alle decisioni 96EX e Betional |
| m-7 | Testo integrale della disposizione finale del proprietario pubblicato sulla #4 |
| Osservazione D | Criterio del denominatore 28/28 esplicitato in `06` |

### Corrispondenza degli ID di test (1cfc199 → versione attuale)

Solo gli ID cambiati o riformulati; tutti gli altri sono invariati. Nessun contenuto di test è stato rimosso.

| ID in 1cfc199 | Test | ID in versione attuale |
|---|---|---|
| T-B01-04 | BrowserManager.ensureView con webContents mock | T-B01-05 |
| T-B01-05 | Pagina geolocation-required simulata | T-B01-06 |
| T-B01-06 | Suite browser/betfair esistente | T-B01-07 |
| T-B01-07 | Richiesta geolocation da iframe terzo | T-B01-08 |
| T-B01-08 | Ricerca nel bundle buildato (out/) di "setGeolocationOverride" | T-B01-09 |
| T-B05-03 | Build produzione: menu senza toggleDevTools | riformulato: vedi RC-B05 (T-B05-03 ora: Build di produzione: menu applicativo e scorciatoie) |
| T-B05-04 | Suite browser | T-B05-07 |
| T-D05-02 | Snapshot con età 6 s e soglia 5 s | riformulato: vedi RC-D05 (T-D05-02 ora: Snapshot operativo quote/liquidità con età 6 s (soglia 5 s)) |
| T-D05-03 | Snapshot con età 4 s e soglia 5 s | riformulato: vedi RC-D05 (T-D05-03 ora: Snapshot operativo con età 4 s e requisiti soddisfatti) |
| T-F01-01 | Dato vecchio | riformulato in T-F01-07 (dato operativo più vecchio della soglia) |
| T-F01-02 | Due strategie lati opposti stessa selezione | riformulato in T-F01-01 (stessa chiave di conflitto, default) e T-F01-06 (operazione opposta intenzionale solo se autorizzata) |
| T-F01-03 | Cooldown dopo riavvio | T-F01-08 (protezione e cooldown dopo crash e riavvio) |
| T-H01-05 | Risposta persa dopo l’accettazione lato server (mock) su ciascuno dei 3 trasporti | T-H01-08 |
| T-H01-06 | Lookup per customerRef non disponibile | T-H01-09 |
| T-H01-07 | Letture tramite fetchWithSession (saldo, mercati) | T-H01-10 |
| T-H13-03 | 401/403/sessione scaduta | T-H13-04 |
| T-H13-04 | Suite provider | T-H13-05 |
| T-M02-01 | Soak SIM di 24 ore con polling Futodds simulato e 1 ordine paper ogni 5 minuti | riformulato: vedi RC-M02 (T-M02-01 ora: Soak SIM di almeno 24 ore consecutive su Agent37 isolato, polling Futodds simulato, 1 ordine paper ogni 5 minuti) |
| T-M02-02 | CPU media del processo principale durante il soak | riformulato: vedi RC-M02 (T-M02-02 ora: CPU media del processo principale durante il soak (riportare separatamente renderer, browser e processi collegati)) |
| T-M02-03 | Disco occupato da log e DB dopo 24 ore | riformulato: vedi RC-M02 (T-M02-03 ora: Occupazione complessiva di database e log dopo 24 ore) |
| T-N03-04 | Diff della correzione: test rimossi, skip aggiunti o timeout aumentati senza motivazione diagnostica | riformulato: vedi RC-N03 (T-N03-04 ora: Diff della correzione: test rimossi, skip aggiunti, asserzioni indebolite, timeout aumentati senza motivazione diagnostica o retry aggiunti ai test) |
| T-P10-02 | Checklist LIVE: kill switch, limiti, L4 PASS, budget approvato | T-P10-03 |


## Metodo

- Lettura integrale delle fonti GitHub (dump JSON tramite `gh api`).
- Manifest SHA-256 del repository.
- Confronto a 3 vie con gli snapshot upstream (Agent37, dati trattati come non fidati).
- Verifica nel codice con riferimenti file:riga.
- Documentazione ufficiale letta tramite fetch web.
- Schede, roadmap, Test Master Plan, dipendenze e conteggi generati da un'unica fonte strutturata, con controlli automatici: 41 campi, ID univoci, assenza di cicli, somme.
