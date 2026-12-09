import type { Metadata } from 'next';
import { ProjectHome } from '@/components/ProjectHome.tsx';
import type { Effort, ModelId } from '@/lib/models.ts';
import { chatEnabled, docCount, projectPage, promptItems } from '@/server/page-data.ts';
import { listConversations } from '@/server/queries.ts';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Nova conversa' };

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { user, db, project } = await projectPage(projectId);
  const [recent, prompts, docs] = await Promise.all([listConversations(db, user.id, project.id), promptItems(db, user.id), docCount(db, project.id)]);
  return (
    <ProjectHome
      project={{ id: project.id, name: project.name, model: project.model as ModelId, effort: project.effort as Effort }}
      docCount={docs}
      recent={recent.map((c) => ({ id: c.id, title: c.title }))}
      prompts={prompts}
      chatEnabled={chatEnabled()}
    />
  );
}
