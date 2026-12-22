# 13 — Conteggio PR

## PR già mergiate e aperte (GitHub, 19/12/2026)
- Mergiate: 12 (#1, #2, #3, #5, #6, #7, #8, #9, #10, #11, #12, #17).
- Aperte: 0 PR di lavoro. La PR documentale di questa riconciliazione è esclusa dai conteggi della roadmap.

## PR residue per categoria (una PR può comparire in più categorie)

Fotografia alla data della riconciliazione (prima di qualsiasi merge di roadmap): include quindi anche le schede poi completate. Lo stato aggiornato è nella sezione "Avanzamento della roadmap" più sotto.

| Categoria | N. | Schede |
|---|---|---|
| correttive | 11 | RC-B01, RC-N03, RC-G01, RC-H01, RC-H02, RC-H03, RC-H04, RC-H05, RC-A01, RC-C02, RC-D01 |
| infrastrutturali | 7 | RC-C04, RC-G02, RC-G03, RC-G04, RC-G05, RC-G06, RC-N02 |
| sicurezza | 6 | RC-B01, RC-B02, RC-B03, RC-B04, RC-B05, RC-B06 |
| simulatore | 5 | RC-D01, RC-D02, RC-D03, RC-D04, RC-D05 |
| Futodds | 3 | RC-A01, RC-B06, RC-E01 |
| strategie | 2 | RC-F01, RC-F02 |
| ordini e recovery | 16 | RC-G01, RC-H01, RC-H02, RC-H03, RC-H04, RC-H05, RC-B02, RC-B03, RC-B04, RC-C01, RC-C02, RC-C03, RC-G02, RC-I01, RC-I02, RC-O01 |
| contabilità | 5 | RC-C01, RC-C02, RC-D05, RC-I02, RC-L01 |
| Betfair internazionale | 4 | RC-B01, RC-H01, RC-H06, RC-P01 |
| Betfair Italia | 2 | RC-H14, RC-P02 |
| Betional | 4 | RC-H02, RC-D04, RC-H07, RC-P03 |
| 96EX | 5 | RC-H05, RC-D04, RC-G06, RC-H08, RC-P04 |
| BetDEX | 5 | RC-D02, RC-H09, RC-H10, RC-P05, RC-P09 |
| Magic Markets | 4 | RC-H03, RC-D01, RC-H11, RC-P06 |
| 4casters | 4 | RC-H04, RC-D03, RC-H12, RC-P07 |
| Golazo | 3 | RC-D03, RC-H13, RC-P08 |
| browser Chrome/Chromium | 4 | RC-B01, RC-B05, RC-G03, RC-N01 |
| Linux | 2 | RC-N01, RC-N02 |
| Windows | 3 | RC-N03, RC-N01, RC-N02 |
| automazione H24 | 3 | RC-C04, RC-M01, RC-M02 |
| certificazione | 13 | RC-G05, RC-M02, RC-O01, RC-P01, RC-P02, RC-P03, RC-P04, RC-P05, RC-P06, RC-P07, RC-P08, RC-P09, RC-P10 |
| funzionalità aggiuntive approvate (fase Q, obbligatorie dal 20/12/2026) | 4 | RC-Q01, RC-Q02, RC-Q03, RC-Q04 |
| condizionate da fattori esterni | 11 | RC-H14, RC-P01, RC-P02, RC-P03, RC-P04, RC-P05, RC-P06, RC-P07, RC-P08, RC-P09, RC-P10 |

## Totali senza duplicazioni

- **TOTALE OBBLIGATORIO: 51**
- **TOTALE OPZIONALE: 0**
- **TOTALE CONDIZIONATO: 11**
- **TOTALE COMPLESSIVO: 62**
- Verifica: 51 + 0 + 11 = 62 (deve essere 62).
- Origine: decisione del proprietario del 20/12/2026 (Issue #4, commento 7886217962) — RC-Q01…RC-Q04 da OPZIONALE a OBBLIGATORIO. Valori precedenti (47 / 4 / 11) conservati nello storico del `README.md`.

## Avanzamento della roadmap (aggiornato a ogni merge)

| Scheda | PR | Merge su main | Stato |
|---|---|---|---|
| RC-B01 (#18) | #77 | `c236bc8` (20/12/2026) | COMPLETATA — revisione indipendente 7 APPROVED su `c5f230e`; CI PR 6/6 success; Agent37 31 PASS / 0 FAIL |
| RC-N03 (#16) | #80 | `221d3d3` (20/12/2026) | COMPLETATA — revisione indipendente APPROVED su `a7979ec`; T-N03-02 0/500; T-N03-03 3/3 run Linux e Windows al primo tentativo |
| RC-NP00 (#81) | #82 | `b99b417` (20/12/2026) | COMPLETATA — disposizione aggiuntiva confermata dal proprietario (#4, commento 7896277942); revisione indipendente APPROVED su `62360cd` (giro 3); CI PR 6/6 e post-merge Linux/Windows success; documentale |
| RC-G01 (#19) | #83 | `2598f57` (21/12/2026) | COMPLETATA — M-2 opzione 1 decisa dal proprietario; revisione indipendente giro 2 APPROVED su `e694a26` (commento 7903600126); CI PR 6/6 success |
| (straordinaria, fuori numerazione) | #84 | `1331345` (21/12/2026) | COMPLETATA — revisione indipendente giro 2 APPROVED su `80dd8cc` (commento 7903989774); CI PR 6/6 success; Governance: AGENTS.md §13 autonomia decisionale tecnica permanente (mandato del proprietario del 21/12/2026); non altera numerazione né conteggi delle schede |
| RC-H01 (#20) | #85 | `9dc14a8` (21/12/2026) | COMPLETATA — revisione indipendente giro 2 APPROVED su `d91797e` (commento 7904986020); CI PR 6/6 success; Agent37 v3 37 PASS / 0 FAIL (harness in-process 7/7) |
| RC-H02 (#21) | #86 | `3936b73` (21/12/2026) | COMPLETATA — revisione indipendente giro 2 APPROVED su `e9b4034` (commento 7905678862); CI PR 6/6 success; post-merge Linux/Windows success; Agent37 36 PASS / 0 FAIL (harness in-process 10/10) |
| RC-H03 (#22) | #87 | `6798f02` (21/12/2026) | COMPLETATA — revisione indipendente giro 2 APPROVED su `3cb4e64` (commento 7910994259); CI PR 6/6 success; post-merge Linux 50795716621 / Windows 50795716554 success; Agent37 37 PASS / 0 FAIL (harness in-process 10/10, livello 1 sull'artefatto) |
| (straordinaria, fuori numerazione) | #91 | `a592d49` (21/12/2026) | COMPLETATA — revisione indipendente giro 3 APPROVED su `b7fa0a9` (commento 7912077494); CI PR 6/6 success (run 50801144127 Linux, 50801143828 Windows); post-merge Linux 50802237673 / Windows 50802237592 success al primo tentativo; registro `18-follow-up-register.md`, schede RC-R01…R03, AGENTS.md §14, controllo automatico dei registri; non è una scheda di roadmap. Dati annotati dalla PR di RC-H04 |
| RC-H04 (#23) | #92 | `83aa5cd` (21/12/2026) | COMPLETATA — revisione indipendente giro 2 APPROVED su `4b9d1a1` (commento 7919947223; giro 1 CHANGES REQUESTED c7919724005, M-1 corretto); CI PR 6/6 success (run 50852346509 Linux, 50852346588 Windows); post-merge Linux 50855752407 / Windows 50855752359 success al primo tentativo; Agent37 37 PASS / 0 FAIL al secondo tentativo (primo tentativo 36/1: harness non aggiornato sull'host, bloccato dal controllo sha256; script v2), harness in-process 11/11; rapporto §10 su #92 (c7920672276) |
| RC-H05 (#24) | #93 | `c5cc4b1` (21/12/2026) | COMPLETATA — revisione indipendente giro 2 APPROVED su `e988c02` (commento 7921161648; giro 1 APPROVED su `da0e93c`, c7921078262, osservazioni o-1…o-6 corrette o registrate); CI PR 6/6 success (run 50860705093 Linux, 50860705116 Windows); post-merge Linux 50863308698 / Windows 50863308710 success al primo tentativo; Agent37 38 PASS / 0 FAIL al primo tentativo (log sha256 18f06d14…7f27b29), harness in-process 11/11 (bundle preesistente 1/11); rapporto §10 su #93 (c7921770830) |
| RC-R01 (#88) | #94 | `179de76` (21/12/2026) | COMPLETATA — revisione indipendente giro 2 APPROVED su `ac97931` (commento 7922747362; giro 1 APPROVED su `d5d717e`, c7922299891, osservazioni o-1…o-5 corrette o registrate: FU-R01-D); CI PR 6/6 success (run 50871759527 Linux, 50871759521 Windows); post-merge Linux 50874232252 / Windows 50874232340 success al primo tentativo; Agent37 39 PASS / 0 FAIL sullo SHA finale (log sha256 39c0cba7…fe26), harness in-process 11/11 (bundle preesistente 1/11); rapporto §10 su #94 (c7923267632) |
| RC-R03 (#90) | #95 | `76d9dc0` (21/12/2026) | COMPLETATA — revisione indipendente giro 2 APPROVED su `1c83244` (commento 7929095792; giro 1 CHANGES_REQUESTED su `1e37439`, c7928170025, 7 rilievi corretti o registrati: FU-R03-B); CI PR 6/6 success (run 50915070022 Linux, 50915070031 Windows); T-R03-03: 3 run Windows consecutivi al primo tentativo sullo SHA finale (50915070031, 50915086404, 50915099729); post-merge Linux 50917568926 / Windows 50917569038 success al primo tentativo; Agent37 non richiesto dalla scheda (solo packaging Windows) |
| RC-B02 (#25) | #96 | `0745fd4` (21/12/2026) | COMPLETATA — revisione indipendente giro 5 APPROVED su `d204511` (commento 7930840775; B-1 e B-2 e le osservazioni dei giri precedenti corrette); CI PR 6/6 success (run 50928415770 Linux, 50928415776 Windows); post-merge Linux 50929719778 / Windows 50929719916 success al primo tentativo; Agent37 50 PASS / 0 FAIL sullo SHA finale (c7930866072), harness in-process 21/21; rapporto §10 su #96 (c7931029312) |
| RC-B03 (#26) | #97 | `2466d98` (22/12/2026) | COMPLETATA — revisione indipendente giro 4 APPROVED su `ee612e3` (commento 7932163895; B-1 e le osservazioni dei giri precedenti corrette); CI PR 6/6 success (run 50938626561 Linux, 50938626549 Windows); post-merge Linux 50939744084 / Windows 50939744098 success al primo tentativo; Agent37 55 PASS / 0 FAIL sullo SHA finale (c7932296480; la prima corsa aveva 3 FAIL per un pattern errato nello script), harness in-process 28/28; rapporto §10 su #97 (c7932457115) |
| RC-B04 (#27) | #98 | `64207d7` (22/12/2026) | COMPLETATA — revisione indipendente giro 2 APPROVED su `d2e54d3` (commento 7933248550; giro 1 CHANGES_REQUESTED, c7933083703, B-1 e osservazioni corrette o registrate: FU-B04-D); CI PR 6/6 success (run 50946091996 Linux, 50946091980 Windows); post-merge Linux 50947362530 / Windows 50947362491 success al primo tentativo; Agent37 53 PASS / 0 FAIL sullo SHA finale (c7933402795), harness in-process 20/20; rapporto §10 su #98 (c7933568353) |
| RC-A01 (#28) | #99 | `c34acad` (22/12/2026) | COMPLETATA — revisione indipendente giro 2 APPROVED su `98a973e` (commento 7934476143; giro 1 CHANGES_REQUESTED, c7934253840 e c7934272759, B-1, B-2 e osservazioni corrette o dichiarate); CI PR 6/6 success (run 50954294426 Linux, 50954294525 Windows; un run Linux fallito sul primo SHA per un test nuovo, corretto); post-merge Linux 50955630164 / Windows 50955630193 success al primo tentativo; Agent37 48 PASS / 0 FAIL sullo SHA finale (c7934596199), harness in-process 12/12; rapporto §10 su #99 (c7934762751) |
| RC-B05 (#29) | #100 | `790080e` (22/12/2026) | COMPLETATA — revisione indipendente giro 4 APPROVED su `dbd1ac2` (commento 7936413293; giro 1 CHANGES_REQUESTED, rilievi corretti o registrati: FU-B05-D, FU-B05-E); CI PR 6/6 success (run 50967797116 Linux, 50967797095 Windows); post-merge Linux 50969230780 / Windows 50969230774 success al primo tentativo; Agent37 56 PASS / 0 FAIL sullo SHA finale (c7936603995), app installata in esecuzione 10/10; rapporto §10 su #100 (c7936786465); #78 chiusa |
| RC-G02 (#34) | #102 | `3d7bf51` (22/12/2026) | COMPLETATA — revisione indipendente giro 3 APPROVED su `58bd92c` (commento 7939593997; giro 1 CHANGES_REQUESTED, c7939319884, rilievi corretti o registrati: FU-G02-C); CI PR 6/6 success (run 50989255401 Linux, 50989255346 Windows); post-merge Linux 50990850156 / Windows 50990850040 success al primo tentativo; Agent37 56 PASS / 0 FAIL sullo SHA finale (c7939815610), harness RC-G02 18/18; rapporto §10 su #102 (c7939985919) |
| RC-B06 (#30) | #101 | `66380ca` (22/12/2026) | COMPLETATA — revisione indipendente giro 5 APPROVED su `0248168` (commento 7940078627; giri 1–3 CHANGES_REQUESTED, rilievi corretti o registrati: FU-B06-D…G; giro 4 APPROVED su `8197d22`); CI PR 6/6 success (run 50992016215 Linux, 50992016104 Windows); post-merge Linux 50994012443 / Windows 50994012431 success al primo tentativo; Agent37 40 PASS / 0 FAIL sullo SHA finale (c7940275648), app installata in esecuzione; rapporto §10 su #101 (c7940515023) |
| RC-C01 (#31) | #103 | `3bbde81` (22/12/2026) | COMPLETATA — revisione indipendente giro 3 APPROVED su `1c471d4` (commento 7942825276; giro 1 CHANGES_REQUESTED su `54db05a`, B-1 e B-2 corretti; giro 2 APPROVED su `56e7de4`, c7942275470; osservazioni corrette o registrate: FU-C01-C); CI PR 6/6 success (run 51006058310 Linux; 51006058155 Windows al secondo tentativo: il primo di windows-install-smoke annullato dal limite di 15 minuti, nessun test fallito, FU-C01-D); post-merge Linux 51010263626 / Windows 51010263705 success al primo tentativo; Agent37 66 PASS / 0 FAIL sullo SHA finale (c7942839297), harness in-process 21/21; rapporto §10 su #103 (c7943471856) |
| RC-R02 (#89) | #104 | `66a3a47` (22/12/2026) | COMPLETATA — revisione indipendente giro 4 APPROVED su `664ebd0` (commento 7947241791; giri 1–3 CHANGES_REQUESTED, B-1…B-6 e osservazioni corrette o registrate: FU-R02-C, FU-R02-D, FU-R02-E); CI PR 6/6 success (run 51032683167 Linux, 51032683077 Windows); post-merge Linux 51035754150 / Windows 51035754166 success al primo tentativo; Agent37 68 PASS / 0 FAIL sullo SHA finale (c7947431079), harness in-process 27/27; rapporto §10 su #104 (c7947689765) |
| RC-C02 (#15) | #105 | `aecae35` (22/12/2026) | COMPLETATA — revisione indipendente giro 4 APPROVED su `466fc7e` (commento 7950657528; giri 1 e 2 CHANGES_REQUESTED, giro 3 APPROVED su `862756d`; rilievi corretti o registrati: FU-C02-A, FU-C02-B, FU-C02-C); CI PR 6/6 success (run 51055010338 Linux, 51055010364 Windows); post-merge Linux 51057475674 / Windows 51057475801 success al primo tentativo; Agent37 69 PASS / 0 FAIL sullo SHA finale (c7950852048), harness in-process 22/22; rapporto §10 su #105 (c7951100027) |
| RC-C03 (#32) | #106 | `cf5dfc9` (22/12/2026) | COMPLETATA — revisione indipendente giro 4 APPROVED su `05d47cc` (commento 7955942919; giro 1 CHANGES_REQUESTED, giri 2 e 3 APPROVED; osservazioni corrette o registrate: FU-C03-B, FU-C03-C); CI PR 6/6 success (run 51088757943 Linux, 51088756027 Windows); post-merge Linux 51092641238 / Windows 51092641163 success al primo tentativo; Agent37 69 PASS / 0 FAIL sullo SHA finale (c7956251704), harness in-process 19/19; rapporto §10 su #106 (c7956576056) |
| RC-C04 (#33) | #107 | `9d4a318` (22/12/2026) | COMPLETATA — revisione indipendente giro 3 APPROVED su `d225d7f` (commento 7958267521; giro 1 CHANGES_REQUESTED, giro 2 APPROVED; osservazioni corrette o registrate: FU-C04-B, FU-C04-C); CI PR 6/6 success (run 51105523203 Linux, 51105523243 Windows); post-merge Linux 51109658569 / Windows 51109659007 success al primo tentativo; Agent37 83 PASS / 0 FAIL sullo SHA finale (c7958770963), harness in-process 19/19; rapporto §10 su #107 (c7959111671) |
| RC-D01 (#35) | #108 | `19587f8` (22/12/2026) | COMPLETATA — revisione indipendente giro 3 APPROVED su `ad1ddee` (commento 7960448540; giri 1 e 2 CHANGES_REQUESTED; rilievi corretti o registrati: FU-D01-C, FU-D01-D); CI PR 6/6 success (run 51119961957 Linux, 51119961947 Windows); post-merge Linux 51122345909 / Windows 51122345996 success al primo tentativo; Agent37 69 PASS / 0 FAIL sullo SHA finale (c7960680138), harness in-process 17/17; rapporto §10 su #108 (c7961192536) |
| RC-D02 (#36) | #109 | `2263594` (22/12/2026) | COMPLETATA — revisione indipendente giro 2 APPROVED su `1a1650c` (commento 7961910669; giro 1 APPROVED su `d9dd73f`, due osservazioni corrette); CI PR 6/6 success (run 51129927422 Linux, 51129927913 Windows); post-merge Linux 51132639006 / Windows 51132638258 success al primo tentativo; Agent37 70 PASS / 0 FAIL sullo SHA finale (c7962223275), harness in-process 17/17; rapporto §10 su #109 (c7962576588) |
| RC-D03 (#37) | #110 | `d9c0597` (22/12/2026) | COMPLETATA — revisione indipendente giro 2 APPROVED su `417de6f` (commento 7963087668; giro 1 CHANGES_REQUESTED su `a6d76c8`, un rilievo bloccante e quattro osservazioni, corretti); CI PR 6/6 success (run 51137921886 Linux, 51137921836 Windows); post-merge Linux 51140446058 / Windows 51140446004 success al primo tentativo; Agent37 70 PASS / 0 FAIL sullo SHA finale (c7963375461), harness in-process 19/19; rapporto §10 su #110 (c7963706203) |
| RC-D04 (#38) | PR di RC-D04 | (da annotare nella PR successiva) | IN CORSO — Profondità multi-livello di 96EX e Betional nel simulatore (C-DEPTH, FU-D01-B, DT-026); estensione dichiarata: dati di merge della #110 |

- PR di roadmap completate: **26** (obbligatorie 26, condizionate 0): RC-B01, RC-N03, RC-NP00, RC-G01, RC-H01, RC-H02, RC-H03, RC-H04, RC-H05, RC-R01, RC-R03, RC-B02, RC-B03, RC-B04, RC-A01, RC-B05, RC-G02, RC-B06, RC-C01, RC-R02, RC-C02, RC-C03, RC-C04, RC-D01, RC-D02, RC-D03.
- **Schede originarie (1–62):** completate 22 (RC-B01, RC-N03, RC-G01, RC-H01, RC-H02, RC-H03, RC-H04, RC-H05, RC-B02, RC-B03, RC-B04, RC-A01, RC-B05, RC-G02, RC-B06, RC-C01, RC-C02, RC-C03, RC-C04, RC-D01, RC-D02, RC-D03); residue **40** — obbligatorie **29**, condizionate **11**, opzionali 0.
- **Schede Next Play** (mandato e disposizione aggiuntiva del 20/12/2026; `16-nextplay.md` §10 e §13): **12**, di cui obbligatorie **10** (RC-NP00…NP04, RC-NP06…NP10) e condizionate **2** (RC-NP05, RC-NP11). Completate: 1 (RC-NP00, PR #82); residue **11** (9 obbligatorie + 2 condizionate).
- **Schede R** (follow-up consolidati, PR straordinaria del 21/12/2026, DT-006): **3**, tutte obbligatorie (RC-R01 #88, RC-R02 #89, RC-R03 #90). Completate: 3 (RC-R01, PR #94; RC-R03, PR #95; RC-R02, PR #104); residue 0.
- **Totale complessivo aggiornato: 77** = 62 originarie + 12 Next Play + 3 R; obbligatorie **64** (51 + 10 + 3), condizionate **13** (11 + 2), opzionali 0. Verifica: 64 + 0 + 13 = 77.
- **PR completate: 26. PR residue complessive: 51** — obbligatorie **38**, condizionate **13**. Verifica: 26 + 51 = 77; 26 + 38 = 64.
- **PR straordinarie fuori numerazione** (non contano nelle 77): #75 (riconciliazione documentale), #79, #84 (AGENTS.md §13), #91 (riconciliazione dei follow-up del 21/12/2026).
- Storico: 74 (61 / 0 / 13) prima delle schede R; 68 (56 / 0 / 12) prima della disposizione aggiuntiva Next Play; 62 prima del mandato Next Play. Il valore «68 residue» del 21/12/2026 era la baseline prima del merge di RC-H03 e delle schede R.
- **PR operativa corrente:** RC-D04 (#38). **Successiva:** RC-D05 (#39), poi la voce seguente di `08-roadmap.md`.
- **Follow-up:** dal 21/12/2026 tutti i follow-up (rilievi di revisione, limiti dichiarati, attività residue) sono censiti con ID permanente, destinazione, priorità e stato nel registro `18-follow-up-register.md` (46 voci al censimento del 21/12/2026, 47 dopo la revisione indipendente della #91: aggiunta FU-G01-F; 53 con FU-H04-A…F della PR di RC-H04, 59 con FU-H05-A…F della PR di RC-H05, 63 con FU-R01-A…D della PR di RC-R01, FU-R01-D dalla revisione indipendente della #94; 65 con FU-R03-A e FU-R03-B della PR di RC-R03; 67 con FU-B02-A e FU-B02-B della PR di RC-B02; 71 con FU-B04-A…D della PR di RC-B04, FU-B04-D dalla revisione indipendente della #98; 72 con FU-A01-A della PR di RC-A01; 77 con FU-B05-A…E della PR di RC-B05, D ed E dalla revisione indipendente della #100; 80 con FU-G02-A…C della PR di RC-G02, C dalla revisione indipendente della #102; 87 con FU-B06-A…G della PR di RC-B06, D…G dalla revisione indipendente della #101; 90 con FU-C01-A…C della PR di RC-C01, C dalla revisione indipendente della #103; 96 con FU-C01-D, dalla CI della #103, e con FU-R02-A…E della PR di RC-R02, C, D ed E dalla revisione indipendente della #104; 99 con FU-C02-A…C della PR di RC-C02, B e C dalla revisione indipendente della #105; 102 con FU-C03-A…C della PR di RC-C03, B e C dalla revisione indipendente della #106; 105 con FU-C04-A…C della PR di RC-C04, B e C dalla revisione indipendente della #107; 109 con FU-D01-A…D della PR di RC-D01, C e D dalla revisione indipendente della #108; 111 con FU-D02-A e FU-D02-B della PR di RC-D02; 116 con FU-D03-A…E della PR di RC-D03, E dalla revisione indipendente della #110; 119 con FU-D04-A…C della PR di RC-D04). Il testo libero dei follow-up che era in questa sezione è stato sostituito dal registro; correzioni rispetto al testo precedente:
  - o-2…o-5 della #80 erano descritti in modo sfalsato: ora sono FU-N03-A…D;
  - FU-CI-NSIS conta 5 occorrenze su 161 run «Windows packages», non 2 su 40;
  - o-6 della #86 è FU-H02-C (→ RC-C02), non FU-G01-M;
  - il riavvio Betional è FU-H02-B (il §10 della #86 l'aveva chiamato FU-H02-A).
- Aggiornamenti upstream futuri: si ripete la procedura I-1 del registro I, con S4 come nuova base.
- Un controllo automatico (`scripts/reconciliation/check-registers.mjs`, eseguito in CI) verifica che questi totali coincidano con la roadmap e con le schede presenti in `09-schede/`.
- Le PR documentali di governance (es. integrazione della sezione 12 di AGENTS.md) non sono schede di roadmap e sono escluse da questi conteggi.

## Limiti di determinabilità
- I numeri sono vincolati alla granularità proposta. La suddivisione definitiva è soggetta alla revisione indipendente e all’approvazione del proprietario.
- Le schede H e P dipendono da decisioni sui termini (Betional T&C 7.3, Magic ToS 27.1, termini 96EX e 4casters non letti) e dall’accesso (BetDEX ≥$500/settimana). Una decisione negativa riduce le PR del provider interessato alle sole schede difensive (RC-H02..H05), già classificate OBBLIGATORIE.
- RC-N03 (N2) è OBBLIGATORIA e in seconda posizione (condizioni 4 e 7 dell’autorizzazione N2; rilievo B-1 della revisione indipendente).
