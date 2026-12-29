# Histórico de versões

O que mudou em cada versão, do mais novo para o mais antigo. As regras completas estão no [README](README.md) e em [REGRAS](REGRAS.md).

## V1.16.2 — 29/12/2026

- A versão do app aparece também no celular: no alto da tela **Viagens**, em letra pequena, e na tela de Entrar.

## V1.16.1 — 29/12/2026

- Na tela da viagem, o quadro **Quem viaja junto** nasce recolhido, com a contagem de grupos, e abre no toque.

## V1.16.0 — 29/12/2026

- O popup de baixar o PDF agora se chama **Baixar lista** e deixa escolher **Só confirmados** ou **Confirmados + Reservas**. A escolha fica lembrada.
- **Colunas do PDF** nasce fechada, com o resumo (`4 de 7`), e abre no toque.
- Com reservas, o PDF ganha a coluna **Status** e o cabeçalho conta confirmados e reservas.

## V1.15.2 — 25/12/2026

- Documentação: este histórico, e README / REGRAS atualizados (popups, WhatsApp, PDF, cores de status, rotas da API).

## V1.15.1 — 25/12/2026

- Pedido de confirmação no WhatsApp com **no máximo um emoji** por mensagem. Negrito só no trajeto e na data.

## V1.15.0 — 25/12/2026

- O botão **WhatsApp** de cada passageiro abre um popup com nome, N., telefone e quem mais usa o mesmo número.
- Duas opções: **Pedir confirmação** (mensagem pronta) e **Conversa livre** (em branco). **Cancelar** / **Abrir WhatsApp**.
- A mensagem de confirmação não cita nome, porque o número pode ser de uma família. Traz trajeto e data, saudação pela hora, e sorteia uma de três versões para não parecer robô. Sem ponto de embarque. O ano só aparece se a viagem estiver a mais de 6 meses.

## V1.14.0 — 25/12/2026

- Popups de Status e Pagamento refeitos: tocar numa opção só **marca**. A mudança acontece no **Salvar**, que fica apagado enquanto nada mudou.
- **Cancelar** e **Salvar** na barra de baixo, igual aos outros popups.
- Mesmo telefone na mesma tela: seção **"Mudar também"** com caixinhas desmarcadas. Só muda quem for marcado.

## V1.13.1 — 25/12/2026

- Folga embaixo do botão Cancelar nos popups de Status e Pagamento.

## V1.13.0 — 25/12/2026

- **Status** e **Pagamento** deixam de mudar com um toque direto: abrem um popup com nome, N. e telefone. Um toque sem querer não muda nada.

## V1.12.2 — 25/12/2026

- Contagens do topo sempre abreviadas (`3 Conf.`, `17 Res.`, `0 S/R`, `1 Canc.`) e com largura fixa, também no computador. Trocar um status não mexe na tela.

## V1.12.1 — 25/12/2026

- No celular, as quatro contagens de status ficam numa linha só.

## V1.12.0 — 25/12/2026

- **Mesmo telefone**: ao trocar o status de alguém, o app pergunta se muda também as outras pessoas da viagem com o mesmo telefone.

## V1.11.2 — 25/12/2026

- Fim dos "pulos" da tela ao trocar o status: aviso flutuante embaixo, contagens sempre visíveis, botão com largura fixa.
- Toques seguidos no status andam um passo cada; os pedidos ao servidor vão em fila.

## V1.11.1 — 25/12/2026

- Etiquetas mais curtas: `Res.`, `Conf.`, `S/R`, `Canc.`.
- **Reserva** é o padrão: quem já estava na viagem como "vai" passou para Reserva (o pai confirma um por um). "Não vai" passou para Cancelado.
- Backup antes da mudança: `backup/database/excursao-antes-1.11.1.sqlite.gz`.

## V1.11.0 — 25/12/2026

- A coluna **Vai?** virou **Status**, com quatro opções: **Reserva**, **Confirmado**, **Sem resposta** e **Cancelado**. Fica entre o WhatsApp e a estrela.
- Reserva, Confirmado e Sem resposta ocupam o lugar. Só Cancelado (o antigo "não vai") libera a vaga.
- O **PDF imprime só Confirmado**. O cabeçalho mostra quantas reservas e quantos sem resposta ficaram de fora.
- O topo da viagem mostra quantos estão em cada status.
- Juntar cadastros repetidos: o lugar que fica recebe o status mais forte dos dois.
- Banco: coluna nova `passengers.attendance`, criada sozinha na subida do servidor. Rota nova `PATCH /api/passengers/:id/attendance`.
- Backup antes da mudança: `backup/database/excursao-antes-1.11.0.sqlite.gz`.
