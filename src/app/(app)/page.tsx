import { redirect } from 'next/navigation';
import { pageContext } from '@/server/page-data.ts';
import { listProjects } from '@/server/queries.ts';
import { projects as projectsTable } from '@/server/schema.ts';

export const dynamic = 'force-dynamic';

export default async function Home() {
  // O Next renderiza layout e página em paralelo: cada página confere a sessão por conta própria.
  const { user, db } = await pageContext();
  let [first] = await listProjects(db, user.id);
  // Quem excluiu tudo (não deveria ser possível) volta a ter o projeto "Geral".
  if (!first) [first] = await db.insert(projectsTable).values({ userId: user.id, name: 'Geral' }).returning();
  redirect(`/p/${first!.id}`);
}
