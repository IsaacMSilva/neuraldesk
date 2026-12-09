import { and, eq } from 'drizzle-orm';
import { api, readJson } from '@/server/http.ts';
import { requirePrompt } from '@/server/queries.ts';
import { prompts } from '@/server/schema.ts';
import { promptInput } from '@/server/schemas.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type P = { id: string };

export const PATCH = api<P>(async ({ req, db, user, params }) => {
  const body = await readJson(req, promptInput);
  await requirePrompt(db, user.id, params.id);
  const [row] = await db.update(prompts).set(body).where(and(eq(prompts.id, params.id), eq(prompts.userId, user.id))).returning();
  return { prompt: row };
});

export const DELETE = api<P>(async ({ db, user, params }) => {
  await requirePrompt(db, user.id, params.id);
  await db.delete(prompts).where(and(eq(prompts.id, params.id), eq(prompts.userId, user.id)));
});
