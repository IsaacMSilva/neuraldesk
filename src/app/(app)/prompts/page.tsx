import type { Metadata } from 'next';
import { PromptsManager } from '@/components/PromptsManager.tsx';
import { pageContext, promptItems } from '@/server/page-data.ts';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Biblioteca de prompts' };

export default async function Page() {
  const { user, db } = await pageContext();
  return <PromptsManager prompts={await promptItems(db, user.id)} />;
}
