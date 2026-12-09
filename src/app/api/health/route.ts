import { sql } from 'drizzle-orm';
import { getDb } from '@/server/db.ts';
import { json } from '@/server/http.ts';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await (await getDb()).execute(sql`SELECT 1`);
    return json({ ok: true });
  } catch {
    return json({ ok: false }, 503);
  }
}
