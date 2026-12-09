import { and, count, eq } from 'drizzle-orm';
import { HttpError } from '@/server/errors.ts';
import { api, readJson } from '@/server/http.ts';
import { requireProject } from '@/server/queries.ts';
import { projects } from '@/server/schema.ts';
import { projectUpdate } from '@/server/schemas.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type P = { id: string };

export const GET = api<P>(async ({ db, user, params }) => ({ project: await requireProject(db, user.id, params.id) }));

export const PATCH = api<P>(async ({ req, db, user, params }) => {
  const body = await readJson(req, projectUpdate);
  await requireProject(db, user.id, params.id);
  const [row] = await db.update(projects).set({ ...body, updatedAt: new Date() }).where(and(eq(projects.id, params.id), eq(projects.userId, user.id))).returning();
  return { project: row };
});

export const DELETE = api<P>(async ({ db, user, params }) => {
  await requireProject(db, user.id, params.id);
  const [n] = await db.select({ n: count() }).from(projects).where(eq(projects.userId, user.id));
  if ((n?.n ?? 0) <= 1) throw new HttpError(409, 'last_project', 'Você precisa manter pelo menos um projeto.');
  // Conversas, mensagens, documentos e trechos saem em cascata (chaves estrangeiras ON DELETE CASCADE).
  await db.delete(projects).where(and(eq(projects.id, params.id), eq(projects.userId, user.id)));
});
