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
- **B = S4** (questo ZIP). **C = `main` `2e384fd`** (equivalente a `221d3d3` per i file confrontati: RC-N03 tocca solo `src/storage/index.ts` e alcuni test, vedi §3.3).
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
| NP-ORD-9 | **ALTA (contratto)** | `cancelBet()` → `false` | Guida: "Não há operação de cancelamento pela chave" | **NOT_SUPPORTED_BY_PROVIDER**, dichiarato come capability (RC-G02) e mostrato nell'interfaccia; mai riportato come cancellazione riuscita |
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
| NP-F03 | Sport e competizioni | GET `/exchange/sports`, `/exchange/competitions`, `menu-competitions` | cursor, per_page ≤ 50 | — | tutti | NOT_IMPLEMENTED | — | — | — | — | — | — | DOCUMENTED_ONLY | fuori perimetro (Futodds è la fonte eventi) |
| NP-F04 | Catalogo e liste partite | GET `/exchange/catalog/matches[/{uuid}]`, `/exchange/matches`, `popular`, `featured`, `facets`, `live-scores` | status, sport, cursor, per_page ≤ 100, finestra 48 h | — | tutti | NOT_IMPLEMENTED | — | — | — | — | — | — | DOCUMENTED_ONLY | fuori perimetro |
| NP-F05 | Partita per riferimento esterno | GET `/exchange/matches/by-external/{source}/{id}` | source = chiave di `external_ids` | `betsapi` fisso | sorgente dinamica | PARTIAL | — | sì | — | sì (lettura) | sì | 0 | NOT_VERIFIABLE | NP02 |
| NP-F06 | Partita e mercati | GET `/exchange/matches/{uuid}` | — | — | — | CONTRACT_ONLY (metodo presente, non usato) | — | — | — | — | — | 0 | DOCUMENTED_ONLY | NP02 |
| NP-F07 | Mercato e selezioni, quote back/lay, quote_token | GET `/exchange/matches/{uuid}/markets/{type}` | — | tutti | `best_*_size_minor`, `max_stake_*`, `quote_expires_at` | PARTIAL | Strategie | sì | — | NOT_IMPLEMENTED (SIM-1) | sì | 1 | NOT_VERIFIABLE | NP02 |
| NP-F08 | Aggiornamento quote | POST `…/refresh-quote` | — | — | tutto | NOT_IMPLEMENTED | — | — | — | — | — | — | DOCUMENTED_ONLY | NP03 (valutare) |
| NP-F09 | Storico quote | GET `…/odds-history` | selection | — | tutto | NOT_IMPLEMENTED | — | — | — | — | — | — | DOCUMENTED_ONLY | fuori perimetro |
| NP-F10 | Anteprima singola | POST `/exchange/bets/preview` | quote_token, side, stake_minor | tutti | controllo di `quote_expires_at` e debito | IMPLEMENTED | — | sì | — | n/a | sì | 2 | NOT_VERIFIABLE | NP03 |
| NP-F11 | Invio singola BACK/LAY | POST `/exchange/bets` + Idempotency-Key | 10 campi obbligatori | tutti | chiave persistita (ORD-1) | PARTIAL | — | sì | — | n/a in SIM | **LIVE OFF** | 3 | BLOCKED (nessuna sandbox) | NP03 |
| NP-F12 | Riconciliazione per chiave | POST `/exchange/bets/reconcile` | idempotency_key | sì | — | PARTIAL (ORD-3) | — | — | — | — | sì | 1 | BLOCKED | NP03 |
| NP-F13 | Ricevuta | GET `/exchange/bets/{uuid}` | — | sì | campi abbinati inesistenti (ORD-4) | PARTIAL | Storico | — | — | — | sì | 1 | NOT_VERIFIABLE | NP03 |
| NP-F14 | Ordini aperti | GET `/exchange/bets?status=open` | cursor, per_page ≤ 50 | solo prefetch | `getOpenBets` stub (ORD-5) | PARTIAL | — | — | — | — | — | 0 | NOT_VERIFIABLE | NP03 |
| NP-F15 | Storico e settlement | GET `/exchange/bets?status=settled&since` | since, cursor, product | parziale | `server_time`, sovrapposizione, `settlement_generation` | PARTIAL | Storico | — | — | — | — | 0 | NOT_VERIFIABLE | NP04 |
| NP-F16 | Cancellazione | — | **inesistente** | `false` | — | NOT_SUPPORTED_BY_PROVIDER | da mostrare come non disponibile | — | capability | — | — | — | NOT_SUPPORTED_BY_PROVIDER | NP03 (capability) |
| NP-F17 | Abbinamento parziale | — | non esposto | — | — | NOT_SUPPORTED_BY_PROVIDER | — | — | — | — | — | — | NOT_SUPPORTED_BY_PROVIDER | NP03 |
| NP-F18 | Cashout di posizione | — | nessun endpoint per la chiave | — | — | NOT_SUPPORTED_BY_PROVIDER | — | — | — | — | — | — | NOT_SUPPORTED_BY_PROVIDER | (RC-Q02: non disponibile per Next Play) |
| NP-F19 | Profitti e perdite, commissioni | ricevuta: `profit_minor`, `commission_*` | — | `profit_minor` | commissioni, `settlement_scope`, `correction` | PARTIAL | Storico | — | — | — | — | 1 | NOT_VERIFIABLE | NP04 |
| NP-F20 | Pre-partita multisport (basket, tennis, volley) | GET `/exchange/prematch/{sport}/matches`, POST `…/quotes` | — | — | tutto | NOT_IMPLEMENTED | — | — | — | — | — | — | DOCUMENTED_ONLY | fuori perimetro (OpenBot: calcio) |
| NP-F21 | Combo | POST `/user/me/bet-multiples[/preview, /reconcile]`, GET | — | — | tutto | NOT_IMPLEMENTED | — | — | — | — | — | — | DOCUMENTED_ONLY | fuori perimetro |
| NP-F22 | Corse (cani, cavalli) | `/exchange/racing/{sport}…` | — | — | tutto | NOT_IMPLEMENTED | — | — | — | — | — | — | DOCUMENTED_ONLY | fuori perimetro |
| NP-F23 | Rate limit e Retry-After | 429, `retry_after_seconds` | 90/20/40/20/20 al minuto | 80/34/18 | gruppi elenchi e Combo (non usati) | IMPLEMENTED | — | — | — | — | — | 2 | OFFLINE_ONLY | NP01 |
| NP-F24 | Codici di errore 422 | `code`, `errors` | gruppi documentati | solo i codici di quota | arresto sui codici sconosciuti (ORD-7) | PARTIAL | — | — | — | — | — | 1 | OFFLINE_ONLY | NP03 |
| NP-F25 | Link Futodds → evento | `/sports/event/{id}` | — | sì | — | IMPLEMENTED | Dashboard | sì | — | sì | — | 1 | OFFLINE_ONLY | NP02 |
| NP-F26 | Mapping mercati e selezioni | — | `market_type`, `role` | 6 famiglie | ambiguità (MAP-1/2) | PARTIAL | Strategie | sì | — | sì | — | 2 | OFFLINE_ONLY | NP02 |
| NP-F27 | Ambiente demo/sandbox | — | **non documentato** | — | — | NOT_SUPPORTED_BY_PROVIDER (a oggi) | — | — | — | — | — | — | BLOCKED | NP05 |

