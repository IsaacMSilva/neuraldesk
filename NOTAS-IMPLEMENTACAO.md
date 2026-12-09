# Notas de implementação (rascunho para o supervisor)

## Arquitetura
- **Next.js 16 (App Router, Turbopack) + React 19, TypeScript estrito.** Sem Tailwind e sem biblioteca de componentes: `globals.css` (tokens) + CSS Modules. Ícones: `lucide-react`.
- **Rotas de API = Route Handlers** em `src/app/api/**/route.ts`, todos embrulhados por `api()` (`src/server/http.ts`): checagem de Origin (CSRF), cookie de sessão, limite de escritas por usuário (120/min), erros seguros (zod -> 400 em português, nada de stack/mensagem crua) e `Cache-Control: no-store`. Não há Server Actions.
- **Páginas** são Server Components que leem o banco direto (`src/server/queries.ts`, `page-data.ts`); ações vão por `fetch` + `router.refresh()`.
- **Banco:** Drizzle ORM. `pg` (Neon) quando há `DATABASE_URL`, PGlite (arquivo em `DATABASE_PATH`, memória nos testes) caso contrário. Schema em `src/server/schema.ts`; SQL versionado em `drizzle/` (gerado por `npm run db:generate`, está commitável). Migração própria em `src/server/db.ts` (lê o journal do drizzle, aplica dentro de uma transação com `pg_advisory_xact_lock`) na primeira requisição. Na Vercel sem `DATABASE_URL` a configuração falha com mensagem clara.
- **FTS:** colunas `tsvector` geradas (`to_tsvector('portuguese', ...)`) + índices GIN em `chunks` e `messages`; `websearch_to_tsquery` + `ts_rank_cd`. Para a recuperação de fontes a pergunta vira "palavra or palavra or ..." (basta uma bater; o ranking ordena). Busca global usa `websearch_to_tsquery` (E entre termos) e `ts_headline` com marcadores `\u0002`/`\u0003` (a UI transforma em `<mark>`, nunca HTML cru).
- **Chat:** `src/server/chat.ts` (SSE: eventos `meta`, `delta`, `done`, `error`), `anthropic.ts` (cliente injetável `AnthropicLike`, mapeamento de erros), `prompt.ts` (system com `cache_control`, fontes na última mensagem do usuário, histórico limitado/mesclado), `budget.ts` (tetos diários no Postgres), `ratelimit.ts` (contadores no Postgres, chave SHA-256).
- **Segurança Next:** `src/proxy.ts` (Next 16 renomeou middleware para proxy) gera CSP com nonce por requisição; demais cabeçalhos em `next.config.ts` (`headers()`); `poweredByHeader: false`.
- **Interface:** trilho esquerdo (projetos como pastas + conversas do projeto ativo), coluna de leitura de ~68ch, **notas na margem** alinhadas ao marcador [n] (posição calculada em JS, container query `@container (min-width: 62rem)`; em telas estreitas viram blocos abaixo da resposta). Paleta Ctrl/Cmd+K. Modo escuro automático via `prefers-color-scheme` (sem botão).

