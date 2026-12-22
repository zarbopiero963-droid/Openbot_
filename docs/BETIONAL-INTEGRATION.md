# Integração Betional

Como o OpenBot opera na Betional. Visão geral: [GUIA.md](GUIA.md).

A Betional ([betional.com](https://betional.com/)) é uma **casa separada**, escolhida no `HousePicker`. Estratégias, histórico, dicas e o token Futodds ficam isolados por `bookmaker = 'betional'`. O prefixo das dicas é `btn:`.

Não há chave de API. A operação usa a sessão do site, no mesmo espírito da Betfair: Google Chrome real, perfil próprio em `%APPDATA%/openbot/chrome-betional-profile` (pasta `userData` do app), senha só no gerenciador do Chrome. O OpenBot não grava usuário, senha nem token da sessão.

## Login e sessão

O painel da barra superior aparece quando a casa ativa é Betional: status, Fazer login, Verificar sessão, Desconectar e Abrir Chrome.

1. O Chrome abre `https://betional.com/` com o perfil da Betional.
2. A sessão é confirmada por `GET /api/auth/session` (`authenticated: true`).
3. Se não houver sessão, o bot abre o formulário Entrar e envia o usuário e a senha já salvos no Chrome.
4. Se o site pedir código de autenticador ou aprovação de dispositivo, a janela fica aberta e a tela pede para concluir o acesso e clicar em Verificar sessão.
5. Com o bot ligado, sessão expirada tenta login de novo, com intervalo mínimo, desde que o Chrome preencha as credenciais salvas.

Ao iniciar o bot na Betional, a sessão precisa estar conectada. Encerrar o OpenBot fecha só o Chrome da Betional.

Chamadas autenticadas saem da página aberta, com os cookies da sessão: saldo (`/api/wallet/balance`), ordens (`/api/orders`) e posições (`/api/positions`).

## Jogos

O matches-links da Futodds traz a chave `betional` com URL `https://betional.com/sport/football/event/{eventId}`. O OpenBot guarda `betionalEventId` e `betionalEventUrl`. Com a Betional ativa, o bot avalia só jogos com esse link. Abrir o jogo usa essa URL no Chrome da Betional.

## Mercados

O catálogo usa as chaves Betfair que a Betional tem: resultado (`MATCH_ODDS`), mais/menos de 0,5 a 8,5, ambos marcam, handicap asiático, placar correto e intervalo/final. Mercados de 1º tempo separados não entram.

A seleção é resolvida pelo nome do runner: times, `The Draw`, `Over X.5 Goals`, `Under X.5 Goals`, `Yes`/`No` e placares.

No handicap, cada linha é um mercado `ASIAN_HANDICAP`. O campo `handicap` é a linha do mandante, o mesmo número do nome `Asian Handicap {linha}`. A seleção informa o time e a linha, por exemplo `{TEAM_A} -0.5`. Para o visitante, a linha do mandante é o inverso.

Preços vêm de `GET /api/events/{eventId}?marketIds={marketId}&priceDepth=10`.

## Ordem

- Odd em decimal, encaixada na escada da própria Betional. Os ticks em desvantagem andam nessa escada: BACK desce, LAY sobe.
- Stake em USD, mínimo 1. Abaixo disso a ordem não é enviada, e a tela de estratégias avisa.
- `BACK` e `LAY` como na Betfair. Manter ao vivo vira `keepInPlay`.
- Envio: `POST /api/orders` com `{ oddsType: "DECIMAL", exchangeType: "back-lay", offers: [...] }`.
- Depois do envio, a ordem fica casada, parcial ou não casada. O id externo é guardado.
- Se a estratégia pede para cancelar ao vivo e ainda há valor não casado, o bot cancela com `DELETE /api/orders?ids={id}`.
- Ordens não casadas são atualizadas no mesmo ciclo das outras casas.

### Resultado incerto (RC-H02)

- Antes do envio único, o bot lê a lista de ordens (`GET /api/orders?limit=30`) e guarda os ids existentes. Só leitura.
- Se o `POST /api/orders` falhar de qualquer forma (rede, tempo esgotado, HTTP 4xx ou 5xx) ou voltar sem a ordem, o resultado é **incerto**: nunca é tratado como recusa e a ordem **não é reenviada**.
- O bot consulta a lista de novo (até 3 vezes, 1,2 s entre elas, só GET). Adota a ordem apenas se houver **exatamente uma** com o mesmo evento, mercado, runner, lado, stake e odd enviados, e que não existia antes do envio.
- Uma ordem encontrada pela consulta **nunca é cancelada automaticamente**, mesmo que a estratégia não peça para manter ao vivo: sem referência do cliente não há prova de que a ordem é do bot (pode ser uma ordem idêntica feita à mão ou por outra instância no mesmo segundo). Ela fica registrada como não casada; confira em Minhas apostas.
- Lista anterior indisponível ou cheia (30 itens), duas ordens compatíveis, ordem sem id ou nenhuma ordem encontrada: o resultado fica **UNKNOWN**. Confira em Minhas apostas; o bot não repete a entrada.
- Lista vazia não prova que a ordem não existe. A Betional não aceita uma referência do cliente, então depois de reiniciar o bot não reconcilia sozinho: a aposta continua UNKNOWN até o operador resolvê-la em **Histórico → Ordens a verificar** (RC-R02).
- Testado só com mocks (nível unitário). A leitura real da lista não foi verificada (certificação RC-P03, bloqueada pelos termos da casa).
- Ao vivo, o mercado pode atrasar a ordem (`inPlayDelayMs`, visto 5000).

## Liquidação

Aposta real usa o resultado das posições liquidadas (`/api/positions`, lista `settled`, campo `profitAndLoss`). Sem resultado da casa, a aposta continua aberta e é consultada de novo.

A simulação continua liquidando pelo placar da Futodds.

A comissão da conta é 5,25%. O lucro gravado é o `profitAndLoss` devolvido pela casa. A primeira aposta liquidada deve confirmar se esse valor já vem líquido.

## Preços na simulação

A ordem simulada lê o mercado de novo, sem cache, e usa todos os níveis publicados (até 10, `priceDepth=10`), do melhor para o pior. Níveis sem odd ou sem quantidade não contam.

A ordem é recusada se o evento não corresponder a um único jogo do Futodds, se a resposta for de outro evento, se o estado do mercado não vier ou não for aberto, se não houver preço ou se a leitura falhar.

Preços com mais de 5 s, ou sem horário confiável, não valem: a ordem simulada é recusada. Ao vivo, a ordem espera o atraso publicado (`inPlayDelayMs`) e casa com os preços lidos depois dele. Um atraso ilegível ou acima de 30 s faz a ordem simulada ser recusada. Se o atraso não vier na resposta ao vivo, ele não é simulado e a ordem avisa. A casa não diz se o jogo já começou: o atraso só não vale quando o Futodds dá um início futuro, com fuso horário, e o jogo não está na lista ao vivo. Stake abaixo de 1 USD é recusada.

## Configurações

A seção Betional mostra o status da sessão e informa que o login é no Chrome, sem senha gravada pelo OpenBot. Não há mapa Betfair→casa: as dicas CSV já usam as chaves Betfair, e o catálogo da Betional resolve essas chaves.
