# Integração 4casters

Como o OpenBot opera na 4casters. Visão geral do produto: [GUIA.md](GUIA.md). Outras casas: [BETFAIR-INTEGRATION.md](BETFAIR-INTEGRATION.md), [MAGIC-MARKETS-INTEGRATION.md](MAGIC-MARKETS-INTEGRATION.md), [BETDEX-INTEGRATION.md](BETDEX-INTEGRATION.md).

## Modelo

A 4casters é uma **casa separada**, escolhida no `HousePicker` como as outras. Estratégias, histórico, dicas e settings ficam isolados por `bookmaker = 'fourcasters'` no SQLite. Só futebol, nos mercados principais.

Autenticação: **API Key** da conta ([docs.4casters.io/pages/rest/api-keys](https://docs.4casters.io/pages/rest/api-keys.md)). A chave (`4ck_<Key ID>_<segredo>`) é gerada no site em Minha Conta → Segurança → API Keys, aparece uma única vez e vai crua no cabeçalho `Authorization` de cada chamada (sem login, sem token, sem `X-Auth-Token`). A chave fica criptografada com `safeStorage` em `fourcasters_credentials.enc` (`src/fourcasters/FourcastersCredentialStore.ts`), **não** no `.env`; a tela mostra só o Key ID público (`4ck_XXXXXXXX`). Armazenamento: [CREDENCIAIS.md](CREDENCIAIS.md).

Chave recusada (401/403) não é repetida nem gera login: o erro é traduzido — `InvalidCredentials` (inválida, malformada ou revogada), `ApiKeyExpired`, `ApiKeyIpNotAllowed`, `AccountFrozen`, `LoginSessionRequired`. A chave pode ter validade (nunca, 30, 90 ou 365 dias) e lista de IPs permitidos, definidas na conta.

Legado: um arquivo de credenciais gravado por versões anteriores (usuário + senha + token) continua sendo lido e usado como antes (`POST /user/login`, `Authorization: Bearer`, rotação por `X-Auth-Token`, novo login em 401 no máximo uma vez por minuto) até ser substituído por uma API Key. A tela não aceita mais usuário e senha novos.

REST base: `https://api.4casters.io` (`FOURCASTERS_API_BASE` em `src/fourcasters/types.ts`). Documentação oficial: [docs.4casters.io](https://docs.4casters.io/).

```
Configurações → API Key
        │
        ▼
FourcastersApi (REST, API Key) ← FourcastersProvider (BettingProvider)
        │
        ▼
getSingleOrderbook → POST /session/v3/place → getBetByUserReference
```

Não usa Chrome. Stake e P/L são em **dólar (USD)**. O saldo é o saldo livre (`availableBalance`), explicado em [Saldo, mínimos e comissão](#saldo-mínimos-e-comissão-leia-antes-de-definir-a-stake).

## Como configurar

1. Casa **4casters** → **Configurações** → cole a API Key → **Verificar e salvar**. O app lê a conta (`GET /user/getMe`) com a chave e só grava se a 4casters aceitar; se falhar, mantém as credenciais anteriores.
2. A própria 4casters recomenda uma conta só para o bot.

Erros de login legado traduzidos: credenciais inválidas (400/401), conta bloqueada (403), desafio humano no site (428) e excesso de tentativas (429).

## Golazo (white-label da 4casters)

A [Golazo](https://golazo44.com) é a mesma plataforma com outra marca. O site dela chama a mesma API (`https://api.4casters.io`), com o mesmo login, os mesmos jogos (mesmo id) e as mesmas regras de saldo, mínimo e comissão. Testado em 25/10/2026: a conta de teste entrou pela Golazo com login novo e mostrou o mesmo saldo e o mesmo livro. Com API Key, a chave da Golazo é gerada na conta Golazo (golazo44.com) e enviada à mesma API; a autenticação por API Key na Golazo **não** foi verificada com conta real (só testes com mocks).

No OpenBot a Golazo é uma **casa separada** (`bookmaker = 'golazo'`), escolhida no `HousePicker`. Ela tem estratégias, histórico, dicas, mapa Betfair → casa e credenciais próprios (`golazo_credentials.enc`). O código é o mesmo módulo `src/fourcasters`, parametrizado pela marca em `src/fourcasters/brands.ts`. O que muda é só o rótulo nas mensagens e o link do jogo (`https://golazo44.com/exchange-single/<id>`). Links da Futodds com domínio `golazo44.com` também são aceitos.

Tudo o que está neste documento vale para as duas casas; onde estiver escrito "4casters", leia também "Golazo".

## Saldo, mínimos e comissão (leia antes de definir a stake)

Regras testadas com dinheiro real em 25/10/2026. Os valores ficam em `src/fourcasters/fourcastersLimits.ts`.

| Regra | O que significa para a estratégia |
|-------|-----------------------------------|
| **Saldo livre** | O site mostra o saldo sem descontar as apostas em aberto (`displayBalance`). O OpenBot usa `displayBalance + liability + creditLimit`, ou seja, o que realmente sobra para apostar. Ordem ainda não casada não reserva saldo. |
| **Mínimo para deixar no livro: US$ 10 do outro lado** | Quem for tomar a sua ordem precisa arriscar pelo menos US$ 10. A favor: `stake × (odd − 1) ≥ 10`. Contra: `stake ≥ 10`. |
| **Abaixo do mínimo** | No modo "tomar e deixar", o bot envia como "só tomar" na mesma odd: casa o que existir na hora e o restante não fica anunciado. Sem isso a 4casters recusaria a ordem inteira (`rejected_order_too_small`). Se mesmo assim chegar essa recusa, o bot **não reenvia**: a ordem fica UNKNOWN até a reconciliação (RC-H04). |
| **Só tomar** | Aceita valores pequenos (US$ 0,50 testado). |
| **Comissão de 1%** | Paga por quem toma liquidez. No place, `risk` vem um pouco acima do `bet` e `win` já vem descontado (`winWithoutCommission` é o bruto). O resultado no histórico já vem líquido. |

Stake mínima a favor para a ordem poder ficar no livro, pela odd mínima da estratégia:

| Odd mínima | Stake mínima |
|-----------:|-------------:|
| 1,50 | US$ 20 |
| 1,80 | US$ 13 |
| 2,00 | US$ 10 |
| 3,00 | US$ 5 |
| 6,00 | US$ 2 |

No contra a stake mínima é sempre US$ 10.

Onde o usuário vê isso no app:

- **Estratégias** → "Stake e odds": resumo das regras e um aviso em destaque quando a stake ou a odd mínima não alcança o mínimo do livro, já com a stake sugerida.
- **Configurações** → 4casters: quadro com as regras acima.
- **Dashboard**: o card mostra "Saldo livre".
- **Escolha da casa**: o cartão da 4casters cita o mínimo de US$ 10.

## Jogo 4casters

O endpoint de links da Futodds devolve, por `fixture_id`, o link da 4casters (`id_4casters` da tabela `fourcasters_brazil`), por exemplo `https://4casters.io/exchange-single/6acbed38b29da91e8f807019`. O último trecho (24 caracteres hex) é o id do jogo principal (`parseFourcastersLink` em `src/futodds/matchesLinks.ts`). O parser aceita os campos `fourcasters`, `4casters` ou `four_casters` e, se nenhum existir, procura qualquer link do domínio `4casters.io`.

Com a casa 4casters ativa, o bot **só avalia jogos com** `fourcastersGameId`.

Estrutura do jogo na 4casters (`GET /exchange/getSingleOrderbook?gameID=`):

| Parte | Uso |
|-------|-----|
| `game` | Jogo principal (pré-jogo). Fecha no apito inicial. |
| `childGames` com liga `*-LIVE` | Mercado ao vivo, outro `gameID`. |
| `childGames` com `periodName = 1H` | 1º tempo (pré-jogo). |
| `propGames` `…BOTH_TEAMS_TO_SCORE` | Ambos marcam (sim/não). |
| `propGames` `…TT-HOME` / `…TT-AWAY` | Total de gols de cada time. |

Os ids locais:

- `marketId`: `4c|<jogo principal>|<mercado>` (ex.: `4c|6acb…|total:FT:2.5`). É o mesmo antes e depois do apito e para a favor/contra, porque é a chave do controle de entradas duplicadas.
- `selectionId`: `<gameID>|<type>|<side>|<market>|<number>`, os campos exatos da ordem.
- `betId`: `<gameID>/<userReference>`, com `userReference = ob-<uuid>`.

Se a 4casters listar casa/visitante ao contrário do Futodds (comparação pelos nomes), o provider inverte os lados e avisa no log uma vez por jogo.

## Catálogo de mercados

Catálogo da UI: `src/fourcasters/fourcastersMarketCatalog.ts`, com as mesmas chaves do catálogo Betfair. A tradução chave → alvo é a mesma da BetDEX (`resolveBetdexTarget`).

| Chave OpenBot | Na 4casters |
|---------------|-------------|
| `MATCH_ODDS`, `HALF_TIME_SCORE` | `moneyline1x2` (`market` = id do time ou `draw`) no jogo principal / 1º tempo |
| `OVER_UNDER_X.5_GOALS`, `..._1ST_HALF` | `total` over/under na linha |
| `OVER_UNDER_{TEAM_A}_X.5_GOALS` (e `TEAM_B`) | `total` no prop `TT-HOME` / `TT-AWAY` |
| `ASIAN_HANDICAP`, `ASIAN_HANDICAP_1ST_HALF` | `spread` (linha do próprio time apostado) |
| `BOTH_TEAMS_TO_SCORE` | `moneyline` no prop sim/não |
| `VAR_*` (placar dinâmico) | resolvido para Mais/Menos do placar atual |

Placar correto não existe na 4casters. **Handicap ao vivo fica bloqueado** até confirmar se a linha conta o placar do jogo inteiro.

## Odds e "contra"

As odds da 4casters são **americanas**. O livro mostra, em cada oferta, a odd de quem toma (`odds`) e quanto dá para arriscar nela (`sumUntaken`). O OpenBot converte para decimal (`src/fourcasters/fourcastersOdds.ts`). Ao enviar, arredonda a odd americana a favor do apostador.

A 4casters não tem lado "contra". O provider traduz:

| OpenBot | Ordem enviada |
|---------|---------------|
| Contra no 1x2 | `side: no` no mesmo resultado |
| Contra Mais X | A favor de Menos X |
| Contra Casa −0,5 | A favor do Visitante +0,5 |
| Contra Ambos marcam Sim | A favor de Não |

No histórico, a aposta contra guarda a odd contra (`D/(D−1)` da odd enviada) e a stake a favor. O valor arriscado na 4casters é a responsabilidade: `stake × (odd contra − 1)`.

## Fluxo de ordem

1. Achar o jogo pelo link Futodds e ler o livro (cache de 5 s; jogos filhos sempre lidos de novo).
2. Escolher o jogo certo (principal, ao vivo, 1º tempo ou prop) e montar a ordem.
3. Conferir a odd na faixa min/máx da estratégia.
4. `POST /session/v3/place` com `orders: [{ gameID, type, side, market?, number?, odds, bet, orderType, expirationMinutes?, userReference }]`. Cada ordem volta em `createdSessions[i]` com `matched[]`, `unmatched` ou `error`.
5. Se a resposta não chegar (rede ou erro 5xx), o provider espera 2 s e procura a ordem pelo `userReference`. Se não conseguir confirmar, a aposta fica como desconhecida, com o `betId` guardado para conferência.

Modos de ordem (na estratégia):

| Modo | Na 4casters |
|------|-------------|
| Tomar e deixar no livro | `limit`; o restante fica aberto até acabar a **duração** e então o bot cancela por `userReference` (há também `expirationMinutes` como rede de segurança) |
| Só tomar liquidez | `fillAndKill` na odd que cobre a stake inteira; o restante é cancelado na hora |

Antes de enviar "tomar e deixar", o provider calcula quanto o outro lado arriscaria (`risk × (odd enviada − 1)`). Abaixo de US$ 10 já envia como "só tomar". Se mesmo assim a 4casters recusar com `rejected_order_too_small`, o bot não reenvia: o valor não está entre os `errorType` documentados e a recusa não garante que nada entrou, então a ordem fica UNKNOWN para reconciliação (RC-H04, DT-007; follow-up FU-H04-E).

Ordens no jogo principal são canceladas pela 4casters no apito inicial; ao vivo é outro jogo. Por isso a opção "Manter / Cancelar ao vivo" não aparece nesta casa. O modo "Oculta" da Magic não existe na 4casters.

Status da ordem → OpenBot (`src/fourcasters/fourcastersOrderStatus.ts`, a partir de `GET /user/getBetByUserReference`):

| 4casters | OpenBot |
|----------|---------|
| Só aberta (`unmatched`) | UNMATCHED |
| Com casamento (`matched`) | ACCEPTED |
| Liquidada (`graded`) | SETTLED |
| Liquidada só com reembolso | VOIDED |
| Cancelada sem casamento | LAPSED |

## Liquidação

Em modo **Real**, o resultado vem só da API: o `result` das linhas liquidadas, que já vem com a comissão descontada (quem toma liquidez paga `commissionCharged` da conta). Não há matemática por placar para apostas reais na 4casters.

Em **Simulação**, vale a liquidação por placar Futodds, como nas outras casas.

## Preços na simulação

A ordem simulada usa sempre uma leitura nova, nunca o cache: `GET /exchange/getSingleOrderbook` do jogo principal diz qual jogo tem o mercado agora (principal, ao vivo, 1º tempo ou prop), e `GET /exchange/v2/getOrderbook?gameID=` dá as ofertas dele (`FourcastersProvider.getMarketData`). Vale para a 4casters e para a Golazo, cada uma com a sua chave.

- `odds` é a odd de quem toma e `sumUntaken` é quanto dá para arriscar. No exemplo oficial, +330 com 1151,04 disponíveis corresponde a uma oferta de 3798,43 (1151,04 × 3,3).
- Contra: a mesma oferta vista do outro lado, com odd `D/(D−1)` e quantidade `risco × (D−1)`.
- Ofertas da própria conta (`createdBy`) e de teste (`mockOrder`) não contam.
- A odd não é arredondada: se a odd do sinal, com duas casas, ficar acima da melhor oferta, a ordem simulada não casa, como a ordem limite real.

A ordem é recusada sem jogo ligado ao Futodds, sem oferta, com o jogo encerrado ou o mercado fechado, com handicap ao vivo ou com a leitura falha.

Preços com mais de 5 s, ou sem horário confiável, não valem: a ordem simulada é recusada. Ao vivo, a ordem espera o atraso publicado (`liveDelayMs`) e casa com os preços lidos depois dele. Se a casa ainda não conhece o atraso (`null`), ou se ele é ilegível ou passa de 30 s, a ordem simulada é recusada. Se o atraso não vier na resposta ao vivo, ele não é simulado e a ordem avisa. Se quem tomar a ordem arriscaria menos de US$ 10, ela vale como "só tomar": o restante não fica no livro.

A cada ciclo o `SettlementService.refreshFourcastersOrders` atualiza as ordens abertas e as recusadas há menos de 24 h (caso a ordem tenha entrado apesar do erro), cancela o que passou da duração e só marca LAPSED depois de 60 s.

## Dicas CSV e mapeamento Betfair → 4casters

Em **Configurações → 4casters → Mapeamento de mercados (dicas CSV)** o usuário liga cada mercado Betfair ao mercado 4casters. Persistência: `AppSettings.betfairToFourcastersMarketMap`. Sem mapeamento explícito, vale a mesma chave quando ela existe no catálogo 4casters.

Arquivos: `src/tips/betfairFourcastersMarketMap.ts`, `src/tips/mapTipMarket.ts` (`tipMarketMapFor`).

## Ainda não confirmado

- Se o handicap ao vivo conta o placar do jogo inteiro (por isso está bloqueado).
- Se o 1º tempo tem 1x2 em todos os jogos.

## O que não fazer

- Não gravar API Key, usuário/senha ou token em arquivo do repositório nem em log; mostrar só o Key ID público.
- Não tratar `matched` como liquidado: só `graded` encerra a aposta.
- Não liquidar aposta real da 4casters por placar local.
- Não colocar o lado ou o jogo da ordem no `marketId` (quebra o controle de duplicadas entre pré-jogo e ao vivo).
- Não avaliar jogos sem link 4casters na Futodds.
