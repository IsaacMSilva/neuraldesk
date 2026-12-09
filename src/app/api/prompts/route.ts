import { count, eq } from 'drizzle-orm';
import { LIMITS } from '@/lib/models.ts';
import { HttpError } from '@/server/errors.ts';
import { api, json, readJson } from '@/server/http.ts';
import { listPrompts } from '@/server/queries.ts';
import { prompts } from '@/server/schema.ts';
import { promptInput } from '@/server/schemas.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = api(async ({ db, user }) => ({ prompts: await listPrompts(db, user.id) }));

export const POST = api(async ({ req, db, user }) => {
  const body = await readJson(req, promptInput);
  const [n] = await db.select({ n: count() }).from(prompts).where(eq(prompts.userId, user.id));
  if ((n?.n ?? 0) >= LIMITS.maxPrompts) throw new HttpError(409, 'limit_prompts', `Limite de ${LIMITS.maxPrompts} prompts por conta atingido.`);
  const [row] = await db.insert(prompts).values({ userId: user.id, ...body }).returning();
  return json({ prompt: row }, 201);
});
