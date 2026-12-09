import { count, eq } from 'drizzle-orm';
import { LIMITS } from '@/lib/models.ts';
import { HttpError } from '@/server/errors.ts';
import { api, json, readJson } from '@/server/http.ts';
import { listProjects } from '@/server/queries.ts';
import { projects } from '@/server/schema.ts';
import { projectCreate } from '@/server/schemas.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = api(async ({ db, user }) => ({ projects: await listProjects(db, user.id) }));

export const POST = api(async ({ req, db, user }) => {
  const body = await readJson(req, projectCreate);
  const [n] = await db.select({ n: count() }).from(projects).where(eq(projects.userId, user.id));
  if ((n?.n ?? 0) >= LIMITS.maxProjects) throw new HttpError(409, 'limit_projects', `Limite de ${LIMITS.maxProjects} projetos por conta atingido.`);
  const [row] = await db.insert(projects).values({ userId: user.id, ...body }).returning();
  return json({ project: row }, 201);
});