I livelli di certificazione si riferiscono a `main`. Dopo ogni scheda NP la matrice va aggiornata in questo file e nell'issue #81.

## 8. Limitazioni indicate dal proprietario (§9 del mandato)

- `cancelBet()` sempre `false`: è una **limitazione ufficiale dell'API**. La guida dice "Não há operação de cancelamento pela chave". L'esito corretto non è "cancellazione fallita" ma capability `cancel` = NOT_SUPPORTED_BY_PROVIDER: il motore non deve tentarla e l'interfaccia deve mostrarla come non disponibile.
- `getOpenBets()` sempre `[]`: **non** è una limitazione dell'API ma una funzionalità upstream non implementata. L'endpoint `GET /exchange/bets?status=open` esiste ed è già usato dall'upstream nel prefetch. Finché non viene implementato (RC-NP03), una lista vuota non deve mai essere letta come assenza di ordini: la capability va dichiarata "non disponibile" e il recovery deve restare fail-closed.

## 9. Certificazione autentica

| Livello | Next Play |
|---|---|
| Fixture, mock, test offline | Possibile: schede NP01–NP04 |
| Simulazione locale (SIM) | Possibile dopo NP02 (snapshot eseguibile) |
| Sandbox ufficiale | **Non esiste nella documentazione** → mutativo BLOCKED |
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

Dipendenza tecnica: `NextPlayProvider` importa `pollReconcileLookup` da `@execution/uncertainOrderReconcile` (I-02), che non è in `main` e verrà introdotto da RC-G01. Per questo RC-NP03 dipende da RC-G01 anche a livello di codice. `@auth`, `@futodds` e `@strategies/conditionEvaluator` esistono già in `main`.

Ambiti valutati e raggruppati: contratti e tipi, client API, autenticazione e credenziali (NP01); catalogo e mapping Futodds (NP02); ciclo ordini e riconciliazione (NP03); settlement e contabilità (NP04); integrazione strategie e interfaccia (distribuite fra NP01–NP03 secondo il modello degli altri provider); packaging (nessuna modifica necessaria: niente dipendenze nuove; build Linux e Windows in ogni PR); certificazione (NP05).

