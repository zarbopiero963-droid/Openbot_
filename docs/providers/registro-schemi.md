# Registro degli schemi delle case usate tramite browser

Generato da `tests/schema/registry.test.ts` a partire da `src/schema/registry.ts` (RC-G04). Non modificare a mano: `UPDATE_SCHEMA_REGISTRY=1 npx vitest run tests/schema`.

Contiene solo gli indirizzi che il codice usa. I campi vengono dai lettori del codice, **non da traffico osservato**: nessuna registrazione reale è ancora disponibile. `a|b` = basta uno dei nomi; `?` = facoltativo; `[]` = elenco (errore solo se il campo manca in tutti gli elementi); `[tutti]` = elenco in cui basta un elemento errato; `{}` = parte variabile.

Quando un campo richiesto risulta errato per il numero di letture di fila indicato in «Soglia», le capability elencate diventano BLOCKED e nessun nuovo ordine REAL parte verso quella casa. Lo sblocco avviene quando una risposta mostra di nuovo corretto quel campo; una risposta che non lo contiene, come un elenco vuoto, non conta.

## betfair

| Nome | Versione | Impronta | Richiesta | Soglia | Capability | Campi della risposta |
|---|---|---|---|---|---|---|
| wallets | 1 | `626822857aea` | GET `/wallet-service/v3.0/wallets` | 1 | balance, placeOrder | «saldo» |
| accounts | 1 | `beb6ba975ec3` | POST `/www/ExchangeAccountBFF/accounts/v1` | — | — | non controllata |
| walletsGlobal | 1 | `beb6ba975ec3` | GET `/www/ExchangeAccountBFF/wallets/v2` | — | — | non controllata |
| catalogue | 1 | `902dcc353398` | POST `/www/sports/navigation/facet/v1/search` | 3 | markets, placeOrder | attachments.markets: almeno 1, attachments.markets{}.marketId: id, attachments.markets{}.marketName: text, attachments.markets{}.marketType: text, attachments.markets{}.runners[].selectionId: id, attachments.markets{}.runners[].runnerName: text **oppure** markets\|marketCatalogue\|result[].marketId: id, markets\|marketCatalogue\|result[].runners[].selectionId: id, markets\|marketCatalogue\|result[].runners[].exchange\|ex?.availableToBack?[].price: decimal, markets\|marketCatalogue\|result[].runners[].exchange\|ex?.availableToBack?[].size: decimal, markets\|marketCatalogue\|result[].runners[].exchange\|ex?.availableToLay?[].price: decimal, markets\|marketCatalogue\|result[].runners[].exchange\|ex?.availableToLay?[].size: decimal **oppure** results[].marketId: id |
| marketBook | 1 | `1b9690057c2d` | GET `/www/sports/exchange/readonly/v1/bymarket` | 3 | markets, executableSnapshot, placeOrder | eventTypes[].eventNodes[].marketNodes[].marketId: id, eventTypes[].eventNodes[].marketNodes[].state.status: text, eventTypes[].eventNodes[].marketNodes[].runners[].selectionId: id, eventTypes[].eventNodes[].marketNodes[].runners[].exchange\|ex?.availableToBack?[].price: decimal, eventTypes[].eventNodes[].marketNodes[].runners[].exchange\|ex?.availableToBack?[].size: decimal, eventTypes[].eventNodes[].marketNodes[].runners[].exchange\|ex?.availableToLay?[].price: decimal, eventTypes[].eventNodes[].marketNodes[].runners[].exchange\|ex?.availableToLay?[].size: decimal, eventTypes[].eventNodes[].marketNodes[]: «exchange com availableToBack ou availableToLay em um mercado aberto» **oppure** markets\|marketCatalogue\|result[].marketId: id, markets\|marketCatalogue\|result[].runners[].selectionId: id, markets\|marketCatalogue\|result[].runners[].exchange\|ex?.availableToBack?[].price: decimal, markets\|marketCatalogue\|result[].runners[].exchange\|ex?.availableToBack?[].size: decimal, markets\|marketCatalogue\|result[].runners[].exchange\|ex?.availableToLay?[].price: decimal, markets\|marketCatalogue\|result[].runners[].exchange\|ex?.availableToLay?[].size: decimal **oppure** [].marketId: id, [].runners[].selectionId: id, [].runners[].exchange\|ex?.availableToBack?[].price: decimal, [].runners[].exchange\|ex?.availableToBack?[].size: decimal, [].runners[].exchange\|ex?.availableToLay?[].price: decimal, [].runners[].exchange\|ex?.availableToLay?[].size: decimal |
| inplayDetails | 1 | `beb6ba975ec3` | GET `/inplayservice/v1/eventDetails` | — | — | non controllata |
| imply | 1 | `beb6ba975ec3` | POST `/www/sports/exchange/transactional/v1.0/imply` | — | — | non controllata |
| place | 1 | `44a469928d41` | POST `/www/etx-json-rpc` | 1 | placeOrder | «betId de uma ordem aceita» |
| placeRest | 1 | `beb6ba975ec3` | POST `/www/sports/exchange/transactional/v1.0/placeOrders` | — | — | non controllata |
| placeGlobal | 1 | `beb6ba975ec3` | POST `/www/sports/exchange/placeOrders/v1` | — | — | non controllata |
| searchOrders | 1 | `4549ece82910` | GET `/www/sports/exchange/reporting/live/v1.0/searchOrders` | 1 | orderStatus, settledResult, placeOrder | currentOrders: elenco, currentOrders[tutti].betId\|orderId\|betID: id, currentOrders[tutti].orderStatus\|betStatus\|status: text, currentOrders[tutti]: «sizeMatched de uma ordem aberta ou encerrada», currentOrders[tutti]: «settledProfit de uma aposta liquidada» |
| positions | 1 | `13eb509df753` | GET `/www/sports/exchange/reporting/live/v1.0/getMarketPositionViews` | 1 | orderStatus, settledResult, placeOrder | [tutti].marketId: id, [tutti].selections?[tutti].selectionId: id, [tutti].selections?[tutti].orders?[tutti].betId\|orderId\|betID: id, [tutti].selections?[tutti].orders?[tutti].orderStatus\|betStatus\|status: text, [tutti].selections?[tutti].orders?[tutti]: «sizeMatched de uma ordem aberta ou encerrada», [tutti]: «settledProfit de uma aposta liquidada» |

