import { z } from 'zod';
import { api } from '@/server/http.ts';
import { searchAll } from '@/server/queries.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const q = z.string().trim().min(2, 'Digite pelo menos 2 letras.').max(100);

export const GET = api(async ({ req, db, user }) => {
  const term = q.parse(new URL(req.url).searchParams.get('q') ?? '');
  return searchAll(db, user.id, term);
});
