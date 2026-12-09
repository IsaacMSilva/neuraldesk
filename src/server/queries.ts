import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { DB } from './db.ts';
import { notFound } from './errors.ts';
import { isUuid } from './http.ts';
import { conversations, documents, messages, projects, prompts } from './schema.ts';

/** Todas as leituras filtram por userId: um recurso de outra pessoa se comporta como se não existisse (404). */
export async function requireProject(db: DB, userId: string, id: string) {
  if (!isUuid(id)) throw notFound('Projeto');
  const [row] = await db.select().from(projects).where(and(eq(projects.id, id), eq(projects.userId, userId)));
  if (!row) throw notFound('Projeto');
  return row;
}

export async function requireConversation(db: DB, userId: string, id: string) {
  if (!isUuid(id)) throw notFound('Conversa');
  const [row] = await db.select().from(conversations).where(and(eq(conversations.id, id), eq(conversations.userId, userId)));
  if (!row) throw notFound('Conversa');
  return row;
}

export async function requireDocument(db: DB, userId: string, id: string) {
  if (!isUuid(id)) throw notFound('Documento');
  const [row] = await db.select().from(documents).where(and(eq(documents.id, id), eq(documents.userId, userId)));
  if (!row) throw notFound('Documento');
  return row;
}

export async function requirePrompt(db: DB, userId: string, id: string) {
  if (!isUuid(id)) throw notFound('Prompt');
  const [row] = await db.select().from(prompts).where(and(eq(prompts.id, id), eq(prompts.userId, userId)));
  if (!row) throw notFound('Prompt');
  return row;
}

export const listProjects = (db: DB, userId: string) =>
  db.select().from(projects).where(eq(projects.userId, userId)).orderBy(asc(projects.createdAt));

export const listConversations = (db: DB, userId: string, projectId: string) =>
  db
    .select({ id: conversations.id, title: conversations.title, updatedAt: conversations.updatedAt })
    .from(conversations)
    .where(and(eq(conversations.userId, userId), eq(conversations.projectId, projectId)))
    .orderBy(desc(conversations.updatedAt))
    .limit(200);

export const recentConversations = (db: DB, userId: string, limit = 40) =>
  db
    .select({ id: conversations.id, title: conversations.title, projectId: conversations.projectId })
    .from(conversations)
    .where(eq(conversations.userId, userId))
    .orderBy(desc(conversations.updatedAt))
    .limit(limit);

export const listMessages = (db: DB, conversationId: string) =>
  db
    .select({
      id: messages.id,
      role: messages.role,
      content: messages.content,
      sources: messages.sources,
      status: messages.status,
      stopReason: messages.stopReason,
      model: messages.model,
      costMicro: messages.costMicro,
      createdAt: messages.createdAt,
    })
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(asc(messages.createdAt));

export const listPrompts = (db: DB, userId: string) =>
  db.select().from(prompts).where(eq(prompts.userId, userId)).orderBy(desc(prompts.createdAt));

const MARK_OPEN = '\u0002';
const MARK_CLOSE = '\u0003';
export const HIGHLIGHT = { open: MARK_OPEN, close: MARK_CLOSE };
const headlineOpts = `StartSel=${MARK_OPEN}, StopSel=${MARK_CLOSE}, MaxFragments=1, MaxWords=24, MinWords=8`;

export interface SearchResults {
  conversations: { id: string; projectId: string; title: string; snippet: string }[];
  documents: { id: string; projectId: string; name: string; snippet: string }[];
}

