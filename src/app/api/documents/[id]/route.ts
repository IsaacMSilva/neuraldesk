import { and, eq } from 'drizzle-orm';
import { api } from '@/server/http.ts';
import { requireDocument } from '@/server/queries.ts';
import { documents } from '@/server/schema.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const DELETE = api<{ id: string }>(async ({ db, user, params }) => {
  await requireDocument(db, user.id, params.id);
  await db.delete(documents).where(and(eq(documents.id, params.id), eq(documents.userId, user.id)));
});
