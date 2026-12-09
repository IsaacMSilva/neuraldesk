import { getConfig } from './config.ts';
import { getDb } from './db.ts';
import { findSessionUser, sessionCookieName, type SessionUser } from './sessions.ts';

/** Usuário da sessão atual, para páginas (Server Components). Lê o cookie via next/headers. */
export async function currentUser(): Promise<SessionUser | undefined> {
  const { cookies } = await import('next/headers');
  const config = getConfig();
  const token = (await cookies()).get(sessionCookieName(config.cookieSecure))?.value;
  if (!token) return undefined;
  return findSessionUser(await getDb(), token);
}
