import { api } from '@/server/http.ts';
import { exportMarkdown } from '@/server/export.ts';
import { listMessages, requireConversation } from '@/server/queries.ts';
import { slugify } from '@/server/text.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Baixa a conversa em Markdown. O nome do arquivo é gerado só com letras, números e hífens. */
export const GET = api<{ id: string }>(async ({ db, user, params }) => {
  const conv = await requireConversation(db, user.id, params.id);
  const md = exportMarkdown(conv.title || 'Conversa', await listMessages(db, conv.id));
  return new Response(md, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Content-Disposition': `attachment; filename="${slugify(conv.title)}.md"`,
      'X-Content-Type-Options': 'nosniff',
    },
  });
});
