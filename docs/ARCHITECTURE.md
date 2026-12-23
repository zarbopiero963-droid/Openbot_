# Arquitetura OpenBot

Visão técnica do código atual. Para personalizar o app, comece por [GUIA.md](GUIA.md).

## Processos

```
UI React (src/ui)
    │  window.boltAPI
    ▼
Preload (src/preload) ── IPC ── Main (src/main)
                                  │
                                  ▼
                           AppOrchestrator
                                  │
          ┌───────────────┬───────┴────────┬────────────────┐
          ▼               ▼                ▼                ▼
     AuthManager    FutoddsClient    BotEngine         Storage
     (token)        (jogos)          (ciclo)           (sql.js)
                                          │
                          StrategyEngine → RiskManager → ExecutionEngine
                                          │
                                          ▼
                              getActiveProvider()  (BettingProvider)
       ┌──────────────────┬───────────────┴──────┬──────────────────────┐
       ▼                  ▼                      ▼                      ▼
BetfairProvider   MagicMarketsProvider    BetdexProvider         FourcastersProvider    BetionalProvider
(Chrome / sessão) (REST X-Api-Key)        (REST, Wallet ID +     (REST, login usuário +
                                           API Key)               senha, token 30 dias)
```

A UI não acessa Betfair, Magic, BetDEX, 4casters, Futodds nem o banco direto. A casa ativa é escolhida no `HousePicker` e isolada no storage por `bookmaker`.

## Responsabilidade de cada módulo

| Módulo | Pasta | Faz | Não faz |
|--------|-------|-----|---------|
| AppOrchestrator | `src/api` | Sobe o app, login Betfair ao iniciar o bot, settings | Avaliar estratégia |
| BotEngine | `src/api/BotEngine.ts` | Poll ao vivo e um ciclo por resposta | Apostar por conta própria |
| AuthManager | `src/auth` | Valida e guarda o token Futodds | Guardar senha Betfair |
| Secrets | `src/secrets` | Único acesso ao armazenamento das credenciais, credenciais fornecidas no início e máscara dos logs ([CREDENCIAIS.md](CREDENCIAIS.md)) | Gravar sem proteção do sistema |
| FutoddsClient | `src/futodds` | HTTP, normaliza em `Game`, cache live e upcoming | Escolher mercado Betfair |
| StrategyEngine | `src/strategies` | Lê regras e devolve `Signal` | Chamar `placeBet` |
| RiskManager | `src/execution` | Stake, exposição, limite do dia, saldo (só no modo real) | Alterar a odd |
| ExecutionEngine | `src/execution` | Simula ou pede a ordem; evita duplicata | Montar filtro Futodds |
| BetfairProvider | `src/betfair` | Saldo, mercado, seleção, ordem (casa Betfair) | Abrir o Chrome |
| MagicMarketsProvider | `src/magicmarkets` | Saldo, betslip, ordem, status (casa Magic) | Usar Chrome |
| BetdexProvider | `src/betdex` | Saldo, mercados/outcomes, livro, ordem, status (casa BetDEX) | Usar Chrome |
| FourcastersProvider | `src/fourcasters` | Saldo, livro, ordem por `userReference`, status (casas 4casters e Golazo, uma instância por marca) | Usar Chrome |
| BetionalProvider | `src/betional` | Saldo, mercados, ordem, cancelamento e posições da Betional | Reusar o Chrome da Betfair |
| Browser / Chrome | `src/browser` | Perfil Chrome, login Betfair, cookies, aprendizado | Decidir a estratégia |
| SchemaGuard | `src/schema` | Confere o formato das respostas da Betfair, Betional e 96EX e bloqueia novas ordens se mudar; catálogo das gravações | Pedir dados à casa |
| TipsService | `src/tips` | Baixa CSV; mapas Betfair→Magic, Betfair→BetDEX e Betfair→4casters nas dicas | Apostar |
| Storage | `src/storage` | sql.js, migrations, dados por `bookmaker` | Rede |

## Fluxo de uma entrada

1. `FutoddsClient` entrega jogos ao vivo.
2. `StrategyEngine.generateSignals` percorre estratégias ativas.
3. Para cada candidata, `getActiveProvider().resolveMarketSelection` acha mercado, seleção e odd.
4. Filtros da estratégia (minuto, placar, pressão, faixa de odd, dica) precisam passar.
5. Na Betfair, a odd de envio passa pela escada e pelos ticks em desvantagem. Na Magic, odd/stake seguem a API (USDT, `exchange_mode`, `duration`). Na BetDEX, a odd vem do livro (escada da Betfair), stake em USDC, e a duração da ordem é cumprida pelo bot cancelando o restante. Na 4casters, a odd americana vem do livro, stake em USD, "contra" vira a favor do lado oposto (ou `no` no 1x2) e o bot cancela o restante pelo `userReference`.
6. `RiskManager.check` pode recusar (stake, exposição, duplicata de escopo, saldo no modo real; limite simultâneo por estratégia).
7. `ExecutionEngine.execute`:
   - `SIMULATION`: grava `bets` com status simulado;
   - `REAL`: `placeBet` no provider da casa ativa.
8. Se a aposta foi registrada (simulação ou real ACCEPTED/UNMATCHED) e os alertas Telegram estão ativos, `TelegramNotifier` envia a mensagem (falha no Telegram não afeta a aposta).

Chave de duplicidade: `strategyId:eventId:marketId`.

## Contratos

