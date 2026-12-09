import { count, eq } from 'drizzle-orm';
import { LIMITS } from '@/lib/models.ts';
import { HttpError } from '@/server/errors.ts';
import { api, json } from '@/server/http.ts';
import { listConversations, requireProject } from '@/server/queries.ts';
import { conversations } from '@/server/schema.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type P = { id: string };

export const GET = api<P>(async ({ db, user, params }) => {
  await requireProject(db, user.id, params.id);
  return { conversations: await listConversations(db, user.id, params.id) };
});

export const POST = api<P>(async ({ db, user, params }) => {
  await requireProject(db, user.id, params.id);
  const [n] = await db.select({ n: count() }).from(conversations).where(eq(conversations.userId, user.id));
  if ((n?.n ?? 0) >= LIMITS.maxConversations) throw new HttpError(409, 'limit_conversations', `Limite de ${LIMITS.maxConversations} conversas por conta atingido. Exclua algumas antigas.`);
  const [row] = await db.insert(conversations).values({ userId: user.id, projectId: params.id }).returning({ id: conversations.id, title: conversations.title });
  return json({ conversation: row }, 201);
});
