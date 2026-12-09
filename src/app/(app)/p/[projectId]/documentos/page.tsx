import type { Metadata } from 'next';
import { Documents } from '@/components/Documents.tsx';
import { listDocuments } from '@/server/documents.ts';
import { projectPage } from '@/server/page-data.ts';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Documentos' };

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { user, db, project } = await projectPage(projectId);
  const docs = await listDocuments(db, user.id, project.id);
  return <Documents projectId={project.id} projectName={project.name} docs={docs.map((d) => ({ ...d, createdAt: d.createdAt.toISOString() }))} />;
}
