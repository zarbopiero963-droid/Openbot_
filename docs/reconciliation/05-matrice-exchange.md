# 05 — Matrice funzionale degli exchange (Registro F)

Codice: `main` 4a9feba. Fonti lette il 19/12/2026. Il testo delle pagine web è stato trattato come dato non fidato.

Legenda: **UFF** fonte ufficiale · **COD** codice · **OSS** evidenza osservata autorizzata · **DOC-INT** documentazione interna · **NV** non verificata · **BLK** bloccata.

Colonne: Uff = supportata ufficialmente · GUI = solo GUI · API · Impl = implementata · UI = collegata all'interfaccia · Inv = invocabile · Mock · SIM · Sbx = sandbox · RO = REAL read-only · RW = REAL operativa · Stato · PR.

Nessuna caratteristica è stata attribuita a un provider sulla base di un altro.

## F-0 Fonti per provider

| Provider | Famiglia (§3) | Fonti | Esito |
|---|---|---|---|
| Betfair internazionale / Brasile | §3.2 sessione browser e endpoint interni (codice: BrowserManager, BetfairApiExecutor) | docs.developer.betfair.com, developer.betfair.com | **BLK**: HTTP 403 su tutte le pagine. Non verificati customerRef, dedup, listCurrentOrders, limiti, endpoint IT/BR |
| Betfair Italia | da classificare | come sopra | **BLK**; nel codice: ASSENTE |
| Betional | §3.2: API pubblica inesistente (exchange-api.betional.com/api → 404) | betional.com/articles/terms-and-conditions (senza data), /trading-software | **UFF**: T&C cl. 7.3 vieta bot e AI salvo bot pre-autorizzati o promossi dall'operatore; cl. 2.1 uso personale; cl. 9.4 divieto di reverse engineering |
| 96EX | §3.2 (codice) | 96ex.one/pt/ (renderizzato in JS, mostra il marchio "BFB247") | **BLK**: termini, API e policy sui bot non accessibili |
| BetDEX | §3.1 API ufficiale | developers.betdex.com, llms.txt; OpenAPI Monaco v0.1 (general, wallet-key) | **UFF**. Sandbox `sandbox.api.btdx.io`, prod `prod.api.btdx.io`. Requisiti: App ID, Wallet ID, API Key, Basic Verification, ≥ $500/settimana. Token 30 min, refresh 1 settimana. Limite 5000 req/min. `reference` = `{"type":"string"}` senza vincoli. GET /orders: almeno un filtro, page size 500. Termini PDF (25/05/2026) NON letti |
| Magic Markets | §3.1 API ufficiale v2 | magicmarkets.com/llms-full.txt (letto ~80k di 156k caratteri); docs.magicmarkets.com; ToS (15/12/2026) | **UFF**. Header X-Api-Key; deposito minimo 10 USDT; nessuna sandbox. `request_uuid` è la chiave di idempotenza: un duplicato restituisce 400 `order_already_created`; esiste il lookup `orders/tracked/{uuid}`. ToS 27.1 vieta "automated software"; 5.7 robot/software → scommesse annullate e account bloccato; 26.3 solo uso privato; 7.1.11 un account per persona/IP/nucleo |
| 4casters | §3.1 API ufficiale | docs.4casters.io (api-keys, place-order, cancel-order, getBetByUserReference, getMe, getOrderbook, rate-limiting, intro, help) | **UFF**. Host api.4casters.io; nessuna sandbox (OpenAPI: solo Production). API key valida su tutte le rotte tranne l'amministrazione. `userReference` senza vincoli né unicità. Limite 20 ordini/s sostenuti. Termini su bot NON letti |
| Golazo | da classificare (stesso operatore di 4casters) | golazo44.com, /rules | **UFF**: operatore "four c bet limitada". White-label NON dichiarato; host API **NV** |
| Futodds | API dati (#13) | Issue #13 (45 GET catalogati) | **DOC-INT**; piano Free 1 req/s, 100/giorno |

## F-0bis Decisioni del proprietario per provider (20/12/2026)

Nessun operatore è stato eliminato dalla roadmap. Le decisioni non riducono i requisiti; stabiliscono le condizioni dei livelli REAL.

| Provider | Decisione | Schede |
|---|---|---|
| Betfair internazionale / Brasile | G-01: rimozione completa della geolocalizzazione artificiale, solo localizzazione autentica (RC-B01, prima PR). G-02: documentazione ufficiale da fonti autorizzate; se inaccessibile, requisiti dipendenti BLOCKED | RC-B01, RC-H01, RC-H06, RC-P01 |
| Betfair Italia | Configurazione distinta da Betfair internazionale; condizionata a RC-H14 | RC-H14, RC-P02 |
| Betional | G-03: mantenuta; sviluppo offline, mock, SIM e test locali autorizzati; REAL BLOCKED fino all’autorizzazione dell’operatore (T&C 7.3) | RC-H02, RC-H07, RC-P03 |
| 96EX | G-05: recuperare e verificare termini e documentazione; REAL BLOCKED. Pilota di RC-G06 (offline, dati sintetici e fixture autorizzate; alternativa documentata: Betional) | RC-H05, RC-G06, RC-H08, RC-P04 |
| BetDEX | G-06: nessuna spesa o volume per i $500/settimana; solo sandbox ufficiali gratuite ove disponibili e consentite, altrimenti mock e SIM. G-07: reference compatibile (#14) obbligatorio per il REAL | RC-D02, RC-H09, RC-H10, RC-P05, RC-P09 |
| Magic Markets | G-04: funzionalità tecniche e SIM offline; nessuna automazione su account reali in contrasto con ToS 27.1/5.7; verifica o autorizzazione ufficiale prima della certificazione REAL | RC-H03, RC-D01, RC-H11, RC-P06 |
| 4casters | G-09: acquisire e verificare i termini; REAL subordinato alle autorizzazioni applicabili | RC-H04, RC-H12, RC-P07 |
| Golazo | G-08: verificare host API e compatibilità della API Key; nessuna equivalenza con 4casters presunta | RC-H13, RC-P08 |
| Futodds | G-12: piano Free, 1 req/s, 100/giorno, nessun abbonamento; #13 a fine roadmap | RC-A01, RC-B06, RC-E01 |

## F-1 Matrice per area (sintesi per provider)

La tabella riporta lo stato di ogni capability del contratto rispetto alle 17 colonne. Le colonne Sbx, RO e RW non sono mai state eseguite per nessun provider (L3–L5: NOT EXECUTED).

| Capability | Betfair int./BR | Betfair IT | Betional | 96EX | BetDEX | Magic | 4casters | Golazo |
|---|---|---|---|---|---|---|---|---|
| **ACCOUNT** — autenticazione | Impl (sessione browser, login manuale) · UI · Inv · RO: NE | ASSENTE | Impl (sessione) | Impl (sessione) | Impl (POST /sessions, credenziali cifrate) · Uff | Impl (API key cifrata) · Uff | Impl (API key, PR #17) · Uff | Impl (come 4casters, account separato) |
| saldo (getBalance) | Impl :71 | — | Impl :73 | Impl :134 | Impl :193 | Impl :69 | Impl :168 | Impl |
| esposizione da provider | Mancante | — | Mancante | Mancante | Mancante (Uff: ordini) | Mancante (Uff: /orders/position/) | Mancante | Mancante |
| **MERCATI** — mercati/quote (getMarkets) | Impl :94 | — | Impl :131 | Impl :259 | Impl :221 | Impl :90 | Impl :189 | Impl |
| profondità / snapshot SIM (getMarketData) | Impl multi-livello :176 · SIM ok | — | Impl multi-livello (RC-D04, #111) | Impl multi-livello (RC-D04, #111) | Impl multi-livello (RC-D02, #109) | Impl multi-livello (RC-D01, #108) | Impl multi-livello (RC-D03, #110) | come 4casters |
| aggiornamenti in tempo reale | polling | — | polling | WS parziale | Uff: stream (non impl.) | Uff: WS (non impl.) | Uff: WS (non impl.) | NV |
| **ORDINI** — BACK/LAY limite (placeBet) | Impl :307 · **D-AMB-3, D-AMB-6** | — | Impl :208 · **D-AMB-1** | Impl :402 · **D-AMB-5** | Impl :317 | Impl :180 · **D-AMB-2** | Impl :326 · **D-AMB-4** | come 4casters |
| reference stabile e lookup | customerRef inviato, nessun lookup | — | assente | assente | Impl :82/:93 (R3/R5) | Uff: tracked/{uuid}; Impl: assente | Impl :103/:109 | come 4casters |
| cancellazione | **non supportata (sempre false)** :332 | — | Impl :318 | Impl :631 | Impl :464 | Impl :326 (Uff: close, close_many, close_all) | Impl :514 by reference | come 4casters |
| modifica | Mancante | — | Mancante | Mancante | NV | Uff: non documentata | Uff: edit esiste; Impl assente | NV |
| ordini aperti (getOpenBets) | **stub []** :337 | — | stub :326 | stub :638 | stub :469 | stub :331 | stub :520 | stub |
| storico (getBetHistory) | **stub []** :341 | — | stub :330 | stub :642 | stub :473 | stub :335 | stub :524 | stub |
| parziali / scadenza / timeout / incerto / recovery | parziale (E01/E03 comuni) | — | parziale | parziale (evaluate-timeout) | Impl recovery read-only (E03) | parziale | Impl recovery (E03) | come 4casters |
| **POSIZIONI** — P&L, settlement | Impl SettlementService | — | readSettledProfit | readOfferState | readOrder | readOrderProfit | readOrder | come 4casters |
| commissioni | manuale (SIM) | — | manuale | manuale | NV | Uff 0% (ToS 11.1) | NV | NV |
| cashout / hedging / stop loss / take profit | non implementati: obbligatori dal 20/12/2026 (RC-Q02, RC-Q03; uscite automatiche — cashout automatico e regole SL/TP/trailing — solo dati sintetici e SIM) | | | | | Uff: cashout solo calcio | | |
| **Termini sull'automazione** | BLK | BLK | **VIETATO salvo pre-autorizzazione** | BLK | Requisiti di accesso API | **ToS 27.1 conflittuale** | NV | Clausola anti-frode generica |
| **PR** | RC-B01, H01, H06, P01 | RC-H14, P02 | RC-H02, D04, G06 (pilota, se scelto), H07, P03 | RC-H05, D04, H08, P04 | RC-D02, H09, H10, P05, P09 | RC-H03, D01, H11, P06 | RC-H04, D03, H12, P07 | RC-D03, H13, P08 |

I numeri di riga si riferiscono al file `…Provider.ts` del provider.

Provider con dati sufficienti per una SIM attendibile (§9):
- **Betfair**: multi-livello.
- **Commissioni nel SIM** (RC-D05): valore manuale per casa, predefinito di ogni conto; valore per conto con BetDEX, 4casters e Golazo. Nessuna acquisizione automatica e nessuno 0% presunto.
- **96EX** e **Betional** (RC-D04): SIM su tutti i livelli pubblicati dalla casa, livello 1. Oltre quei livelli la liquidità non è nota e non viene inventata.
- **Magic Markets** (RC-D01), **BetDEX** (RC-D02), **4casters** e **Golazo** (RC-D03): SIM sui prezzi della casa, livello 1. Per Golazo l'host dell'API resta da verificare (G-08, RC-H13).

## F-NP Next Play Exchange (mandato e disposizione aggiuntiva del 20/12/2026)

Matrice dedicata, con le 33 operazioni ufficiali una per una: `16-nextplay.md` §7 e §13.3. Sintesi (fonte UFF: OpenAPI 2.1.0 e guida, sha256 `7cc0c2ff…7f1c` e `8df04272…368c`):
- Famiglia: API REST ufficiale con chiave personale (AGENTS.md §3.1); nessuna operazione senza chiave.
- Prodotti: singole BACK/LAY (calcio e vincente pre-match multisport); Combo (selezioni A favore secondo la guida; lo schema ammette anche gambe corsa); corse di cavalli e levrieri con anteprima documentata solo per il Contra, lato BACK ammesso dallo schema di invio ma NON VERIFICATO.
- Non supportati dal provider: cancellazione, abbinamento parziale, cashout per la chiave, streaming, sandbox.
- SIM: solo top-of-book (`best_*_size_minor`), quindi approssimazione dichiarata con etichette di fedeltà (RC-NP08). Nessuna profondità inventata.
- Stato in `main`: NOT_IMPLEMENTED. Certificazione: nessuna. REAL read-only: BLOCKED (RC-NP05). Sandbox: assente (RC-NP11).

**Aggiornamento del 22/12/2026 (RC-G02):** le voci «stub» e «sempre false» di questa fotografia lanciano ora `UnsupportedCapability`. Stato corrente, generato dai test: `19-matrice-capability.md`.