## betional

| Nome | Versione | Impronta | Richiesta | Soglia | Capability | Campi della risposta |
|---|---|---|---|---|---|---|
| session | 1 | `beb6ba975ec3` | GET `/api/auth/session` | — | — | non controllata |
| logout | 1 | `beb6ba975ec3` | POST `/api/auth/logout` | — | — | non controllata |
| wallet | 1 | `b063eca1e38c` | GET `/api/wallet/balance` | 1 | balance, placeOrder | amount: number |
| clientBalance | 1 | `cb00ecdf90ba` | GET `/client/api/clients/balance` | 1 | balance, placeOrder | balance: amount |
| event | 1 | `25c10ed236f5` | GET `/api/events/{}` (senza `marketIds=`) | 3 | markets, placeOrder | id: id, markets{}.id: id, markets{}.name: text, markets{}.marketType: text, markets{}.runners{}.id: id, markets{}.runners{}.name: text, markets{}.runners{}.backPrices?{}.decimalOdds\|odds: number, markets{}.runners{}.backPrices?{}.availableAmount: number, markets{}.runners{}.layPrices?{}.decimalOdds\|odds: number, markets{}.runners{}.layPrices?{}.availableAmount: number |
| eventPrices | 1 | `e25c1d3458e7` | GET `/api/events/{}` (con `marketIds=`) | 3 | executableSnapshot, placeOrder | id: id, markets{}.id: id, markets{}.name: text, markets{}.marketType: text, markets{}.runners{}.id: id, markets{}.runners{}.name: text, markets{}.runners{}.backPrices?{}.decimalOdds\|odds: number, markets{}.runners{}.backPrices?{}.availableAmount: number, markets{}.runners{}.layPrices?{}.decimalOdds\|odds: number, markets{}.runners{}.layPrices?{}.availableAmount: number, markets{}: «backPrices ou layPrices em um mercado aberto» |
| orders | 1 | `34087b82915c` | GET `/api/orders` | 1 | orderStatus, placeOrder | offers\|order\|offer: elenco, offers\|order\|offer[tutti].id: id, offers\|order\|offer[tutti].eventId\|event_id: id, offers\|order\|offer[tutti].marketId\|market_id: id, offers\|order\|offer[tutti].runnerId\|runner_id: id, offers\|order\|offer[tutti].side: «back ou lay», offers\|order\|offer[tutti].stake: amount, offers\|order\|offer[tutti].odds: amount, offers\|order\|offer[tutti].status: text, offers\|order\|offer[tutti]: «stakeMatched de uma ordem aceita» |
| place | 1 | `30fd666476fa` | POST `/api/orders` | 1 | placeOrder | «id de uma ordem aceita» |
| cancel | 1 | `beb6ba975ec3` | DELETE `/api/orders` | — | — | non controllata |
| positions | 1 | `f6086a878146` | GET `/api/positions` | 1 | settledResult, placeOrder | settled[tutti].id\|offerId\|orderId: id, settled[tutti].profitAndLoss\|profit: present |

