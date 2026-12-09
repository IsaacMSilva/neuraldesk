import { redirect } from 'next/navigation';
import { Shell } from '@/components/Shell.tsx';
import { chatEnabled } from '@/server/anthropic.ts';
import { currentUser } from '@/server/auth-session.ts';
import { getDb } from '@/server/db.ts';
import { listProjects, recentConversations } from '@/server/queries.ts';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (!user) redirect('/login');
  const db = await getDb();
  const [projects, conversations] = await Promise.all([listProjects(db, user.id), recentConversations(db, user.id, 200)]);
  return (
    <Shell
      user={{ name: user.name, email: user.email }}
      projects={projects.map((p) => ({ id: p.id, name: p.name }))}
      conversations={conversations.map((c) => ({ id: c.id, title: c.title || 'Nova conversa', projectId: c.projectId }))}
      chatEnabled={chatEnabled()}
    >
      {children}
    </Shell>
  );
}
