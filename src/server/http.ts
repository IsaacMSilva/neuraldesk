import { z, ZodError, type ZodType } from 'zod';
import { type Config, getConfig } from './config.ts';
import { type DB, getDb } from './db.ts';
import { HttpError } from './errors.ts';
import { logger } from './logger.ts';
import { enforce } from './ratelimit.ts';
import { findSessionUser, readCookie, sessionCookieName, type SessionUser } from './sessions.ts';

z.config(z.locales.pt());

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

export function json(data: unknown, status = 200, headers?: HeadersInit): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });
}

/**
 * Proteção contra CSRF, somada ao cookie SameSite=Lax: navegadores sempre enviam o cabeçalho Origin
 * em POST/PUT/PATCH/DELETE vindos de outro site. Só passa se a origem for o próprio site ou estiver em APP_ORIGINS.
 */
export function checkOrigin(req: Request, config: Config) {
  if (SAFE.has(req.method)) return;
  const origin = req.headers.get('origin');
  if (!origin) {
    // Clientes que não são navegador (curl, testes) não mandam Origin. Um navegador que manda Sec-Fetch-Site
    // "cross-site" sem Origin não deve ser aceito.
    const site = req.headers.get('sec-fetch-site');
    if (site && site !== 'same-origin' && site !== 'none') throw new HttpError(403, 'forbidden_origin', 'Origem não permitida.');
    return;
  }
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? new URL(req.url).host;
  const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() ?? new URL(req.url).protocol.replace(':', '');
  if (origin === `${proto}://${host}` || config.APP_ORIGINS.includes(origin)) return;
  throw new HttpError(403, 'forbidden_origin', 'Origem não permitida.');
}

/**
 * IP do cliente para os limites de uso. Na Vercel, x-vercel-forwarded-for é definido pela plataforma.
 * Em outros ambientes vale a última entrada de x-forwarded-for (a que o seu proxy acrescentou);
 * sem proxy na frente, todos caem na mesma chave "local" (limite compartilhado, o que é seguro).
 */
export function clientIp(req: Request, config: Config = getConfig()): string {
  if (config.VERCEL) {
    const v = req.headers.get('x-vercel-forwarded-for') ?? req.headers.get('x-forwarded-for')?.split(',')[0];
    if (v) return v.trim().slice(0, 64);
  }
  const xff = req.headers.get('x-forwarded-for');
  const last = xff?.split(',').pop()?.trim();
  return (last || 'local').slice(0, 64);
}

/** Lê o corpo respeitando um teto de bytes (não confia no Content-Length). */
export async function readBody(req: Request, maxBytes: number): Promise<Uint8Array> {
  const declared = Number(req.headers.get('content-length') ?? 0);
  if (declared > maxBytes) throw new HttpError(413, 'too_large', 'Conteúdo grande demais.');
  if (!req.body) return new Uint8Array();
  const reader = req.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new HttpError(413, 'too_large', 'Conteúdo grande demais.');
    }
    parts.push(value);
  }
  return Buffer.concat(parts);
}

export async function readJson<T>(req: Request, schema: ZodType<T>, maxBytes = 100_000): Promise<T> {
  const type = req.headers.get('content-type') ?? '';
  if (!type.toLowerCase().includes('application/json')) throw new HttpError(415, 'unsupported_media_type', 'Envie os dados como JSON.');
  const raw = await readBody(req, maxBytes);
  let data: unknown;
  try {
    data = JSON.parse(Buffer.from(raw).toString('utf8') || 'null');
  } catch {
    throw new HttpError(400, 'invalid_json', 'JSON inválido.');
  }
  return schema.parse(data);
}

export interface Ctx<P> {
  req: Request;
  params: P;
  db: DB;
  config: Config;
  user: SessionUser;
}

type Result = Response | object | void;

/**
 * Envolve um handler de rota com: checagem de Origin (CSRF) em métodos que alteram dados, autenticação por
 * cookie, limite de escritas por usuário, tratamento seguro de erros e Cache-Control: no-store.
 */
export function api<P = Record<string, never>>(handler: (c: Ctx<P>) => Promise<Result>, opts: { auth?: boolean } = {}) {
  const needAuth = opts.auth ?? true;
  return async (req: Request, routeCtx?: { params: Promise<P> }): Promise<Response> => {
    try {
      const config = getConfig();
      checkOrigin(req, config);
      const db = await getDb();
      let user = undefined as unknown as SessionUser;
      if (needAuth) {
        const token = readCookie(req, sessionCookieName(config.cookieSecure));
        const found = token ? await findSessionUser(db, token) : undefined;
        if (!found) throw new HttpError(401, 'unauthenticated', 'Entre na sua conta para continuar.');
        user = found;
        if (!SAFE.has(req.method)) {
          await enforce(db, 'writes-user', user.id, { windowMs: 60_000, limit: 120, message: 'Muitas ações em pouco tempo. Aguarde um instante.' });
        }
      }
      const params = (routeCtx ? await routeCtx.params : {}) as P;
      const out = await handler({ req, params, db, config, user });
      if (out instanceof Response) {
        if (!out.headers.has('Cache-Control')) out.headers.set('Cache-Control', 'no-store');
        return out;
      }
      return out === undefined ? new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } }) : json(out);
    } catch (err) {
      return errorResponse(err);
    }
  };
}

export function errorResponse(err: unknown): Response {
  if (err instanceof HttpError) return json({ error: { code: err.code, message: err.message } }, err.status, err.headers);
  if (err instanceof ZodError) {
    const first = err.issues[0];
    const field = first?.path.join('.');
    return json({ error: { code: 'invalid_input', message: first?.message ? `${field ? `${field}: ` : ''}${first.message}` : 'Dados inválidos.' } }, 400);
  }
  logger.error({ err: err instanceof Error ? { name: err.name, message: err.message } : 'desconhecido' }, 'erro inesperado');
  return json({ error: { code: 'internal', message: 'Algo deu errado do nosso lado. Tente novamente.' } }, 500);
}

/** UUID válido? Evita ir ao banco (e receber erro de sintaxe) com ids inventados. */
export const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
