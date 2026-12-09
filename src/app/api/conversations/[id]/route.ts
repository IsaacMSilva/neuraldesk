import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { api, readJson } from '@/server/http.ts';
import { listMessages, requireConversation } from '@/server/queries.ts';
import { conversations } from '@/server/schema.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type P = { id: string };
const rename = z.object({ title: z.string().trim().min(1, 'Informe um título.').max(120) }).strict();

export const GET = api<P>(async ({ db, user, params }) => {
  const conv = await requireConversation(db, user.id, params.id);
  return { conversation: { id: conv.id, projectId: conv.projectId, title: conv.title }, messages: await listMessages(db, conv.id) };
});

export const PATCH = api<P>(async ({ req, db, user, params }) => {
  const body = await readJson(req, rename);
  await requireConversation(db, user.id, params.id);
  await db.update(conversations).set({ title: body.title }).where(and(eq(conversations.id, params.id), eq(conversations.userId, user.id)));
  return { ok: true };
});

export const DELETE = api<P>(async ({ db, user, params }) => {
  await requireConversation(db, user.id, params.id);
  await db.delete(conversations).where(and(eq(conversations.id, params.id), eq(conversations.userId, user.id)));
});
