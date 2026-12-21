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

- PR di roadmap completate: **6** (obbligatorie 6, condizionate 0): RC-B01, RC-N03, RC-NP00, RC-G01, RC-H01, RC-H02.
- **Schede originarie residue: 57** — obbligatorie **46**, condizionate **11**, opzionali **0**.
- **Schede Next Play** (mandato e disposizione aggiuntiva del 20/12/2026; `16-nextplay.md` §10 e §13): **12**, di cui obbligatorie **10** (RC-NP00…NP04, RC-NP06…NP10) e condizionate **2** (RC-NP05, RC-NP11). Completate: 1 (RC-NP00, PR #82). Il limite di 68 non è più applicabile (disposizione §11).
- **Totale complessivo aggiornato: 74** = 62 originarie + 12 Next Play; obbligatorie **61** (51 + 10), condizionate **13** (11 + 2), opzionali 0. Verifica: 61 + 0 + 13 = 74.
- **PR completate: 6** (RC-B01, RC-N03, RC-NP00, RC-G01, RC-H01, RC-H02). **PR residue complessive: 68** — obbligatorie **55**, condizionate **13**.
- Storico: 68 (56 / 0 / 12) prima della disposizione aggiuntiva; 62 prima del mandato Next Play.
- Follow-up registrati (non schede): o-1…o-3 della #77; o-2…o-5 della #80 (lock lasciato da un crash con PID riassegnato, EPERM permanente su Windows, commento e2e, test fresh-install); I-17 (in RC-Q01); o-7 della #82 (validatore Combo per le gambe corsa, in RC-NP06); dalla revisione della #83: o-1 (fallback multi-endpoint di BetfairApiExecutor = reinvio implicito) → RC-H01, o-2 (eccezione in una lettura pre-invio → UNKNOWN prudente) → FU-G01-M, o-3 (righe REJECTED legacy senza evidenza non bloccano il reinvio) → limite noto, valutato insieme a FU-G01-M, o-4 (fonte del modello betslip/ordine Magic) → RC-H03, o-5 (indentazione) → prossima PR che tocca quei file. FU-G01-M (decisione del proprietario su M-2 della #83: l'opzione 3 non è implementata in RC-G01): gestione manuale degli ordini incerti con riconciliazione assistita, evidenze del provider, conferma esplicita dell'operatore e audit persistente. Non deve mai consentire la cancellazione arbitraria di un'esposizione potenzialmente reale. Nessuna scheda equivalente esistente: le schede H prevedono solo «UNKNOWN permanente, procedura operatore». Va collocata dopo RC-C01 (audit) e RC-H01…H05, senza alterare la numerazione.
- Aggiornamenti upstream futuri: si ripete la procedura I-1 del registro I, con S4 come nuova base.
- Scheda in corso: RC-H03 (#22); poi RC-H04. Osservazioni non bloccanti della revisione #85: r-1 (`ENDPOINT_NOT_EXECUTED` oggi irraggiungibile, senza test), r-2 (l'harness in-process non asserisce il numero di POST nel caso M-1), r-3 (harness solo Linux) → follow-up, nessuna scheda. FU-CI-NSIS (diagnosi di instabilità CI, AGENTS.md §13.2): l'installer NSIS 0.1.0 termina con 0xC0000005 (−1073741819) nel passo «Install 0.1.0 and upgrade to 0.1.1» di windows-install-smoke; 2 occorrenze negli ultimi 40 run Windows (`56e06a3` PR, tentativo 1; `9dc14a8` post-merge, tentativo 1), entrambe superate al tentativo 2; avviene prima dell'esecuzione del codice OpenBot. Da diagnosticare senza indebolire il job. FU-H02-A (o-2 della revisione #86): istantanea Betional con HTTP 401/403 → valutare `NOT_SENT SESSION_UNAVAILABLE` prima della POST. o-6 (revisione #86, giro 2): ordine Betional adottato dal lookup e parzialmente abbinato → ACCEPTED con il residuo non tracciato (semantica preesistente) → FU-G01-M. FU-H03-A (RC-H03, DT-005): riconciliazione al riavvio degli ordini Magic UNKNOWN tramite `tracked/{uuid}` (`OrderReferenceLookup` e scheduler REAL), da collocare con FU-G01-M; nessuna scheda.
- Le PR documentali di governance (es. integrazione della sezione 12 di AGENTS.md) non sono schede di roadmap e sono escluse da questi conteggi.

## Limiti di determinabilità
- I numeri sono vincolati alla granularità proposta. La suddivisione definitiva è soggetta alla revisione indipendente e all’approvazione del proprietario.
- Le schede H e P dipendono da decisioni sui termini (Betional T&C 7.3, Magic ToS 27.1, termini 96EX e 4casters non letti) e dall’accesso (BetDEX ≥$500/settimana). Una decisione negativa riduce le PR del provider interessato alle sole schede difensive (RC-H02..H05), già classificate OBBLIGATORIE.
- RC-N03 (N2) è OBBLIGATORIA e in seconda posizione (condizioni 4 e 7 dell’autorizzazione N2; rilievo B-1 della revisione indipendente).
