# neuraldesk

Um espaço de trabalho para conversar com o Claude sobre os seus próprios documentos. Você envia PDFs, textos e planilhas CSV, pergunta, e cada resposta chega como uma página tipografada com **notas na margem**: o trecho do documento que sustenta cada afirmação aparece ao lado, destacado como marca-texto.

Projeto de portfólio de **Isaac Mangelli Silva**.

**Ver online:** https://neuraldesk-jet.vercel.app (crie uma conta; o chat fica desativado até o dono configurar a chave da API)

> **Aviso sobre o chat:** a conversa usa a API oficial da Anthropic, que é **paga por uso** e exige uma chave (`ANTHROPIC_API_KEY`). **Sem a chave, o chat fica desativado** com uma explicação na tela; projetos, documentos, busca, biblioteca de prompts e a página de uso continuam funcionando. Não há nenhuma resposta de IA simulada no app.

![Tela de login com um exemplo de resposta e notas na margem](docs/login.png)

## Funcionalidades

- **Contas:** cadastro, login, logout e "sair de todos os aparelhos", com sessão por cookie httpOnly.
- **Projetos ("mesas"):** nome, instruções personalizadas (até 8.000 caracteres), modelo padrão e esforço de raciocínio padrão. Toda conversa e todo documento pertencem a um projeto; o projeto "Geral" é criado no cadastro.
- **Conversas com streaming:** a resposta aparece palavra por palavra. Há botão de parar (interrompe também no servidor), gerar de novo a última resposta, renomear, excluir e exportar em Markdown. O título vem do início da primeira mensagem, sem chamada extra à IA.
- **Documentos:** envie `.txt`, `.md`, `.csv` ou `.pdf` (até 4 MB) ou cole texto. O texto é extraído e dividido em trechos de cerca de 1.200 caracteres.
- **Citações e notas na margem:** em cada pergunta, o app busca até 6 trechos relevantes dos documentos do projeto e os envia ao Claude como fontes numeradas. As respostas citam como `[1]`, `[2]`; cada marcador é clicável e a nota correspondente mostra o nome do documento e o trecho. O histórico guarda as mesmas fontes de cada resposta.
- **Biblioteca de prompts:** salve prompts com variáveis como `{{assunto}}`; digitar `/` no campo de mensagem abre a lista e pede os valores.
- **Busca global e paleta de comandos** (`Ctrl`/`Cmd` + `K`): ir para um projeto ou conversa, nova conversa, buscar em conversas e documentos, abrir prompts e uso.
- **Uso e custo:** totais do dia e do mês, gráfico diário por modelo (SVG próprio) e as respostas mais caras. Os valores em dólar são **estimativas**.
- **Limites que protegem a sua conta na Anthropic:** teto diário de tokens por pessoa e global, mensagens por minuto e por hora, tamanho máximo da mensagem e das respostas.
- **Interface de caderno de pesquisa:** fontes Newsreader (respostas) e Instrument Sans (interface), modo escuro automático, atalhos visíveis e navegação por teclado. Quem ativa "reduzir movimento" no sistema recebe a versão sem animações.

| Mesa de trabalho (sem chave da API) | Documentos |
| --- | --- |
| ![Projeto com o chat desativado e as sugestões de uso](docs/mesa.png) | ![Documentos do projeto](docs/documentos.png) |

| Busca em conversas e documentos | Paleta de comandos |
| --- | --- |
| ![Busca com os termos destacados](docs/busca.png) | ![Paleta Ctrl+K](docs/paleta.png) |

As capturas foram feitas sem chave da API; por isso não mostram uma conversa respondida.

## Como conseguir a chave da API

