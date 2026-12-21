# 16 — Next Play Exchange: acquisizione upstream, audit, copertura API e pianificazione

Data: 20/12/2026. Base autorevole: `main` `221d3d3` (dopo il merge di RC-N03, PR #80).
Mandato: "MANDATO OPERATIVO AGGIUNTIVO — NEXT PLAY EXCHANGE" del proprietario (20/12/2026).
Issue dedicata: #81 ("NEXT PLAY EXCHANGE — UPSTREAM INTEGRATION, API COVERAGE, SECURITY AND CERTIFICATION"), collegata alla roadmap centrale #4.
LIVE OFF. REAL OFF. Budget reale 0 €. Nessuna chiave Next Play reale usata o richiesta.

Questo documento registra **solo** audit e pianificazione. Nessun codice upstream è stato importato né eseguito.

## 1. Provenienza e integrità dell'archivio (snapshot S4)

| Voce | Valore | Esito |
|---|---|---|
| File ricevuto | `openbot_betfair-main (4).zip`, 471 250 byte | — |
| sha256 calcolato | `9773b2c5bf38d3f9294a4feb014524dc5bf79a7cadbaf1a7da1e20ceb6c0319b` | PASS: coincide con il valore dichiarato |
| Commit nel commento ZIP (formato archivi GitHub) | `15c43941b6d66609bc93fda3f684795e1946a089` | Coerente con quanto dichiarato. **Non verificabile** sul repository upstream, che resta inaccessibile (registro I, G-10) |
| Contenuto | 231 file, radice `openbot_betfair-main/` | — |
| Licenza nello ZIP | MIT, © 2026 Cid Marcos, identica a quella già presente in `main` | Vedi §11 |

L'hash prova solo l'integrità della copia ricevuta, non autenticità né sicurezza del codice. Lo ZIP è stato trattato come dato non fidato: estratto in una directory isolata, confrontato, **mai eseguito** (nessun `npm`, `node` o test lanciato sul codice upstream).

Conservazione: S4 è copiato su Agent37 in `/home/node/upstream-audit/s4/` (sha256 riverificato dopo il trasferimento, 231 file), accanto a S3, per la revisione indipendente. È caricato tramite URL firmato a scadenza (5 minuti) e il ricevitore temporaneo è stato fermato. Lo ZIP non è pubblicato nel repository.

## 2. Metodo (registro I, procedura I-1)

- **Base A = S3** (`openbot_betfair-main (3).zip`, sha256 `e5ac27e1…ef261`, commit `0037117`, su Agent37). È l'ultimo snapshot upstream già censito. Manifest generato su Agent37; i 12 file S3 divergenti da `main` sono stati trasferiti via URL firmato a scadenza (5 minuti) e verificati: sha256 dell'archivio identico e 22/22 file coincidenti con il manifest S3.
- **B = S4** (questo ZIP). **C = `main` `221d3d3`**: 335 file, albero `7d2e7dd6…` identico alla head `a7979ec` della PR #80 da cui è stato generato il manifest. Il `main` precedente, `2e384fd`, ha 333 file: RC-N03 aggiunge 2 test e modifica `src/storage/index.ts`.
- Confronto a 3 vie per file, con prefisso sha256 a 16 caratteri. Diff S3→S4 calcolato sui file completi.
- È un confronto fra snapshot, non un diff di commit Git (AGENTS.md §7.3).

## 3. Risultati del confronto

### 3.1 S3 → S4 (modifiche dell'autore)

| Classe | N. |
|---|---:|
| File S3 | 220 |
| File S4 | 231 |
| Nuovi in S4 | 11 |
| Eliminati | 0 |
| Modificati | 22 (+430 / −7 righe) |
| Invariati | 198 |

**Nuovi (11):** `src/nextplay/{NextPlayApi, NextPlayApiKeyStore, NextPlayProvider, index, nextplayMarketCatalog, nextplayMarkets, nextplayOrderStatus, nextplayUnits, types}.ts`, `src/tips/betfairNextplayMarketMap.ts`, `tests/nextplay/nextplay.test.ts`.

**Modificati (22):** `electron.vite.config.ts`, `src/api/AppOrchestrator.ts` (+63), `src/api/BotEngine.ts` (+7), `src/api/activeProvider.ts` (+2), `src/config/index.ts` (+7), `src/execution/SettlementService.ts` (+99), `src/futodds/FutoddsClient.ts` (+5), `src/futodds/matchesLinks.ts` (+22/−2), `src/main/ipc.ts` (+5), `src/preload/index.ts` (+4), `src/storage/index.ts` (+1, prefisso `np:` degli id dei tip), `src/tips/mapTipMarket.ts` (+6), `src/types/houses.ts` (+15/−2), `src/types/index.ts` (+8), `src/ui/global.d.ts` (+3), `src/ui/pages/DashboardPage.tsx` (+5/−1), `src/ui/pages/HousePicker.tsx` (+7/−1), `src/ui/pages/SettingsPage.tsx` (+152), `src/ui/pages/StrategiesPage.tsx` (+13/−1), `tsconfig.node.json`, `tsconfig.web.json`, `vitest.config.ts` (alias `@nextplay`).

**Dipendenze:** `package.json` e `package-lock.json` sono **identici** a S3. Nessuna dipendenza nuova o aggiornata.

**Aree non toccate da S4:** motore strategie (`src/strategies/*`), `ExecutionEngine`, `RiskManager`, DB e migrazioni, Electron main/window, packaging, browser/Chrome, gli altri provider, Telegram.

### 3.2 Modifiche estranee a Next Play (censite separatamente)

| ID | Modifica | Classe | Destinazione |
|---|---|---|---|
| I-17 | Testo della scheda Golazo in `HousePicker`: "Usuário e senha" → "API Key" | ADATTARE (cosmetica, coerente con I-01 già importato) | Follow-up in RC-Q01 (restyling selettivo), senza PR dedicata |
| I-18 | `signupUrl` Next Play `https://nextplay.exchange/r/7447-vnit` (link referral) | **ESCLUSA** | Decisione già presa (I-14, 20/12/2026): nessun link di affiliazione, solo link ufficiali diretti |

Tutte le altre modifiche S3→S4 riguardano solo Next Play.

### 3.3 S4 rispetto a `main`

| Classe | N. |
|---|---:|
| File S4 identici a `main` | 137 |
| File comuni con contenuto diverso | 74 |
| — di cui modificati S3→S4 dove `main` = S3 (applicabili senza conflitto) | 10 |
| — di cui modificati S3→S4 dove `main` diverge già da S3 (integrazione manuale) | 12 |
| — di cui divergenze precedenti, non toccate da S4 (porting e PR del fork, o modifiche S1→S3 non importate: registro I-3) | 52 |
| File solo in S4 | 20 (11 nuovi Next Play + 9 file S3 mai importati, già censiti in I-02, I-07, I-08, I-11, I-12, I-13) |
| File solo in `main` | 124 (porting, CI, E02/E03, governance, test, documentazione) |
| **Totale S4** | **231** = 137 + 74 + 20 |

I 12 file divergenti sono `AppOrchestrator`, `BotEngine`, `config`, `SettlementService`, `ipc`, `preload`, `storage/index`, `types/index`, `global.d.ts`, `DashboardPage`, `HousePicker` e `SettingsPage`. In ognuno le aggiunte upstream sono localizzate (rami `nextplay`), ma vanno ricollocate sulle versioni di `main`, che contengono E03, la riconciliazione, il lock cross-process (RC-N03) e le correzioni di sicurezza. **Nessun file va sostituito in blocco.**

## 4. Documentazione ufficiale Next Play

| Fonte | URL | Recupero | Versione | sha256 | Last-Modified / ETag |
|---|---|---|---|---|---|
| OpenAPI 3.1.0 "API de apostas" | `https://nextplay.exchange/betting-api.openapi.json` | 20/12/2026 22:25 UTC, pubblico, senza autenticazione | `info.version` 2.1.0 | `7cc0c2ff…7f1c` | 20/12/2026 19:51:34 GMT / `W/"6b2831c6-1da0f"` |
| Guida dell'agente | `https://nextplay.exchange/betting-api.txt` | idem | contratto risposte 2.0 | `8df04272…368c` | idem / `W/"6b2831c6-32cd"` |

- Le pagine sono collegate da Conta → API de apostas ("Download OpenAPI", "Download agent guide"). Copie integrali conservate su Agent37 in `/home/node/upstream-audit/nextplay-docs-20261220/` (sha256 identici, scaricate in modo indipendente da Agent37). Non sono copiate nel repository pubblico finché i termini d'uso del sito non sono verificati (§11).
- Non esistono SDK ufficiali, WebSocket, streaming o webhook documentati per la chiave. Il sito usa Pusher per l'interfaccia, ma questo non fa parte del contratto della chiave: **NOT_SUPPORTED_BY_PROVIDER** per l'automazione.
- **Sandbox, demo, testnet o trading virtuale: nessuno documentato.** Vedi §9.
- Le condizioni d'uso generali e quelle specifiche della chiave non sono state lette: richiedono navigazione nell'area utente. Sono **NOT_VERIFIABLE** senza autorizzazione.

### 4.1 Contratto ufficiale: punti essenziali

- **Autenticazione:** `Authorization: Bearer <chave>`, chiave personale che non scade, revocabile; la recupero dell'account può invalidarla. Usare solo HTTPS, **non seguire redirect** e **non inviare la chiave ad altri host**. Ambito della chiave: lettura di partite, mercati, selezioni, quote, saldo disponibile, esposizione e scommesse; invio di singole, Combo e corse entro i limiti dell'account. Non può prelevare né accedere al profilo.
- **Unità:** importi in milionesimi di USDT (`_minor`), quote in millesimi (`_milli`; 1950 = 1,950).
- **Singola:** `POST /exchange/bets/preview` → procedere solo con `can_place` vero e prezzo, debito, scadenza e termini entro l'autorizzazione → `POST /exchange/bets` con `Idempotency-Key` **unica per intenzione e persistita prima dell'invio**.
- **Errori e ripetizioni:** dopo perdita di risposta, 5xx o errore di rete, si fa `POST /exchange/bets/reconcile` con la chiave originale. `placed` conferma la scommessa; `not_placed` chiude il tentativo e **non se ne apre un altro automaticamente**. Mai ripetere con un'altra chiave per aggirare un rifiuto. Su 401/403 si interrompe l'automazione e si avvisa il titolare. Su 422 si decide in base a `code`, con gruppi definiti: un codice sconosciuto ferma l'operazione.
- **Limiti per titolare al minuto:** 90 consultazioni generali; 20 elenchi pre-partita e corse; 40 anteprime e consultazioni di quote; 20 singole e corse; 20 Combo. La riconciliazione non consuma la quota di creazione. Su 429 si attende almeno `Retry-After`.
- **Stati della singola:** `pending` (in validazione), `matched` (accettata, in attesa di esito), `won`, `lost`, `void`, `canceled` (dal sistema, prima della conferma). **Non esiste cancellazione tramite chiave.** `profit_minor` è il risultato firmato e vale null se la scommessa è aperta o se `settlement_scope=position`.
- **Sincronizzazione:** `GET /exchange/bets?status=open|settled&since=…`, massimo 50 per pagina, cursore `meta.next_cursor` finché `meta.has_more`, `meta.server_time` registrato solo a fine lettura, con sovrapposizione e versione per `updated_at` e `settlement_generation`.
- **Abbinamento parziale:** non esposto. La ricevuta (`BetReceipt`) non ha `matched_stake_minor` né `matched_odds_milli`.
- **Cashout:** `Market.position_cashout_supported` e la disclosure delle fee esistono, ma la chiave non ha un endpoint di cashout.

## 5. Componenti upstream: verifica indipendente

| File | Contenuto | Esito dell'audit |
|---|---|---|
| `NextPlayApi.ts` | Client fetch: Bearer, timeout 20 s, `redirect: 'error'`, rate limiter a finestra scorrevole (80/34/18 al minuto), Retry-After e penalità sul 429, retry solo su GET (2) e reconcile (1), POST di invio senza retry | Conforme in gran parte. **Difetti:** URL base configurabile su qualunque host HTTPS (NP-SEC-1); il gruppo "quote" include le GET dei mercati, prudente ma non documentato; 401/403 non fermano il bot (NP-ORD-6) |
| `NextPlayApiKeyStore.ts` | `safeStorage`; senza cifratura disponibile non salva (nessun fallback in chiaro) | Fail-closed PASS. **Difetti:** nessun controllo del backend Linux `basic_text`, cioè cifratura debole su VPS headless (NP-SEC-2, stesso limite degli store di `main`, B-06/RC-B06); permessi del file predefiniti (NP-SEC-3) |
| `NextPlayProvider.ts` | `connect` via saldo; risoluzione partita tramite Futodds `betsapi`; anteprima e invio; reconcile dopo 5xx o errore di rete; UNKNOWN con `idem:` | Vedi §6 (NP-ORD-1…9) |
| `nextplayOrderStatus.ts` | Stati → `BetStatus`; stato sconosciuto → PENDING | Mappatura degli stati ufficiali corretta. **Difetto:** `matched_stake_minor` e `matched_odds_milli` non esistono nel contratto, quindi si ripiega sempre su stake e quota richiesti (NP-ORD-4) |
| `nextplayUnits.ts` | milli↔quota, USDT↔minor | Conversioni corrette. **Difetto:** `stakeMinorToUsdt` arrotonda ai centesimi anche P&L e saldo, con perdita di precisione (NP-ACC-2) |
| `nextplayMarkets.ts` | MATCH_ODDS, HALF_TIME, O/U (anche 1° tempo), BTTS, CORRECT_SCORE, punteggio dinamico | **Difetti di ambiguità:** riconoscimento della squadra per sottostringa (`includes`); fallback per posizione (indice 0/1/2) se `role` manca (NP-MAP-1, NP-MAP-2) |
| `nextplayMarketCatalog.ts`, `betfairNextplayMarketMap.ts` | Catalogo con chiavi Betfair e mappa configurabile | Coerente con il modello degli altri provider |
| `types.ts`, `index.ts` | Tipi ed export | `NpBet` dichiara campi assenti dal contratto (vedi sopra) |
| `tests/nextplay/nextplay.test.ts` | **12 test** (contati e letti; non eseguiti, il codice upstream non viene eseguito) | Coprono unità, link Futodds, mapping base, snapshot, anteprima `can_place=false`, 500 → reconcile → placed, `quote_invalid` → nuova quota, rate limiter, Retry-After e prezzi dal dettaglio della partita. **Assenti:** UNKNOWN dopo un reconcile non risolto, crash prima dell'invio, 401/403, 422 sconosciuto, `not_placed`, settlement `position`, ambiguità del mapping, isolamento SIM/REAL |

Modifiche trasversali verificate (§3.1): registrazione della casa (`houses`, `activeProvider`), impostazioni (`config`: mappa mercati e URL base), IPC e preload (`nextplay:status`, `nextplay:store-key`, `nextplay:clear-key`), Settings UI (+152 righe), link Futodds (`parseNextPlayLink`: solo host `nextplay.exchange`, percorso `/sports/event/{id}`), Settlement (`refreshNextPlayOrders`, `applyNextPlaySnapshot`, `resolveFromNextPlay`) e BotEngine (arricchimento `nextplayEventId`, catalogo).

## 6. Difetti e rischi rispetto al contratto ufficiale e ad AGENTS.md §4–§6

| ID | Severità | Difetto upstream | Evidenza | Correzione pianificata |
|---|---|---|---|---|
| NP-ORD-1 | **ALTA** | `Idempotency-Key = randomUUID()` generata dentro `placeOnce`, **non persistita prima dell'invio**, e nuova a ogni ritentativo. Dopo un crash durante l'invio non si può riconciliare | Guida: "única por intenção, persistida antes do envio" | RC-NP03: chiave derivata dal client reference stabile di `main`, persistita come PENDING prima del POST |
| NP-ORD-2 | **ALTA** | Ritentativo automatico con **nuova** chiave dopo `quote_invalid` e simili, in fase di invio | Guida: "Nunca repita uma aposta com outra chave de idempotência" | RC-NP03: nessun reinvio automatico; nuova intenzione solo dal motore, dopo una nuova valutazione |
| NP-ORD-3 | **ALTA** | `toPlaceBetResult` senza ricevuta → **ACCEPTED** con `matched: true` (dopo un reconcile `placed` senza `bet`) | AGENTS §4: nessun ACCEPTED senza evidenza | RC-NP03: PENDING o UNKNOWN finché `GET /exchange/bets/{uuid}` non conferma `matched` |
| NP-ORD-4 | MEDIA | Quantità e quota abbinate lette da campi inesistenti; ripiego su quelli richiesti | Schema `BetReceipt` | RC-NP03/NP04: abbinamento parziale NOT_SUPPORTED_BY_PROVIDER; `matched` = intero stake, dichiarato come tale |
| NP-ORD-5 | MEDIA | `getOpenBets()` → `[]` e `getBetHistory()` → `[]` sono **stub**, ma l'API offre `GET /exchange/bets?status=open|settled` | OpenAPI | RC-NP03/NP04: implementare con paginazione completa; una lista vuota o troncata non prova l'assenza di ordini |
| NP-ORD-6 | MEDIA | 401/403 restituiscono errore ma il bot continua | Guida: "interrompa a automação" | RC-NP01/NP03: stop fail-closed del provider e notifica |
| NP-ORD-7 | MEDIA | Codici 422 sconosciuti → REJECTED senza arresto | Guida: codice sconosciuto → fermarsi | RC-NP03: arresto dell'intenzione e segnalazione; nessuna decisione sul testo tradotto |
| NP-ORD-8 | BASSA | Ricevuta `pending` (conferma ritardata, `confirm_deadline_at`) trattata come PENDING generico | Schema | RC-NP03: PENDING fino a `matched` o `canceled` |
| NP-ORD-9 | — (limite ufficiale del provider, **non** difetto upstream: escluso dal conteggio dei difetti) | `cancelBet()` → `false` | Guida: "Não há operação de cancelamento pela chave" | **NOT_SUPPORTED_BY_PROVIDER**, dichiarato come capability (RC-G02) e mostrato nell'interfaccia; mai riportato come cancellazione riuscita |
| NP-ACC-1 | MEDIA | `prefetchBets` limita a 6 pagine e non usa `server_time`/sovrapposizione; `profit_minor` null con `settlement_scope=position` → la scommessa resta aperta senza spiegazione | Guida, sincronizzazione | RC-NP04 |
| NP-ACC-5 | MEDIA | Le **correzioni successive al settlement** (`corrected_at`, `correction`, `settlement_generation` crescente) non vengono applicate. `applyNextPlaySnapshot` esce se la riga è già SETTLED con un risultato, e la sincronizzazione rilegge solo le righe aperte (`getOpenRealBets`) | Guida, sincronizzazione; schema `BetReceipt` | RC-NP04: rilettura versionata per `settlement_generation`, con transizioni conformi al contratto di `main` e storico conservato (RC-C01) |
| NP-ACC-2 | BASSA | P&L e saldo arrotondati ai centesimi | `nextplayUnits` | RC-NP04: conservare i minor interi |
| NP-ACC-3 | MEDIA | `getBalance()` restituisce l'ultimo saldo in cache se la lettura fallisce | Provider | RC-NP01: saldo sconosciuto → fail-closed nei controlli di rischio |
| NP-ACC-4 | BASSA | `exposure_minor` ignorata | Schema `Balance` | RC-NP04 (verso RC-I02/RC-L01) |
| NP-MAP-1 | MEDIA | Squadra riconosciuta per sottostringa (es. "Real" contro "Real Madrid") | `nextplayMarkets` | RC-NP02: corrispondenza esatta e normalizzata via `role`; ambiguità → nessun ordine |
| NP-MAP-2 | MEDIA | Fallback per posizione 0/1/2 se manca `role` | idem | RC-NP02: vietato per autorizzare ordini |
| NP-MAP-3 | MEDIA | Sorgente `betsapi` fissata nel codice per `by-external` | Guida: usare la chiave di `external_ids` | RC-NP02: verificare la sorgente dal link Futodds; 404 = riferimento ritirato → nessun ordine |
| NP-SIM-1 | MEDIA | `getMarketData()` restituisce sempre `CLOSED` senza selezioni, quindi non c'è uno snapshot SIM eseguibile | Provider | RC-NP02 (modello RC-D01…D03) |
| NP-SEC-1 | **ALTA** | URL base modificabile dal renderer verso qualunque host HTTPS: la chiave potrebbe essere inviata a terzi | Guida: "Não envie a chave para outro host" | RC-NP01: host consentito solo `nextplay.exchange`, nessun override dal renderer |
| NP-SEC-2 | MEDIA | `safeStorage` su Linux senza portachiavi (backend `basic_text`) dà una cifratura solo nominale | Electron | RC-NP01: rifiuto o avviso esplicito con backend debole, in coordinamento con RC-B06 |
| NP-SEC-3 | BASSA | File della chiave scritto con permessi predefiniti | KeyStore | RC-NP01: `0o600` e scrittura atomica |
| NP-SEC-4 | BASSA | Il messaggio d'errore del server viene propagato ai log e all'interfaccia | API | RC-NP01: redazione (RC-B06) |

**Conteggio:** 21 difetti upstream (NP-ORD-1…8, NP-ACC-1…5, NP-MAP-1…3, NP-SIM-1, NP-SEC-1…4) più 1 limite ufficiale del provider (NP-ORD-9), riportato in tabella per tracciabilità. Ogni difetto ha una scheda di destinazione.

Nessun segreto, chiave o credenziale è presente nello ZIP (ricerca di pattern `Bearer`, `api_key=`, `sk_`, token lunghi: nessun valore reale, solo nomi di campo).

## 7. Matrice di copertura funzionale

**NEXT PLAY OFFICIAL API & UPSTREAM FUNCTIONAL COVERAGE MATRIX** (stato al 20/12/2026, `main` `221d3d3`)

Legenda delle colonne:
- **Up** = implementazione upstream S4;
- **Fork** = `main`;
- **UI**, **Strat.** (motore strategie), **API int.**: accessibilità prevista;
- **SIM** = compatibilità SIMULATION;
- **REAL** = predisposizione REAL;
- **Test off.** = test offline;
- **Test aut.** = test autentici;
- **Cert.** = livello certificato.

In `main` nessuna funzionalità Next Play è implementata. In tutte le righe la colonna Fork vale NOT_IMPLEMENTED e Test aut. vale BLOCKED: nessuna sandbox e nessun accesso reale autorizzato.

| ID | Funzionalità | Endpoint / metodo | Parametri ufficiali | Parametri usati upstream | Mancanti upstream | Up | UI | Strat. | API int. | SIM | REAL | Test off. (up) | Cert. | Scheda |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| NP-F01 | Autenticazione chiave | Header Bearer, tutti | — | Bearer | — | IMPLEMENTED | Settings | — | IPC | n/a | PARTIAL (SEC-1/2) | 0 | NOT_VERIFIABLE | NP01 |
| NP-F02 | Saldo ed esposizione | GET `/user/me/balance` | — | `available_minor` | uso di `exposure_minor` | PARTIAL | Dashboard | rischio | sì | n/a | PARTIAL (ACC-3) | 0 | NOT_VERIFIABLE | NP01, NP04 |
| NP-F03 | Sport e competizioni | GET `/exchange/sports`, `/exchange/competitions`, `menu-competitions` | cursor, per_page ≤ 50 | — | tutti | NOT_IMPLEMENTED | — | — | — | — | — | — | DOCUMENTED_ONLY | NP02 (§13) |
| NP-F04 | Catalogo e liste partite | GET `/exchange/catalog/matches[/{uuid}]`, `/exchange/matches`, `popular`, `featured`, `facets`, `live-scores` | status, sport, cursor, per_page ≤ 100, finestra 48 h | — | tutti | NOT_IMPLEMENTED | — | — | — | — | — | — | DOCUMENTED_ONLY | NP02 (§13) |
| NP-F28 | Risoluzione di un riferimento di punteggio | GET `/exchange/matches/by-ref/{ref}` | ref | — | tutto | NOT_IMPLEMENTED | — | — | — | — | — | — | DOCUMENTED_ONLY | NP02 (§13) |
| NP-F05 | Partita per riferimento esterno | GET `/exchange/matches/by-external/{source}/{id}` | source = chiave di `external_ids` | `betsapi` fisso | sorgente dinamica | PARTIAL | — | sì | — | sì (lettura) | sì | 0 | NOT_VERIFIABLE | NP02 |
| NP-F06 | Partita e mercati | GET `/exchange/matches/{uuid}` | — | — | — | CONTRACT_ONLY (metodo presente, non usato) | — | — | — | — | — | 0 | DOCUMENTED_ONLY | NP02 |
| NP-F07 | Mercato e selezioni, quote back/lay, quote_token | GET `/exchange/matches/{uuid}/markets/{type}` | — | tutti | `best_*_size_minor`, `max_stake_*`, `quote_expires_at` | PARTIAL | Strategie | sì | — | NOT_IMPLEMENTED (SIM-1) | sì | 1 | NOT_VERIFIABLE | NP02 |
| NP-F08 | Aggiornamento quote | POST `…/refresh-quote` | — | — | tutto | NOT_IMPLEMENTED | — | — | — | — | — | — | DOCUMENTED_ONLY | NP03 |
| NP-F09 | Storico quote | GET `…/odds-history` | selection | — | tutto | NOT_IMPLEMENTED | — | — | — | — | — | — | DOCUMENTED_ONLY | NP02 (§13) |
| NP-F10 | Anteprima singola | POST `/exchange/bets/preview` | quote_token, side, stake_minor | tutti | controllo di `quote_expires_at` e debito | IMPLEMENTED | — | sì | — | n/a | sì | 2 | NOT_VERIFIABLE | NP03 |
| NP-F11 | Invio singola BACK/LAY | POST `/exchange/bets` + Idempotency-Key | 10 campi obbligatori | tutti | chiave persistita (ORD-1) | PARTIAL | — | sì | — | n/a in SIM | **LIVE OFF** | 3 | BLOCKED (nessuna sandbox) | NP03 |
| NP-F12 | Riconciliazione per chiave | POST `/exchange/bets/reconcile` | idempotency_key | sì | — | PARTIAL (ORD-3) | — | — | — | — | sì | 1 | BLOCKED | NP03 |
| NP-F13 | Ricevuta | GET `/exchange/bets/{uuid}` | — | sì | campi abbinati inesistenti (ORD-4) | PARTIAL | Storico | — | — | — | sì | 1 | NOT_VERIFIABLE | NP03 |
| NP-F14 | Ordini aperti | GET `/exchange/bets?status=open` | cursor, per_page ≤ 50 | solo prefetch | `getOpenBets` stub (ORD-5) | PARTIAL | — | — | — | — | — | 0 | NOT_VERIFIABLE | NP03 |
| NP-F15 | Storico e settlement | GET `/exchange/bets?status=settled&since` | since, cursor, product | parziale | `server_time`, sovrapposizione, `settlement_generation` | PARTIAL | Storico | — | — | — | — | 0 | NOT_VERIFIABLE | NP04 |
| NP-F16 | Cancellazione | — | **inesistente** | `false` | — | NOT_SUPPORTED_BY_PROVIDER | da mostrare come non disponibile | — | capability | — | — | — | NOT_SUPPORTED_BY_PROVIDER | NP03 (capability) |
| NP-F17 | Abbinamento parziale | — | non esposto | — | — | NOT_SUPPORTED_BY_PROVIDER | — | — | — | — | — | — | NOT_SUPPORTED_BY_PROVIDER | NP03 |
| NP-F18 | Cashout di posizione | — | nessun endpoint per la chiave | — | — | NOT_SUPPORTED_BY_PROVIDER | — | — | — | — | — | — | NOT_SUPPORTED_BY_PROVIDER | BLOCKED finché non documentato (RC-Q02, RC-NP10) |
| NP-F19 | Profitti e perdite, commissioni | ricevuta: `profit_minor`, `commission_*` | — | `profit_minor` | commissioni, `settlement_scope`, `correction` | PARTIAL | Storico | — | — | — | — | 1 | NOT_VERIFIABLE | NP04 |
| NP-F20 | Pre-partita multisport (basket, tennis, volley) | GET `/exchange/prematch/{sport}/matches`, POST `…/quotes` | — | — | tutto | NOT_IMPLEMENTED | — | — | — | — | — | — | DOCUMENTED_ONLY | NP02 (catalogo), NP03 (quotazione e invio) |
| NP-F21 | Combo | POST `/user/me/bet-multiples[/preview, /reconcile]`, GET | — | — | tutto | NOT_IMPLEMENTED | — | — | — | — | — | — | DOCUMENTED_ONLY | NP06 |
| NP-F22 | Corse (cani, cavalli) | `/exchange/racing/{sport}…` | — | — | tutto | NOT_IMPLEMENTED | — | — | — | — | — | — | DOCUMENTED_ONLY | NP07 |
| NP-F23 | Rate limit e Retry-After | 429, `retry_after_seconds` | 90/20/40/20/20 al minuto | 80/34/18 | gruppi elenchi e Combo (non usati) | IMPLEMENTED | — | — | — | — | — | 2 | OFFLINE_ONLY | NP01 |
| NP-F24 | Codici di errore 422 | `code`, `errors` | gruppi documentati | solo i codici di quota | arresto sui codici sconosciuti (ORD-7) | PARTIAL | — | — | — | — | — | 1 | OFFLINE_ONLY | NP03 |
| NP-F25 | Link Futodds → evento | `/sports/event/{id}` | — | sì | — | IMPLEMENTED | Dashboard | sì | — | sì | — | 1 | OFFLINE_ONLY | NP02 |
| NP-F26 | Mapping mercati e selezioni | — | `market_type`, `role` | 6 famiglie | ambiguità (MAP-1/2) | PARTIAL | Strategie | sì | — | sì | — | 2 | OFFLINE_ONLY | NP02 |
| NP-F27 | Ambiente demo/sandbox | — | **non documentato** | — | — | NOT_SUPPORTED_BY_PROVIDER (a oggi) | — | — | — | — | — | — | BLOCKED | NP11 (verifica periodica), NP05 |

La matrice copre tutte le 33 operazioni OpenAPI (NP-F01…F28; alcune righe ne raggruppano più d'una). Il dettaglio per singola operazione, con gli attributi richiesti dalla disposizione aggiuntiva, è in §13.3. I livelli di certificazione si riferiscono a `main`. Dopo ogni scheda NP la matrice va aggiornata in questo file e nell'issue #81.

## 8. Limitazioni indicate dal proprietario (§9 del mandato)

- `cancelBet()` sempre `false`: è una **limitazione ufficiale dell'API**. La guida dice "Não há operação de cancelamento pela chave". L'esito corretto non è "cancellazione fallita" ma capability `cancel` = NOT_SUPPORTED_BY_PROVIDER: il motore non deve tentarla e l'interfaccia deve mostrarla come non disponibile.
- `getOpenBets()` sempre `[]`: **non** è una limitazione dell'API ma una funzionalità upstream non implementata. L'endpoint `GET /exchange/bets?status=open` esiste ed è già usato dall'upstream nel prefetch. Finché non viene implementato (RC-NP03), una lista vuota non deve mai essere letta come assenza di ordini: la capability va dichiarata "non disponibile" e il recovery deve restare fail-closed.

## 9. Certificazione autentica

| Livello | Next Play |
|---|---|
| Fixture, mock, test offline | Possibile: schede NP01–NP04, NP06–NP10 |
| Simulazione locale (SIM) | Snapshot eseguibile dopo NP02; simulatore ad alta fedeltà livello 1 in NP08 |
| SIM con dati autentici (livello 2) | Predisposizione in NP09; uso con dati autentici BLOCKED fino ad autorizzazione separata (tutte le operazioni richiedono la chiave personale) |
| Sandbox ufficiale (livello 3) | **Non esiste nella documentazione** → mutativo BLOCKED; verifica periodica in NP11 |
| Lettura autentica (REAL read-only) | Richiede una chiave reale del proprietario. Con i vincoli attuali ("nessun accesso a conti reali neppure in lettura") è BLOCKED: scheda condizionata RC-NP05 |
| Scrittura autentica / certificazione finanziaria | Esclusa (LIVE OFF, budget 0) |

## 10. Schede Next Play (nuove; la numerazione 1–62 delle schede esistenti resta invariata)

| ID | Titolo | Classe | Priorità | Inserimento nell'ordine | Dipendenze |
|---|---|---|---|---|---|
| RC-NP00 | Acquisizione, audit upstream S4, documentazione ufficiale e matrice di copertura (questo documento) | OBBLIGATORIO | P1 | Subito dopo RC-N03, come PR documentale | — |
| RC-NP01 | Next Play: fondazioni sicure, cioè tipi, unità, client API e key store (host fisso, safeStorage fail-closed, 0o600, redazione), impostazioni, IPC, registrazione della casa con capability dichiarate, stop su 401/403; senza invio di ordini | OBBLIGATORIO | P1 | Dopo RC-H13 | RC-G02, RC-B03, RC-B05, RC-B06 |
| RC-NP02 | Next Play: catalogo mercati, link e mapping Futodds non ambigui, mappa tip, interfaccia strategie, snapshot SIM eseguibile | OBBLIGATORIO | P1 | Dopo RC-NP01 | RC-NP01, RC-D03 |
| RC-NP03 | Next Play: ciclo ordini, cioè chiave di idempotenza persistita, anteprima, invio (solo SIM/mock), esiti incerti → UNKNOWN, reconcile, recovery dopo crash, ordini aperti, capability di cancellazione NOT_SUPPORTED, gestione 422/429 | OBBLIGATORIO | P1 | Dopo RC-NP02 | RC-NP02, RC-G01, RC-B02, RC-B04, RC-C01 |
| RC-NP04 | Next Play: settlement e contabilità, cioè sincronizzazione con cursore e sovrapposizione, `settlement_scope`/correzioni, P&L in minor, saldo ed esposizione | OBBLIGATORIO | P2 | Dopo RC-L01 | RC-NP03, RC-C02, RC-L01 |
| RC-NP05 | Certificazione REAL read-only Next Play (nessuna sandbox ufficiale; mutativo escluso) | CONDIZIONATO | P3 | Fra le schede P, dopo RC-P09 | RC-NP04, RC-G05, RC-B02, RC-B03, RC-B04, RC-N03, e una decisione del proprietario sull'accesso |
| RC-NP06 | Combo (multiple): anteprima, invio, consultazione, riconciliazione, liquidazione e contabilità | OBBLIGATORIO | P1 | Dopo RC-NP04 | RC-NP04, RC-NP03 |
| RC-NP07 | Corse di cavalli e levrieri: catalogo, anteprima, invio, ricevuta per `request_id`, riconciliazione e contabilità | OBBLIGATORIO | P1 | Dopo RC-NP06 | RC-NP06, RC-NP03 |
| RC-NP08 | Simulatore ad alta fedeltà livello 1, ledger virtuale, isolamento SIM/REAL ed etichette di fedeltà | OBBLIGATORIO | P1 | Dopo RC-NP07 | RC-NP07, RC-D05 |
| RC-NP09 | Simulatore livello 2: dati autentici in sola lettura con portafoglio virtuale (predisposizione; uso reale condizionato) | OBBLIGATORIO | P2 | Dopo RC-NP08 | RC-NP08 |
| RC-NP10 | Integrazione strategie (singole e Combo), hedging, stop loss e take profit in SIM | OBBLIGATORIO | P2 | Dopo RC-NP09, prima di RC-M01 | RC-NP09, RC-F01, RC-F02 |
| RC-NP11 | Simulatore livello 3: sandbox, demo o conto virtuale ufficiale, se disponibile | CONDIZIONATO | P3 | Dopo RC-NP05, prima di RC-P10 | RC-NP10 |

Dipendenza tecnica: `NextPlayProvider` importa `pollReconcileLookup` da `@execution/uncertainOrderReconcile` (I-02), che non è in `main` e verrà introdotto da RC-G01. Per questo RC-NP03 dipende da RC-G01 anche a livello di codice. `@auth`, `@futodds` e `@strategies/conditionEvaluator` esistono già in `main`.

Ambiti valutati e raggruppati: contratti e tipi, client API, autenticazione e credenziali (NP01); catalogo e mapping Futodds (NP02); ciclo ordini e riconciliazione (NP03); settlement e contabilità (NP04); integrazione strategie e interfaccia (distribuite fra NP01–NP03 secondo il modello degli altri provider); packaging (nessuna modifica necessaria: niente dipendenze nuove; build Linux e Windows in ogni PR); certificazione (NP05).

Con la disposizione aggiuntiva del 20/12/2026 (§13) **nessuna funzione ufficiale è esclusa dal perimetro**: catalogo, facets, storico quote e multisport passano a NP02/NP03, Combo a NP06, corse a NP07. Le schede NP01–NP05 sono state rivalutate e ampliate; gli identificativi restano invariati.

## 11. Licenza e distribuzione

- Lo ZIP contiene una licenza **MIT** (© 2026 Cid Marcos), che consente esplicitamente uso, modifica e ridistribuzione, anche pubblica, purché si conservino l'avviso di copyright e la licenza. `main` contiene già la stessa licenza: l'import selettivo è compatibile con il repository pubblico.
- Lo ZIP integrale non viene pubblicato. Si importano solo modifiche selezionate, nelle PR delle schede NP, conservando l'avviso MIT.
- **Documentazione ufficiale Next Play:** i termini d'uso del sito non sono stati letti, quindi non è dimostrato il diritto di ripubblicarla. Nel repository si conservano solo URL, hash, date e brevi citazioni; le copie integrali stanno su Agent37. Non è richiesta una decisione al proprietario finché non serve pubblicarle.

## 11-bis. Precisazione del proprietario del 20/12/2026: verifica punto per punto

Gli allegati `betting-api.txt` e `betting-api.openapi.json` inviati dal proprietario sono **byte per byte identici** alle copie ufficiali scaricate (sha256 `8df04272…368c` e `7cc0c2ff…7f1c`). Sono le fonti primarie di questo audit.

**Conteggi verificati in modo indipendente:**
- API v2.1.0: **32 percorsi**, **33 operazioni HTTP** (22 GET, 11 POST), **47 schemi**.
- Client upstream: **9 operazioni** (`getMatch` è definita ma mai chiamata).
- File S4 che citano Next Play: 33.

| # | Punto | Esito dell'audit | Riferimento |
|---|---|---|---|
| 1 | Idempotency-Key persistita prima dell'invio e recupero dopo crash | Non conforme upstream: chiave casuale generata subito prima del POST, mai persistita, nuova a ogni ritentativo | NP-ORD-1, NP-ORD-2 → RC-NP03 (test di crash fra persistenza e POST, e fra POST e risposta) |
| 2 | `getOpenBets`/`getBetHistory` vuoti | Lacuna upstream, non limite del provider: `GET /exchange/bets?status=open|settled` esiste e l'upstream lo usa già in `prefetchBets` | NP-ORD-5, §8 → RC-NP03, RC-NP04 |
| 3 | `settlement_scope=position` con `profit_minor` nullo | Upstream: la riga resta aperta per sempre e in silenzio. Serve uno stato esplicito, senza P&L inventato | NP-ACC-1 → RC-NP04 |
| 4 | Milionesimi di USDT e millesimi di quota | Conversioni upstream corrette per l'invio. P&L e saldo arrotondati ai centesimi, con perdita di precisione. In `main` stake e quote sono numeri decimali: va conservato il valore minor intero e convertito con `Math.round` in un solo punto | NP-ACC-2 → RC-NP01 (unità), RC-NP04 (contabilità) |
| 5 | Correzioni dopo il settlement | Non gestite upstream | **NP-ACC-5** (nuovo) → RC-NP04 |
| 6 | Combo, cavalli, levrieri, pre-partita multisport | Supportati dal provider (11 operazioni), assenti nell'upstream e in OpenBot | Inclusi per decisione del proprietario (§13): RC-NP06 (Combo), RC-NP07 (corse), RC-NP02/NP03 (multisport) |
| 7 | Funzionalità assenti nell'upstream o non supportate dal provider | **Non supportate dal provider:** cancellazione, abbinamento parziale, cashout per la chiave, WebSocket/streaming/webhook, sandbox. **Supportate ma assenti upstream:** ordini aperti, storico completo, esposizione, catalogo, storico quote, Combo, corse, multisport, refresh-quote | Matrice §7 (colonna Up e classificazione) |
| 8 | Credenziali su Linux headless | Electron `safeStorage` senza portachiavi (VPS) usa il backend `basic_text`, che offusca con una password fissa: cifratura solo nominale. L'upstream non lo rileva | NP-SEC-2 → RC-B06 (archivio universale) e RC-NP01: rifiuto fail-closed deciso dal proprietario (opzione A, §13.1) |
| 9 | Compatibilità con le 62 schede | Vedi la tabella seguente | — |

"Riferimenti a commissioni di cashout" (`position_cashout_fee_*`, `position_cashout_supported`) **non** dimostrano un endpoint di cashout: per la chiave non ne esiste nessuno (NP-F18).

FAQ della pagina "API per le scommesse" (testo fornito dal proprietario): l'anteprima ("test senza scommettere") non è mutativa, ma usa la chiave e il conto reali. Resta quindi una lettura autentica, BLOCKED con i vincoli attuali e confinata a RC-NP05. La raccomandazione di impostare limiti per scommessa e per giorno coincide con RC-B04, che NP03 rispetta.

### Compatibilità con le schede esistenti

| Scheda | Impatto Next Play |
|---|---|
| RC-G01 | Fornisce `uncertainOrderReconcile`, usato da NP03 |
| RC-G02 | Le capability di NP01 e NP03 (cancel, partialFill, cashout = NOT_SUPPORTED_BY_PROVIDER) usano questo contratto |
| RC-B02, B03, B04 | Kill switch, gate SIM/REAL e limiti per ordine e per giorno valgono anche per Next Play (NP03) |
| RC-B05, B06 | Nessun link referral (I-18); redazione della chiave e dei messaggi; **RC-B06 ampliata** con l'archivio sicuro universale delle credenziali (§13.1), usato da NP01 |
| RC-C01, C02, C03, L01, I02 | Audit trail, quantità abbinata, serializzazione del settlement, contabilità ed esposizione (NP03, NP04) |
| RC-D01…D05 | Modello dello snapshot SIM (NP02); commissioni per provider: `commission_bps` di Next Play (NP04) |
| RC-F01, F02 | Protezione dai duplicati fra strategie: le intenzioni distinte restano consentite, ognuna con la propria chiave (NP03); requisiti preservati in NP10 |
| RC-E01 | Piano endpoint Futodds: il link Next Play si aggiunge ai link casa (NP02), senza nuovi consumi né acquisti |
| RC-O01 | E2E SIM: Next Play è coperto se NP04 è mergiata prima (lo è, per ordine) |
| **RC-Q01** | Restyling: include le pagine toccate da Next Play e I-17 |
| **RC-Q02** | Cashout e hedging: per Next Play **non disponibili**. Nessun endpoint di cashout. La copertura con una scommessa sul lato opposto può essere rifiutata (`opposite_side_blocked`, condizioni non documentate) e va verificata in RC-Q02, solo con SIM e dati sintetici. Su `opposite_side_blocked` la copertura deve fermarsi **senza ritentare** (la guida vieta di cambiare lato per aggirare un limite). Il cashout va mostrato come non disponibile |
| **RC-Q03** | Stop loss, take profit, trailing: su Next Play non sono eseguibili senza cancellazione o cashout. Solo segnalazione, nessuna uscita automatica in REAL; simulazione delle condizioni di uscita in RC-NP10, con la limitazione dichiarata |
| **RC-Q04** | Lint in CI: si applica anche ai file Next Play |
| RC-P10 | Regola n-1: Next Play non può essere LIVE senza RC-NP05 |

L'unica scheda esistente che cambia perimetro è RC-B06 (archivio delle credenziali, per disposizione del proprietario). Le altre note indicano come le schede già approvate trattano Next Play.

## 12. Decisioni residue per il proprietario

1. Accesso autenticato reale (anche in sola lettura, anche per i soli dati di mercato del livello 2 del simulatore): richiede un'autorizzazione separata e specifica. Oggi BLOCKED.
2. ~~Combo, corse, altri sport~~: **decisa** il 20/12/2026, inclusi (§13.2).
3. ~~Backend `basic_text`~~: **decisa** il 20/12/2026, opzione A: rifiuto per tutti i provider (§13.1).

Nessuna decisione blocca le schede NP00–NP04 e NP06–NP10.

## 13. Disposizione aggiuntiva del proprietario del 20/12/2026: estensione integrale, sicurezza e simulazione avanzata

La disposizione integra il mandato Next Play e conferma tutti i vincoli: LIVE OFF, REAL OFF, budget 0 €, nessuna scommessa o operazione finanziaria, nessun accesso autenticato reale, nessuna modifica di AGENTS.md o di SIMMER-MASTER, una PR di lavoro alla volta.

### 13.1 Credenziali (opzione A, universale)

- Rifiuto della memorizzazione con `safeStorage` su `basic_text` o su backend privi di protezione adeguata, per **tutti** i provider, senza ripiego su un avviso.
- Soluzione per piattaforma: portachiavi del sistema (Windows DPAPI; Secret Service/libsecret o KWallet su Linux desktop); su VPS headless e Agent37 iniezione a runtime (variabile d'ambiente o file di segreti 0600 fornito dall'operatore) oppure credenziale solo in memoria. Nessun servizio a pagamento.
- Inventario delle credenziali esistenti senza leggerne i valori; quelle su backend non affidabile vengono bloccate con la procedura sicura, mai eliminate o migrate in modo distruttivo.
- Collocazione senza duplicazioni: politica e archivio in **RC-B06** (titolo e perimetro ampliati, ID invariato, test T-B06-05…10); RC-NP01 li usa per la chiave Next Play.

### 13.2 Perimetro funzionale

Tutte le funzionalità documentate sono requisiti di sviluppo. Fatti rilevanti dalla documentazione 2.1.0 (ricontrollata: `Last-Modified` invariato al 20/12/2026):
- **Combo**: la guida descrive selezioni A favore su partite diverse; lo schema (`ComboPreview`, `ComboBet`) ammette anche gambe corsa (`race_id`, `number`, `quote`) e `Racing.combo_internal` esiste senza semantica documentata. Le Combo con gambe corsa sono nel perimetro di RC-NP06 con regole di compatibilità NON VERIFICATE. Gambe e stake minimi e massimi in `Problem`; ricotazione con `fresh_preview`; `multiple_selection_unavailable`.
- **Corse** (`horses`, `greyhounds`): l'anteprima documentata è solo per il Contra (`RacePreview.side` = `lay`; guida: «`POST /bets/preview` calcula o Contra»), ma `RaceBet.side` ammette `back` e `lay` e `Runner`/`Race` espongono anche `odds_milli`, `quote` ed `expires_at`. Il lato BACK è quindi un'**ambiguità del provider** (NON VERIFICATO), non un NOT_SUPPORTED_BY_PROVIDER. `request_id` coincide con la chiave di idempotenza. `Runner.out` e `Race.status` esistono, ma la loro semantica (ritiri, sospensioni) non è documentata: NON VERIFICATA, nessun ordine in caso di dubbio. La guida dice sia che la cronologia accetta `product=racing` sia che «a chave não dá acesso ao histórico de corridas»: contraddizione registrata, la riconciliazione usa le ricevute per `request_id`.
- **Liquidità**: solo migliore back/lay e quantità al primo livello (`best_*_size_minor`), più `total_matched_minor`. Nessuna profondità ulteriore: il simulatore non la inventa.
- **Abbinamento parziale e cancellazione**: non documentati → NOT_SUPPORTED_BY_PROVIDER; nel simulatore NON SIMULABILE.
- **Cashout**: BLOCKED. I campi `position_cashout_fee_*` non dimostrano un endpoint.
- **Autenticazione**: la sicurezza globale `BettingKey` vale per **tutte** le 33 operazioni. Non esistono dati pubblici: anche il livello 2 del simulatore richiede la chiave personale, quindi un'autorizzazione separata.

### 13.3 Matrice per operazione (33 operazioni, 32 percorsi)

Colonne Client e Adapter: in `main` assenti, pianificati nella scheda indicata. Test: per ogni operazione almeno un test positivo e uno negativo nella scheda (T-NP in `10-test-master-plan.md`). Limiti: rate limit ufficiali per gruppo (90/20/40/20/20 al minuto) e Retry-After. Certificazione massima oggi raggiungibile: mock/SIM; REAL read-only solo con RC-NP05; mutativo solo con sandbox (RC-NP11). La colonna "Effetto reale" alimenta il classificatore di RC-NP08: in SIMULATION ogni operazione **mutativa finanziaria** è bloccata prima del trasporto; anteprime e reconcile autentici restano disattivati finché non autorizzati.

| # | Operazione | Effetto reale | Parametri (query/path/corpo) | Risposta (`data`) | Errori documentati | Client | Adapter | UI | Strategie | Scheda | Cert. `main` |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | GET `/user/me/balance` | lettura del conto | — | Balance | 422, 429, default | pianificato | pianificato | sì | — | NP01, NP04 | NOT_IMPLEMENTED |
| 2 | GET `/exchange/sports` | lettura di mercato | — | Sport | 422, 429, default | pianificato | pianificato | sì | sì (SIM) | NP02 | NOT_IMPLEMENTED |
| 3 | GET `/exchange/competitions` | lettura di mercato | per_page, cursor, sport, country, exclude_country, status, non_empty | Competition | 422, 429, default | pianificato | pianificato | sì | sì (SIM) | NP02 | NOT_IMPLEMENTED |
| 4 | GET `/exchange/menu-competitions` | lettura di mercato | sport | Competition | 422, 429, default | pianificato | pianificato | sì | sì (SIM) | NP02 | NOT_IMPLEMENTED |
| 5 | GET `/exchange/catalog/matches` | lettura di mercato | per_page, cursor, status, competition | CatalogMatch | 422, 429, default | pianificato | pianificato | sì | sì (SIM) | NP02 | NOT_IMPLEMENTED |
| 6 | GET `/exchange/catalog/matches/{uuid}` | lettura di mercato | uuid | CatalogMatch | 422, 429, default | pianificato | pianificato | sì | sì (SIM) | NP02 | NOT_IMPLEMENTED |
| 7 | GET `/exchange/matches/facets` | lettura di mercato | kickoff_from, kickoff_to, sport, country, exclude_country, today, status | Facets | 422, 429, default | pianificato | pianificato | sì | sì (SIM) | NP02 | NOT_IMPLEMENTED |
| 8 | GET `/exchange/matches/popular` | lettura di mercato | — | Match | 422, 429, default | pianificato | pianificato | sì | sì (SIM) | NP02 | NOT_IMPLEMENTED |
| 9 | GET `/exchange/matches/featured` | lettura di mercato | — | Match | 422, 429, default | pianificato | pianificato | sì | sì (SIM) | NP02 | NOT_IMPLEMENTED |
| 10 | GET `/exchange/matches/live-scores` | lettura di mercato | ids[] | LiveScore | 422, 429, default | pianificato | pianificato | sì | sì (SIM) | NP02 | NOT_IMPLEMENTED |
| 11 | GET `/exchange/matches` | lettura di mercato | status, sport, cursor, per_page, country, exclude_country, kickoff_from, kickoff_to, sort, competition | Match | 422, 429, default | pianificato | pianificato | sì | sì (SIM) | NP02 | NOT_IMPLEMENTED |
| 12 | GET `/exchange/matches/{uuid}` | lettura di mercato | uuid | Match | 422, 429, default | pianificato | pianificato | sì | sì (SIM) | NP02 | NOT_IMPLEMENTED |
| 13 | GET `/exchange/matches/by-ref/{ref}` | lettura di mercato | ref | Reference | 422, 429, default | pianificato | pianificato | sì | sì (SIM) | NP02 | NOT_IMPLEMENTED |
| 14 | GET `/exchange/matches/by-external/{source}/{id}` | lettura di mercato | source, id | Match | 422, 429, default | pianificato | pianificato | sì | sì (SIM) | NP02 | NOT_IMPLEMENTED |
| 15 | GET `/exchange/matches/{uuid}/markets/{type}` | lettura di mercato | uuid, type | Market | 422, 429, default | pianificato | pianificato | sì | sì (SIM) | NP02 | NOT_IMPLEMENTED |
| 16 | POST `/exchange/matches/{uuid}/markets/{type}/refresh-quote` | anteprima/quotazione, non finanziaria secondo la guida | uuid, type | Market | 422, 429, default | pianificato | pianificato | — | — | NP03 | NOT_IMPLEMENTED |
| 17 | GET `/exchange/matches/{uuid}/odds-history` | lettura di mercato | uuid, selection, window | OddsPoint | 422, 429, default | pianificato | pianificato | sì | sì (SIM) | NP02 | NOT_IMPLEMENTED |
| 18 | GET `/exchange/prematch/{sport}/matches` | lettura di mercato | sport, cursor | PrematchMatch | 422, 429, default | pianificato | pianificato | sì | sì (SIM) | NP02 | NOT_IMPLEMENTED |
| 19 | POST `/exchange/prematch/{sport}/quotes` | anteprima/quotazione, non finanziaria secondo la guida | sport, corpo Quote | PrematchPrice | 422, 429, default | pianificato | pianificato | sì | sì (SIM) | NP03 | NOT_IMPLEMENTED |
| 20 | GET `/exchange/bets` | lettura del conto | status, since, cursor, per_page, product | Bet | 422, 429, default | pianificato | pianificato | sì | — | NP04 | NOT_IMPLEMENTED |
| 21 | POST `/exchange/bets` | **mutativa finanziaria** | Idempotency-Key (header), corpo Place | BetReceipt | 422, 429, default | pianificato | pianificato | sì | sì (SIM; REAL OFF) | NP03 | NOT_IMPLEMENTED |
| 22 | POST `/exchange/bets/preview` | anteprima/quotazione, non finanziaria secondo la guida | corpo Preview | Price | 422, 429, default | pianificato | pianificato | sì | sì (SIM) | NP03 | NOT_IMPLEMENTED |
| 23 | GET `/exchange/bets/{uuid}` | lettura del conto | uuid | BetReceipt | 422, 429, default | pianificato | pianificato | sì | — | NP03 | NOT_IMPLEMENTED |
| 24 | POST `/exchange/bets/reconcile` | lettura di stato via POST, non finanziaria | Idempotency-Key (header), corpo Reconcile | Reconciled | 422, 429, default | pianificato | pianificato | — | — | NP03 | NOT_IMPLEMENTED |
| 25 | POST `/user/me/bet-multiples/preview` | anteprima/quotazione, non finanziaria secondo la guida | corpo ComboPreview | ComboPrice | 422, 429, default | pianificato | pianificato | sì | sì (SIM) | NP06 | NOT_IMPLEMENTED |
| 26 | POST `/user/me/bet-multiples` | **mutativa finanziaria** | Idempotency-Key (header), corpo ComboBet | Combo | 422, 429, default | pianificato | pianificato | sì | sì (SIM; REAL OFF) | NP06 | NOT_IMPLEMENTED |
| 27 | GET `/user/me/bet-multiples/{uuid}` | lettura del conto | uuid | Combo | 422, 429, default | pianificato | pianificato | sì | sì (SIM) | NP06 | NOT_IMPLEMENTED |
| 28 | POST `/user/me/bet-multiples/reconcile` | lettura di stato via POST, non finanziaria | Idempotency-Key (header), corpo Reconcile | ComboReconciled | 422, 429, default | pianificato | pianificato | — | — | NP06 | NOT_IMPLEMENTED |
| 29 | POST `/exchange/racing/{sport}/bets/preview` | anteprima/quotazione, non finanziaria secondo la guida | sport, corpo RacePreview | RacePrice | 422, 429, default | pianificato | pianificato | sì | sì (SIM) | NP07 | NOT_IMPLEMENTED |
| 30 | POST `/exchange/racing/{sport}/bets` | **mutativa finanziaria** | sport, Idempotency-Key (header), corpo RaceBet | RacePlaced | 422, 429, default | pianificato | pianificato | sì | sì (SIM; REAL OFF) | NP07 | NOT_IMPLEMENTED |
| 31 | GET `/exchange/racing/{sport}/bets/{uuid}` | lettura del conto | sport, uuid | RaceReceipt | 422, 429, default | pianificato | pianificato | sì | — | NP07 | NOT_IMPLEMENTED |
| 32 | POST `/exchange/racing/{sport}/bets/reconcile` | lettura di stato via POST, non finanziaria | sport, Idempotency-Key (header), corpo RaceReconcile | RaceReconciled | 422, 429, default | pianificato | pianificato | — | — | NP07 | NOT_IMPLEMENTED |
| 33 | GET `/exchange/racing/{sport}` | lettura di mercato | sport | Racing | 422, 429, default | pianificato | pianificato | sì | sì (SIM) | NP07 | NOT_IMPLEMENTED |

### 13.4 Simulatore a tre livelli

| Livello | Scheda | Dati | Virtuale | Stato |
|---|---|---|---|---|
| 1 — locale | RC-NP08 | sintetici, fixture, replay | saldo, stake, responsabilità, ordini, posizioni, commissioni, movimenti, P&L | obbligatorio |
| 2 — dati autentici | RC-NP09 | eventi, mercati, quote, risultati autentici in sola lettura | come livello 1 | predisposizione obbligatoria; uso reale BLOCKED fino ad autorizzazione |
| 3 — sandbox ufficiale | RC-NP11 | ambiente del provider | conto di prova del provider | condizionato: oggi nessuna sandbox |

Ogni esito simulato porta un'etichetta: **VERIFICABILE** (riprodotto dai dati documentati), **STIMATA** (ipotesi dichiarata, es. latenza), **SINTETICA** (dati generati) o **NON SIMULABILE** (es. abbinamento parziale, profondità oltre il primo livello). Le etichette compaiono nell'interfaccia e nei report.

### 13.5 Isolamento SIM/REAL, strategie e Futodds

- Separazione di client di lettura, motore di simulazione, ledger virtuale, adapter REAL, credenziali, ambito dati, identificatori e registri (RC-NP08, RC-NP09). Blocco nel livello di trasporto, verificato con test negativi.
- Strategie (RC-NP10): manuali e automatiche in SIM, contemporanee, per sport, competizione e mercato, singole e Combo; hedging solo in SIM, con stop su `opposite_side_blocked`; stop loss e take profit simulati dove riproducibili, con la limitazione dichiarata in REAL; requisiti RC-F01 e RC-F02 preservati.
- Futodds (RC-NP02): mapping per gli eventi coperti; non obbligatorio per gli sport non coperti (corse e multisport usano il catalogo Next Play). RC-E01 (Issue #13) resta in fondo alla sequenza obbligatoria.

### 13.6 Totali aggiornati

Fotografia del 20/12/2026, conservata come storico. Valori correnti (77 schede, 7 completate, 70 residue; 345 test): `13-conteggio-pr.md` e `10-test-master-plan.md`, verificati in CI da `scripts/reconciliation/check-registers.mjs`.

| Voce | Valore |
|---|---|
| Schede originarie | 62 (51 obbligatorie + 11 condizionate) |
| Schede Next Play | 12 (10 obbligatorie: NP00–NP04, NP06–NP10; 2 condizionate: NP05, NP11) |
| Totale | **74** (61 obbligatorie + 13 condizionate + 0 opzionali) |
| Completate | 2 (RC-B01, RC-N03) |
| Residue | 72 (59 obbligatorie + 13 condizionate), inclusa RC-NP00 fino al merge della PR #82 |
| Test pianificati | 315 (244 originari + 6 RC-B06 + 65 T-NP) |
| Archi di dipendenza | 165, 0 violazioni |
| Follow-up (non schede) | o-1…o-3 della #77; o-2…o-5 della #80; I-17 |
