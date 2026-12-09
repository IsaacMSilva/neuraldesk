import type { Metadata } from 'next';
import { ProjectSettings } from '@/components/ProjectSettings.tsx';
import type { Effort, ModelId } from '@/lib/models.ts';
import { projectPage } from '@/server/page-data.ts';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Configurar projeto' };

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { project } = await projectPage(projectId);
  return <ProjectSettings key={project.updatedAt.toISOString()} project={{ id: project.id, name: project.name, instructions: project.instructions, model: project.model as ModelId, effort: project.effort as Effort }} />;
}
