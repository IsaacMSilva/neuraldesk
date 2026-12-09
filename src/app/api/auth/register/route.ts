import { z } from 'zod';
import { api, clientIp, json, readJson } from '@/server/http.ts';
import { HttpError } from '@/server/errors.ts';
import { hashPassword } from '@/server/password.ts';
import { enforce } from '@/server/ratelimit.ts';
import { projects, users } from '@/server/schema.ts';
import { createSession, serializeCookie, sessionCookieName } from '@/server/sessions.ts';
import { emailSchema } from '@/server/schemas.ts';
import { logger } from '@/server/logger.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const schema = z.object({
  name: z.string().trim().min(2, 'Informe seu nome.').max(80),
  email: emailSchema,
  password: z.string().min(10, 'A senha precisa de pelo menos 10 caracteres.').max(200),
  // Campo invisível no formulário: pessoas não preenchem, robôs de spam costumam preencher.
  website: z.string().max(200).optional(),
});

export const POST = api(
  async ({ req, db, config }) => {
    await enforce(db, 'register-ip', clientIp(req, config), { windowMs: 3_600_000, limit: 10, message: 'Muitos cadastros a partir desta rede. Tente mais tarde.' });
    const body = await readJson(req, schema, 10_000);
    if (body.website) throw new HttpError(400, 'rejected', 'Não foi possível criar a conta.');
    const hash = await hashPassword(body.password);
    const created = await db.transaction(async (tx) => {
      // O índice único em lower(email) resolve a corrida entre dois cadastros simultâneos.
      const [u] = await tx.insert(users).values({ email: body.email, name: body.name, passwordHash: hash }).onConflictDoNothing().returning({ id: users.id });
      if (!u) return undefined;
      await tx.insert(projects).values({ userId: u.id, name: 'Geral' });
      return u;
    });
    if (!created) throw new HttpError(409, 'email_taken', 'Já existe uma conta com este e-mail.');
    const s = await createSession(db, created.id, config.SESSION_DAYS);
    logger.info({ userId: created.id }, 'conta criada');
    return json({ user: { id: created.id, email: body.email, name: body.name } }, 201, {
      'Set-Cookie': serializeCookie(sessionCookieName(config.cookieSecure), s.token, { secure: config.cookieSecure, expires: s.expires }),
    });
  },
  { auth: false },
);
