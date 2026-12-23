# Guia do OpenBot

Documento de referência para quem for usar, operar ou **personalizar** o OpenBot com um assistente de código (Cursor, Claude, Gemini ou outro).

Leia este arquivo antes de alterar o código. A arquitetura detalhada está em [ARCHITECTURE.md](ARCHITECTURE.md). Casas: [BETFAIR-INTEGRATION.md](BETFAIR-INTEGRATION.md), [MAGIC-MARKETS-INTEGRATION.md](MAGIC-MARKETS-INTEGRATION.md), [BETDEX-INTEGRATION.md](BETDEX-INTEGRATION.md), [FOURCASTERS-INTEGRATION.md](FOURCASTERS-INTEGRATION.md) e [BETIONAL-INTEGRATION.md](BETIONAL-INTEGRATION.md).

## O que o software faz

O OpenBot é um aplicativo desktop (Electron + React + TypeScript) para futebol em casas isoladas: **Betfair Exchange**, **Magic Markets**, **BetDEX**, **4casters**, **Golazo** (white-label da 4casters) e **Betional**.

1. Na abertura, o usuário escolhe a **casa** (Betfair, Magic, BetDEX, 4casters, Golazo ou Betional). Dados de estratégias, histórico e dicas não se misturam.
2. Informa o **token Futodds** em Configurações (feed de jogos). Na Magic, também a **chave de API**; na BetDEX, **Wallet ID + API Key**; na 4casters e na Golazo, **API Key**.
3. Define **estratégias** (mercado, seleção, BACK/LAY, stake, faixa de odd, filtros; na Magic, na BetDEX e na 4casters: modo de ordem e duração).
4. Com o bot **iniciado**, a cada ciclo o app avalia as estratégias e, se passar no risco, registra uma aposta.
5. Em **Simulação** a aposta fica só no banco local. Em **Real**: Betfair via Chrome, Magic via REST (`X-Api-Key`, stake em USDT), BetDEX via REST (sessão por Wallet ID + API Key, stake em USDC), 4casters via REST (API Key em `Authorization`, stake em USD), Betional via sessão do Chrome (stake em USD, mínimo US$ 1).

Na Betfair e na Betional o OpenBot **não pede e não grava** a senha: usa o gerenciador de senhas do Chrome.

## Como pedir uma personalização a uma IA

Cole este guia (ou aponte o arquivo) e descreva a mudança em uma frase. Peça para a IA:

- alterar só os arquivos listados na seção “Onde mudar o quê”;
- manter simulação e modo real separados;
- não inventar endpoint, payload ou campo que não exista no código;
- rodar `npm test` e `npm run typecheck` depois da mudança;
- não commitar `.env`, banco, perfil do Chrome nem token.

Exemplo de pedido:

> Leia `docs/GUIA.md`. Quero que o stake mínimo da estratégia seja 2 em vez de 1. Não mude o fluxo de login.

## Stack

| Peça | Uso |
|------|-----|
| Electron 34 + electron-vite | Processo principal, janela, IPC |
| React 19 | Interface em `src/ui` |
| TypeScript | Todo o código |
| Puppeteer Core | Controla o **Google Chrome instalado** (não é Chromium embutido nem Playwright) |
| sql.js | SQLite em memória/arquivo, sem módulo nativo |
| Vitest | Testes em `tests/` |

Aliases de import (ver `electron.vite.config.ts`): `@api`, `@auth`, `@betfair`, `@browser`, `@config`, `@execution`, `@futodds`, `@logging`, `@magicmarkets`, `@betdex`, `@fourcasters`, `@telegram`, `@storage`, `@strategies`, `@tips`, `@bolt-types`.

Dados locais: `%APPDATA%/openbot` (token Futodds, chave Magic, credenciais BetDEX, 4casters e Golazo, token do bot Telegram, `openbot.db`, perfil `chrome-betfair-profile`, diagnósticos). Isso **não** vai para o Git.

## Mapa do código

