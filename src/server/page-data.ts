import { count, eq } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import { chatEnabled } from './anthropic.ts';
import { currentUser } from './auth-session.ts';
import { getDb } from './db.ts';
import { HttpError } from './errors.ts';
import { listPrompts, requireConversation, requireProject } from './queries.ts';
import { documents } from './schema.ts';
import { redirect } from 'next/navigation';

/** Para páginas: usuário atual (redireciona ao login) e banco. */
export async function pageContext() {
  const user = await currentUser();
  if (!user) redirect('/login');
  return { user, db: await getDb() };
}

/** Transforma "não encontrado" do servidor em a página 404 do Next. */
export async function orNotFound<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (err) {
    if (err instanceof HttpError && err.status === 404) notFound();
    throw err;
  }
}

export async function projectPage(projectId: string) {
  const { user, db } = await pageContext();
  const project = await orNotFound(requireProject(db, user.id, projectId));
  return { user, db, project };
}

export async function conversationPage(projectId: string, conversationId: string) {
  const { user, db, project } = await projectPage(projectId);
  const conv = await orNotFound(requireConversation(db, user.id, conversationId));
  if (conv.projectId !== project.id) notFound();
  return { user, db, project, conv };
}

export const promptItems = async (db: Awaited<ReturnType<typeof getDb>>, userId: string) =>
  (await listPrompts(db, userId)).map((p) => ({ id: p.id, title: p.title, body: p.body }));

export const docCount = async (db: Awaited<ReturnType<typeof getDb>>, projectId: string) =>
  (await db.select({ n: count() }).from(documents).where(eq(documents.projectId, projectId)))[0]?.n ?? 0;

export { chatEnabled };
