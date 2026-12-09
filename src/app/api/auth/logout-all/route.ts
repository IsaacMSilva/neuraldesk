import { api } from '@/server/http.ts';
import { deleteUserSessions, serializeCookie, sessionCookieName } from '@/server/sessions.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Encerra a sessão em todos os aparelhos (útil se a pessoa suspeitar que alguém entrou na conta). */
export const POST = api(async ({ db, config, user }) => {
  await deleteUserSessions(db, user.id);
  return new Response(null, { status: 204, headers: { 'Set-Cookie': serializeCookie(sessionCookieName(config.cookieSecure), '', { secure: config.cookieSecure, clear: true }) } });
});
