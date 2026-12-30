# Produção, cópias e reversão

**Nada foi publicado nem contratado.** Este é o roteiro para quando houver servidor e domínio.

> O Docker não existe na máquina onde o projeto foi construído. `Dockerfile` e `compose.producao.yaml` **não foram executados**. O que foi ensaiado: compilar sem `.env`, instalar só as dependências de produção em outra pasta e rodar site, lembretes e migrações sobre um banco restaurado.

## O que é preciso ter

| Item | Observação |
|---|---|
| Servidor Linux com Docker | 2 GB de memória são um ponto de partida, não medido |
| Domínio apontado para o servidor | Portas 80 e 443 livres |
| Um segundo endereço para o painel | Por exemplo `painel.dominio`, apontado para o mesmo servidor |
| E-mail transacional (SMTP) | Confirmação de conta e troca de senha |
| Conta do WhatsApp Business | Opcional. Sem ela o painel mostra “Integração pendente” |

## Primeira publicação

Crie `.env.producao` no servidor, legível só pelo administrador (`chmod 600`):

```ini
VERSAO=2026-12-29
DOMINIO=
DOMINIO_PAINEL=
SENHA_BANCO=
AUTH_SECRET=
MAIL_FROM="Casa Modelo Barbearia <endereco@dominio>"
SMTP_URL=
WHATSAPP_API_VERSION=
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_APP_SECRET=
WHATSAPP_VERIFY_TOKEN=
WHATSAPP_TEMPLATE_NAME=
```

`SENHA_BANCO` entra em um endereço: use letras e números. Gere os segredos com `openssl rand -hex 32`.

```bash
alias dc='docker compose -f compose.producao.yaml --env-file .env.producao'
docker build -t agenda-barbearia:2026-12-29 .
dc up -d banco
dc run --rm site node --import tsx scripts/migrate.ts
dc run --rm site node --import tsx scripts/seed-base.ts
dc run --rm site node --import tsx scripts/owner-create.ts
dc up -d
```

Confira `https://dominio/api/health`, entre no painel por `https://endereço-do-painel`, abra uma hora, reserve em outro celular e cancele.

### Painel em endereço próprio

`DOMINIO_PAINEL` separa o painel do site do cliente. No endereço do site, `/admin` e a API do painel respondem como página que não existe. No endereço do painel não há login nem reserva de cliente, e a sessão de um não vale no outro.

- Escolha o nome antes de publicar. O certificado HTTPS entra em uma lista pública, então o nome pode ser descoberto: quem protege é a senha com o código do celular.
- Se o site ficar atrás da Cloudflare, dá para exigir uma liberação por e-mail antes da tela de login (Cloudflare Access). **Não foi configurado nem testado.** Antes, o Caddy precisa aceitar a Cloudflare como proxy confiável, senão o limite de tentativas soma todos os visitantes.
- Quem trocar o proxy precisa repassar o cabeçalho `Host` original. Sem ele, o painel fica fechado.
- Sem `PAINEL_URL`, como no uso local, site e painel ficam no mesmo endereço.

Quem trocar o proxy precisa manter mais duas coisas: escrever o endereço real do visitante no fim de `X-Forwarded-For` e não reter o canal `/api/events`.

## Cópias de segurança

```bash
dc run --rm site node scripts/backup.mjs
```

A pasta `backups` precisa ser gravável pelo usuário 1000. A cópia traz o banco inteiro em uma única fotografia, as imagens e um manifesto com resumos SHA-256. **Ficam de fora** sessões, links de acesso, limites de tentativa e a caixa de teste.

Rotina sugerida, diária às 3h:

```cron
0 3 * * * cd /srv/agenda-barbearia && docker compose -f compose.producao.yaml --env-file .env.producao run --rm site node scripts/backup.mjs
```

A cópia contém nome, telefone e e-mail de clientes. Cifre antes de tirar do servidor (`age`, `restic` ou similar) e defina com o responsável por quanto tempo guardar. Guarde `AUTH_SECRET` à parte: sem ele, o segundo fator precisa ser refeito com `owner:reset`.

## Restaurar

A restauração só aceita banco e pasta de imagens **vazios**. O banco atual nunca é sobrescrito.

```bash
node scripts/restore.mjs backups/2026-12-29-03-00-00 --url postgresql://usuario:senha@servidor/agenda_restaurada --imagens /dados/imagens-restauradas
```

1. Confere os resumos dos arquivos antes de criar qualquer coisa.
2. Aplica as migrações e grava tudo em uma transação.
3. Relê o banco e compara com o manifesto. Se algo não bater, desfaz.
4. Cancela lembretes já vencidos, para não repetir aviso.

Depois aponte `DATABASE_URL` e `STORAGE_DIR` para o novo lugar. Todos precisam entrar de novo. Reservas feitas depois da cópia não existem nela: confira a agenda do dia com o Marco antes de reabrir.

**Ensaio feito em 29/12/2026:** 172 linhas em 18 tabelas do banco de demonstração, conferidas. O site subiu sobre o banco restaurado com serviços, agenda e fotos. Uma segunda restauração no mesmo banco foi recusada e um arquivo adulterado também. Repita o ensaio no servidor a cada três meses.

## Atualizar

```bash
dc run --rm site node scripts/backup.mjs
docker build -t agenda-barbearia:NOVA .
# troque VERSAO no .env.producao
dc run --rm site node --import tsx scripts/migrate.ts
dc up -d
```

## Voltar para a versão anterior

Se só o código mudou, ponha a `VERSAO` antiga no `.env.producao` e rode `dc up -d`. As imagens antigas continuam no servidor: guarde pelo menos as duas últimas.

Se houve migração, ela não é desfeita. Por isso, toda migração nova deve apenas **acrescentar** (coluna opcional, tabela, índice), e a remoção do que ficou velho sai em uma versão posterior. Assim o código antigo continua funcionando no banco novo. Se uma migração estragar dados, restaure a cópia feita antes dela em um banco novo.

Uma migração já aplicada não pode ser editada: o comando compara o conteúdo e para.

## Ligar o WhatsApp

1. Conta empresarial na Meta e um número remetente. O telefone público da barbearia **não** foi verificado como remetente.
2. Aprovar em pt_BR, na categoria de utilidade: “Olá, {{1}}! Seu horário com Marco na Casa Modelo está marcado para {{2}} às {{3}}. Para consultar ou alterar, acesse Minha conta.”
3. Preencher as seis variáveis `WHATSAPP_*`. Conferir a versão da API na documentação da Meta no dia.
4. Webhook: `https://dominio/api/webhooks/whatsapp`, com o mesmo `WHATSAPP_VERIFY_TOKEN`, assinando mensagens.
5. Testar com um número próprio antes de divulgar.

Aceite da Meta não é entrega. O painel só mostra “entregue” quando o retorno chega.

## Vigiar

| Sinal | Como ver |
|---|---|
| Site e banco | `/api/health` responde `{"ok":true}` |
| Lembretes | `dc logs lembretes` e o Página → Lembretes por WhatsApp |
| Cópias | Data da última pasta em `backups` |

Os registros não trazem senha, código nem telefone completo.