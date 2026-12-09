import { sql } from 'drizzle-orm';
import { bigint, customType, date, index, uniqueIndex, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';

/** Coluna tsvector do Postgres (busca full-text). */
const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' });

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('users_email_lower').using('btree', sql`lower(${t.email})`)]);

/** O id é o SHA-256 do token; o token em si só existe no cookie do navegador. */
export const sessions = pgTable('sessions', {
  id: text('id').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: createdAt(),
}, (t) => [index('sessions_user').on(t.userId), index('sessions_expires').on(t.expiresAt)]);

/** Contadores de limite de uso, compartilhados entre instâncias serverless. A chave é um SHA-256. */
export const rateLimits = pgTable('rate_limits', {
  key: text('key').primaryKey(),
  hits: integer('hits').notNull(),
  resetAt: timestamp('reset_at', { withTimezone: true }).notNull(),
}, (t) => [index('rate_limits_reset').on(t.resetAt)]);

/** Tokens gastos por dia (UTC). scope = "u:<id do usuário>" ou "global". */
export const dailyTokens = pgTable('daily_tokens', {
  scope: text('scope').notNull(),
  day: date('day').notNull(),
  tokens: bigint('tokens', { mode: 'number' }).notNull().default(0),
}, (t) => [primaryKey({ columns: [t.scope, t.day] })]);

export const projects = pgTable('projects', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  instructions: text('instructions').notNull().default(''),
  model: text('model').notNull().default('claude-opus-5-5'),
  effort: text('effort').notNull().default('medium'),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('projects_user').on(t.userId)]);

export const conversations = pgTable('conversations', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  title: text('title').notNull().default(''),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('conversations_project').on(t.projectId, t.updatedAt), index('conversations_user').on(t.userId)]);

export interface MessageSource {
  n: number;
  chunkId: string;
  documentId: string;
  documentName: string;
  text: string;
}

export const messages = pgTable('messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  conversationId: uuid('conversation_id').notNull().references(() => conversations.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  role: text('role').notNull(), // 'user' | 'assistant'
  content: text('content').notNull(),
  /** Trechos enviados ao modelo nesta resposta, para o histórico mostrar as mesmas fontes. */
  sources: jsonb('sources').$type<MessageSource[]>().notNull().default([]),
  status: text('status').notNull().default('complete'), // complete | interrupted | error
  stopReason: text('stop_reason'),
  model: text('model'),
  inputTokens: integer('input_tokens').notNull().default(0),
  outputTokens: integer('output_tokens').notNull().default(0),
  cacheReadInputTokens: integer('cache_read_input_tokens').notNull().default(0),
  cacheCreationInputTokens: integer('cache_creation_input_tokens').notNull().default(0),
  /** Custo estimado em micro-dólares (1 US$ = 1.000.000). */
  costMicro: bigint('cost_micro', { mode: 'number' }).notNull().default(0),
  createdAt: createdAt(),
  search: tsvector('search').generatedAlwaysAs(sql`to_tsvector('portuguese', "content")`),
}, (t) => [
  index('messages_conversation').on(t.conversationId, t.createdAt),
  index('messages_user_created').on(t.userId, t.createdAt),
  index('messages_search').using('gin', t.search),
]);

export const documents = pgTable('documents', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  kind: text('kind').notNull(), // txt | md | csv | pdf | texto
  chars: integer('chars').notNull(),
  createdAt: createdAt(),
}, (t) => [index('documents_project').on(t.projectId), index('documents_user').on(t.userId)]);

export const chunks = pgTable('chunks', {
  id: uuid('id').primaryKey().defaultRandom(),
  documentId: uuid('document_id').notNull().references(() => documents.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  position: integer('position').notNull(),
  content: text('content').notNull(),
  search: tsvector('search').generatedAlwaysAs(sql`to_tsvector('portuguese', "content")`),
}, (t) => [index('chunks_document').on(t.documentId, t.position), index('chunks_project').on(t.projectId), index('chunks_search').using('gin', t.search)]);

export const prompts = pgTable('prompts', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  body: text('body').notNull(),
  createdAt: createdAt(),
}, (t) => [index('prompts_user').on(t.userId)]);