1. Crie uma conta em [platform.claude.com](https://platform.claude.com) e abra o menu **API Keys**.
2. Crie uma chave e copie `.env.example` para `.env.local`, preenchendo `ANTHROPIC_API_KEY=...`. A chave fica só no servidor e nunca vai para o navegador.
3. A cobrança é **por uso** (por tokens), direto na sua conta da Anthropic. Os limites diários do neuraldesk (`USER_DAILY_TOKENS`, `GLOBAL_DAILY_TOKENS`, `MAX_OUTPUT_TOKENS`) existem para limitar o gasto, mas o valor oficial cobrado é o que aparece no console da Anthropic.

## Modelos e preços

Os modelos oferecidos são uma lista fechada no servidor; o navegador nunca escolhe um ID arbitrário. Preços em dólares por 1 milhão de tokens, conforme [a tabela de preços da Anthropic](https://platform.claude.com/docs/en/about-claude/pricing) (valores de novembro de 2026; ficam em `src/lib/pricing.ts`, confira na página antes de usar). **O custo mostrado no app é uma estimativa** calculada com essa tabela; os preços podem mudar.

| Modelo | Entrada | Saída | Leitura de cache | Escrita de cache |
| --- | --- | --- | --- | --- |
| `claude-opus-5-5` (padrão) | US$ 4 | US$ 20 | US$ 0,20 | US$ 5 |
| `claude-sonnet-5-5` | US$ 2 | US$ 10 | US$ 0,10 | US$ 2,50 |
| `claude-haiku-5-5` | US$ 0,10 | US$ 0,50 | US$ 0,01 * | US$ 0,125 * |

\* Os preços de cache do Haiku 5.5 são estimados como 0,1x e 1,25x do preço de entrada.

## Como funciona por dentro

- **Recuperação das fontes:** cada trecho é guardado numa coluna `tsvector` gerada (`to_tsvector('portuguese', ...)`) com índice GIN. A pergunta vira uma consulta com `websearch_to_tsquery` ligando as palavras com "ou", e os trechos são ordenados por `ts_rank_cd`. Os 6 melhores entram no pedido.
- **Fontes como dado, não instrução:** os trechos vão dentro de `<fontes>` na **última** mensagem da pessoa, escapados para um documento não conseguir fechar a tag. O prompt de sistema manda tratar o conteúdo como dado e ignorar ordens escritas nele.
- **Citações:** o modelo é instruído a citar com `[n]`. A interface troca os marcadores por botões clicáveis e alinha cada nota ao marcador na margem; em telas estreitas as notas viram blocos abaixo da resposta. As fontes de cada resposta ficam salvas na mensagem.
- **Prompt caching:** o prompt de sistema (texto fixo + instruções do projeto) vai com `cache_control: ephemeral`, sem datas nem ids que quebrem o cache. Os tokens de leitura e escrita de cache são guardados e entram no custo estimado.
- **Reserva de tokens:** antes de chamar a API, o servidor reserva (estimativa da entrada + `MAX_OUTPUT_TOKENS`) no contador do usuário e no global, com um único comando atômico no Postgres. Se passar do teto, responde 429 sem chamar a API. Depois da resposta, ajusta pela diferença; erro de API antes do stream devolve a reserva; ao parar ou falhar no meio, mantém a reserva por estimativa conservadora.
- **Streaming (SSE):** um Route Handler (`runtime nodejs`) devolve eventos `meta`, `delta`, `done` e `error`. Parar a resposta no navegador aborta a chamada no servidor e salva o texto parcial como "interrompida".
- **Erros do provedor** viram mensagens em português (chave inválida, limite de requisições, IA sobrecarregada, sem conexão); a mensagem original nunca chega ao navegador.
- **Raciocínio:** controlado por `output_config.effort` (baixo, médio, alto); o raciocínio não é exibido, só o estado "pensando".

## Stack

| Camada | Tecnologias |
| --- | --- |
| App | Next.js 16 (App Router), React 19, TypeScript estrito |
| Banco | PostgreSQL com Drizzle ORM: `pg` (Neon) em produção, PGlite no desenvolvimento e nos testes; migrações SQL versionadas |
| IA | `@anthropic-ai/sdk` |
| Documentos | `unpdf` (PDF), busca full-text do Postgres |
| Validação e logs | zod 4, pino |
| Interface | CSS Modules próprio, `react-markdown` + `remark-gfm` (sem HTML cru), `lucide-react` |
| Testes | Vitest, com cliente da Anthropic falso (nenhum teste chama a API real) |
| Infra | Vercel + Neon, Docker, GitHub Actions, CodeQL, Dependabot |

## Arquitetura

```
src/
  app/
    (auth)/            login e cadastro (página de exemplo + formulário)
    (app)/             área logada: projetos, conversas, documentos, prompts, uso, busca
    api/               Route Handlers (auth, projects, conversations, documents, prompts, search, health)
  components/          Shell, Palette, Composer, ConversationView, AssistantMessage (notas na margem) etc.
  lib/                 modelos, preços, citações, variáveis de prompt (código compartilhado com o navegador)
  server/              chat, anthropic, prompt, budget, ratelimit, documents, sessions, db, schema, http
  proxy.ts             CSP com nonce por requisição
drizzle/               migrações SQL geradas pelo drizzle-kit
tests/                 testes de rotas, segurança e bibliotecas
```

## Como rodar

Requisito: Node.js 24 ou superior.

```bash
npm install
cp .env.example .env.local   # opcional; coloque ANTHROPIC_API_KEY para ativar o chat
npm run dev                  # http://localhost:3000
```

No desenvolvimento os dados ficam em `data/pg` (PGlite).

> No Windows, se o PowerShell bloquear o `npm` ("a execução de scripts foi desabilitada"), use `npm.cmd` no lugar de `npm`.

### Docker

```bash
docker compose up --build   # http://localhost:3000
```

Os dados ficam no volume `neuraldesk-data` (PGlite) ou num Postgres externo, se você definir `DATABASE_URL`. Atrás de HTTPS, defina `COOKIE_SECURE=true`. O PGlite serve para uma única instância.

### Vercel + Neon (produção)

1. Crie o projeto na Vercel e conecte o repositório.
2. Em **Storage**, adicione um banco **Neon** e conecte ao projeto; a integração cria `DATABASE_URL`. Na Vercel a `DATABASE_URL` é obrigatória.
3. Em **Settings → Environment Variables**, adicione `ANTHROPIC_API_KEY` (como variável secreta) e, se quiser, ajuste os limites.
4. O `vercel.json` define a região São Paulo (`gru1`). As tabelas são criadas na primeira requisição (migrações com lock no banco).

### Variáveis de ambiente

Veja [.env.example](.env.example), que explica cada uma.

| Variável | Para que serve | Padrão |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | chave da API do Claude (sem ela, o chat fica desativado) | vazio |
| `DATABASE_URL` | Postgres (Neon); sem ela usa o PGlite | vazio |
| `DATABASE_PATH` | pasta do PGlite | `./data/pg` |
| `USER_DAILY_TOKENS` | teto diário de tokens por pessoa | `150000` |
| `GLOBAL_DAILY_TOKENS` | teto diário de tokens do servidor todo | `2000000` |
| `MAX_OUTPUT_TOKENS` | máximo de tokens por resposta | `4096` |
| `CHAT_PER_MINUTE` / `CHAT_PER_HOUR` | mensagens por pessoa por minuto e por hora | `8` / `60` |
| `HISTORY_MESSAGES` / `HISTORY_CHARS` | histórico enviado ao modelo | `20` / `60000` |
| `APP_ORIGINS` | origens extras aceitas em requisições que alteram dados | `http://localhost:3000` |
| `COOKIE_SECURE` | cookie só por HTTPS | `true` em produção |
| `SESSION_DAYS` | duração da sessão | `7` |
| `LOG_LEVEL` | nível dos logs | `info` |

Nunca coloque arquivos `.env*` no Git (só o `.env.example` vai para o repositório).

## Scripts

| Comando | O que faz |
| --- | --- |
| `npm run dev` | servidor de desenvolvimento |
| `npm run build` | build de produção |
| `npm start` | inicia o build de produção |
| `npm test` | testes (Vitest) |
| `npm run typecheck` | checagem de tipos |
| `npm run db:generate` | gera uma nova migração SQL em `drizzle/` depois de mudar `src/server/schema.ts` |

## API

Rotas que mudam dados exigem `Origin` do próprio site (ou de `APP_ORIGINS`). 🔒 = exige login.

| Método | Rota | Descrição |
| --- | --- | --- |
| GET | `/api/health` | status e conexão com o banco |
| POST | `/api/auth/register` | criar conta |
| POST | `/api/auth/login` | entrar |
| POST | `/api/auth/logout` | sair |
| POST | `/api/auth/logout-all` 🔒 | sair de todos os aparelhos |
| GET | `/api/auth/me` 🔒 | usuário atual |
| GET, POST | `/api/projects` 🔒 | listar e criar projetos |
| GET, PATCH, DELETE | `/api/projects/:id` 🔒 | ver, editar e excluir um projeto |
| GET, POST | `/api/projects/:id/conversations` 🔒 | listar e criar conversas |
| GET, POST | `/api/projects/:id/documents` 🔒 | listar e enviar documentos (arquivo ou texto colado) |
| DELETE | `/api/documents/:id` 🔒 | excluir um documento |
| GET, PATCH, DELETE | `/api/conversations/:id` 🔒 | ver (com mensagens), renomear e excluir |
| POST | `/api/conversations/:id/messages` 🔒 | enviar mensagem ou gerar de novo; resposta em SSE |
| GET | `/api/conversations/:id/export` 🔒 | baixar a conversa em Markdown |
| GET, POST | `/api/prompts` 🔒 | listar e criar prompts |
| PATCH, DELETE | `/api/prompts/:id` 🔒 | editar e excluir um prompt |
| GET | `/api/search?q=` 🔒 | busca em conversas e documentos |

## Segurança

Resumo: senhas com scrypt (N=2^17); sessões opacas com só o SHA-256 no banco; cookie `__Host-` com HttpOnly, Secure e SameSite=Lax; checagem de Origin contra CSRF; limites de tentativas por IP e por conta guardados no Postgres; CSP com nonce por requisição e demais cabeçalhos de segurança; validação de todas as entradas com zod; consultas parametrizadas; upload conferido por extensão e conteúdo; Markdown sem HTML cru e sem imagens externas; isolamento entre usuários (recurso alheio responde 404); tetos de gasto com reserva atômica; logs sem e-mail, senha, cookie, chave ou conteúdo de mensagens.

Detalhes, riscos restantes e o que depende de configuração externa em [SECURITY.md](SECURITY.md).

## Testes

```bash
npm test
```

São **84 testes** em 7 arquivos, com banco PGlite em memória e um cliente da Anthropic falso (nenhum teste chama a API real). Cobrem autenticação e sessões, CSRF, limites de uso, isolamento entre usuários, orçamento diário e reserva, modelo fora da lista, upload (tipo errado, grande demais, PDF), busca e ranking, montagem do prompt, SSE (texto, erro, parar), cálculo de custo, exportação e cabeçalhos de segurança. A interface foi verificada manualmente, sem testes automatizados de tela.

## Limitações

- Não há recuperação de senha por e-mail nem autenticação em dois fatores.
- O custo em dólar é uma estimativa; a cobrança oficial está no console da Anthropic.
- O dia dos limites é em UTC (zera às 21h no horário de Brasília) e a contagem inclui tokens de cache.
- Uma resposta pode passar um pouco do teto diário (o ajuste final usa o consumo real).
- Respostas longas podem passar de 60 s (`maxDuration`) em planos limitados da Vercel; se o navegador desconectar, o salvamento do trecho parcial na Vercel não foi testado.
- PDFs escaneados (só imagem) não têm texto para extrair.
- O PGlite, usado sem `DATABASE_URL`, serve para uma única instância.
- O build baixa as fontes do Google; offline ele falha.

## Licença

[MIT](LICENSE), © Isaac Mangelli Silva.
