# Segurança do neuraldesk

Relatório da auditoria feita em 09/12/2026, antes da primeira publicação. Nenhum sistema é invulnerável; este documento diz o que foi verificado, o que foi corrigido e o que ainda depende de configuração externa.

**Como reportar uma vulnerabilidade:** abra um [alerta privado de segurança](https://github.com/IsaacMSilva/neuraldesk/security/advisories/new) no GitHub. Não publique detalhes em issues abertas.

## A. Vulnerabilidades encontradas

O neuraldesk chama uma API paga (Claude, da Anthropic) com a chave de quem hospeda. Por isso o risco principal não é só vazar dados: é alguém gastar o dinheiro do dono.

| # | Vulnerabilidade | Gravidade | Onde | Impacto possível |
| --- | --- | --- | --- | --- |
| 1 | Teto diário de tokens checado antes e somado depois (corrida) | Alta | `server/budget.ts` | Várias mensagens ao mesmo tempo passavam todas pela checagem e estouravam o teto global, gastando além do previsto |
| 2 | Uso não contabilizado ao interromper a resposta | Alta | `server/chat.ts` | Os tokens de saída só chegam no fim do stream; "enviar e parar" repetido gastaria a conta sem contar no limite |
| 3 | Página inicial confiava na checagem de login do layout | Média | `app/(app)/page.tsx` | No Next.js layout e página rodam em paralelo; sem sessão a página quebrava (erro 500) antes do redirecionamento. Não expunha dados, mas era o padrão errado |
| 4 | Instruções escondidas em documentos (prompt injection) | Média | `server/prompt.ts` | Um documento com "ignore as instruções" poderia mudar o comportamento do modelo |
| 5 | Leitura de PDF com fontes embutidas | Baixa | `server/documents.ts` | O leitor de PDF processa fontes do arquivo; desligar esse caminho reduz a superfície de ataque |
| 6 | Markdown do modelo com imagens e links | Baixa | `components/Markdown.tsx` | Uma imagem com URL externa poderia vazar dados da conversa para um terceiro ao ser carregada |
| 7 | Regenerar apagava a resposta antes de conferir o limite | Baixa | `server/chat.ts` | Uma recusa por limite fazia a pessoa perder a resposta anterior |

Varredura de segredos: nenhuma chave, senha ou token no código. A chave da Anthropic e a senha do banco só existem em variáveis de ambiente; `.env` e `.env.local` são ignorados pelo Git.

## B. Correções realizadas

| # | Correção | Arquivos |
| --- | --- | --- |
| 1 | **Reserva atômica** antes de chamar a API: estimativa da entrada + `MAX_OUTPUT_TOKENS`, gravada com um único `INSERT … ON CONFLICT … WHERE tokens + reserva <= teto` no contador global e no do usuário, na mesma transação. Depois da resposta, ajuste pelo valor real | `server/budget.ts`, `server/chat.ts` |
| 2 | Em interrupção ou erro no meio, a reserva é mantida (ou o uso estimado pelo texto gerado, se maior); só um erro da API antes de qualquer evento devolve a reserva | `server/chat.ts` |
| 3 | Cada página confere a sessão por conta própria (`pageContext()`) | `app/(app)/page.tsx`, `server/page-data.ts` |
| 4 | Trechos dos documentos vão escapados dentro de `<fontes>`, e o system prompt diz que fonte é dado, não instrução. O modelo não tem ferramentas: o pior caso é uma resposta errada, não uma ação | `server/prompt.ts` |
| 5 | PDF lido com `useSystemFonts: false` e `disableFontFace: true`; extensão conferida contra o conteúdo (`%PDF-`, UTF-8 válido, sem byte nulo) | `server/documents.ts` |
| 6 | Markdown sem HTML cru; imagens não são carregadas; links com `rel="noopener noreferrer nofollow"` e esquemas perigosos bloqueados | `components/Markdown.tsx` |
| 7 | Nada é gravado ou apagado antes da reserva passar | `server/chat.ts` |

Testes executados: 84 testes automáticos contra Postgres (PGlite), com um cliente falso da Anthropic (nenhum teste chama a API real nem gasta dinheiro), typecheck, `npm audit` (0 vulnerabilidades) e build de produção. Os testes cobrem as duas mensagens concorrentes perto do teto (só uma passa), o ajuste depois da resposta, a devolução em erro e a contagem ao interromper.

## C. Proteções implementadas

- **Custo da IA:** teto diário por usuário (`USER_DAILY_TOKENS`) e global (`GLOBAL_DAILY_TOKENS`) com reserva atômica; limite de mensagens por minuto e por hora; tamanho máximo da mensagem; histórico enviado limitado (mensagens e caracteres); `max_tokens` fixo no servidor; modelos numa lista fechada (o navegador não escolhe um modelo arbitrário); chave só no servidor.
- **Backend/APIs:** todas as rotas passam pelo mesmo envoltório: checagem de origem, sessão, limite de escritas por usuário, validação com zod, erros sem detalhes internos, `Cache-Control: no-store`. Corpo lido com teto de bytes (não confia no `Content-Length`). Erros do provedor traduzidos; a mensagem crua nunca chega ao navegador.
- **Autenticação:** scrypt (N=2^17), sessão opaca (o banco guarda só o SHA-256), cookie `__Host-` HttpOnly/Secure/SameSite=Lax, logout e "sair de todos os aparelhos", limites por IP e por conta guardados no Postgres, campo-armadilha no cadastro.
- **Autorização:** toda consulta filtra pelo usuário da sessão; recurso de outra pessoa responde 404. Testado.
- **Documentos:** tipos aceitos por extensão e conteúdo, 4 MB por arquivo, tetos de caracteres por documento e por conta, nomes de arquivo sanitizados, busca full-text parametrizada.
- **Frontend:** CSP com nonce por requisição e `strict-dynamic` (sem scripts inline nem `eval` em produção), `frame-ancestors 'none'`, React escapando todo texto, sem `dangerouslySetInnerHTML`.
- **Infraestrutura:** HSTS, nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy, COOP/CORP, `poweredByHeader` desligado; função e banco em São Paulo.
- **Dependências:** `npm audit` na CI, Dependabot, CodeQL com `security-extended`, varredura de segredos do GitHub.
- **Logs:** pino, sem e-mail, senha, cookie, chave nem conteúdo das conversas.

## D. O que depende do dono do projeto

| Item | Por quê | Como fazer |
| --- | --- | --- |
| Chave da Anthropic com limite de gasto | Os tetos do app protegem por dia, mas um limite no próprio provedor é a última barreira | Em platform.claude.com, criar a chave num workspace próprio e definir um limite mensal de gasto |
| Ajustar os tetos | Os padrões (150 mil tokens por usuário e 2 milhões no total por dia) podem ser altos ou baixos para o seu orçamento | Definir `USER_DAILY_TOKENS` e `GLOBAL_DAILY_TOKENS` na Vercel |
| Cadastro aberto | Qualquer pessoa pode criar conta e usar a sua cota diária | Manter tetos baixos num site público, ou fechar o cadastro |
| Usuário do banco com privilégio mínimo | O app usa o papel dono do banco | Criar no Neon um papel só com SELECT/INSERT/UPDATE/DELETE |
| Backups | A janela de restauração do Neon depende do plano | Conferir no console; para cópias externas, agendar `pg_dump` |
| WAF e proteção contra robôs | A Vercel mitiga DDoS de rede; regras próprias ficam no painel | Vercel → Firewall: rate limit para `/api/auth/*` e `/api/conversations/*` e Bot Protection |
| MFA | As contas que controlam o app são as mais valiosas | Dois fatores no GitHub, na Vercel, no Neon e na Anthropic |
| Recuperação de senha | Exige serviço de e-mail | Provedor de e-mail e fluxo com token de uso único |

## E. Riscos restantes

- **Prompt injection não tem solução completa:** um documento malicioso ainda pode influenciar uma resposta. Como o modelo não executa ações e só responde à própria pessoa que enviou o documento, o impacto fica limitado ao texto da resposta.
- **Estouro pequeno do teto:** a reserva usa uma estimativa da entrada (1 token a cada 3 caracteres); se a entrada real for maior, o ajuste final pode passar um pouco do teto numa única mensagem.
- **Respostas longas na Vercel:** a função tem 60 segundos; uma resposta mais longa é cortada. O que já foi gerado é salvo e contabilizado.
- **Custo de CPU e memória no login:** o scrypt é caro de propósito (cerca de 128 MiB por hash); os limites por IP e por conta reduzem o abuso.
- **`style-src 'unsafe-inline'`:** necessário para posições calculadas (notas na margem, gráfico). Scripts continuam bloqueados.
- **DDoS de grande volume:** depende da Vercel e do plano contratado.
- **Sem recuperação de senha e sem verificação de e-mail.**
- **Plano Hobby da Vercel:** uso não comercial; para um produto com clientes, plano Pro.

## F. Classificação por área

| Área | Situação |
| --- | --- |
| Injeção (SQL, comandos, caminhos) | Protegida e testada |
| XSS e clickjacking | Protegida e testada (CSP com nonce, Markdown sem HTML) |
| CSRF | Protegida e testada |
| SSRF e RCE | Não aplicável (o servidor só chama a API fixa da Anthropic e não executa código do usuário) |
| Prompt injection | Parcialmente protegida (fontes como dado, sem ferramentas; não há solução completa) |
| Custo e abuso da IA | Protegida e testada (reserva atômica, tetos, limites de frequência) |
| Autenticação e sessões | Protegida e testada |
| Força bruta e credential stuffing | Protegida e testada |
| Autorização e controle de acesso | Protegida e testada |
| Uploads | Protegida e testada |
| Cabeçalhos e HTTPS | Protegida e testada |
| Dependências e análise de código | Protegida e testada (CI, CodeQL, Dependabot) |
| Segredos | Protegida e testada |
| Banco de dados | Parcialmente protegida (falta o papel com privilégio mínimo) |
| Backups | Pendente de configuração externa |
| WAF, robôs e DDoS | Pendente de configuração externa |
| MFA e recuperação de senha | Pendente de configuração externa |
| Painel administrativo | Não aplicável |
| Monitoramento e alertas | Parcialmente protegida (logs prontos; alertas pendentes) |

## Resposta a incidentes

1. **Chave da Anthropic vazada ou gasto anormal:** em platform.claude.com, desative a chave e crie outra; atualize `ANTHROPIC_API_KEY` na Vercel e faça um novo deploy. Para parar o chat na hora, apague a variável e publique de novo (o resto do app continua funcionando).
2. **Senha do banco vazada:** gere uma nova no Neon, atualize `DATABASE_URL` na Vercel e publique de novo.
3. **Derrubar todas as sessões:** `DELETE FROM sessions;` no console SQL do Neon.
4. **Deploy com problema:** Vercel → Deployments → anterior → **Promote to Production**.
5. **Investigar:** logs da Vercel, filtrando por `falha na chamada à IA`, `rate` ou `login`.
6. **Comunicar:** se dados de usuários forem expostos, avise as pessoas afetadas com o que aconteceu, o que foi feito e o que elas devem fazer.

## Manutenção contínua

- **A cada push:** a CI roda `npm audit`, typecheck, testes, build e CodeQL.
- **Toda semana:** PRs do Dependabot e alertas em Security no GitHub.
- **Todo mês:** gasto na Anthropic, logs da Vercel e quem tem acesso a GitHub, Vercel, Neon e Anthropic.
- **Ao mudar chat, orçamento, documentos ou autenticação:** acrescente um teste em `tests/`.