```
src/main          janela Electron e IPC
src/preload       ponte window.boltAPI
src/ui            telas React
src/api           AppOrchestrator (ciclo de vida) e BotEngine (ciclo de aposta)
src/auth          token Futodds
src/secrets       arquivo único das credenciais, credenciais no início, máscara dos logs
src/futodds       HTTP, normalização e cache de jogos
src/strategies    regras, campos de filtro, stake, odd de entrada
src/execution     risco, envio, liquidação
src/betfair       catálogo de mercados, escada de odds, chamadas da Exchange
src/magicmarkets  API Magic, catálogo, bet_type, liquidação
src/betdex        API BetDEX, catálogo, mercados/outcomes, status de ordem
src/fourcasters   API 4casters/Golazo (marcas em brands.ts), catálogo, livro/odds americanas, status de ordem
src/telegram      alerta de aposta no Telegram (token, template, envio)
src/browser       Chrome, login Betfair, sessão, modo aprendizado
src/schema        campos esperados nas respostas das casas e bloqueio se mudarem
src/tips          CSV de dicas + mapas Betfair→Magic, Betfair→BetDEX e Betfair→4casters
src/storage       SQLite e migrations (dados por casa)
src/types         contratos compartilhados
```

A interface fala com o processo principal só por `window.boltAPI` (`src/preload/index.ts` e `src/main/ipc.ts`).

## Telas

| Menu | Arquivo | Função |
|------|---------|--------|
| Dashboard | `src/ui/pages/DashboardPage.tsx` | Status, saldo, estratégias ativas, jogos |
| Estratégias | `src/ui/pages/StrategiesPage.tsx` | Criar e editar regras |
| Gerenciar Dicas | `src/ui/pages/TipsPage.tsx` | Fontes CSV |
| Histórico | `src/ui/pages/HistoryPage.tsx` | Apostas; o botão «Eventos» mostra a história de cada ordem (somente leitura) e o painel «Ordens a verificar» resolve as incertas |
| Logs | `src/ui/pages/LogsPage.tsx` | Mensagens do app |
| Configurações | `src/ui/pages/SettingsPage.tsx` | Token Futodds; alertas Telegram; Betfair (site, aprendizado), Magic (chave API + mapa de mercados) BetDEX (Wallet ID + API Key + mapa de mercados) ou 4casters/Golazo (API Key + mapa de mercados) |

Escolha de casa: `src/ui/pages/HousePicker.tsx`. Login Betfair: painel na barra (`BetfairSessionPanel`). Login Betional: painel próprio na barra (`BetionalSessionPanel`), com perfil Chrome separado. Na Magic, na BetDEX, na 4casters e na Golazo não há Chrome.

Botões **Iniciar bot** / **Parar bot** e **Simulação** / **Real** ficam na barra superior (`src/ui/components/Layout.tsx`).

## Ciclo quando o bot está ligado

O polling ao vivo da Futodds **só roda com o bot iniciado** (`BotEngine.start` → `FutoddsClient.startPolling`, intervalo padrão 60s). Com o bot parado, o minuto na Dashboard pode ficar no último valor recebido.

```
Futodds live
  → FutoddsClient normaliza em Game
  → (Magic/BetDEX/4casters: só jogos com link da casa)
  → StrategyEngine gera Signal (não aposta)
  → RiskManager aprova ou rejeita
  → ExecutionEngine
       SIMULATION: grava no SQLite
       REAL: getActiveProvider().placeBet
             Betfair → Chrome | Magic, BetDEX, 4casters e Golazo → REST
```

Jogos futuros vêm de outro endpoint e são atualizados cerca de 1 vez por hora, mesmo sem o bot (`startUpcomingCatalog`).

Na Betfair: antes de ligar o bot, se a sessão estiver expirada, o app tenta login automático no Chrome. Com o bot desligado, sessão expirada **não** dispara login.

## Onde mudar o quê

