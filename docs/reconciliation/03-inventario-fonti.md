# 03 — Inventario delle fonti

| Fonte | Trovati | Letti | Verificati | Inaccessibili | Note |
|---|---|---|---|---|---|
| File del repository (main 4a9feba) | 251 | 251 (manifest con SHA-256) | 251 | 0 | `02-inventario-repository.md` |
| Issue (#4, #13, #14, #15, #16) | 5 | 5 (body completi) | 5 | 0 | #4: body di 1184 righe |
| Pull request (#1–#3, #5–#12, #17) | 12 | 12 | 12 | 0 | tutte MERGED |
| Commenti su issue/PR | 67 | 67 | 67 | 0 | — |
| Review | 13 | 13 | 13 | 0 | — |
| Review comment inline | 18 | 18 | 18 | 0 | PR #11: 8 thread su 8 risolti |
| Commenti di bot (CodeRabbit) | 22 | 22 | 22 | 0 | 11 boilerplate; quelli con rilievi letti per intero (direttiva del 19/12) |
| Workflow run | 248 | 248 (metadati) | 79 fallimenti analizzati per step | 0 | 77 failure + 2 attempt-1 (corretto dopo la revisione 1) |
| Snapshot upstream | 3 (S1, S2, S3) | 3 (manifest) | 3 | repository upstream: BLK | `04-registri-A-I.md` § I |
| Documentazione provider | 9 provider | 6 con fonti lette | vedi `05` | Betfair (403), 96EX (JS), BetDEX learn/termini PDF, 4casters rules | — |
| Mandati e disposizioni del proprietario | tutti quelli in sessione | tutti | — | 0 | sequenza in 15 punti, N2, R1/R3, Agent37 |

URL ufficiali letti il 19/12/2026:
- docs.4casters.io:
  - llms.txt;
  - pages/rest/api-keys.md;
  - orders/place-order.md;
  - orders/cancel-order.md;
  - user/get-bet-by-user-reference.md;
  - user/get-me.md;
  - markets/get-orderbook.md;
  - rate-limiting.md;
  - rest/introduction.md;
  - guide/help.md.
- golazo44.com: home e /rules.
- betional.com:
  - home;
  - articles/terms-and-conditions;
  - articles/trading-software.
- developers.betdex.com e llms.txt.
- docs.api.monacoprotocol.xyz/api/v1/exchange-openapi-general.json (anche nella PR #12, con wallet-key).
- magicmarkets.com:
  - llms-full.txt;
  - terms-of-service.
- docs.magicmarkets.com e developers/overview.md.

Inaccessibili (BLK):
- docs.developer.betfair.com (403);
- developer.betfair.com (403);
- exchange-api.betional.com/api (404);
- contenuti di 96ex.one (renderizzati in JS).

Non letti:
- learn.betdex.com;
- terms.btdx.io;
- 4casters.io/rules;
- magicmarkets.com/settlement-rules;
- le ultime ~76k di 156k caratteri di llms-full.txt di Magic.
