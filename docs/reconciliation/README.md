# 01 — Rapporto generale di riconciliazione OpenBot

**Snapshot:** `main` 4a9feba (19/12/2026). **Mandato:** "Disposizione aggiuntiva vincolante — riconciliazione generale e roadmap definitiva" (Issue #4, sequenza in 15 punti; punti 9–13).

**Natura del documento:** PR esclusivamente documentale. Nessuna modifica funzionale. LIVE OFF. Budget reale zero. Nessuna operazione finanziaria.

**Stato:** prodotto dall'implementatore e **in attesa della revisione indipendente** (punto 14) e dell'approvazione del proprietario (punto 15). Non è un'autocertificazione.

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
| 8 | Roadmap definitiva (proposta) | `08-roadmap.md` |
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
   - 13 rilievi CodeRabbit su 14 della PR #11 sono corretti, 1 è aperto (D-CR-1);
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
| Test con criterio misurabile definitivo | 212/217 (5 con soglia proposta, BLOCKED fino alla decisione) |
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
| M-6 | Soglie esplicite; quelle da decidere marcate PROPOSTA e BLOCKED; test documentali non automatizzabili |
| m-1 | Run falliti: 77 + 2 = 79 |
| m-2 | Contabilità CodeRabbit: 20 rilievi, 18 corretti, 2 aperti |
| m-3 | RC-C04 considera la tabella logs e saveLog esistenti |
| m-4 | RC-H12 con condizione di blocco sui termini 4casters |
| m-5 | Magic ToS 5.7 registrata |
| m-6 | Riserva sulla GUI Windows su desktop fisico |

## Metodo

- Lettura integrale delle fonti GitHub (dump JSON tramite `gh api`).
- Manifest SHA-256 del repository.
- Confronto a 3 vie con gli snapshot upstream (Agent37, dati trattati come non fidati).
- Verifica nel codice con riferimenti file:riga.
- Documentazione ufficiale letta tramite fetch web.
- Schede, roadmap, Test Master Plan, dipendenze e conteggi generati da un'unica fonte strutturata, con controlli automatici: 41 campi, ID univoci, assenza di cicli, somme.
