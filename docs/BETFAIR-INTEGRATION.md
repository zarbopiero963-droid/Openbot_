# Integração Betfair

Como o OpenBot entra na Exchange. Visão geral do produto: [GUIA.md](GUIA.md).

## Modelo

O app não usa usuário e senha da API Betfair. Ele abre o **Google Chrome já instalado** (Puppeteer Core), com perfil em `%APPDATA%/openbot/chrome-betfair-profile`.

O usuário salva e-mail e senha no próprio Chrome. No login, o OpenBot espera o autofill e envia o formulário da página oficial (`identitysso`). A senha não é gravada pelo app.

Com a sessão ativa, saldo, mercados e ordens são `fetch` feitos **dentro dessa página**, com os cookies do Chrome. As URLs ficam em `src/betfair/betfairApiEndpoints.ts`. O executor é `src/betfair/BetfairApiExecutor.ts`.

Site padrão: `https://www.betfair.bet.br/exchange/plus/` (`src/betfair/betfairSite.ts`). Em Configurações dá para escolher `betfair.com`. Com essa opção, login, navegação e chamadas de API usam hosts `*.betfair.com`.

```
Barra superior "Fazer login"
        │
        ▼
BetfairLoginService → externalChrome (Chrome visível)
        │
        ▼
cookies sincronizados para a partição Electron persist:betfair
        │
        ▼
BetfairProvider / BetfairApiExecutor (leitura e placeOrders)
```

Há um `BrowserView` antigo no `BrowserManager`. O fluxo de login e de apostas que importa é o Chrome externo.

## Sessão

Estados: `disconnected`, `connecting`, `connected`, `expired`, `error`.

- Na abertura, o app tenta restaurar cookies. Se a Exchange abrir logada, não pede login.
- Se aparecer o modal “A sessão expirou”, a sessão deixa de valer.
- Login automático (fechar o modal e entrar de novo) só acontece com o **bot ligado**, ou no clique em **Iniciar bot**.
- **Parar bot** desliga esse relogin.
- **Desconectar** limpa a sessão e não entra de novo sozinho.

Arquivos: `BrowserManager.ts`, `BetfairLoginService.ts`, `pageSessionCheck.ts`, `externalChrome.ts`.

Intervalo de verificação com o poll ativo: 20s. Nova tentativa automática de login: no mínimo 2 minutos depois da anterior.

## Ordem

`PlaceBetRequest` (`src/types`): `marketId`, `selectionId`, `side` (`BACK` | `LAY`), `odds`, `stake`.

Antes do envio:

1. a odd entra na escada Betfair (`snapToOddsLadder`);
2. ticks em desvantagem movem BACK para baixo e LAY para cima;
3. o stake da estratégia já é inteiro.

`SIMULATION` não chama `placeBet`. O `ExecutionEngine` só grava a linha local.

Se a Betfair recusar, a mensagem fica no histórico (`status_message`). Status acompanhados incluem aceita, pendente, não casada (`UNMATCHED`) e liquidadas.

### Envio único e resultado incerto (RC-H01)

Cada ordem é transmitida **no máximo uma vez** que possa ter sido executada.

- **Transporte:** um único transporte é escolhido antes do envio. Em ordem de prioridade: Chrome externo, página do exchange, partição Electron. Uma POST de ordem nunca passa a outro transporte. As leituras (`fetchWithSession`) mantêm o fallback de transporte.
- **Endpoints (site BR):**
  - a cadeia de endpoints para no primeiro resultado que não prove a não execução;
  - o endpoint seguinte só é tentado se a tentativa atual for **JSON-RPC** e a Betfair respondeu (status HTTP recebido) com erro de protocolo JSON-RPC 2.0 para todas as chamadas da resposta: `-32700` parse error, `-32600` invalid request ou `-32601` method not found. Pela especificação JSON-RPC 2.0, esses erros significam que a chamada não foi executada. Em um endpoint REST (`etx-placeOrders-rest`, `ero-global-placeOrders`) nenhuma resposta prova a não execução: a cadeia para ali;
  - o mesmo `customerRef` é usado em todas as tentativas.
