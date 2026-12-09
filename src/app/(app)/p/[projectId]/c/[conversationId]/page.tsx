import { ConversationView } from '@/components/ConversationView.tsx';
import type { Effort, ModelId } from '@/lib/models.ts';
import { chatEnabled, conversationPage, promptItems } from '@/server/page-data.ts';
import { listMessages } from '@/server/queries.ts';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ projectId: string; conversationId: string }> }) {
  const { projectId, conversationId } = await params;
  const { user, db, project, conv } = await conversationPage(projectId, conversationId);
  const [rows, prompts] = await Promise.all([listMessages(db, conv.id), promptItems(db, user.id)]);
  return (
    <ConversationView
      key={conv.id}
      conversation={{ id: conv.id, projectId: project.id, title: conv.title }}
      project={{ id: project.id, name: project.name, model: project.model as ModelId, effort: project.effort as Effort }}
      initialMessages={rows.map((r) => ({
        id: r.id,
        role: r.role as 'user' | 'assistant',
        content: r.content,
        sources: r.sources,
        status: r.status,
        stopReason: r.stopReason,
        model: r.model,
        costMicro: r.costMicro,
      }))}
      prompts={prompts}
      chatEnabled={chatEnabled()}
    />
  );
}
