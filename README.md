# Agenda para barbearia

Site de reservas e painel para uma barbearia com um profissional. O cliente escolhe o dia e a hora; o barbeiro abre os horários e acompanha o dia.

**Como evitar que duas pessoas reservem o mesmo horário?** Esse foi o problema central do projeto.

A barbearia, as pessoas, o endereço e o telefone são fictícios. O cenário da entrada foi modelado em código e não mostra um lugar real.

![Página inicial da Casa Modelo Barbearia no computador](docs/capturas/inicio-desktop.jpg)

<details>
<summary>Ver a reserva no celular e o painel do barbeiro</summary>

<img src="docs/capturas/reserva-celular.jpg" alt="Escolha de dia e hora no celular" width="280">

![Painel com a agenda do dia, usando dados de demonstração](docs/capturas/painel-desktop.jpg)

</details>

## Como funciona

```mermaid
flowchart LR
  C[Cliente escolhe a hora] --> A[API de reservas]
  P[Barbeiro no painel] --> A
  A --> T{Trava da agenda}
  T -->|vaga livre| R[(PostgreSQL)]
  T -->|vaga ocupada| E[hora_ocupada]
  R --> V[Telas abertas são avisadas]
```

1. O barbeiro abre cada hora no painel. Nada fica disponível sozinho.
2. O pedido chega em [`bookings/route.ts`](src/app/api/bookings/route.ts), e as regras ficam em [`src/domain/bookings.ts`](src/domain/bookings.ts).
3. A gravação passa por [`withAgenda`](src/domain/agenda.ts), que trava uma linha do banco antes de reler a vaga.
4. Depois do commit, o PostgreSQL avisa as telas abertas. Se o canal cair, elas consultam a cada 10 segundos.

## Decisão técnica

Conferir se a hora está livre e só depois gravar deixa um intervalo em que outra pessoa pode reservar. Usei duas proteções:

- **Trava na transação.** `SELECT ... FOR UPDATE` coloca as mudanças da agenda em fila.
- **Índice único.** `bookings_uma_por_vaga`, em [`001_base.sql`](db/migrations/001_base.sql), recusa uma segunda reserva confirmada na mesma vaga, mesmo se o código falhar.

O [teste de concorrência](tests/integracao/concorrencia.test.ts) coloca doze clientes na mesma hora: um consegue e onze recebem `hora_ocupada`.

A limitação é que toda mudança passa pela mesma trava. Isso serve para uma agenda com um profissional; uma rede de lojas precisaria de uma trava por agenda.

### E a previsão de valores?

O painel soma o preço dos serviços marcados no dia. Reservas sem serviço definido usam o preço médio configurado e aparecem como estimadas, para não confundir previsão com dinheiro recebido.

## Rodar no computador

Precisa do Node 22.12 ou mais novo. Testado com Node 26.15.1 no Windows 11. O PostgreSQL 18 vem com as dependências, sem Docker.

```powershell
git clone https://github.com/bruninn-alt/agenda-barbearia.git
cd agenda-barbearia
npm ci
$env:DATABASE_URL="postgresql://agenda:agenda_local@127.0.0.1:55432/agenda_demo"
npm run local -- --demo
```

O comando cria o `.env` com um segredo novo, liga o banco, aplica as migrações, cadastra dados fictícios e abre <http://localhost:3000>. Encerre com Ctrl+C e desligue o banco com `npm run db:local -- parar`.

Para entrar no painel, rode `npm run owner:create` em outra janela com a mesma `DATABASE_URL` e abra <http://localhost:3000/admin>. O primeiro acesso pede um aplicativo de códigos.

Sem `--demo` e sem `DATABASE_URL`, a agenda começa vazia.

## Configuração

O uso local não envia e-mail nem WhatsApp: as mensagens ficam em uma caixa de teste no banco.

| Variável | Para que serve | Obrigatória | Exemplo |
|---|---|---|---|
| `DATABASE_URL` | Conexão com o PostgreSQL | Sim | `postgresql://agenda:agenda_local@127.0.0.1:55432/agenda_demo` |
| `APP_URL` | Endereço do site | Sim | `http://localhost:3000` |
| `AUTH_SECRET` | Assinatura das sessões | Sim, gerada no uso local | `gere-um-segredo` |
| `PAINEL_URL` | Endereço separado para o painel | Não | `http://painel.localhost:3000` |
| `MAIL_TRANSPORT` | `local` ou `smtp` | Não | `local` |
| `WHATSAPP_TRANSPORT` | `local` ou `cloud` | Não | `local` |

As demais estão em [`.env.example`](.env.example).

## Testes

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e
```

Em 30/12/2026, no Windows 11: **42 testes** de integração em PostgreSQL real e **18 cenários** no Chrome, todos aprovados. Os cenários usam barbeiro e clientes em janelas separadas e incluem reserva simultânea, cancelamento, queda do canal ao vivo, contraste e telas pequenas.

Os testes criam bancos próprios e não tocam no banco de desenvolvimento.

**Não testado:** envio real de e-mail e WhatsApp, Docker, aparelhos físicos, Safari e Firefox.

## Pastas

| Pasta | Conteúdo |
|---|---|
| [`src/domain`](src/domain) | Regras de agenda, reservas, conteúdo e lembretes |
| [`src/server`](src/server) | Banco, contas, imagens e mensagens |
| [`src/app`](src/app) | Páginas e API |
| [`worker`](worker) | Envio de lembretes, separado do site |
| [`db/migrations`](db/migrations) | SQL versionado |
| [`studio`](studio) | Cenário 3D usado para gerar as imagens |
| [`tests`](tests) | Integração com Vitest e navegador com Playwright |

Mais detalhes: [guia do barbeiro](docs/GUIA-DO-BARBEIRO.md), [produção](docs/PRODUCAO.md) e [mídia](docs/MANIFESTO-DE-MIDIA.md).

## Estado e autoria

Funciona no computador e não está publicado como serviço. Projeto de [Bruno Scarpante Miranda](https://github.com/bruninn-alt), desenvolvido com auxílio de ferramentas de IA.

A fonte Manrope segue a SIL Open Font License 1.1, com o texto em [`src/app/fonts`](src/app/fonts/LICENSE-manrope.txt).
