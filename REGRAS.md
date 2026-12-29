# Regras de negócio — Excursões

Este arquivo é o combinado do produto. O README tem o mesmo texto com o passo a passo para rodar.

## Produto

Painel interno para controlar ônibus Uberlândia ↔ Pirapora. Leitor mais velho: texto grande, poucas telas, confirmação no centro. **Sem preço.** Só pago ou pendente.

Usuário: `Gomoura`. A senha não fica escrita aqui: troque em **Ajustes → Trocar a senha do app** (mínimo 8 caracteres; os outros aparelhos precisam entrar de novo). Depois de 5 senhas erradas seguidas, o app pede para esperar até 15 minutos. Na primeira subida do banco o usuário é criado sozinho, com a senha de `ADMIN_PASSWORD` (arquivo `.env`) ou uma sorteada que aparece no log. **Lembrar neste computador** mantém logado até **Sair**.

Barra: **Viagens**, **Pessoas**, **Referências** (no celular, **Pontos**), Ajustes (WhatsApp) e **Sair**. No celular, Ajustes fica marcado enquanto o popup está aberto.

Acesso: [https://excursao.questlyforms.com.br](https://excursao.questlyforms.com.br) (túnel Cloudflare `dihan-nas` → `http://192.168.0.2:3005`). Na rede da casa: `http://IP-DO-NAS:3005`.

PWA: no iPhone, Compartilhar → Adicionar à Tela de Início. No Android, Instalar app (HTTPS do domínio público deixa instalar). No NAS o app sobe com Docker; os dados ficam em `data/database.sqlite` e não vão para o Git.

Versão: o número em `package.json` sobe **em todo commit**. A tela mostra `V1.16.2` (hoje): em Entrar, no menu do computador e, no celular, à direita do título **Viagens**. Correção = último número; função nova = do meio; mudança grande = o primeiro.

O quadro ao lado da barra muda de cor por tela: Viagens (azul-cinza), Pessoas (areia), Referências (azul-claro), detalhe (sálvia), Ajustes (lavanda).

## Viagem

- Uma viagem = data + rota + vagas. Nova viagem abre com **45** vagas. Viagens antigas não mudam sozinhas.
- A data é escolhida na criação. **Não há dia fixo** para ida ou volta. Trocar a rota não muda a data.
- Cria **uma de cada vez**. Não cria o par ida+volta sozinho.
- Rotas: **Uberlândia → Pirapora** ou **Pirapora → Uberlândia**. Um campo só (Rota).
- Alterar fica na **lista**. Na tela da viagem há **Voltar** (no celular, só a seta, na mesma linha da data e da rota) e as ações de cancelamento.
- Alterar muda só aquela viagem. Pessoas **não são apagadas**.
- Abas **Próximas** / **Realizadas** / **Canceladas**: Próximas e Realizadas mudam sozinhas quando a data passa (hoje ainda é próxima). Canceladas só recebe o que o pai cancelar.
- Colunas: Data, **Dia** (Dom, Seg, Ter, Qua, Qui, Sex, Sáb), Origem, Destino, Lotação, Pagos, Baixar, Abrir, Alterar e **Cancelar**. Sem Pendentes. Sem R$.
- Na aba Canceladas as duas últimas colunas viram **Voltar** e **Excluir de vez**.
- Origem e Destino ficam justas no desktop. No celular os ícones de ação têm toque maior.
- No celular em pé a grade usa nomes curtos (**Uber**, **Pira**) e a data sem o ano atual (`16/12`; outro ano aparece, `10/01/27`). A letra é grande e, de Data até **Lotação**, tudo aparece sem arrastar; Pagos e os botões ficam para o lado. Deitado, os nomes voltam por extenso. A grade se ajusta sozinha ao virar a tela.
- A lista pagina: só as linhas que cabem. Clicar na linha abre os passageiros.
- Quem tem anotação mostra um desenho de bloquinho ao lado da data.

### Cancelar viagem

- **Cancelar** existe em dois lugares: no ícone da linha e no botão **Cancelar viagem** dentro da tela da viagem (no celular, botão grande — não precisa arrastar a tabela).
- A confirmação diz quantas pessoas vão, quantas pagas e quantas não vão.
- Cancelar **não apaga nada**. A viagem vai para Canceladas, as pessoas continuam sentadas e a lista continua lá.
- Dentro da viagem cancelada aparecem **Voltar viagem** e **Excluir de vez**. O aviso explica que ninguém conta na lotação.
- **Voltar** devolve para Próximas ou Realizadas, conforme a data.
- **Excluir de vez** só existe em viagem cancelada, na aba Canceladas ou dentro dela. Pede confirmação e apaga a viagem e os lugares. Pessoas **não são apagadas**.
- Linha cancelada fica **cinza e riscada**, com o selo **Cancelada** ao lado da data.

### Quem viaja junto

- O quadro nasce **recolhido**, só com o título e a contagem (`10 grupos`). Um toque abre ou fecha.
- Painel na tela da viagem, entre a lista e as anotações. Junta quem tem o **mesmo telefone** ou o **mesmo documento** naquela viagem.
- É **vivo**: quem entra, sai, marca **Cancelado** ou troca de telefone muda o quadro na hora. Usa sempre o nome, porque o N. da lista muda quando alguém desiste.
- **Mudar** e **Novo grupo ou lugar** deixam juntar, separar e pedir lugar: na frente, no fundo, lado do motorista, lado contrário, janela, próximo ao banheiro e um recado de até 120 letras. Vale para um grupo ou para uma pessoa só.
- O que o pai muda **vale mais** que a sugestão e fica só naquela viagem. Parente que chegar depois com o mesmo telefone entra no grupo dele. Quem foi separado não volta sozinho.
- **Voltar à sugestão** apaga o que foi marcado.
- Não mexe nas **Anotações**, que continuam só do pai. Não escolhe poltrona.
- No PDF entra só com **Quem viaja junto** marcado, depois da lista. Ali o número ao lado do nome é o N. daquela mesma folha.

### Anotações da viagem

- Cada viagem tem **um** texto livre, no painel **Anotações desta viagem**, abaixo da lista de pessoas.
- O texto é **formatado, tipo Word**. Barra de botões: **Título**, **Negrito**, **Itálico**, **Sublinhado**, **Lista**, **Lista numerada**, **Realce** (marca-texto amarelo), **3 cores** de texto (marrom, verde, azul) e **Limpar formatação**. No celular e no tablet a barra fica **embaixo do texto**, para o menu de copiar do aparelho não cobrir os botões.
- O botão do formato que está ligado fica aceso. Título e Realce desligam no segundo clique.
- Selecione o texto e toque no botão. No celular o botão segura a seleção, então ela não some ao tocar.
- Colar entra como **texto puro**: não vem formatação de fora.
- Grava só no botão **Salvar anotações**. O selo ao lado do título diz **Gravado**, **Falta gravar** ou **Gravando…**.
- Sair da viagem com texto sem gravar pergunta antes.
- É só daquela viagem. Não aparece nas outras e não mexe em pessoa nenhuma. No PDF entra só com **Anotações** marcado, depois da tabela, com título, negrito, itálico, sublinhado, listas, realce e as três cores.
- Na lista de viagens, quem tem anotação ganha uma **barra âmbar** na borda da data. Passar o mouse mostra o começo do texto.
- Limite de 20000 caracteres de HTML. Só entra o que a lista branca aceita (`src/lib/richText.js`); o servidor recusa o resto.

## Pessoa

- Cadastro geral. Quem entra numa viagem também entra nesta lista.
- Campos: Nome (obrigatório), Telefone, Tipo (CPF por padrão, RG, Certidão, Outro), Número, ponto de **Uberlândia → Pirapora** e ponto de **Pirapora → Uberlândia**. Telefone `(34) 98886-1577`. CPF `000.000.000-00`, RG `00.000.000-0`, Certidão em blocos.
- **Nome** e os dois pontos ficam como o pai escrever. Só tira espaços sobrando.
- O ponto que já existia continua em **Uberlândia → Pirapora**. O outro começa vazio.
- Ao digitar um ponto, até 8 textos já usados **naquele** itinerário (**Já usado — escolher para padronizar**).
- Na lista: **UDI x Pira** (azul) e **Pira x UDI** (bege), na mesma linha. A mesma cor vale na coluna **Itinerário** de Referências, na **Ref.** da viagem e no rótulo do cadastro. No desktop a tabela cabe na tela. No celular, rola para o lado.
- Nova pessoa e Editar: popup no centro. Com 2 letras no nome, até 8 cadastros (**Já cadastrada — escolher para usar**, bloco âmbar).
- Editar atualiza em **todas** as viagens. Excluir tira da lista e de todas as viagens.
- **Viagens** (número) abre o histórico. **Última** abre a viagem e destaca a pessoa. Lugar marcado como **Cancelado** não conta aqui.
- A lista da planilha entra com `docker compose exec app node scripts/import-people.cjs`. Só cadastro geral, sem duplicar.

### Nome repetido

- Duplicata aqui é **mesmo nome**, ignorando acento, maiúscula e espaços sobrando. `JOSE DA SILVA`, `josé da silva` e `Jose  Da   Silva` são o mesmo.
- Cada grupo ganha **uma cor pastel** na linha inteira. São 6 cores; se houver mais grupos, elas se repetem.
- Antes do nome aparece um selo **N×** dizendo quantos cadastros têm aquele nome.
- No título da tela aparece **M repetidas**. O botão **Só nomes repetidos** filtra.
- Uma legenda embaixo do botão explica a cor e o selo.
- **Cores e selo** só **avisam**, e só pelo nome. Documento igual com nome diferente não ganha cor: aparece em **Juntar repetidos**.

### Juntar repetidos

- Botão **Juntar repetidos** em Pessoas. Mostra, de dois em dois, cadastros com o **mesmo documento** ou o **mesmo nome**. Primeiro quem está duas vezes na mesma viagem.
- O app **não junta nada sozinho**. O pai escolhe **Juntar**, **Não é a mesma pessoa** (o par não volta) ou **Pular**. Parentes com o CPF de outro são comuns.
- Já vem marcado para ficar quem tem mais viagens; dá para trocar.
- Ao juntar, as viagens passam para quem fica e os campos vazios são completados com os do outro. O nome é o de quem fica.
- Os dois na mesma viagem viram **um lugar só**: **Pago** se um dos dois estava pago, e fica o status mais forte dos dois (Confirmado, depois Reserva, Sem resposta, Cancelado).
- **Desfazer** separa de novo, nas 20 últimas junções. Se a vaga já foi ocupada, avisa e não desfaz.

### Documento já cadastrado

- Ao digitar um documento que já existe, o formulário mostra de quem é. Para salvar, escolha **Usar este cadastro** ou **É outra pessoa**.
- Ao editar, só avisa se o número mudou.
- CPF inválido mostra um aviso, mas deixa salvar.

## Referências

- Aba ao lado de Pessoas, no mesmo formato da lista: busca, tabela e paginação. No celular a barra mostra **Pontos**.
- Colunas: **Ponto**, **Itinerário**, **Pessoas**, **Corrigir** e **Mudar**. Cada ponto aparece **uma vez**. O número em Pessoas abre os nomes. Textos iguais, ignorando maiúscula, acento e espaço sobrando, ficam juntos.
- **Mudar itinerário** passa o ponto para o outro sentido e vale para todas as pessoas daquele ponto. A confirmação diz quantas mudam. Se alguém já tiver outro ponto no destino, avisa que esse ponto será trocado.
- **Corrigir nome** troca o texto do grupo inteiro.
- O cadastro da pessoa continua com texto livre. A lista de Pessoas não tem botão de mover uma pessoa só.

## Passageiro

- Busca filtra quem já está na viagem. Se não achar, oferece Colocar ou cadastrar.
- Cadastro novo senta como **Pendente**. Tirar tira só desta viagem.
- Colunas: N., Nome, Tipo, Número, Ref. do itinerário da viagem, Telefone, **WhatsApp**, **Status**, ★, Pagamento, Editar, Tirar.
- Pagamento: Pago (verde) ou Pendente (âmbar). Sem valor. Não cabe mais gente que as vagas.

### Status do passageiro (Reserva, Confirmado, Sem resposta, Cancelado)

**Status** fica entre o WhatsApp e a estrela. Tocar abre um popup com o nome, o **N.** e o **telefone** da pessoa e as quatro opções: **Reserva**, **Confirmado**, **Sem resposta**, **Cancelado** (a atual vem marcada). Tocar numa opção só **marca**; a mudança acontece no **Salvar**, que fica apagado enquanto nada mudou. **Pagamento** abre o mesmo tipo de popup com **Pago** e **Pendente**. **Cancelar**, fechar a janela ou o voltar do celular não mudam nada, então um toque sem querer não altera ninguém. Na tela aparece curto: `Res.`, `Conf.`, `S/R`, `Canc.`, com ícone e cor (cinza-azulado, azul, roxo, vermelho; nada de verde ou âmbar, que são Pago e Pendente). Passar o mouse mostra o nome inteiro.

- Quem entra na viagem começa como **Reserva**. Quem já estava antes da V1.11.0 como "vai" virou **Reserva** (o pai confirma um por um); quem estava "não vai" virou **Cancelado**.
- Reserva, Confirmado e Sem resposta **ocupam o lugar**: contam nas Vagas, na Lotação, nos Pagos e na numeração.
- **Cancelado** é o antigo "não vai": linha **cinza**, nome **riscado**, pagamento cinza, **vaga livre**. Não conta em nada. A pessoa **não é apagada**; o N. fica **—** mas o lugar continua na ordem. Sair de Cancelado precisa de vaga livre.
- **Mesmo telefone**: se outras linhas da viagem têm o mesmo telefone (família), o popup de Status mostra embaixo das opções **"Mudar também"**, com cada pessoa (N., nome, status atual) e uma caixinha **desmarcada**. Só muda quem for marcado, e só no Salvar. O telefone é comparado só pelos dígitos, sem o 55; telefone vazio ou curto não junta ninguém.
- **WhatsApp** do passageiro abre um popup (nome, N., telefone e quem mais usa o número) com **Pedir confirmação** ou **Conversa livre**, e **Cancelar** / **Abrir WhatsApp**. O pedido de confirmação não cita nome (o número pode ser de uma família), traz trajeto e data em negrito, no máximo um emoji, e sorteia uma de três versões para não parecer robô. A saudação segue a hora. O texto só abre pronto; o pai envia.
- O PDF imprime **Só confirmados** ou **Confirmados + Reservas**, conforme a escolha no popup Baixar lista. Sem resposta e Cancelado nunca saem. O cabeçalho mostra quantas reservas e quantos sem resposta há.
- O topo da viagem mostra quantos confirmados, reservas, sem resposta e cancelados. Sempre abreviados e com largura fixa (`3 Conf.`, `17 Res.`, `0 S/R`, `1 Canc.`), para a tela não se mexer ao trocar um status; no celular ficam numa linha só. Segurar mostra por extenso.

## Popups e campos

Tudo abre no centro, com fundo escuro. No celular o fundo fica **desfocado**.

| Popup | Campos |
| --- | --- |
| Nova / alterar viagem | Data, Rota, Vagas |
| Nova / editar pessoa | Nome; Telefone, Tipo e Número; ponto de Uberlândia → Pirapora e ponto de Pirapora → Uberlândia |
| Histórico | Tabela de viagens |
| Status do passageiro | Nome, N., telefone; Reserva, Confirmado, Sem resposta, Cancelado; "Mudar também" (mesmo telefone); Cancelar / Salvar |
| Pagamento do passageiro | Nome, N., telefone; Pago, Pendente; Cancelar / Salvar |
| WhatsApp do passageiro | Nome, N., telefone, quem usa o mesmo número; Pedir confirmação, Conversa livre; Cancelar / Abrir WhatsApp |
| Excluir / tirar / cancelar viagem / voltar viagem / anotações sem gravar / Ajustes | Texto + ações |

Cancelar, clique fora ou Esc fecha. O popup não passa da tela.

O **voltar do celular** (e do navegador) fecha o popup aberto ou volta para a tela anterior, sem sair do app. Na viagem com anotação sem gravar, pergunta antes.

## Cores

- Uberlândia: `#D7E4F4` / `#1A3F7A`.
- Pirapora: `#F1E0C8` / `#6B3A12`.
- Data, Lotação, Pagos: `#F3F1EC`.
- Pessoa destacada: `#F3E6CF`.
- Linha cancelada ou **Cancelado**: `#E3E6EA` com texto `#6B7280`.
- Selo Cancelada / Cancelado / Não foi: `#FEE2E2` / `#991B1B`.
- Status do passageiro: Reserva `#F1F5F9` / `#334155`; Confirmado `#DBEAFE` / `#1E3A8A`; Sem resposta `#EDE9FE` / `#5B21B6`; Cancelado `#FEE2E2` / `#991B1B`. Sem verde nem âmbar, que são Pago e Pendente.
- Anotações: **Gravado** `#F0FDF4` / `#1F5B38`; **Falta gravar** `#FFFBEB` / `#92400E`.
- Barra de "tem anotação" na lista: `#D97706`. Realce no texto: `#FDE68A`.
- Cores de texto das anotações: marrom `#B45309`, verde `#1F5B38`, azul `#1A3F7A`.
- Nome repetido, 6 cores pastel: `#FBE4E6`, `#E2F0E4`, `#E6E6F8`, `#FDF0D9`, `#DCF0F2`, `#F8E6D8`.

## WhatsApp

- Ajustes grava **um** número. Esse número só serve para enviar a lista da viagem.
- **Baixar** abre o popup **Baixar lista**: escolhe **Só confirmados** ou **Confirmados + Reservas** e, em **Colunas do PDF** (nasce fechado, abre no toque), marca as colunas (Número, Nome, Documento, Ref., Pagamento, Quem viaja junto, Anotações). As escolhas ficam lembradas. Com reservas, a coluna **Status** entra sozinha. **Ref.** sai com o ponto do itinerário daquela viagem. Documento junta tipo e número. Sem Tipo e Telefone soltos. Sem quebra de linha.
- **Abrir**, na lista de viagens, só abre o WhatsApp do número dos Ajustes. Não baixa o PDF.
- Mensagem da lista: Bom dia / Boa tarde / Boa noite, Cumpadre; cita a viagem; Abraço. No computador abre o WhatsApp no navegador.
- Na lista de pessoas da viagem, a coluna **WhatsApp** abre um **popup** antes de abrir a conversa **daquela pessoa** (telefone do cadastro). Mostra nome, N., telefone e quem mais usa o mesmo número, com duas opções e **Cancelar** / **Abrir WhatsApp** (só acende depois de escolher):
  - **Pedir confirmação**: abre com a mensagem pronta. Não cita nome (o número pode ser de uma família). Traz trajeto e data em **negrito**, saudação pela hora (bom dia / boa tarde / boa noite), no máximo um emoji, e sorteia uma de **três versões** para não parecer robô. Sem ponto de embarque. O ano só aparece se a viagem estiver a mais de 6 meses. O pai pode editar antes de enviar.
  - **Conversa livre**: abre a conversa em branco.
- Sem telefone válido, o botão fica desativado. No celular abre o app; no computador, o WhatsApp no navegador.

## O que não muda sozinho

- Criar ou alterar uma viagem não altera as outras.
- Excluir viagem ou tirar assento não apaga pessoa.
- Cancelar viagem não apaga nada: só muda o estado e a aba. **Voltar** desfaz.
- Marcar **Cancelado** não tira a pessoa da viagem nem apaga o cadastro.
- Anotações são de cada viagem. Não aparecem em nenhuma outra tela. No PDF só entram se **Anotações** estiver marcado, e saem com a formatação da tela.
- Cadastro repetido só **avisa**. O app só junta quando o pai toca em **Juntar**, e dá para desfazer.
- Não há preço. Ajustes só grava o WhatsApp da lista. O botão de cada passageiro usa o telefone do cadastro.
- A tela não gera a semana.