## ex96

| Nome | Versione | Impronta | Richiesta | Soglia | Capability | Campi della risposta |
|---|---|---|---|---|---|---|
| loginStatus | 1 | `beb6ba975ec3` | GET `/customer/api/account/login/status` | — | — | non controllata |
| currency | 1 | `fa8f71029484` | GET `/customer/api/currency` | 1 | placeOrder | currencyCode: text, minBetSize: amount |
| balance | 1 | `d0aa8e26d50e` | GET `/customer/api/account/balance` | 1 | balance, placeOrder | avBalance\|balance: amount |
| event | 1 | `5194b1de57bb` | GET `/customer/api/event/details/{}` | 3 | markets, placeOrder | marketCatalogues?[].marketId: id, marketCatalogues?[].marketName: text, marketCatalogues?[].description.marketType: text, marketCatalogues?[].runners[].selectionId: id, marketCatalogues?[].runners[].runnerName: text |
| eventTabs | 1 | `ec3b4943cce7` | GET `/customer/api/multi-market/tabs/{}` | 3 | markets, placeOrder | [].marketCatalogues[].marketId: id, [].marketCatalogues[].marketName: text, [].marketCatalogues[].description.marketType: text, [].marketCatalogues[].runners[].selectionId: id, [].marketCatalogues[].runners[].runnerName: text |
| prices | 1 | `093c62ebe43e` | WS `/customer/ws/multiple-market-prices/{}/{}/websocket` | 3 | markets, executableSnapshot, placeOrder | id: id, rc[].id: id, rc[].bdatb?[].odds: amount, rc[].bdatb?[].amount: amount, rc[].bdatl?[].odds: amount, rc[].bdatl?[].amount: amount, «bdatb ou bdatl em um mercado aberto» |
| openOffers | 1 | `32849f6a81e1` | GET `/customer/api/myBets` (senza `betsType=won`) | 1 | orderStatus, placeOrder | content: elenco, content[tutti].offerId: id, content[tutti].marketId: id, content[tutti].selectionId: id, content[tutti].side: «BACK ou LAY», content[tutti].price: amount, content[tutti].offerState: text, content[tutti].sizePlaced: amount, content[tutti].sizeMatched: amount, content[tutti].sizeRemaining: amount |
| settledOffers | 1 | `448bdc2632c6` | GET `/customer/api/myBets` (con `betsType=won`) | 1 | settledResult, placeOrder | content: elenco, content[tutti].offerId: id, content[tutti].offerState: text, content[tutti]: «sizeMatched de uma oferta não anulada», content[tutti]: «profit de uma oferta casada e liquidada» |
| place | 1 | `56fd0fc0b71c` | POST `/customer/api/placeBets` | 1 | placeOrder | «offerIds de uma ordem aceita» |
| cancel | 1 | `38582aeebca4` | POST `/customer/api/cancelBets` | 1 | placeOrder | «status de cada cancelamento» |
