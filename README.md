# OpenBot

Bot para automação de apostas esportivas na **Betfair Exchange**, na **Magic Markets**, na **BetDEX**, na **4casters**, na **Golazo** e na **Betional**, com dados ao vivo do Futodds.

Aplicativo desktop (Electron) para escolher a casa, criar estratégias, filtrar jogos e executar apostas em modo simulação ou real. Dados de cada casa ficam isolados.

## Desenvolvimento

O OpenBot foi desenvolvido integralmente utilizando o [Cursor](https://cursor.com/),
com auxílio de inteligência artificial durante todo o processo de desenvolvimento.

O projeto foi criado como uma experiência para explorar até onde é possível levar
o desenvolvimento de um sistema completo de automação de apostas utilizando
desenvolvimento assistido por IA.

## Requisitos

- Node.js 20+
- npm 10+
- Windows 10/11
- Token Futodds autorizado
- **Betfair:** Google Chrome instalado + conta Exchange  
- **Magic Markets:** chave de API — em [magicmarkets.com](https://magicmarkets.com) → Settings → API → Add API Key (mostrada uma vez); cole em Configurações no OpenBot ([detalhes](docs/MAGIC-MARKETS-INTEGRATION.md#como-obter-a-chave-da-api))
- **BetDEX:** Wallet ID + API Key — em [betdex.com](https://www.betdex.com) → saldo → API → Generate (exige verificação básica); cole em Configurações no OpenBot ([detalhes](docs/BETDEX-INTEGRATION.md#como-obter-o-wallet-id-e-a-api-key))
- **4casters:** API Key da conta em [4casters.io](https://4casters.io) (Minha Conta → Segurança → API Keys); informe em Configurações no OpenBot ([detalhes](docs/FOURCASTERS-INTEGRATION.md#como-configurar)). **Atenção à stake:** ordem que fica no livro exige que o outro lado arrisque pelo menos US$ 10 (a favor: stake × (odd − 1); contra: a stake); abaixo disso o bot só toma o que houver na hora. O saldo considerado é o livre, descontando apostas em aberto ([regras](docs/FOURCASTERS-INTEGRATION.md#saldo-mínimos-e-comissão-leia-antes-de-definir-a-stake))
- **Golazo:** API Key da conta em [golazo44.com](https://golazo44.com). É a plataforma da 4casters com outra marca: mesmas regras de stake e saldo, mas casa e credenciais separadas no OpenBot ([detalhes](docs/FOURCASTERS-INTEGRATION.md#golazo-white-label-da-4casters))
- **Betional:** Google Chrome instalado + conta em [betional.com](https://betional.com). O login acontece na janela do Chrome, com saldo em dólar e stake mínima de US$ 1 ([detalhes](docs/BETIONAL-INTEGRATION.md))

## Instalação

```bash
npm install
cp .env.example .env
npm run dev
```

## Scripts

| Comando | Descrição |
|---------|-----------|
| `npm run dev` | Desenvolvimento com hot reload |
| `npm run build` | Build de produção |
| `npm run preview` | Executar build |
| `npm run test` | Testes unitários |
| `npm run typecheck` | Verificação TypeScript |

## Configuração (.env)

| Variável | Descrição | Padrão |
|----------|-----------|--------|
| `FUTODDS_API_ENDPOINT` | Auth + dados ao vivo | `https://csv.futodds.com/functions/v1/matches-betfair-live` |
| `FUTODDS_UPCOMING_ENDPOINT` | Jogos futuros | `https://csv.futodds.com/functions/v1/matches-betfair-upcoming` |
| `FUTODDS_POLL_INTERVAL` | Polling em ms | `60000` |
| `AUTH_REFRESH_INTERVAL` | Revalidação token em ms | `300000` |
| `DEFAULT_OPERATION_MODE` | `SIMULATION` ou `REAL` | `SIMULATION` |
| `BROWSER_NETWORK_DEBUG` | Log de rede Betfair | `false` |

O token Futodds **não** fica no `.env` — é informado em **Configurações** e armazenado criptografado no sistema, ou fornecido no início em servidores sem chaveiro ([docs/CREDENCIAIS.md](docs/CREDENCIAIS.md)).

## Fluxo de uso

1. Abrir o OpenBot → escolher a **casa** (Betfair, Magic Markets, BetDEX, 4casters ou Golazo)
2. **Configurações** → token Futodds; na Magic, chave de API; na BetDEX, Wallet ID + API Key; na 4casters e na Golazo, API Key; na Betfair, site e (opcional) modo aprendizado
3. Betfair: barra superior → **Fazer login** (Chrome + autofill). Magic, BetDEX, 4casters e Golazo: só as credenciais da API
4. **Estratégias** → criar regras (na Magic, na BetDEX, na 4casters e na Golazo: modo de ordem e duração; dicas CSV exigem mapa Betfair→casa em Configurações)
5. Opcional: **Gerenciar Dicas** → CSV (mercados no vocabulário Betfair)
6. Dashboard → **Iniciar bot**
7. Modo **Simulação** ou **Real** (com confirmação)
8. Monitorar em **Logs** e **Histórico**

## Documentação

Para usar o app, siga o fluxo acima. Para alterar o código com Cursor, Claude, Gemini ou outro assistente, comece por **[docs/GUIA.md](docs/GUIA.md)**.

- [docs/GUIA.md](docs/GUIA.md) — referência para operação e personalização
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — módulos e fluxo de uma aposta
- [docs/BETFAIR-INTEGRATION.md](docs/BETFAIR-INTEGRATION.md) — Chrome, sessão e ordens Betfair
- [docs/MAGIC-MARKETS-INTEGRATION.md](docs/MAGIC-MARKETS-INTEGRATION.md) — API Magic, catálogo, dicas e liquidação
- [docs/BETDEX-INTEGRATION.md](docs/BETDEX-INTEGRATION.md) — API BetDEX, mercados, ordens e liquidação
- [docs/FOURCASTERS-INTEGRATION.md](docs/FOURCASTERS-INTEGRATION.md) — API 4casters (e Golazo), odds americanas, ordens e liquidação

```
Futodds (bot ligado) → StrategyEngine → RiskManager → ExecutionEngine → BettingProvider
                                                                      ├─ BetfairProvider
                                                                      ├─ MagicMarketsProvider
                                                                      ├─ BetdexProvider
                                                                      └─ FourcastersProvider
```

## Segurança

- Credenciais criptografadas pelo sistema; sem proteção confiável nada é gravado ([docs/CREDENCIAIS.md](docs/CREDENCIAIS.md))
- Senha Betfair **nunca** é pedida nem salva pelo OpenBot — o login usa o autofill do Google Chrome
- Login na página oficial da Betfair (Chrome real)
- Logs mascaram tokens/cookies
- Modo REAL exige confirmação explícita
- Dados locais ficam em `%APPDATA%/openbot` (fora do repositório)

## Disclaimer

O OpenBot é fornecido "COMO ESTÁ" ("AS IS"), sem garantias de qualquer natureza.

O software pode conter bugs, erros, falhas ou outros problemas técnicos.
Não há qualquer garantia quanto ao seu funcionamento, desempenho, precisão,
confiabilidade, disponibilidade ou compatibilidade com outros sistemas.

O OpenBot não oferece qualquer garantia de lucro, rentabilidade ou resultado
financeiro. Apostas esportivas envolvem riscos financeiros e podem resultar
na perda parcial ou total dos valores utilizados.

O usuário é exclusivamente responsável por avaliar, testar, configurar,
modificar e utilizar o software, bem como por quaisquer decisões, apostas,
operações, perdas ou outras consequências decorrentes de sua utilização.

O autor não garante que o software funcionará de forma contínua, correta ou
sem interrupções, nem que será compatível com serviços de terceiros, APIs,
Exchanges, casas de apostas ou outras plataformas.

O software pode ser modificado pelos usuários e pode apresentar
comportamentos diferentes da versão original. O autor não se responsabiliza
por modificações, configurações, integrações ou versões criadas e
distribuídas por terceiros.

Ao utilizar o software, você reconhece e aceita os riscos relacionados à
automação de apostas esportivas e entende que é o único responsável pela
forma como utiliza o software.

Na máxima extensão permitida pela legislação aplicável, o autor não será
responsável por quaisquer danos diretos, indiretos, incidentais, especiais,
consequenciais ou financeiros decorrentes ou relacionados ao uso,
impossibilidade de uso, modificação ou distribuição do software.

## Licença

O OpenBot é distribuído sob a licença MIT.

Consulte o arquivo [LICENSE](LICENSE) para acessar o texto completo da licença.

Copyright (c) 2026 Cid Marcos.


## Compatibilidade Linux (port em validação)

O código desta cópia inclui detecção de Google Chrome/Chromium para Windows, macOS e Linux.
No Debian/Ubuntu, instale Chromium e, se necessário, defina `CHROME_PATH=/usr/bin/chromium`.
Para sessões visíveis do Puppeteer, é necessário um display gráfico ativo (desktop local ou X server,
por exemplo Xvfb). Execute o aplicativo como usuário sem privilégios; não habilite `--no-sandbox`
como solução padrão. Esta adaptação ainda requer validação funcional de cada exchange no Linux.


## Order references and SIM reconciliation

OpenBot persists a client-generated `clientReference` on an order before placement. It is separate from the provider's `externalBetId` and is retained when a placement result is uncertain.

- **BetDEX:** sends the persisted value as the native `reference` and exposes a wallet-scoped read-only lookup. The current API lookup scans up to the latest 1,000 wallet orders; a full page without a match is treated as inconclusive, never as proof that no order exists.
- **4casters / Golazo:** sends the persisted value as `userReference` (scoped to the game ID) and looks it up through `getBetByUserReference`.
- **Betfair:** forwards the reference as `customerRef`, but is not advertised as lookup-capable because this fork does not yet implement a verified read-by-reference endpoint.
- **Other adapters:** are not considered reconcilable unless they expose a verified native read-by-reference capability.

SIMULATION uses a separate SQLite-backed paper provider ledger. It does not call an exchange adapter. The app persists the local order as `PENDING`, records the paper-provider result, and leaves it `UNKNOWN` if the response is interrupted. On bookmaker selection/startup, the SIM-only reconciler looks up the persisted reference and repairs the local record; it retries unresolved lookups every 15 seconds while SIMULATION remains active. The simulation ledger is idempotent and survives a process restart.

The reconciliation service rejects lookup adapters tagged `REAL` while running in SIMULATION. No live order is placed or queried by this recovery path; LIVE remains OFF.