| Objetivo | Onde olhar primeiro |
|----------|---------------------|
| Novo filtro de jogo (minuto, escanteio, xG…) | `src/strategies/strategyFieldCatalog.ts` e `conditionEvaluator.ts` |
| Mercado ou seleção Betfair | `src/betfair/betfairMarketCatalog.ts` |
| Mercado ou seleção Magic | `src/magicmarkets/magicMarketCatalog.ts` e `MagicBetType.ts` |
| Mercado que depende do placar (Over dinâmico) | `src/betfair/dynamicScoreMarket.ts` |
| Mercado ou seleção BetDEX | `src/betdex/betdexMarketCatalog.ts` e `betdexMarkets.ts` |
| Mercado ou seleção 4casters | `src/fourcasters/fourcastersMarketCatalog.ts` e `fourcastersMarkets.ts` |
| Mapa dicas Betfair → Magic | `src/tips/betfairMagicMarketMap.ts` e Configurações |
| Mapa dicas Betfair → BetDEX | `src/tips/betfairBetdexMarketMap.ts` e Configurações |
| Mapa dicas Betfair → 4casters | `src/tips/betfairFourcastersMarketMap.ts` e Configurações |
| Stake (hoje: inteiro, mínimo 1) | `src/strategies/stakeCalculator.ts` e o campo em `StrategiesPage.tsx` |
| Faixa de odd e ticks em desvantagem | `src/strategies/resolveEntryOdds.ts` e `src/betfair/betfairOddsLadder.ts` |
| Modo/duração de ordem Magic, BetDEX e 4casters | `src/strategies/orderExecutionOptions.ts` |
| Limites (stake máx., exposição, limite diário, simultâneas) | `src/execution/RiskManager.ts` e settings em `src/config/index.ts` |
| Quando a aposta é enviada ou simulada | `src/execution/ExecutionEngine.ts` |
| Liquidação Magic | `src/execution/SettlementService.ts`, `src/magicmarkets/magicSettlement.ts` |
| Liquidação BetDEX | `src/execution/SettlementService.ts`, `src/betdex/betdexOrderStatus.ts` |
| Liquidação 4casters | `src/execution/SettlementService.ts`, `src/fourcasters/fourcastersOrderStatus.ts` |
| URL ou corpo das chamadas Betfair | `src/betfair/betfairApiEndpoints.ts` e `BetfairApiExecutor.ts` |
| REST Magic | `src/magicmarkets/MagicApi.ts` |
| REST BetDEX | `src/betdex/BetdexApi.ts` |
| REST 4casters | `src/fourcasters/FourcastersApi.ts` |
| Login Betfair / sessão / Chrome | `src/browser/externalChrome.ts`, `BetfairLoginService.ts`, `BrowserManager.ts` |
| Chave API Magic | `src/magicmarkets/MagicApiKeyStore.ts` |
| Credenciais BetDEX | `src/betdex/BetdexCredentialStore.ts` |
| Credenciais 4casters | `src/fourcasters/FourcastersCredentialStore.ts` |
| Endpoint ou intervalo Futodds | `.env` e `src/config/index.ts` |
| Formato do CSV de dicas | `src/tips/parseValuebetCsv.ts` |
| Colunas do banco | `src/storage/migrations.ts` (não edite histórico já aplicado; acrescente migration nova) |
| Textos e layout | `src/ui/pages` e o CSS ao lado |

Prefira `BettingProvider` / `getActiveProvider()` a espalhar `if (bookmaker === …)` pela UI.

## Estratégias

Uma estratégia guarda:

- mercado e seleção (catálogo Betfair, Magic, BetDEX ou 4casters, conforme a casa);
- lado BACK ou LAY;
- stake **fixo inteiro** (Betfair em BRL da conta; Magic em USDT; BetDEX em USDC; 4casters em USD). Valor quebrado é arredondado;
- odd mínima e máxima;
- ticks em desvantagem (Betfair): BACK desce na escada, LAY sobe;
- na Magic, na BetDEX e na 4casters: `exchangeMode` e `orderDurationSeconds` (só a Magic tem o modo "Oculta");
- condições Futodds (todas precisam ser verdadeiras);
- opcional: só entrar se existir dica ativa (`useImportedTips` / mercado da dica).

Estratégia nova começa com minuto entre 10 e 80, gols da casa = 0 e gols do visitante = 0. Isso está em `emptyStrategy()` em `StrategiesPage.tsx`.

A escada de odds da Betfair está em `betfairOddsLadder.ts`. Na Magic a odd segue o tick da própria API. A BetDEX usa a mesma escada da Betfair. A 4casters usa odds americanas inteiras, convertidas para decimal no OpenBot.

## Dicas (CSV)

Em **Gerenciar Dicas** o usuário cola a URL de um CSV. Não há endpoint de dicas fixo no código.

Se a URL tiver um token, ele não vai para o banco: fica criptografado em arquivo separado ou, sem chaveiro no sistema, só em memória ([CREDENCIAIS.md](CREDENCIAIS.md)).

Colunas obrigatórias: `Provider`, `MarketType`, `SelectionName`, `EventId`. `Price` e lado são opcionais. O `MarketType` segue o vocabulário **Betfair**.

Identidade da dica: `provider:eventId:marketType:selectionName`.

Nas casas **Magic**, **BetDEX** e **4casters**, configure o mapeamento Betfair→casa em Configurações (nomes oficiais dos catálogos). Detalhes: [MAGIC-MARKETS-INTEGRATION.md](MAGIC-MARKETS-INTEGRATION.md) , [BETDEX-INTEGRATION.md](BETDEX-INTEGRATION.md) e [FOURCASTERS-INTEGRATION.md](FOURCASTERS-INTEGRATION.md).

