import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, lte } from 'drizzle-orm';
import type { DB } from './db.ts';
import { rateLimits, sessions, users } from './schema.ts';

/**
 * Em HTTPS o cookie usa o prefixo __Host-: o navegador só aceita com Secure, Path=/ e sem Domain,
 * o que impede subdomínios de sobrescrever a sessão. Em http://localhost o prefixo é impossível (exige Secure).
 */
export const sessionCookieName = (secure: boolean) => (secure ? '__Host-neuraldesk_session' : 'neuraldesk_session');

export interface SessionUser { id: string; email: string; name: string }

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** Cria a sessão e devolve o token opaco (vai só para o cookie; no banco fica o SHA-256). */
export async function createSession(db: DB, userId: string, days: number) {
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + days * 86_400_000);
  await db.insert(sessions).values({ id: sha256(token), userId, expiresAt: expires });
  return { token, expires };
}

export async function findSessionUser(db: DB, token: string): Promise<SessionUser | undefined> {
  if (token.length < 20 || token.length > 100) return undefined;
  const [row] = await db
    .select({ id: users.id, email: users.email, name: users.name })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, sha256(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  return row;
}

export async function deleteSession(db: DB, token: string) {
  await db.delete(sessions).where(eq(sessions.id, sha256(token)));
}

export async function deleteUserSessions(db: DB, userId: string) {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

/** Limpa sessões vencidas e contadores de limite expirados. */
export async function purgeExpired(db: DB) {
  const now = new Date();
  await db.delete(sessions).where(lte(sessions.expiresAt, now));
  await db.delete(rateLimits).where(lte(rateLimits.resetAt, now));
}

export function serializeCookie(name: string, value: string, o: { secure: boolean; expires?: Date; clear?: boolean }): string {
  const parts = [`${name}=${o.clear ? '' : value}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (o.secure) parts.push('Secure');
  if (o.clear) parts.push('Max-Age=0', 'Expires=Thu, 01 Jan 1970 00:00:00 GMT');
  else if (o.expires) parts.push(`Expires=${o.expires.toUTCString()}`);
  return parts.join('; ');
}

export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.get('cookie');
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return undefined;
}
