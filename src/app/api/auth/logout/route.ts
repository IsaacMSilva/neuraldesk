import { api } from '@/server/http.ts';
import { deleteSession, readCookie, serializeCookie, sessionCookieName } from '@/server/sessions.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = api(
  async ({ req, db, config }) => {
    const name = sessionCookieName(config.cookieSecure);
    const token = readCookie(req, name);
    if (token && token.length < 200) await deleteSession(db, token);
    return new Response(null, { status: 204, headers: { 'Set-Cookie': serializeCookie(name, '', { secure: config.cookieSecure, clear: true }) } });
  },
  { auth: false },
);
