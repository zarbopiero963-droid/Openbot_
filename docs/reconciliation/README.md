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

## Risultati principali

1. **D-GEO-1 (CRITICAL, conformità):** il browser Betfair falsifica la geolocalizzazione (coordinate di San Paolo) e concede automaticamente il permesso geolocation.
   - Viola AGENTS.md §3.2.
   - Il codice è preesistente (import 28cacd9, presente anche negli snapshot upstream).
   - Serve una decisione del proprietario. Destinazione: RC-B01, prima PR della sequenza proposta.
2. **D-AMB-1..6 (HIGH/MEDIUM):** cinque adapter trasformano esiti ambigui in REJECTED o ritentano alla cieca. Betfair invia la stessa POST fino a 15 volte (5 endpoint × 3 trasporti; corretto dopo la revisione 1) e promuove ad ACCEPTED anche senza betId (D-AMB-6).
   - Un REJECTED senza id esterno non blocca un reinvio, quindi c'è rischio di doppio ordine reale.
   - Destinazione: RC-G01, RC-H01..H05.
3. **P1/P2/P3** restano aperti: kill switch assente, mutazioni in SIM, REAL implicito. Sono prerequisiti di qualsiasi LIVE (RC-B02..B04).
4. **Capability stub:** `getOpenBets` e `getBetHistory` restituiscono `[]` in tutti i 6 adapter; `cancelBet` di Betfair restituisce sempre false; Betfair Italia non è implementata (RC-G02, RC-H06..H14).
5. **Simulatore:**
   - la direzione dei prezzi è corretta (BACK → quota più alta, LAY → quota più bassa);
   - dei 20 rilievi CodeRabbit della PR #11, 18 sono corretti e 2 aperti; uno dei due è D-CR-1;
   - snapshot SIM: Magic è difettoso; BetDEX e 4casters/Golazo sono placeholder (RC-D01..D05).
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
| Obbligatorie | 47 |
| Opzionali | 4 |
| Condizionate | 11 |
| **Totale complessivo** | **62** |

Le PR già mergiate sono 12; le PR di lavoro aperte sono 0.

## Controllo di completezza (§17)

| Controllo | Esito |
|---|---|
| Fonti GitHub censite | 17/17 elementi, 67/67 commenti, 13/13 review, 18/18 review comment, 22/22 commenti bot, 248/248 run |
| File del repository censiti | 251/251 |
| Provider con audit documentale | 9/9 tentati: 6 con fonti ufficiali lette, 3 BLOCKED o parziali (Betfair, 96EX, Futodds via #13) |
| Requisiti del Registro A con stato | 30/30 |
| Requisiti non completi con destinazione | 26/26 |
| Lacune C con PR | 15/15 |
| Difetti D aperti con PR | 28/28 |
| Schede con 41 campi | 62/62 (verifica automatica nel generatore) |
| Schede con test propri (sezioni 21–25) | 62/62 |
| Test con criterio misurabile definitivo | 244/244 (7 con soglia approvata dal proprietario il 20/12/2026; nessuna soglia in attesa) |
| Dipendenze circolari o fuori ordine | 0 (verifica automatica in `11`) |
| Somme PR | 47 + 4 + 11 = 62 |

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

| Dato | Prima versione (90cca37) | Dopo la revisione 1 (1cfc199) | Attuale (disposizione finale) |
|---|---|---|---|
| PR totali (obbligatorie / opzionali / condizionate) | 61 (45 / 4 / 12) | 62 (47 / 4 / 11) | 62 (47 / 4 / 11) |
| Test pianificati | 181 | 217 (212 definitivi, 5 con soglia proposta) | 244 (tutti definitivi; 7 con soglia approvata) |
| Schede / issue nuove / issue preesistenti aggiornate | 61 / 57 / 4 | 62 / 58 / 4 | 62 / 58 / 4 |
| Requisiti con destinazione / difetti con PR | 25/25 / 24/24 | 26/26 / 28/28 | 26/26 / 28/28 |
| Run CI falliti / rilievi CodeRabbit | 77 / 14 (13 corretti, 1 aperto: conteggio incompleto, rettificato da m-2) | 79 / 20 (18 corretti, 2 aperti) | 79 / 20 (18 corretti, 2 aperti) |

I 27 test aggiunti dopo la revisione 2 derivano dalla disposizione finale (RC-B01, RC-B05, RC-D05, RC-F01, RC-G06, RC-H01, RC-H13, RC-N03, RC-P10). Nessuna nuova PR è stata creata.

## Metodo

- Lettura integrale delle fonti GitHub (dump JSON tramite `gh api`).
- Manifest SHA-256 del repository.
- Confronto a 3 vie con gli snapshot upstream (Agent37, dati trattati come non fidati).
- Verifica nel codice con riferimenti file:riga.
- Documentazione ufficiale letta tramite fetch web.
- Schede, roadmap, Test Master Plan, dipendenze e conteggi generati da un'unica fonte strutturata, con controlli automatici: 41 campi, ID univoci, assenza di cicli, somme.