Tipos centrais em `src/types/index.ts`: `Game`, `Strategy`, `Signal`, `BetRecord`, `BettingProvider`, `PlaceBetRequest`, `Bookmaker`.

`BettingProvider` é a fronteira da casa. Implementações: `BetfairProvider`, `MagicMarketsProvider`, `BetdexProvider`, `FourcastersProvider` e `BetionalProvider`. A casa ativa vem de `src/api/activeProvider.ts`; rótulos e moeda por casa ficam em `src/types/houses.ts`. `isBrowserHouse` cobre Betfair e Betional; `isApiExchange` não trata a Betional como Betfair. Evite espalhar `if (bookmaker === …)` na UI além da escolha de casa e telas específicas (login no Chrome vs credenciais de API).

Detalhes: [BETFAIR-INTEGRATION.md](BETFAIR-INTEGRATION.md), [MAGIC-MARKETS-INTEGRATION.md](MAGIC-MARKETS-INTEGRATION.md), [BETDEX-INTEGRATION.md](BETDEX-INTEGRATION.md), [FOURCASTERS-INTEGRATION.md](FOURCASTERS-INTEGRATION.md), [BETIONAL-INTEGRATION.md](BETIONAL-INTEGRATION.md).

## IPC

Lista completa em `src/main/ipc.ts`. Grupos:

- `app:*` — config, dashboard, settings, modo, start/stop do bot
- `auth:*` — validar, guardar e limpar token Futodds
- `betfair:*` — sessão, login, abrir evento
- `diagnostic:*` — modo aprendizado (gravação de rede da casa em uso)
- `betional:*` — sessão, login e status da Betional no Chrome
- `magic:*` / settings — chave API Magic Markets
- `betdex:*` — Wallet ID + API Key da BetDEX (status, salvar, remover)
- `fourcasters:*` — usuário + senha da 4casters ou da Golazo; a marca vai no 1º argumento (status, salvar, remover)
- `telegram:*` — token do bot (status, salvar, remover) e mensagem de teste
- `strategies:*`, `bets:*`, `tips:*`
- `logs:subscribe` — stream para a tela de logs

## Persistência

`StorageManager` aplica `src/storage/migrations.ts` no arquivo `%APPDATA%/openbot/openbot.db`.

Não reescreva migrations já numeradas. Nova coluna ou tabela = nova função de migration no mesmo arquivo, no padrão das existentes.

O histórico das ordens (`order_events`) é gravado por triggers do SQLite e não aceita UPDATE nem DELETE. Uma nova coluna de `bets` que muda o estado de uma ordem deve entrar no trigger `order_events_bet_update`, em uma migration nova. Todo cancelamento automático de um adaptador passa por `orderAudit.cancel`, que grava o pedido antes do envio e depois a resposta; se a gravação falhar, o cancelamento é enviado mesmo assim.

Uma ordem incerta que a reconciliação não resolve é resolvida pelo operador (`OrderResolutionService`), em duas etapas e só com leituras na casa. Cada resolução ou recusa fica em `order_resolutions`, que também não aceita UPDATE nem DELETE. Um novo adaptador precisa de `readOrderEvidence` (somente leitura; um campo que a casa não informou fica ausente, nunca copiado da nossa aposta). Só declare `gatesEveryCreate` se cada pedido que cria uma ordem passa antes por `realGate.blockMutation`: com essa declaração, uma exceção sem nenhum pedido liberado é registrada como «não enviada».

A liquidação só escreve por `storage.applySettlement(lida, mudança)` (RC-C03, DT-021): com o lock das ordens, relê a linha e não aplica nada se ela mudou depois da leitura. Uma ordem REAL só é fechada sem correspondência se a casa informar zero correspondido. Uma ordem REAL aberta além do prazo normal aparece em «Ordens a verificar».

Uma cópia do banco é feita por `storage.createBackup`, com o lock das ordens. A restauração nunca troca o arquivo com o app aberto: `requestRestore` grava o pedido e `initialize` faz a troca no próximo início, ativa o kill switch e desativa o LIVE (RC-C04, DT-022). Os registros em disco são de `FileLog`; a tabela `logs` não é usada. A URL de uma fonte de dicas só entra no banco por `storage.saveTipSource`, que separa o token.

Numa linha REAL, `stake` é o valor pedido; `matched_stake`, `matched_odds` e `remaining_stake` são o que a casa informou, e `limit_odds` é o preço enviado (RC-C02, DT-020). NULL quer dizer «não informado»: conta a stake inteira. Um novo adaptador devolve `matchedStake` e `remainingStake` só como a casa os dá, nunca zero ou a stake pedida por falta de dado, e chama `await refuseAboveMaxLiability(...)` com o preço que vai mesmo enviar, logo antes do envio.

## Princípios

1. Estratégia avalia. Execução aposta.
2. Só `src/futodds` fala HTTP com a Futodds.
3. Só `src/betfair` e `src/browser` falam com a Betfair; só `src/betional` fala com a Betional; só `src/magicmarkets` fala com a Magic; só `src/betdex` fala com a BetDEX; só `src/fourcasters` fala com a 4casters (e com a Golazo, que usa a mesma API); só `src/telegram` fala com a API do Telegram.
4. Dados de estratégias/apostas/dicas ficam isolados por `bookmaker`.
5. A mesma estratégia, o mesmo jogo e a mesma odd produzem a mesma decisão (na mesma casa).
6. Token, cookie, senha e chave API não aparecem em log cru.
7. Erro de rede em um ciclo não fecha o aplicativo.
