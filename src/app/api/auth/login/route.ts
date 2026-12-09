import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { api, clientIp, json, readJson } from '@/server/http.ts';
import { HttpError } from '@/server/errors.ts';
import { getDummyHash, hashPassword, needsRehash, verifyPassword } from '@/server/password.ts';
import { enforce, enforceBelow, hit } from '@/server/ratelimit.ts';
import { users } from '@/server/schema.ts';
import { createSession, purgeExpired, serializeCookie, sessionCookieName } from '@/server/sessions.ts';
import { emailSchema } from '@/server/schemas.ts';
import { logger } from '@/server/logger.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({ email: emailSchema, password: z.string().min(1).max(200) });
const ACCOUNT_LIMIT = 10;
const WINDOW = 15 * 60_000;

export const POST = api(
  async ({ req, db, config }) => {
    // Força bruta: limite por IP (todas as tentativas) e por conta (só as que falharam, contra credential stuffing).
    await enforce(db, 'login-ip', clientIp(req, config), { windowMs: WINDOW, limit: 20, message: 'Muitas tentativas. Aguarde alguns minutos.' });
    const body = await readJson(req, schema, 10_000);
    await enforceBelow(db, 'login-account', body.email, ACCOUNT_LIMIT, 'Muitas tentativas para esta conta. Aguarde 15 minutos.');
    const [user] = await db.select().from(users).where(eq(sql`lower(${users.email})`, body.email));
    // Verifica mesmo sem usuário, para não revelar pelo tempo de resposta quais e-mails existem.
    const ok = await verifyPassword(body.password, user?.passwordHash ?? (await getDummyHash()));
    if (!user || !ok) {
      await hit(db, 'login-account', body.email, WINDOW);
      logger.warn('login recusado');
      throw new HttpError(401, 'invalid_credentials', 'E-mail ou senha incorretos.');
    }
    if (needsRehash(user.passwordHash)) await db.update(users).set({ passwordHash: await hashPassword(body.password) }).where(eq(users.id, user.id));
    await purgeExpired(db);
    const s = await createSession(db, user.id, config.SESSION_DAYS);
    return json({ user: { id: user.id, email: user.email, name: user.name } }, 200, {
      'Set-Cookie': serializeCookie(sessionCookieName(config.cookieSecure), s.token, { secure: config.cookieSecure, expires: s.expires }),
    });
  },
  { auth: false },
);
