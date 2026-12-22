# Integração Magic Markets

Como o OpenBot opera na Magic Markets. Visão geral do produto: [GUIA.md](GUIA.md). Betfair: [BETFAIR-INTEGRATION.md](BETFAIR-INTEGRATION.md).

## Modelo

A Magic Markets é uma **casa separada** da Betfair. Na abertura do app o usuário escolhe a casa (`HousePicker`). Estratégias, histórico, dicas e settings ficam isolados por `bookmaker` no SQLite.

Autenticação: **chave de API** no header `X-Api-Key`. Não há login por usuário/senha no bot. A chave é gravada com `safeStorage` (`src/magicmarkets/MagicApiKeyStore.ts`), **não** no `.env`. Sem proteção confiável do sistema não é gravada: [CREDENCIAIS.md](CREDENCIAIS.md).

REST base: `https://magicmarkets.com/v2/` (`MAGIC_API_BASE` em `src/magicmarkets/types.ts`). Documentação oficial: [magicmarkets.com/docs](https://magicmarkets.com/docs) e [llms-full.txt](https://magicmarkets.com/llms-full.txt).

```
Configurações → chave API
        │
        ▼
MagicApi (REST) ← MagicMarketsProvider (BettingProvider)
        │
        ▼
betslip → order → GET order (fill / liquidação)
```

Não usa Chrome. Stake e P/L são em **USDT**.

## Como obter a chave da API

Tudo é feito no site da Magic — **não existe endpoint** na API para criar, listar ou revogar chaves.

1. Abra [https://magicmarkets.com](https://magicmarkets.com) e faça login na sua conta.
2. Vá em **Settings → API** (Configurações → API).
3. Clique em **Add API Key** e dê um nome (ex.: `OpenBot`).
4. **Copie a chave na hora** — o valor só é mostrado **uma vez** na criação. Guarde em local seguro.
5. No OpenBot: casa **Magic Markets** → **Configurações** → cole a chave → **Salvar**. O app valida com `GET /v2/xrates/` (ou saldo) e só então grava.

Na mesma página do site você pode **renomear** ou **revogar** chaves. Se a chave for revogada ou perdida, crie outra e substitua no OpenBot.

Trate a chave como senha: não commit, não log, não compartilhe.

## Fluxo de ordem

1. Resolver `bet_type` Magic a partir do mercado/seleção da estratégia (`MagicBetType.ts`).
2. `POST /v2/betslips/` com `sport`, `event_id`, `bet_type`.
3. Esperar cotação (`waitForQuote` / poll do betslip).
4. `POST /v2/orders/` com `price`, `stake` `["USDT", n]`, `duration`, `exchange_mode`, `request_uuid`, opcional `keep_open_ir` / `current_score`.
5. Acompanhar a ordem com `GET /v2/orders/{order_id}/`.

Modos de ordem (`exchange_mode`, configuráveis na estratégia):

| Modo | Comportamento |
|------|----------------|
| `make_and_take` | Default: toma liquidez cruzada e anuncia o resto |
| `take_only` | Só toma a cotação atual do betslip (se estiver na faixa de odd) |
| `dark` | Anuncia o resto de forma invisível |

`duration` é em **segundos** (default da API: 15).

Status relevantes (docs Magic):

- `open` / `pending` — ordem ainda no book
- `done` — **matched, não liquidada**
- `failed` — sem match / rejeitada (`close_reason`)
- `reconciled` — liquidada

Arquivos: `MagicApi.ts`, `MagicMarketsProvider.ts`, `magicOrderStatus.ts`.

### Resultado incerto e `request_uuid` (RC-H03, DT-005)

- O `request_uuid` enviado é a referência do cliente que o bot grava **antes** do `POST /v2/orders/` (UUID). Uma referência inválida bloqueia a ordem antes de qualquer chamada (`NOT_SENT CLIENT_REFERENCE_INVALID`).
- Idempotência documentada: o mesmo UUID nunca cria uma segunda ordem; a API responde HTTP 400 `order_already_created` com `data.order_id`, e o cliente lê essa ordem.
- O bot faz **um só** `POST /v2/orders/` por ordem, inclusive no nível HTTP: sem nova tentativa após erro de rede ou 429 (as GET mantêm as novas tentativas). Sem chave da API no momento da ordem → `NOT_SENT` (nada é enviado). Sem `order_id` na resposta (rede, 5xx, 401/403, código desconhecido), faz até 3 consultas somente leitura `GET /v2/orders/tracked/{uuid}/` (1,5 s): ordem encontrada → fluxo normal com essa ordem.
- REJECTED só com recusa documentada (HTTP 400 `validation_error` ou `no_available_customer_credit`) **e** 404 `not_found` em todas as consultas. Qualquer outro caso → UNKNOWN, com o `request_uuid` na mensagem: confira em *Minhas apostas*; o bot não repete a entrada.
- Na reconciliação e na evidência do operador (RC-R02, DT-019), uma ordem encerrada sem correspondência só vale se a resposta exclui um match: `stake` zero, ou sem `stake` uma lista `bets` vazia ou com todo `got_stake` zero. Lista ausente ou `got_stake` ausente: a ordem continua incerta. O mesmo vale para `partial_void` sem uma parte casada legível. Com a parte casada legível, a ordem fica ACCEPTED por essa parte até a liquidação. No envio, a mesma falta de dado deixa a aposta UNKNOWN (RC-C02).
- Após reinício (RC-R01, DT-009): em modo REAL, com a Magic conectada e ativa, a reconciliação somente leitura (a cada 15 s) consulta `GET /v2/orders/tracked/{uuid}/` uma vez por aposta UNKNOWN/PENDING. Ordem encontrada e com identidade confirmada (evento, `bet_type`, lado e `want_stake` em USDT) → estado da ordem (ACCEPTED, UNMATCHED, LAPSED, CANCELLED, VOIDED ou REJECTED só se a própria ordem está `failed` sem preenchimento) com o `order_id`; a aposta fica marcada como recuperada (nenhum cancelamento automático depois). 404, erro, ordem não atribuível ou divergente → continua UNKNOWN. Nunca há novo envio, fechamento ou REJECTED por ausência. A ordem some do `tracked` após alguns dias (purga): a aposta continua UNKNOWN, a consulta passa a ser mais rara (de 1 minuto até 1 hora) e o operador a resolve em **Histórico → Ordens a verificar**, com o `order_id` ou com uma declaração motivada (RC-R02, DT-019). A API não informa a conta: depois de trocar a chave, as ordens anteriores aparecem com um aviso.
- Evidência: testes unitários/mocks (nível 1). Nenhuma verificação com conta real (ToS 27.1/5.7; LIVE OFF).

## Event id Magic

O Futodds entrega jogos com `fixtureId`. O link Magic (`event_id` no formato `YYYY-MM-DD,homeId,awayId`) vem do enriquecimento de links (`src/futodds/matchesLinks.ts`). Com a casa Magic ativa, o bot **só avalia jogos que têm** `magicEventId` / link.

`marketId` local na Magic: `sport|magicEventId|betType` (ex.: `fb|2026-05-18,1,2|for,over,2.5`).

## Catálogo de mercados

Nomes oficiais da UI Magic: `src/magicmarkets/magicMarketCatalog.ts` (mesmas chaves conceituais do catálogo Betfair onde faz sentido: `MATCH_ODDS`, `OVER_UNDER_2.5_GOALS`, etc.).

Tradução chave → `bet_type` wire da API: `src/magicmarkets/MagicBetType.ts`.

Mercado novo na Magic = entrada no catálogo + mapeamento em `MagicBetType` + teste em `tests/magicmarkets`.

## Dicas CSV e mapeamento Betfair → Magic

As dicas importadas usam **mercados no formato Betfair** (`MarketType` do CSV → `mapTipMarket.ts` → chave do `betfairMarketCatalog`).

Na casa Magic isso não basta: o bot precisa da chave do catálogo Magic. Em **Configurações → Magic Markets → Mapeamento de mercados (dicas CSV)** o usuário liga:

| Mercado Betfair (oficial) | Mercado Magic Markets (oficial) |
|---------------------------|----------------------------------|
| Gols over/under 2,5       | Gols over/under 2,5             |
| …                         | …                               |

Persistência: `AppSettings.betfairToMagicMarketMap` (`Record<chaveBetfair, chaveMagic>`).

Resolução em runtime:

1. CSV → chave Betfair (`resolveTipOrder` / `mapCsvMarketType`)
2. Se casa = Magic → `resolveTipOrderForBookmaker` aplica o mapa (`betfairMagicMarketMap.ts`)
3. `MagicMarketsProvider.resolveMarketSelection` usa a chave Magic

Sem mapeamento explícito, só funciona se a **mesma chave** existir nos dois catálogos. Botão **Preencher iguais** na UI preenche esses casos.

Arquivos: `src/tips/betfairMagicMarketMap.ts`, `src/tips/mapTipMarket.ts`, UI em `SettingsPage.tsx`.

## Preços, simulação e aposta contra

`GET /v2/offers/` dá, para cada preço, a stake mínima e máxima em USDT, com até cerca de 4 segundos de atraso. A simulação usa uma leitura nova, os preços do lado da aposta e só as quantidades publicadas: sem preço, sem quantidade legível ou com a leitura falha, a ordem simulada é recusada (`magicOffers.ts`).

Preços com mais de 5 s, ou sem horário confiável, não valem: a ordem simulada é recusada. A idade conta a partir do pedido, com os 4 segundos de atraso declarados pela casa: uma resposta que demora mais de 1 segundo é recusada. `updated_ts` é outra coisa: diz desde quando o preço não muda. Um preço parado há mais de 2 horas vale, e a ordem simulada avisa. A casa não publica um atraso para as ordens ao vivo: ele não é simulado, e a ordem avisa.

`for,…` e `against,…` são dois mercados. O preço dos dois é a odd **da própria aposta**: maior é melhor, e a stake é o que se perde. No OpenBot uma aposta contra (LAY) é escrita com a odd do resultado e a stake de quem aposta a favor. Um preço `against` 1,50 é, portanto, um LAY a 3,00.

**Em REAL a aposta contra ainda não é enviada na Magic:** a ordem é recusada antes do envio, com um aviso nos registros e sem linha no histórico. Funciona na simulação.

## Liquidação

`done` ≠ liquidado. O `profit_loss` final chega depois do evento (docs Magic).

Ordem de decisão em `SettlementService` + `magicSettlement.ts`:

1. P/L confiável da API (`reconciled`, bets settled, ou `profit_loss` após o evento acabar)
2. `winloss_grid` de `GET /v2/sports/{sport}/bet_types/{bet_type}/` + placar FT
3. Placar Futodds / storage + matemática local

`current_score` na ordem é o placar **na hora da aposta**, não o resultado final. Não usar como FT.

O Histórico lista o SQLite na hora; reconcile/liquidação roda em **background** e atualiza a UI se algo mudar (`AppOrchestrator.getBets`).

## Isolamento por casa

| Dado | Isolado por `bookmaker` |
|------|-------------------------|
| Estratégias | sim |
| Apostas / histórico | sim |
| Dicas e fontes CSV | sim |
| Settings (incl. mapa de mercados) | sim |
| Token Futodds | compartilhado (mesmo feed) |
| Chave Magic / sessão Betfair | só na casa correspondente |

`activeProvider.ts` e `storageManager.setBookmaker` definem a casa ativa.

## O que não fazer

- Não usar host aposentado `pro.magicmarkets.com` (a API atual é `magicmarkets.com`).
- Não tratar `done` como SETTLED sem P/L final / placar / `reconciled`.
- Não inventar `bet_type` à mão: ler do book / catálogo e passar à API.
- Não misturar stake Betfair (BRL) com Magic (USDT) na UI.
- Não avaliar jogos Magic sem `event_id` linkado ao Futodds.