Funzioni ufficiali **escluse dal perimetro** (registrate, nessuna scheda): Combo, corse, pre-partita multisport, catalogo e facets, storico quote. OpenBot opera sul calcio con eventi forniti da Futodds. Includerle richiede una decisione del proprietario.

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
| 6 | Combo, cavalli, levrieri, pre-partita multisport | Supportati dal provider (11 operazioni), assenti nell'upstream e in OpenBot | Fuori perimetro per impostazione predefinita (§10); includerli richiede una decisione del proprietario (§12, punto 2) |
| 7 | Funzionalità assenti nell'upstream o non supportate dal provider | **Non supportate dal provider:** cancellazione, abbinamento parziale, cashout per la chiave, WebSocket/streaming/webhook, sandbox. **Supportate ma assenti upstream:** ordini aperti, storico completo, esposizione, catalogo, storico quote, Combo, corse, multisport, refresh-quote | Matrice §7 (colonna Up e classificazione) |
| 8 | Credenziali su Linux headless | Electron `safeStorage` senza portachiavi (VPS) usa il backend `basic_text`, che offusca con una password fissa: cifratura solo nominale. L'upstream non lo rileva | NP-SEC-2 → RC-NP01: per impostazione predefinita rifiuto fail-closed, `getSelectedStorageBackend()`; decisione del proprietario (§12, punto 3) |
| 9 | Compatibilità con le 62 schede | Vedi la tabella seguente | — |

"Riferimenti a commissioni di cashout" (`position_cashout_fee_*`, `position_cashout_supported`) **non** dimostrano un endpoint di cashout: per la chiave non ne esiste nessuno (NP-F18).

FAQ della pagina "API per le scommesse" (testo fornito dal proprietario): l'anteprima ("test senza scommettere") non è mutativa, ma usa la chiave e il conto reali. Resta quindi una lettura autentica, BLOCKED con i vincoli attuali e confinata a RC-NP05. La raccomandazione di impostare limiti per scommessa e per giorno coincide con RC-B04, che NP03 rispetta.

### Compatibilità con le schede esistenti

| Scheda | Impatto Next Play |
|---|---|
| RC-G01 | Fornisce `uncertainOrderReconcile`, usato da NP03 |
| RC-G02 | Le capability di NP01 e NP03 (cancel, partialFill, cashout = NOT_SUPPORTED_BY_PROVIDER) usano questo contratto |
| RC-B02, B03, B04 | Kill switch, gate SIM/REAL e limiti per ordine e per giorno valgono anche per Next Play (NP03) |
| RC-B05, B06 | Nessun link referral (I-18); redazione della chiave e dei messaggi (NP01) |
| RC-C01, C02, C03, L01, I02 | Audit trail, quantità abbinata, serializzazione del settlement, contabilità ed esposizione (NP03, NP04) |
| RC-D01…D05 | Modello dello snapshot SIM (NP02); commissioni per provider: `commission_bps` di Next Play (NP04) |
| RC-F01 | Protezione dai duplicati fra strategie: le intenzioni distinte restano consentite, ognuna con la propria chiave (NP03) |
| RC-E01 | Piano endpoint Futodds: il link Next Play si aggiunge ai link casa (NP02), senza nuovi consumi né acquisti |
| RC-O01 | E2E SIM: Next Play è coperto se NP04 è mergiata prima (lo è, per ordine) |
| **RC-Q01** | Restyling: include le pagine toccate da Next Play e I-17 |
| **RC-Q02** | Cashout e hedging: per Next Play **non disponibili**. Nessun endpoint di cashout. La copertura con una scommessa sul lato opposto può essere rifiutata (`opposite_side_blocked`, condizioni non documentate) e va verificata in RC-Q02, solo con SIM e dati sintetici. Il cashout va mostrato come non disponibile |
| **RC-Q03** | Stop loss, take profit, trailing: su Next Play non sono eseguibili senza cancellazione o cashout. Solo segnalazione, nessuna uscita automatica |
| **RC-Q04** | Lint in CI: si applica anche ai file Next Play |
| RC-P10 | Regola n-1: Next Play non può essere LIVE senza RC-NP05 |

Nessuna scheda esistente cambia perimetro. Le note sopra indicano come le schede già approvate trattano Next Play.

## 12. Decisioni residue per il proprietario

Nessuna decisione blocca le schede NP00–NP04. Restano da decidere, quando arriverà RC-NP05:
1. Se e come autorizzare un accesso REAL in **sola lettura** con una chiave Next Play personale. Oggi è vietato dai vincoli permanenti, quindi BLOCKED.
2. Se includere Combo, corse o altri sport. Sono esclusi per impostazione predefinita, nessuna azione richiesta.
3. Al momento di RC-NP01: se su Linux senza portachiavi (backend `basic_text`, tipico delle VPS) la chiave Next Play vada rifiutata (impostazione predefinita proposta, fail-closed) oppure accettata con un avviso esplicito. La stessa scelta vale per gli store già presenti in `main` (RC-B06).