- **`customerRef`:** é o `clientReference` estável do `ExecutionEngine`, com no máximo 32 caracteres `[A-Za-z0-9_-]`. Sem uma referência válida, a ordem não é enviada (`NOT_SENT CLIENT_REFERENCE_INVALID`). Não há mais fallback `Date.now()`.

Erros **antes do envio**, certos (REJECTED com evidência `NOT_SENT`):
- sessão indisponível;
- stake inválida;
- `clientReference` ausente ou inválida;
- todos os endpoints com erro de protocolo JSON-RPC (`ENDPOINT_NOT_EXECUTED`).

Erros **depois do envio** (incertos):
- timeout;
- resposta perdida;
- erro de rede;
- HTTP 4xx/5xx;
- corpo vazio ou não interpretável;
- erro JSON-RPC de negócio;
- recusa de negócio explícita com HTTP 200 (`status: FAILURE` com `errorCode`, por exemplo `INSUFFICIENT_FUNDS` ou `MARKET_SUSPENDED`). Enquanto nenhum código estiver na tabela de recusas certas do RC-G01, a exposição fica retida até a reconciliação (FU-G01-M);
- lote misto.

Todos ficam `UNKNOWN`, sem novo envio. Uma resposta `SUCCESS` **sem betId** fica `PENDING` (nunca `ACCEPTED`/`UNMATCHED`). Dados de correspondência lidos da posição do mercado só são usados se o `betId` for o mesmo da ordem.

**Limite conhecido (site BR):** se o primeiro endpoint BR responder com algo diferente de um erro de protocolo JSON-RPC (por exemplo um 404 HTML), todas as ordens BR ficam `UNKNOWN` e nunca chegam a um endpoint seguinte que funcione. É a escolha fail-closed. Deve ser verificado quando houver evidência autorizada (RC-P01/RC-P02).

**Busca por `customerRef`:** não há endpoint verificado na documentação oficial (HTTP 403 em 19/12/2026) nem no código. Por isso `BetfairProvider` não implementa `findOrdersByClientReference`. A reconciliação mantém `UNKNOWN` (fail-closed; o operador resolve em **Histórico → Ordens a verificar**, com o número da aposta ou uma declaração motivada, RC-R02) e o bot não reenvia.

## Mercados

O catálogo de nomes (1x2, over/under, escanteios, mercados variáveis pelo placar) está em `src/betfair/betfairMarketCatalog.ts` e `dynamicScoreMarket.ts`.

A UI só oferece o que esse catálogo lista. Mercado novo = entrada no catálogo + teste em `tests/betfair`.

## Modo aprendizado

Em **Configurações**. Grava as chamadas de rede do mesmo Chrome (CDP), com corpo mascarado.

1. Iniciar gravação (Chrome).
2. Navegar, abrir mercado ou enviar uma aposta manual pequena.
3. Parar e exportar JSON.

Arquivos em `%APPDATA%/openbot/diagnostics`. Implementação: `BetfairNetworkRecorder.ts` e `externalChrome.startNetworkCapture`.

`BROWSER_NETWORK_DEBUG` no `.env` é um log mais antigo (URL e status), separado dessa gravação.

## O que não fazer

- Não guardar senha ou e-mail Betfair no OpenBot.
- Não contornar CAPTCHA, 2FA ou verificação de localização: o usuário resolve no Chrome.
- Não duplicar ordem real se a resposta não chegou. Consultar apostas abertas antes de tentar de novo.
- Não inventar URL de `placeOrders`. Se a Betfair mudar o contrato, gravar de novo no modo aprendizado e ajustar `betfairApiEndpoints.ts` / `BetfairApiExecutor.ts` com o que foi capturado.
