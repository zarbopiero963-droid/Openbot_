# Credenciais no OpenBot

O OpenBot nunca grava uma credencial em texto claro nem com uma proteção que não seja a do sistema. Quando o sistema não oferece uma proteção confiável, a credencial vale só enquanto o aplicativo está aberto, ou é fornecida por você a cada início.

O estado de cada credencial aparece em **Configurações → Credenciais neste computador**, sem mostrar valores.

| Estado | Significado |
|---|---|
| gravada | Criptografada pelo sistema, em arquivo só do seu usuário |
| em memória | Informada na tela; some ao fechar o OpenBot |
| fornecida no início | Veio de uma variável de ambiente ou do arquivo de segredos; nunca é gravada |
| bloqueada | Existe um arquivo antigo que o sistema atual não protege: não é lido, alterado nem apagado |

## Windows

Nada a fazer: a proteção é a do seu usuário do Windows (DPAPI). O arquivo de segredos não é aceito no Windows; use as variáveis de ambiente se precisar fornecer a credencial no início.

## Debian/Ubuntu com área de trabalho

É preciso um chaveiro ativo e desbloqueado (GNOME Keyring ou KWallet):

```bash
sudo apt install gnome-keyring
```

Saia da sessão, entre de novo **digitando a senha** (com login automático o chaveiro fica bloqueado) e reabra o OpenBot. Em Configurações o armazenamento deve aparecer como protegido (`gnome_libsecret` ou `kwallet`).

O sistema escolhe o chaveiro pelo nome da área de trabalho. Em gerenciadores de janelas como i3 ou sway ele não é reconhecido e aparece `basic_text`, mesmo com o GNOME Keyring ativo. Nesse caso, indique-o ao abrir:

```bash
openbot --password-store=gnome-libsecret
```

## VPS sem área de trabalho

Sem chaveiro, o Electron usa `basic_text`, cuja senha é pública: o OpenBot recusa. Forneça as credenciais no início, de uma destas formas.

**Arquivo de segredos (recomendado).** Um arquivo do usuário que executa o OpenBot, com permissão `0600` ou `0400`, fora do repositório:

```bash
install -m 600 /dev/null ~/openbot-secrets.env
nano ~/openbot-secrets.env      # uma linha NOME=valor para cada credencial
OPENBOT_SECRETS_FILE=~/openbot-secrets.env openbot
```

O arquivo é recusado se for um link, se for de outro usuário, se tiver mais de 64 KiB ou se o grupo ou outros usuários tiverem qualquer permissão (`chmod 600 arquivo`). Nunca coloque o valor na linha de comando: ela fica no histórico e é visível a outros usuários.

**Variáveis de ambiente**, definidas pelo gerenciador do serviço, com o prefixo `OPENBOT_SECRET_`. Elas prevalecem sobre o arquivo e são retiradas do ambiente que o Chrome e outros programas herdam.

| Nome no arquivo | Variável | Credencial |
|---|---|---|
| `FUTODDS_TOKEN` | `OPENBOT_SECRET_FUTODDS_TOKEN` | Token Futodds (vale para todas as casas) |
| `MAGIC_API_KEY` | `OPENBOT_SECRET_MAGIC_API_KEY` | Magic Markets |
| `BETDEX_WALLET_ID` e `BETDEX_API_KEY` | `OPENBOT_SECRET_BETDEX_WALLET_ID` e `OPENBOT_SECRET_BETDEX_API_KEY` | BetDEX (as duas juntas) |
| `FOURCASTERS_API_KEY` | `OPENBOT_SECRET_FOURCASTERS_API_KEY` | 4casters |
| `GOLAZO_API_KEY` | `OPENBOT_SECRET_GOLAZO_API_KEY` | Golazo |
| `TELEGRAM_BOT_TOKEN` | `OPENBOT_SECRET_TELEGRAM_BOT_TOKEN` | Telegram |
| `TIP_URLS` | `OPENBOT_SECRET_TIP_URLS` | URLs completas das fontes de dicas com token, separadas por espaço (abaixo) |

Limite: quem tem acesso de administrador ao servidor, ou à conta que executa o OpenBot, pode ler o arquivo e a memória do processo.

## Agent37

É uma instância sem chaveiro: vale o procedimento da VPS, com o arquivo `0600`. As certificações usam só valores fictícios.

## Credencial bloqueada

Aparece quando existe um arquivo gravado antes e o armazenamento atual não é confiável, ou quando o arquivo foi gravado com a senha pública de `basic_text`. O OpenBot não o lê e não o apaga. Escolha:

1. ative o chaveiro (acima), reabra o OpenBot e informe a credencial de novo; o arquivo é substituído só quando a nova é gravada com proteção; ou
2. forneça a credencial no início (acima).

Um arquivo gravado sem proteção deve ser considerado legível por quem o copiou: revogue essa credencial no site do serviço e crie outra. O botão **Remover** apaga o arquivo antigo, por escolha sua.

## Token na URL das dicas

A URL de uma fonte pode ter um token no usuário, na consulta, no fragmento ou no caminho. O banco e as cópias de segurança guardam só a forma sem o token, com `…` no lugar. A URL completa fica criptografada pelo sistema em `tip-urls/`; sem chaveiro, fica em memória e é preciso informá-la de novo a cada início, em **Gerenciar Dicas → Editar**.

Em uma VPS, cadastre a fonte uma vez e forneça a URL completa em `TIP_URLS`. O OpenBot a associa à fonte pela forma sem o token. Se duas URLs fornecidas tiverem a mesma forma, nenhuma é usada.

Um token no caminho é reconhecido pelo formato (um trecho longo que mistura letras e números). Um trecho curto, ou só de letras minúsculas, parece um nome e fica gravado no banco: nesse caso, prefira uma fonte com o token na consulta (`?token=…`).

## Cópias feitas antes desta versão

Na primeira abertura, os tokens e as credenciais que versões anteriores gravaram no banco são retirados. As cópias já existentes não mudam, nem a que é feita logo antes dessa mudança (`openbot.db.pre-*.bak`): elas ainda podem conter esses valores. Quando tudo estiver funcionando, apague-as se não precisar mais delas. Se alguém pode tê-las copiado, revogue os tokens.

## Token Futodds nas requisições

O token vai no cabeçalho `Authorization: Bearer`, não no endereço, para não aparecer em logs e históricos. Se o seu plano ainda exigir o parâmetro antigo, `FUTODDS_TOKEN_IN_URL=true` volta a usá-lo; o OpenBot nunca faz essa troca sozinho.

## Logs

Tokens, chaves, senhas, cookies e os valores das credenciais em uso são substituídos por `***MASKED***` na tela, no console, nos arquivos de `logs/` e no relatório de diagnóstico.