## Futodds

| Uso | Variável | Padrão |
|-----|----------|--------|
| Auth + jogos ao vivo | `FUTODDS_API_ENDPOINT` | `https://csv.futodds.com/functions/v1/matches-betfair-live` |
| Jogos futuros | `FUTODDS_UPCOMING_ENDPOINT` | `https://csv.futodds.com/functions/v1/matches-betfair-upcoming` |

O token vai no cabeçalho `Authorization: Bearer`. Ele é digitado em Configurações e cifrado pelo sistema (`src/auth/SecureTokenStore.ts`); sem uma proteção confiável não é gravado: veja [CREDENCIAIS.md](CREDENCIAIS.md). Não coloque o token no `.env` nem no repositório. O app abre sem token; sem ele, o bot não inicia.

## Betfair

Site padrão: `https://www.betfair.bet.br/exchange/plus/`. Em Configurações o usuário pode trocar para `https://www.betfair.com/exchange/plus/`. A escolha vale para o Chrome, o login e as APIs.

Ordens, saldo e mercados são chamados **de dentro da página do Chrome** (cookies da sessão), não com usuário/senha da API. Lista de URLs: `src/betfair/betfairApiEndpoints.ts`.

Modo aprendizado (Configurações; também na Betional e na 96EX) grava essas chamadas via CDP no mesmo Chrome, com senha, token, cookie e dados da conta mascarados. Arquivos em `%APPDATA%/openbot/diagnostics`: no máximo 10, por 14 dias. Detalhes em `BETFAIR-INTEGRATION.md`.

## Magic Markets