/** Busca full-text em português nas mensagens e nos documentos da pessoa. Trechos marcados com \u0002 \u0003. */
export async function searchAll(db: DB, userId: string, q: string): Promise<SearchResults> {
  const convRows = await db.execute(sql`
    SELECT DISTINCT ON (c.id) c.id, c.project_id, c.title,
           ts_headline('portuguese', m.content, query, ${headlineOpts}) AS snippet,
           ts_rank_cd(m.search, query) AS rank
    FROM messages m
    JOIN conversations c ON c.id = m.conversation_id,
         websearch_to_tsquery('portuguese', ${q}) AS query
    WHERE m.user_id = ${userId} AND m.search @@ query
    ORDER BY c.id, rank DESC`);
  const docRows = await db.execute(sql`
    SELECT DISTINCT ON (d.id) d.id, d.project_id, d.name,
           ts_headline('portuguese', ch.content, query, ${headlineOpts}) AS snippet,
           ts_rank_cd(ch.search, query) AS rank
    FROM chunks ch
    JOIN documents d ON d.id = ch.document_id,
         websearch_to_tsquery('portuguese', ${q}) AS query
    WHERE ch.user_id = ${userId} AND ch.search @@ query
    ORDER BY d.id, rank DESC`);
  const byRank = <T extends { rank: number }>(rows: T[]) => rows.sort((a, b) => Number(b.rank) - Number(a.rank)).slice(0, 20);
  return {
    conversations: byRank(convRows.rows as { id: string; project_id: string; title: string; snippet: string; rank: number }[]).map((r) => ({ id: r.id, projectId: r.project_id, title: r.title, snippet: r.snippet })),
    documents: byRank(docRows.rows as { id: string; project_id: string; name: string; snippet: string; rank: number }[]).map((r) => ({ id: r.id, projectId: r.project_id, name: r.name, snippet: r.snippet })),
  };
}

/** Resumo para a página "Uso". Datas em UTC, custos em micro-dólares. */
export async function usageSummary(db: DB, userId: string) {
  const totals = await db.execute(sql`
    SELECT
      coalesce(sum(cost_micro) FILTER (WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'), 0)::float8 AS day_cost,
      coalesce(sum(input_tokens + output_tokens + cache_read_input_tokens + cache_creation_input_tokens) FILTER (WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'), 0)::float8 AS day_tokens,
      count(*) FILTER (WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')::int AS day_count,
      coalesce(sum(cost_micro) FILTER (WHERE created_at >= date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'), 0)::float8 AS month_cost,
      coalesce(sum(input_tokens + output_tokens + cache_read_input_tokens + cache_creation_input_tokens) FILTER (WHERE created_at >= date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'), 0)::float8 AS month_tokens,
      count(*) FILTER (WHERE created_at >= date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')::int AS month_count
    FROM messages WHERE user_id = ${userId} AND role = 'assistant'`);
  const daily = await db.execute(sql`
    SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, model,
           sum(cost_micro)::float8 AS cost,
           sum(input_tokens + output_tokens + cache_read_input_tokens + cache_creation_input_tokens)::float8 AS tokens
    FROM messages
    WHERE user_id = ${userId} AND role = 'assistant' AND model IS NOT NULL AND created_at >= now() - interval '30 days'
    GROUP BY 1, 2 ORDER BY 1`);
  const top = await db.execute(sql`
    SELECT m.id, m.conversation_id, c.project_id, c.title, m.model, m.cost_micro::float8 AS cost,
           (m.input_tokens + m.output_tokens + m.cache_read_input_tokens + m.cache_creation_input_tokens)::float8 AS tokens, m.created_at
    FROM messages m JOIN conversations c ON c.id = m.conversation_id
    WHERE m.user_id = ${userId} AND m.role = 'assistant'
    ORDER BY m.cost_micro DESC, m.created_at DESC LIMIT 10`);
  const t = totals.rows[0] as Record<string, number>;
  return {
    day: { cost: Number(t.day_cost), tokens: Number(t.day_tokens), count: Number(t.day_count) },
    month: { cost: Number(t.month_cost), tokens: Number(t.month_tokens), count: Number(t.month_count) },
    daily: (daily.rows as { day: string; model: string; cost: number; tokens: number }[]).map((r) => ({ day: r.day, model: r.model, cost: Number(r.cost), tokens: Number(r.tokens) })),
    top: (top.rows as { id: string; conversation_id: string; project_id: string; title: string; model: string; cost: number; tokens: number; created_at: Date | string }[]).map((r) => ({
      id: r.id, conversationId: r.conversation_id, projectId: r.project_id, title: r.title, model: r.model, cost: Number(r.cost), tokens: Number(r.tokens), createdAt: new Date(r.created_at),
    })),
  };
}