## Decisões que o briefing não resolvia (opção mais segura/simples)
1. **IP para limites:** na Vercel usa `x-vercel-forwarded-for`; fora dela usa a ÚLTIMA entrada de `x-forwarded-for` (a do seu proxy). Sem proxy, todos caem na chave "local" (limite compartilhado, seguro, mas pode bloquear usuários legítimos em instalação sem proxy).
2. **Cookie:** `__Host-neuraldesk_session` só com Secure; em http://localhost o prefixo é impossível, então vira `neuraldesk_session` (mesmo padrão do capitalflow).
3. **Orçamento diário (reserva atômica):** dia em **UTC** (zera às 21h de Brasília). Antes de chamar a API reserva-se `ceil(caracteres de system+mensagens / 3) + MAX_OUTPUT_TOKENS` no usuário e no global, com INSERT ... ON CONFLICT DO UPDATE ... WHERE (só soma se couber no teto), na mesma transação (se um falhar, o outro é desfeito; 429 igual ao anterior). Nada é gravado antes da reserva. Depois da resposta ajusta-se pela diferença (real - reservado, pode devolver). Usage final recebido = valor real. Falha de API antes de qualquer evento = devolve a reserva inteira. Interrupção (parar ou erro no meio) = mantém a reserva inteira (ou o total conservador, se maior), com output = max(usage, ceil(texto/3)) e input = estimativa se não houve `message_start`; o custo estimado é gravado na mensagem. Conta entrada + saída + cache. Consequência: o teto precisa comportar a reserva (ex.: USER_DAILY_TOKENS menor que MAX_OUTPUT_TOKENS bloqueia tudo).
4. **Limites extras (não pedidos):** `CHAT_PER_MINUTE=8`, `CHAT_PER_HOUR=60`, `HISTORY_MESSAGES=20`, `HISTORY_CHARS=60000`, 120 escritas/min por usuário, 10 cadastros/h e 20 logins/15 min por IP, 10 falhas/15 min por conta.
5. **Resposta parcial:** ao parar (abort) ou em erro no meio, salva o texto parcial com `status='interrupted'` e soma o uso capturado dos eventos `message_start`/`message_delta`. Sem texto nem uso, nada é salvo. Usa `after()` do Next para tentar concluir o salvamento em serverless após a desconexão (ver problemas conhecidos).
6. **Refusal:** guarda mensagem do assistente com conteúdo vazio e `stop_reason='refusal'`; a UI mostra "O modelo recusou este pedido.". Mensagens vazias nunca vão para o histórico enviado à API.
7. **Sem `ts_headline` HTML:** ver acima. Imagens em Markdown do modelo não são carregadas (mostra `[imagem: alt]`): evita vazamento de dados via URL de imagem.
8. **Documentos:** limites: 4 MB por arquivo, 500 mil caracteres por documento, 200 documentos e 20 milhões de caracteres por conta. Valida extensão + assinatura (`%PDF-`, UTF-8 válido, sem byte nulo); extensão que não bate com o conteúdo é recusada. PDFs por `unpdf` com `getDocumentProxy(..., { useSystemFonts: false, disableFontFace: true })` (o `isEvalSupported` não existe nesta versão do pdf.js embutida no unpdf, então não foi passado). Trechos de ~1.200 caracteres com ~150 de sobreposição.
9. **Parâmetros da API:** o SDK 1.18 aceita `betas` + `fallbacks: 'default'` em `client.beta.messages.stream` (compilou sem ajustes), então foram usados exatamente como no briefing para Opus/Sonnet; Haiku sem eles. Nenhum `thinking`, `temperature`, `top_p`, `top_k` ou prefill.
10. **Último projeto:** não pode ser excluído (evita conta sem projeto). Excluir conta não existe.
11. **Origin ausente:** aceito (curl/testes) a menos que `Sec-Fetch-Site` indique cross-site.
12. **`style-src 'unsafe-inline'`:** necessário para atributos `style` do React (posição das notas e SVG do uso). Scripts não têm `unsafe-inline` nem `unsafe-eval` em produção.
13. **Override de dependência:** `overrides` em `package.json` força `esbuild ^0.25.12` dentro de `@esbuild-kit/core-utils` (dependência de dev do drizzle-kit) para zerar o `npm audit`.

## O que ficou de fora
- Recuperação de senha por e-mail e MFA (sem provedor de e-mail; fora do briefing).
- Tour/mascote (proibido pelo briefing).
- Botão de alternar tema (só automático).
- Teste automatizado de interface (só testes de servidor/lib com Vitest); a interface foi verificada manualmente no navegador.
- Não houve chamada à API real da Anthropic em nenhum momento; o fluxo de streaming no navegador só foi exercitado com o cliente falso nos testes de rota e sem chave (chat desativado) no app.

## Problemas conhecidos / riscos
- **Serverless e desconexão:** se o navegador cair no meio, o salvamento do parcial depende de `after()`/`waitUntil` na Vercel; deve funcionar, mas não foi testado lá.
- **`maxDuration = 60`:** respostas longas com esforço alto podem passar de 60 s no plano gratuito da Vercel; o usuário verá erro de conexão e o parcial pode se perder.
- **PGlite é monoprocesso:** serve para desenvolvimento/Docker de instância única, não para várias instâncias (nesse caso use `DATABASE_URL`).
- **scrypt N=2^17** usa ~128 MiB por hash: em funções com pouca memória, login/cadastro podem falhar por memória (a Vercel padrão tem 2 GB).
- O build usa `next/font/google` (baixa Newsreader e Instrument Sans na hora do build; depois são servidas localmente). Build offline falha.
- Aviso do Next sobre `proxyClientMaxBodySize` experimental (necessário para o teto de upload de 4 MB passar pelo proxy).
- A contagem de tokens inclui leitura de cache, então o teto diário "gasta" mais rápido do que o custo em dinheiro sugere.

## Comandos
```
npm.cmd install
npm.cmd run dev          # http://localhost:3000 (PGlite em ./data/pg)
npm.cmd test             # Vitest (84 testes, ~50 s por causa do scrypt)
npm.cmd run typecheck
npm.cmd run build && npm.cmd start
npm.cmd run db:generate  # gera nova migração SQL em drizzle/ após mudar src/server/schema.ts
npm.cmd audit
docker compose up --build
```
Variáveis: ver `.env.example`.