Chave API: no site [magicmarkets.com](https://magicmarkets.com) → **Settings → API** → **Add API Key** (o valor aparece só uma vez). Cole em **Configurações** no OpenBot. Passo a passo: [MAGIC-MARKETS-INTEGRATION.md](MAGIC-MARKETS-INTEGRATION.md#como-obter-a-chave-da-api).

REST em `https://magicmarkets.com/v2/`. Catálogo e `bet_type` em `src/magicmarkets`. Liquidação: `done` = matched; SETTLED só com P/L final / placar / `reconciled`. A aposta contra (LAY) funciona só na simulação: em REAL a ordem não é enviada.

## BetDEX

Credenciais: em [betdex.com](https://www.betdex.com) → saldo → **API** → **Generate** (exige verificação básica da conta). Copie o **Wallet ID** e a **API Key** e cole em **Configurações** no OpenBot. Passo a passo: [BETDEX-INTEGRATION.md](BETDEX-INTEGRATION.md#como-obter-o-wallet-id-e-a-api-key).

REST em `https://prod.api.btdx.io`. O event id vem do link `links.betdex` da Futodds. Aposta real liquida só pelo status da ordem e pelo P/L dos trades, com 1% de comissão sobre o lucro.

## 4casters

Credenciais: a **API Key** da conta em [4casters.io](https://4casters.io) (Minha Conta → Segurança → API Keys), informada em **Configurações** no OpenBot. Fica criptografada; só o Key ID público aparece na tela. Credenciais antigas (usuário e senha) já gravadas continuam funcionando até serem trocadas pela chave. Detalhes: [FOURCASTERS-INTEGRATION.md](FOURCASTERS-INTEGRATION.md).

REST em `https://api.4casters.io`. O jogo vem do link da 4casters no endpoint de links da Futodds. Odds americanas; "contra" vira a favor do lado oposto (ou `no` no 1x2). Aposta real liquida pelo `result` das linhas liquidadas, já com a comissão descontada.

Limites que o usuário precisa conhecer (detalhes e tabela em [FOURCASTERS-INTEGRATION.md](FOURCASTERS-INTEGRATION.md#saldo-mínimos-e-comissão-leia-antes-de-definir-a-stake)):

- **Saldo livre:** o OpenBot usa o saldo da conta menos as apostas em aberto; o site mostra sem descontar.
- **Mínimo no livro:** quem tomar a ordem precisa arriscar pelo menos US$ 10 (a favor: stake × (odd − 1); contra: a stake). Abaixo disso, "tomar e deixar" vira "só tomar".
- **Só tomar** aceita valores pequenos. **Comissão** de 1% para quem toma liquidez.
- Valores em `src/fourcasters/fourcastersLimits.ts`; o aviso na tela de estratégias usa as mesmas funções. Se a 4casters mudar o mínimo, altere só esse arquivo.

## Golazo

A [Golazo](https://golazo44.com) é a 4casters com outra marca: mesma API, mesmos jogos e as mesmas regras acima. No OpenBot é uma casa à parte, com estratégias, histórico, dicas e credenciais próprios (API Key da Golazo). Só muda o link do jogo (`golazo44.com/exchange-single/<id>`). Marcas em `src/fourcasters/brands.ts`; detalhes em [FOURCASTERS-INTEGRATION.md](FOURCASTERS-INTEGRATION.md#golazo-white-label-da-4casters).

## Telegram

Em **Configurações → Telegram** dá para ativar um alerta sempre que o bot **registra** uma aposta (simulação ou real aceita/unmatched). Informe o token do bot (BotFather), o chat id e o modelo da mensagem com placeholders (`{{modo}}`, `{{casa}}`, `{{evento}}`, `{{mercado}}`, `{{selecao}}`, `{{lado}}`, `{{odd}}`, `{{stake}}`, `{{moeda}}`, `{{estrategia}}`, `{{status}}`, `{{horario}}`, `{{betId}}`).

O token fica criptografado (`telegram_bot_token.enc`; regras em [CREDENCIAIS.md](CREDENCIAIS.md)); chat id e template ficam nas settings da casa ativa. Falha no Telegram não impede a aposta. Código em `src/telegram`.

## Banco

SQLite via sql.js. Arquivo: `%APPDATA%/openbot/openbot.db`.

Tabelas principais: `strategies`, `strategy_conditions`, `events`, `bets`, `logs`, `settings`, `tip_sources`, `tips` — várias com coluna `bookmaker`. O schema cresce em `src/storage/migrations.ts`.

## Cópias de segurança e registros

Tudo fica na pasta de dados do OpenBot (`%APPDATA%/openbot` no Windows, `~/.config/openbot` no Linux) e aparece em **Configurações → Cópias de segurança e registros**.

- **Cópias** (`backups/`): uma automática por dia, com o OpenBot aberto, e quando você pedir. Ficam as 7 automáticas mais recentes; as outras nunca são apagadas, e com o kill switch ativo nada é apagado. Elas estão no mesmo disco: para se proteger de uma falha do disco, copie a pasta para outro lugar.
- **Restaurar:** pare o bot, escolha a cópia e digite `RESTAURAR`. O OpenBot fecha e a troca é feita quando você abrir de novo. Antes dela, os dados atuais são copiados. Depois, o kill switch fica ativo e o LIVE desativado: ordens feitas após a cópia não aparecem mais, mesmo que ainda estejam abertas na casa. Confira na casa antes de desativar o kill switch.
- **Banco apagado ou danificado:** com o OpenBot aberto, os dados em memória são salvos em `backups/` e o kill switch é ativado. Se o arquivo sumir com o OpenBot fechado, ele abre com um banco vazio, o kill switch ativo e um aviso: restaure uma cópia.
- **Registros** (`logs/`): no máximo 5 arquivos de 10 MB, sem credenciais. O mais recente é `openbot.log`.

## Regras que a personalização deve preservar

- Não armazenar senha Betfair nem expor a chave Magic, a API Key BetDEX, a API Key ou senha 4casters ou o token do bot Telegram em log.
- Não contornar CAPTCHA, 2FA ou bloqueio da Betfair.
- Não reenviar uma ordem real se a resposta anterior não chegou. A chave de duplicidade é `strategyId:eventId:marketId`.
- Modo real pede confirmação na interface.
- Logs passam por `maskSensitiveData` em `src/logging/index.ts`.
- O motor de estratégia não chama a casa para apostar. Quem envia é o `ExecutionEngine` via `BettingProvider`.
- Não misturar dados entre casas: respeitar `bookmaker` no storage.

## Verificar uma mudança

```bash
npm test
npm run typecheck
npm run dev
```

Testes úteis: `tests/strategies`, `tests/betfair`, `tests/magicmarkets`, `tests/betdex`, `tests/fourcasters`, `tests/telegram`, `tests/execution`, `tests/tips`, `tests/futodds`.

## O que este repositório não é

- Não é a API oficial Betfair (certificado / app key de desenvolvedor). Usa a sessão web.
- Não atualiza o placar sozinho com o bot parado.
- Não garante que a casa aceite a ordem. Rejeição fica em `status_message` no histórico.
- A documentação antiga que citar só Betfair sem Magic, Playwright, `better-sqlite3`, `keytar` ou “aba Betfair no menu” está desatualizada. Vale o que está neste guia e no código.
