# Integração BetDEX

Como o OpenBot opera na BetDEX. Visão geral do produto: [GUIA.md](GUIA.md). Outras casas: [BETFAIR-INTEGRATION.md](BETFAIR-INTEGRATION.md), [MAGIC-MARKETS-INTEGRATION.md](MAGIC-MARKETS-INTEGRATION.md).

## Modelo

A BetDEX é uma **casa separada**, escolhida no `HousePicker` como as outras. Estratégias, histórico, dicas e settings ficam isolados por `bookmaker = 'betdex'` no SQLite. Só futebol, nos mercados principais.

Autenticação: **Wallet ID + API Key**. O app troca as duas por um access token em `POST /sessions` (30 min, renovado sozinho). As credenciais ficam criptografadas com `safeStorage` em `betdex_credentials.enc` (`src/betdex/BetdexCredentialStore.ts`), **não** no `.env`. Sem proteção confiável do sistema não são gravadas: [CREDENCIAIS.md](CREDENCIAIS.md).

REST base: `https://prod.api.btdx.io` (`BETDEX_API_BASE` em `src/betdex/types.ts`). Documentação oficial: [learn.betdex.com](https://learn.betdex.com) (API Guide, FAQ e lista de mercados).

```
Configurações → Wallet ID + API Key
        │
        ▼
BetdexApi (REST, sessão) ← BetdexProvider (BettingProvider)
        │
        ▼
markets + market-prices → POST /orders → GET /orders/{id} (+ trades)
```

Não usa Chrome. Stake e P/L são em **USDC**.

## Como obter o Wallet ID e a API Key

1. Entre em [betdex.com](https://www.betdex.com). A conta precisa ter a **verificação básica** concluída.
2. Clique no saldo → **API** (ou abra `betdex.com/account?tab=api-key`) → **Generate**.
3. Copie o **Wallet ID** (formato `01K...-User-123`) e a **API Key**.
4. No OpenBot: casa **BetDEX** → **Configurações** → cole os dois → **Verificar e salvar**. O app abre uma sessão de teste e só grava se a BetDEX aceitar.

Trate a API Key como senha: não commit, não log, não compartilhe. Para trocar, gere outra no site e salve de novo no OpenBot.

## Event id BetDEX

O endpoint de links da Futodds devolve, por `fixture_id`, o link da BetDEX (`links.betdex`), por exemplo `https://www.betdex.com/events/football/ucl/67422`. O último trecho numérico é o event id (`parseBetdexLink` em `src/futodds/matchesLinks.ts`).

Com a casa BetDEX ativa, o bot **só avalia jogos com** `betdexEventId`.

`marketId` local: `betdex|eventId|marketId|outcomeId`.

## Catálogo de mercados

Catálogo da UI: `src/betdex/betdexMarketCatalog.ts`, com as mesmas chaves do catálogo Betfair sempre que o mercado existe nas duas casas.

| Chave OpenBot | Tipo BetDEX |
|---------------|-------------|
| `MATCH_ODDS`, `HALF_TIME_SCORE` | `FOOTBALL_FULL_TIME_RESULT`, `FOOTBALL_HALF_TIME_RESULT` |
| `OVER_UNDER_X.5_GOALS`, `..._1ST_HALF` | `FOOTBALL_OVER_UNDER_TOTAL_GOALS`, `..._HALF_TIME_TOTAL_GOALS` |
| `OVER_UNDER_{TEAM_A}_X.5_GOALS` (e `TEAM_B`) | `FOOTBALL_OVER_UNDER_TEAM_TOTAL_GOALS` (casa/visitante pelo discriminator) |
| `ASIAN_HANDICAP`, `ASIAN_HANDICAP_1ST_HALF` | `FOOTBALL_FULL_TIME_RESULT_HANDICAP`, `..._HALF_TIME_...` |
| `BOTH_TEAMS_TO_SCORE` | `FOOTBALL_BOTH_TEAMS_TO_SCORE` |
| `CORRECT_SCORE` | tipo com `CORRECT_SCORE` |
| `VAR_*` (placar dinâmico) | resolvido para Mais/Menos do placar atual |

A tradução chave → mercado/outcome da API fica em `src/betdex/betdexMarkets.ts` (`resolveBetdexTarget` + `findBetdexSelection`). O outcome só é aceito se o título e a linha baterem (ex.: `Over 2.5`, `Arsenal -0.5`). Mercado novo = entrada no catálogo + tradução em `betdexMarkets.ts` + teste em `tests/betdex`.

O handicap ao vivo da BetDEX conta o placar do jogo inteiro, como na Betfair. Linhas de quarto liquidam meio ganho / meia perda.

## Fluxo de ordem

1. Resolver o mercado e o outcome no evento (`GET /markets?eventIds=…&published=true`, cache de 30 s).
2. Ler o livro (`GET /market-prices?marketIds=…`). A favor toma as ofertas `Against`; contra toma as ofertas `For`.
3. Odd na escada (a mesma da Betfair), sem piorar a odd pedida, e dentro da faixa min/máx da estratégia.
4. `POST /orders` com `side` For/Against, `price`, `stake` (sempre a stake do apostador a favor), `keepWhenInPlay` (opção "Manter" da estratégia) e `reference` única.
5. Ao vivo a BetDEX segura a ordem ~5 s em `Pending`; o provider espera até 9 s pelo status final.

Modos de ordem (na estratégia):

| Modo | Na BetDEX |
|------|-----------|
| Tomar e deixar no livro | `RetainUnmatched`; o restante fica aberto até acabar a **duração** da ordem e então o bot cancela |
| Só tomar liquidez | `CancelUnmatched` na odd que casa a stake inteira; o restante é cancelado na hora |

A BetDEX não tem validade de ordem; a duração é feita pelo bot (timer no provider e, se o app reiniciar, pelo `SettlementService` comparando `placedAt` com `orderDurationSeconds`). O modo "Oculta" da Magic não existe na BetDEX.

Status da ordem → OpenBot (`src/betdex/betdexOrderStatus.ts`):

| BetDEX | OpenBot |
|--------|---------|
| `Pending` | PENDING |
| `Unmatched` | UNMATCHED |
| `PartiallyMatched`, `Matched` | ACCEPTED |
| `Won`, `Lost`, `HalfWon`, `HalfLost`, `Push` | SETTLED |
| `Voided` | VOIDED |
| `Failed` | REJECTED só se nada casou (nenhum trade e quantidades que não deixam parte casada); ACCEPTED se há trade; senão continua incerta |
| `Cancelled` | ACCEPTED se casou algo, senão LAPSED (motivo traduzido de `cancellationReason`) |

## Liquidação

Em modo **Real**, o resultado vem só da API: status da ordem + `profitLoss` dos trades. A BetDEX cobra **1% sobre o lucro líquido** do mercado; o OpenBot desconta isso do lucro (prejuízo não paga comissão). Sem `profitLoss` nos trades, o P/L é calculado pelo status (ganho, meio ganho, perda, meia perda). Não há matemática por placar para apostas reais na BetDEX.

Em **Simulação**, vale a liquidação por placar Futodds, como nas outras casas.

## Preços na simulação

A ordem simulada usa uma leitura nova do mercado (`GET /markets?ids=…`) e do livro (`GET /market-prices?marketIds=…`), nunca o cache. A favor toma as ofertas `Against`; contra toma as ofertas `For`; `amount` é a stake do apostador a favor. Sem jogo ligado ao evento, sem preço, sem quantidade, com o mercado suspenso ou em outra moeda, ou com a leitura falha, a ordem simulada é recusada (`BetdexProvider.getMarketData`).

Preços com mais de 5 s, ou sem horário confiável, não valem: a ordem simulada é recusada. Com o mercado `InPlay`, a ordem espera o atraso publicado (`inPlayDelay`, em segundos) e casa com os preços lidos depois dele. Um atraso ilegível ou acima de 30 s faz a ordem simulada ser recusada. Se o atraso não vier na resposta ao vivo, ele não é simulado e a ordem avisa.

A cada 10 s o `SettlementService.refreshBetdexOrders` atualiza as ordens abertas (UNMATCHED, PENDING, ACCEPTED) e cancela o que passou da duração.

## Dicas CSV e mapeamento Betfair → BetDEX

As dicas usam mercados no formato Betfair. Em **Configurações → BetDEX → Mapeamento de mercados (dicas CSV)** o usuário liga cada mercado Betfair ao mercado BetDEX. Persistência: `AppSettings.betfairToBetdexMarketMap`. Sem mapeamento explícito, vale a mesma chave quando ela existe no catálogo BetDEX (botão **Preencher iguais**).

Arquivos: `src/tips/betfairBetdexMarketMap.ts`, `src/tips/mapTipMarket.ts` (`tipMarketMapFor`).

## O que não fazer

- Não chamar a API sem `User-Agent` (o CloudFront recusa).
- Não tratar `Matched` como liquidado: só `Won`/`Lost`/`Half*`/`Push`/`Voided` encerram a aposta.
- Não liquidar aposta real da BetDEX por placar local.
- Não misturar stake BRL/USDT/USDC na UI.
- Não avaliar jogos sem link BetDEX na Futodds.
