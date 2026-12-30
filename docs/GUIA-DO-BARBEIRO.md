# Guia do Marco

O painel tem **um endereço só dele**, definido na publicação. Funciona no celular ou no computador. São cinco blocos: Agenda, Horários, Serviços, Página e Clientes.

O site do cliente não tem link para o painel, e o painel não abre pelo endereço do site. Salve o endereço do painel nos favoritos ou na tela inicial do celular.

## Primeiro acesso

1. Entre com o usuário e a senha criados na instalação.
2. Abra um aplicativo de códigos no celular (Google Authenticator, por exemplo) e aponte para o desenho na tela.
3. Digite o código de 6 números. A partir daí, o painel sempre pede senha e código.

Perdeu o celular? Quem cuida do servidor roda `npm run owner:reset` e você cadastra outro.

## Horários: abrir a agenda

**Nada abre sozinho.** Uma hora só aparece para os clientes depois que você tocar nela.

- **Abrir ou fechar uma hora:** escolha o dia e toque na hora. O site muda em instantes.
- **Fechar dia:** some tudo que está livre. Quem já marcou continua marcado, e a tela mostra quem é.
- **Reabrir dia:** voltam as horas que estavam abertas. As que você fechou à mão continuam fechadas.
- **Copiar horários:** leva as horas de um dia ou semana para outros. A prévia mostra o que vai abrir. Clientes nunca são copiados. Se a agenda mudar enquanto você confere, ele mostra uma prévia nova antes de gravar.

## Agenda: o dia a dia

A lista mostra hora, nome e telefone de cada pessoa. Toque em um compromisso para:

| Botão | Quando usar |
|---|---|
| Serviço | Depois de combinar na cadeira. Só você vê. Guarda o preço daquele dia |
| Remarcar | Muda para outra hora livre. Você pode remarcar a qualquer momento |
| Cancelar e liberar | Desmarca. A hora volta para o site se o dia estiver aberto e ela ainda não começou |
| Concluir | Depois do atendimento |
| Faltou | A pessoa não veio. Sai da previsão |

**Marcar alguém do balcão ou do telefone:** use “Novo horário”. Só marque os lembretes se a pessoa autorizou.

**Previsão do dia:** soma o preço dos serviços escolhidos. Quem ainda está “A definir” entra pela média, e a tela diz quantos são estimados. A média você muda em Serviços.

O cliente pode cancelar ou trocar sozinho até 2 horas antes. Depois disso, o site mostra o seu telefone.

## Serviços

Hoje só o **Cabelo, R$ 45,00** aparece no site. Barba, Bigode, Degradê, Tesoura e Cabelo com barba estão como rascunho e sem preço: confira, ponha o preço e publique o que você faz.

Mudar um preço não altera visitas antigas.

## Página

Textos, fotos, galeria, horário da loja e contatos.

1. **Salvar rascunho** guarda sem mostrar para ninguém. A prévia ao lado mostra celular e computador.
2. **Publicar** coloca no ar.
3. **Restaurar versão anterior** desfaz a última publicação.

Para cada foto, escreva o que aparece nela: ajuda quem não enxerga. Use só fotos suas ou com autorização de quem aparece.

O horário da loja em Página é informativo. Ele **não** abre vagas.

## Clientes

Busca por nome, sem precisar de acento, com visitas e próxima data.

## Lembretes no WhatsApp

Enquanto o painel mostrar **Integração pendente**, nenhuma mensagem é enviada. As reservas funcionam normalmente. Quando a conta comercial for ligada, só recebe quem aceitou, 24 horas e 3 horas antes.