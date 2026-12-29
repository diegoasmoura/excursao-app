# Excursão — Uberlândia ↔ Pirapora

Painel para o pai controlar as viagens de ônibus. Texto grande, tabelas de grade, poucas telas. Sem preço: só **pago** ou **pendente**.

## Como acessar

- Na internet (túnel Cloudflare `dihan-nas`): [https://excursao.questlyforms.com.br](https://excursao.questlyforms.com.br)
- Na rede da casa: `http://IP-DO-NAS:3005` (hoje o NAS usa `192.168.0.2:3005`)

Usuário: **Gomoura**. A senha não fica escrita aqui: troque em **Ajustes → Trocar a senha do app** (mínimo 8 caracteres; os outros aparelhos precisam entrar de novo). Depois de 5 senhas erradas seguidas, o app pede para esperar até 15 minutos. Dá para ver a senha ao digitar. **Lembrar neste computador** mantém logado até **Sair**. Sem isso, fecha o navegador e precisa entrar de novo. Na primeira subida do banco o usuário é criado sozinho, com a senha de `ADMIN_PASSWORD` (arquivo `.env`) ou uma sorteada que aparece no log.

## Como rodar no Mac

```bash
npm install
npm run server   # API em http://localhost:3005
npm run dev      # tela em http://localhost:5173
```

Dados ficam em `database.sqlite`. O Vite encaminha `/api` para a porta 3005. O `.env` e o banco **não** vão para o Git.

## No NAS (Docker)

Pasta: `/Volume1/docker/excursao-app`

```bash
git clone https://github.com/diegoasmoura/excursao-app.git
cd excursao-app
mkdir -p data
docker compose up -d --build
```

O SQLite é compilado na imagem (o binário pronto pedia uma glibc que o NAS não tem). O banco fica em `data/database.sqlite`.

Atualizar:

```bash
cd /Volume1/docker/excursao-app
git pull
docker compose up -d --build
docker compose ps
```

Tem que aparecer **Up**. Conferir log: `docker compose logs --tail 20`.

A versão (`V1.16.2`) aparece na tela de Entrar e, no computador, no menu, ao lado de Administração. No celular fica no alto da tela **Viagens**, à direita do título, em letra pequena. O número fica em `package.json`. **Cada commit sobe essa versão** (correção `1.10.3`, função nova `1.11.0`, mudança grande `2.0.0`). Se mudou depois do update no NAS, o app novo entrou.

Importar a lista de pessoas (360 cadastros, sem duplicar documento ou nome+telefone). Só entra na lista geral; não senta em viagem. Depois do build:

```bash
docker compose exec app node scripts/import-people.cjs
```

Pode rodar de novo: quem já está no banco é pulado. No Mac, com o servidor local: `npm run import-people`.

## DNS (Cloudflare)

Túnel **dihan-nas**, rota **Published application**:

- Hostname: `excursao.questlyforms.com.br`
- Service: `HTTP` → `192.168.0.2:3005` (igual aos outros apps do túnel; não usar `localhost`)

O HTTPS fica no Cloudflare. No celular, com esse endereço, o Chrome deixa **Instalar app**.

### Instalar no celular (PWA)

1. Abra `https://excursao.questlyforms.com.br` (ou o IP do NAS na mesma Wi-Fi).
2. **iPhone:** Compartilhar → **Adicionar à Tela de Início**.
3. **Android:** menu → **Instalar app**. Na tela de login pode aparecer **Instalar no celular**.

---

## Para quem é

Uso interno. Leitor mais velho: botão grande, confirmação no centro, sem jargão.

Na barra: **Viagens**, **Pessoas**, **Referências** (no celular, **Pontos**), Ajustes (WhatsApp) e **Sair**. No celular, **Ajustes** fica marcado enquanto o popup está aberto.

O quadro ao lado da barra muda de cor, suave: Viagens (azul-cinza), Pessoas (areia), Referências (azul-claro), detalhe da viagem (sálvia), Ajustes (lavanda).

---

## Regras de negócio

### Viagem

Uma viagem é **uma data + uma rota + um número de vagas**. Nova viagem abre com **45** vagas. A data é escolhida na criação. **Não há dia fixo** para ida ou volta. Trocar a rota não muda a data. Cria **uma de cada vez**. Não cria o par sozinho.

Rotas: Uberlândia → Pirapora ou Pirapora → Uberlândia. Um campo só (**Rota**). Mesma cidade nos dois lados não existe.

Alterar só muda **aquela** viagem. Quem estava sentado **não é apagado**.

Abas **Próximas**, **Realizadas** e **Canceladas**. Entre Próximas e Realizadas a viagem muda sozinha quando a data passa (hoje ainda é próxima). Para Canceladas só vai o que o pai cancelar.

Colunas: Data, **Dia** (Dom, Seg, Ter, Qua, Qui, Sex, Sáb), Origem, Destino, Lotação (`ocupados / vagas`), Pagos, Baixar, Abrir, Alterar e **Cancelar**. Na aba Canceladas as duas últimas viram **Voltar** e **Excluir de vez**. Sem pendentes. Sem preço. A lista pagina: só as linhas que cabem na tela.

No desktop, Origem e Destino ficam justas; os ícones de ação têm área maior no celular (dedo).

No celular em pé a grade usa nomes curtos (**Uber**, **Pira**) e a data sem o ano atual (`16/12`; outro ano aparece, `10/01/27`). A letra é grande e, de Data até **Lotação**, tudo aparece sem arrastar; Pagos e os botões ficam para o lado. Deitado, os nomes voltam por extenso. A grade se ajusta sozinha ao virar a tela.

Alterar fica na lista. Na tela da viagem há **Voltar** (no celular, só a seta) na mesma linha da data e da rota. Clicar na linha abre os passageiros.

Quem tem anotação mostra um bloquinho ao lado da data. Linha cancelada fica cinza, com a data riscada e o selo **Cancelada**.

#### Cancelar viagem

Cancelar existe em dois lugares: no ícone da linha e no botão **Cancelar viagem** dentro da tela da viagem. No celular o botão de dentro é grande — não precisa arrastar a tabela até a última coluna.

A confirmação diz quantas pessoas vão, quantas pagas e quantas não vão. Cancelar **não apaga nada**: a viagem muda de aba, as pessoas continuam sentadas e a lista continua lá. Dentro da viagem cancelada aparecem **Voltar viagem** e **Excluir de vez**.

**Voltar** devolve para Próximas ou Realizadas conforme a data. **Excluir de vez** só existe em viagem cancelada, pede confirmação e apaga a viagem e os lugares — as pessoas continuam na lista geral.

#### Quem viaja junto

- O quadro nasce **recolhido**, só com o título e a contagem (`10 grupos`). Um toque abre ou fecha.
- Painel na tela da viagem, entre a lista e as anotações. Junta quem tem o **mesmo telefone** ou o **mesmo documento** naquela viagem.
- É **vivo**: quem entra, sai, marca **Cancelado** ou troca de telefone muda o quadro na hora. Usa sempre o nome, porque o N. da lista muda quando alguém desiste.
- **Mudar** e **Novo grupo ou lugar** deixam juntar, separar e pedir lugar: na frente, no fundo, lado do motorista, lado contrário, janela, próximo ao banheiro e um recado de até 120 letras. Vale para um grupo ou para uma pessoa só.
- O que o pai muda **vale mais** que a sugestão e fica só naquela viagem. Parente que chegar depois com o mesmo telefone entra no grupo dele. Quem foi separado não volta sozinho.
- **Voltar à sugestão** apaga o que foi marcado.
- Não mexe nas **Anotações**, que continuam só do pai. Não escolhe poltrona.
- No PDF entra só com **Quem viaja junto** marcado, depois da lista. Ali o número ao lado do nome é o N. daquela mesma folha.

#### Anotações da viagem

Cada viagem tem **um** texto livre no painel **Anotações desta viagem**, abaixo da lista de pessoas.

O texto é **formatado, tipo Word**. A barra de botões tem **Título**, **Negrito**, **Itálico**, **Sublinhado**, **Lista**, **Lista numerada**, **Realce** (marca-texto amarelo), **3 cores** de texto (marrom, verde, azul) e **Limpar formatação**. No celular e no tablet a barra fica **embaixo do texto**, para o menu de copiar do aparelho não cobrir os botões. O botão do formato ligado fica aceso; Título e Realce desligam no segundo clique. Selecione o texto e toque no botão — no celular o botão segura a seleção, então ela não some. Colar entra como texto puro.

Grava só no botão **Salvar anotações**; o selo ao lado do título diz **Gravado**, **Falta gravar** ou **Gravando…**. Sair com texto sem gravar pergunta antes.

É só daquela viagem: não aparece nas outras e não mexe em pessoa nenhuma. No PDF entra só se **Anotações** estiver marcada em Colunas do PDF. Aí o texto vai depois da tabela, com título, negrito, itálico, sublinhado, listas, realce amarelo e as três cores. Na lista de viagens, quem tem anotação ganha uma **barra âmbar** na borda da data, e passar o mouse mostra o começo do texto. Limite de 20000 caracteres.

Sem biblioteca de editor: é um `contentEditable` e tudo que entra passa por uma lista branca (`src/lib/richText.js`). O servidor recusa marcação perigosa como segunda barreira.

#### Nome repetido na lista de pessoas

Duplicata aqui é **mesmo nome**, ignorando acento, maiúscula e espaços sobrando: `JOSE DA SILVA`, `josé da silva` e `Jose  Da   Silva` são o mesmo.

Cada grupo ganha **uma cor pastel** na linha (6 cores, que se repetem se houver mais grupos) e um selo **N×** antes do nome dizendo quantos cadastros existem com ele. O título da tela mostra **M repetidas** e o botão **Só nomes repetidos** filtra.

As cores só **avisam**, e só pelo nome.

#### Juntar repetidos

- Botão **Juntar repetidos** em Pessoas. Mostra, de dois em dois, cadastros com o **mesmo documento** ou o **mesmo nome**. Primeiro quem está duas vezes na mesma viagem.
- O app **não junta nada sozinho**. O pai escolhe **Juntar**, **Não é a mesma pessoa** (o par não volta) ou **Pular**. Parentes com o CPF de outro são comuns.
- Já vem marcado para ficar quem tem mais viagens; dá para trocar.
- Ao juntar, as viagens passam para quem fica e os campos vazios são completados com os do outro. O nome é o de quem fica.
- Os dois na mesma viagem viram **um lugar só**: **Pago** se um dos dois estava pago, e fica o status mais forte dos dois (Confirmado, depois Reserva, Sem resposta, Cancelado).
- **Desfazer** separa de novo, nas 20 últimas junções. Se a vaga já foi ocupada, avisa e não desfaz.

#### Documento já cadastrado

- Ao digitar um documento que já existe, o formulário mostra de quem é. Para salvar, escolha **Usar este cadastro** ou **É outra pessoa**.
- Ao editar, só avisa se o número mudou.
- CPF inválido mostra um aviso, mas deixa salvar.

### Pessoa (cadastro geral)

Pessoa é cadastro. Quem entra numa viagem também entra nesta lista. Tirar da viagem **não** apaga o cadastro.

Campos:

- Nome (obrigatório) — o pai escreve como quiser; só tira espaços sobrando
- Telefone
- Tipo de documento: CPF, RG, Certidão ou Outro
- Número (tipo e número separados)
- Ponto de espera, um para cada itinerário. **Uberlândia → Pirapora** guarda o que já estava cadastrado. **Pirapora → Uberlândia** começa vazio. Na tabela: **UDI x Pira** (azul) e **Pira x UDI** (bege), na mesma linha. A mesma cor aparece na coluna **Itinerário** de Referências, na **Ref.** da viagem e no rótulo do cadastro. No computador as duas dividem o espaço da antiga Ref. e a tabela continua cabendo na tela. No celular, rola para o lado, com largura mínima em cada ponto. Ao digitar, sugere até 8 textos já usados **naquele** itinerário (**Já usado — escolher para padronizar**). Só tira espaços sobrando.

Nova pessoa e Editar: **mesmo popup central**. Com 2 letras no nome, até 8 cadastros (**Já cadastrada — escolher para usar**, bloco âmbar). Na viagem o botão vira **Colocar nesta viagem**. Editar atualiza em **todas** as viagens. Excluir tira da lista e de todas as viagens.

Na tabela de Pessoas:

- **Viagens**: quantas viagens (próximas e realizadas). Número maior que zero abre o histórico. Lugar marcado como **Cancelado** não conta.
- **Última**: data da mais recente (também a que ainda vai acontecer). Clique abre a viagem e **destaca** a pessoa.
- No desktop a tabela cabe na tela. No celular, rola para o lado. Pagina sozinha.
- No histórico, linha cinza com o selo **Não foi** ou **Viagem cancelada** não conta na coluna **Viagens**.

### Referências

Aba ao lado de Pessoas, no mesmo formato da lista: busca, tabela e paginação. No celular o rótulo da barra é **Pontos**. Colunas: **Ponto**, **Itinerário**, **Pessoas**, **Corrigir** e **Mudar**. Cada ponto aparece **uma vez**. O número em Pessoas abre os nomes. Textos iguais, ignorando maiúscula, acento e espaço sobrando, ficam juntos.

**Mudar itinerário** passa aquele ponto para o outro sentido e vale para todas as pessoas do grupo. A confirmação diz o texto, os dois itinerários e quantas pessoas mudam. Se alguém já tiver outro ponto no destino, avisa que esse ponto será trocado.

**Corrigir nome** troca o texto do grupo inteiro. O cadastro da pessoa continua aceitando texto livre. A lista de Pessoas não tem botão de mover uma pessoa só.

### Passageiro

- Busca filtra quem já está sentado. Se não achar, oferece Colocar da lista geral ou cadastrar.
- Cadastro novo entra como **Pendente** e **Reserva**.
- Tirar tira só desta viagem. Colunas: N., Nome, Tipo, Número, Ref. do itinerário da viagem, Telefone, **WhatsApp**, **Status**, ★, Pagamento, Editar, Tirar.
- Pagamento: **Pago** (verde) ou **Pendente** (âmbar). Sem reais.
- Não cabe mais gente que as vagas.

#### Status do passageiro (Reserva, Confirmado, Sem resposta, Cancelado)

**Status** fica entre o WhatsApp e a estrela. Tocar abre um popup com o nome, o **N.** e o **telefone** da pessoa e as quatro opções: **Reserva**, **Confirmado**, **Sem resposta**, **Cancelado** (a atual vem marcada). Tocar numa opção só **marca**; a mudança acontece no **Salvar**, que fica apagado enquanto nada mudou. **Pagamento** abre o mesmo tipo de popup com **Pago** e **Pendente**. **Cancelar**, fechar a janela ou o voltar do celular não mudam nada, então um toque sem querer não altera ninguém. Na tela aparece curto: `Res.`, `Conf.`, `S/R`, `Canc.`, com ícone e cor (cinza-azulado, azul, roxo, vermelho; nada de verde ou âmbar, que são Pago e Pendente). Passar o mouse mostra o nome inteiro.

- Quem entra na viagem começa como **Reserva**. Quem já estava antes da V1.11.0 como "vai" virou **Reserva** (o pai confirma um por um); quem estava "não vai" virou **Cancelado**.
- Reserva, Confirmado e Sem resposta **ocupam o lugar**: contam nas Vagas, na Lotação, nos Pagos e na numeração.
- **Cancelado** é o antigo "não vai": linha **cinza**, nome **riscado**, pagamento cinza, **vaga livre**. Não conta em nada. A pessoa **não é apagada**; o N. fica **—** mas o lugar continua na ordem. Sair de Cancelado precisa de vaga livre.
- **Mesmo telefone**: se outras linhas da viagem têm o mesmo telefone (família), o popup de Status mostra embaixo das opções **"Mudar também"**, com cada pessoa (N., nome, status atual) e uma caixinha **desmarcada**. Só muda quem for marcado, e só no Salvar. O telefone é comparado só pelos dígitos, sem o 55; telefone vazio ou curto não junta ninguém.
- **WhatsApp** do passageiro abre um popup (nome, N., telefone e quem mais usa o número) com **Pedir confirmação** ou **Conversa livre**, e **Cancelar** / **Abrir WhatsApp**. O pedido de confirmação não cita nome (o número pode ser de uma família), traz trajeto e data em negrito, no máximo um emoji, e sorteia uma de três versões para não parecer robô. A saudação segue a hora. O texto só abre pronto; o pai envia.
- O PDF imprime **Só confirmados** ou **Confirmados + Reservas**, conforme a escolha no popup Baixar lista. Sem resposta e Cancelado nunca saem. O cabeçalho mostra quantas reservas e quantos sem resposta há.
- O topo da viagem mostra quantos confirmados, reservas, sem resposta e cancelados. Sempre abreviados e com largura fixa (`3 Conf.`, `17 Res.`, `0 S/R`, `1 Canc.`), para a tela não se mexer ao trocar um status; no celular ficam numa linha só. Segurar mostra por extenso.

### Popups

Tudo abre no **centro**. No celular o fundo fica desfocado.

- Nova / alterar viagem — Data, Rota, Vagas
- Nova / editar pessoa — Nome, Telefone, Tipo, Número, ponto de Uberlândia → Pirapora e ponto de Pirapora → Uberlândia
- Status, Pagamento e WhatsApp do passageiro — nome, N. e telefone no topo; escolher só marca; **Cancelar** / **Salvar** (ou **Abrir WhatsApp**) na barra de baixo
- Histórico, excluir viagem, excluir pessoa, tirar da viagem, Ajustes (WhatsApp)

Cancelar, clique fora ou Esc fecha.

### WhatsApp e PDF

- Ajustes grava **um** número. Esse número só serve para enviar a lista da viagem.
- **Baixar** abre o popup **Baixar lista**: escolhe **Só confirmados** ou **Confirmados + Reservas** e, em **Colunas do PDF** (nasce fechado, abre no toque), marca as colunas (Número, Nome, Documento, Ref., Pagamento, Quem viaja junto, Anotações). As escolhas ficam lembradas. Com reservas, a coluna **Status** entra sozinha. **Ref.** sai com o ponto do itinerário daquela viagem. Documento junta tipo e número. Sem Tipo e Telefone soltos. Uma linha, sem quebra (`lista-25-09-2026-uberlandia-pirapora.pdf`). Com **Quem viaja junto** marcado, os grupos só mostram quem saiu na lista.
- **Abrir**, na lista de viagens, só abre o WhatsApp do número dos Ajustes. Não baixa o PDF.
- Mensagem da lista: Bom dia / Boa tarde / Boa noite, Cumpadre; cita a viagem; Abraço. No computador abre o WhatsApp no navegador.
- Na lista de pessoas da viagem, a coluna **WhatsApp** abre um **popup** antes de abrir a conversa **daquela pessoa** (telefone do cadastro). Mostra nome, N., telefone e quem mais usa o mesmo número, com duas opções e **Cancelar** / **Abrir WhatsApp** (só acende depois de escolher):
  - **Pedir confirmação**: abre com a mensagem pronta. Não cita nome (o número pode ser de uma família). Traz trajeto e data em **negrito**, saudação pela hora (bom dia / boa tarde / boa noite), no máximo um emoji, e sorteia uma de **três versões** para não parecer robô. Sem ponto de embarque. O ano só aparece se a viagem estiver a mais de 6 meses. O pai pode editar antes de enviar.
  - **Conversa livre**: abre a conversa em branco.
- Sem telefone válido, o botão fica desativado. No celular abre o app; no computador, o WhatsApp no navegador.

### Cores das cidades

- Uberlândia: `#D7E4F4` / `#1A3F7A`
- Pirapora: `#F1E0C8` / `#6B3A12`
- Data, Lotação, Pagos: `#F3F1EC`
- Pessoa destacada: `#F3E6CF`
- Linha cancelada ou **Cancelado**: `#E3E6EA` com texto `#6B7280`
- Selo Cancelada / Cancelado / Não foi: `#FEE2E2` / `#991B1B`
- Status do passageiro: Reserva `#F1F5F9` / `#334155`; Confirmado `#DBEAFE` / `#1E3A8A`; Sem resposta `#EDE9FE` / `#5B21B6`; Cancelado `#FEE2E2` / `#991B1B`. Sem verde nem âmbar, que são Pago e Pendente
- Anotações: **Gravado** `#F0FDF4` / `#1F5B38`; **Falta gravar** `#FFFBEB` / `#92400E`
- Barra de "tem anotação" na lista: `#D97706`. Realce no texto: `#FDE68A`
- Cores de texto das anotações: marrom `#B45309`, verde `#1F5B38`, azul `#1A3F7A`
- Nome repetido, 6 cores pastel: `#FBE4E6`, `#E2F0E4`, `#E6E6F8`, `#FDF0D9`, `#DCF0F2`, `#F8E6D8`

### O que o sistema não faz

- Não cobra, não soma dinheiro, não tem preço.
- Não muda viagens antigas ao criar uma nova.
- Não apaga pessoa ao excluir viagem ou ao tirar o assento.
- Não apaga nada ao **cancelar viagem**: só muda o estado e a aba. **Voltar** desfaz.
- Não tira a pessoa da viagem ao marcar **Cancelado**: só marca, e a vaga fica livre.
- Anotações são de cada viagem. Não aparecem em outra tela nem no PDF.
- Cadastro repetido só **avisa**. Só junta quando o pai toca em **Juntar**, e dá para desfazer.
- Ajustes só grava o WhatsApp da lista. O botão de cada passageiro usa o telefone do cadastro.
- Não cria ida e volta no mesmo clique. Não gera a semana na tela.

---

## Dados

- **people** — nome, telefone, tipo e número, ponto de Uberlândia → Pirapora (`reference_point`) e ponto de Pirapora → Uberlândia (`reference_point_back`)
- **trips** — data, origem, destino, vagas (padrão 45 nas novas), `status` (`upcoming` ou `cancelled`) e `notes` (HTML já limpo pela lista branca; texto puro de versão antiga continua abrindo certo)
- **passengers** — pessoa + viagem + pago/pendente + `attendance` (reserva, confirmado, sem_resposta, cancelado) + `is_cancelled` (1 só quando cancelado)
- **users** — administrador (`Gomoura`); senha em hash
- **sessions** — token até Sair ou expirar

As colunas novas entram sozinhas na subida do servidor (`ALTER TABLE` no `setupDatabase`). Banco antigo não precisa de migração manual.

`GET /api/trips` devolve `passenger_count`, `paid_count` e `dropped_count` — os dois primeiros já descontam quem marcou **Cancelado** — e `confirmed_count`, `reserved_count`, `no_answer_count` (só de quem ocupa lugar).

`GET /api/people` devolve `trip_count`, `last_trip_date` e `last_trip_id`, contando só lugares de quem vai.

Rotas novas: `PATCH /api/trips/:id/cancel`, `PATCH /api/trips/:id/restore`, `PATCH /api/trips/:id/notes`, `PATCH /api/passengers/:id/attendance` (`{ attendance }`; sair de cancelado exige vaga). A antiga `PATCH /api/passengers/:id/cancel` ainda funciona (cancelar = `cancelado`, voltar = `reserva`) para tela velha aberta.

Histórico de versões: [`CHANGELOG.md`](CHANGELOG.md).
