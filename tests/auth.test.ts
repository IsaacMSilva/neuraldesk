import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { POST as register } from '@/app/api/auth/register/route.ts';
import { POST as login } from '@/app/api/auth/login/route.ts';
import { POST as logout } from '@/app/api/auth/logout/route.ts';
import { POST as logoutAll } from '@/app/api/auth/logout-all/route.ts';
import { GET as me } from '@/app/api/auth/me/route.ts';
import { GET as listProjects } from '@/app/api/projects/route.ts';
import { resetConfig } from '@/server/config.ts';
import { getDb } from '@/server/db.ts';
import { hashPassword, needsRehash, verifyPassword } from '@/server/password.ts';
import { hit } from '@/server/ratelimit.ts';
import { sessions, users } from '@/server/schema.ts';
import { call, freshIp, signUp } from './helpers.ts';

const creds = (email: string, password = 'senha-forte-123') => ({ email, password });

describe('cadastro e login', () => {
  it('cria conta, projeto "Geral" e sessão com cookie seguro', async () => {
    const email = 'ana@example.com';
    const res = await call(register, '/api/auth/register', { body: { name: 'Ana', email, password: 'senha-forte-123' }, ip: freshIp() });
    expect(res.status).toBe(201);
    const cookie = res.headers.get('set-cookie')!;
    expect(cookie).toMatch(/^neuraldesk_session=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    const projects = await (await call(listProjects, '/api/projects', { cookie: cookie.split(';')[0] })).json();
    expect(projects.projects.map((p: { name: string }) => p.name)).toEqual(['Geral']);
  });

  it('guarda a senha com scrypt e só o SHA-256 do token da sessão', async () => {
    const u = await signUp();
    const db = await getDb();
    const [row] = await db.select().from(users).where(eq(users.id, u.id));
    expect(row!.passwordHash).toMatch(/^scrypt\$131072\$8\$1\$/);
    expect(row!.passwordHash).not.toContain('senha-forte-123');
    const token = u.cookie.split('=')[1]!;
    const stored = await db.select().from(sessions).where(eq(sessions.userId, u.id));
    expect(stored[0]!.id).toBe(createHash('sha256').update(token).digest('hex'));
    expect(stored.some((s) => s.id === token)).toBe(false);
  });

  it('usa o prefixo __Host- e Secure quando roda em HTTPS', async () => {
    process.env.COOKIE_SECURE = 'true';
    resetConfig();
    try {
      const r = await call(register, '/api/auth/register', { body: { name: 'Seg', email: 'seg@example.com', password: 'senha-forte-123' }, ip: freshIp() });
      const cookie = r.headers.get('set-cookie')!;
      expect(cookie).toMatch(/^__Host-neuraldesk_session=/);
      expect(cookie).toMatch(/Secure/);
      expect(cookie).toMatch(/Path=\//);
      expect(cookie).not.toMatch(/Domain=/i);
    } finally {
      delete process.env.COOKIE_SECURE;
      resetConfig();
    }
  });

  it('recusa e-mail repetido (sem diferenciar maiúsculas), senha curta e e-mail inválido', async () => {
    await call(register, '/api/auth/register', { body: { name: 'Bia', email: 'bia@example.com', password: 'senha-forte-123' }, ip: freshIp() });
    const dup = await call(register, '/api/auth/register', { body: { name: 'Bia', email: 'BIA@example.com', password: 'senha-forte-123' }, ip: freshIp() });
    expect(dup.status).toBe(409);
    const short = await call(register, '/api/auth/register', { body: { name: 'Bia', email: 'x@example.com', password: 'curta' }, ip: freshIp() });
    expect(short.status).toBe(400);
    const bad = await call(register, '/api/auth/register', { body: { name: 'Bia', email: 'nao-e-email', password: 'senha-forte-123' }, ip: freshIp() });
    expect(bad.status).toBe(400);
  });

  it('recusa cadastro com o campo-armadilha preenchido (robôs)', async () => {
    const r = await call(register, '/api/auth/register', { body: { name: 'Bot', email: 'bot@example.com', password: 'senha-forte-123', website: 'http://spam.example' }, ip: freshIp() });
    expect(r.status).toBe(400);
    expect((await call(login, '/api/auth/login', { body: creds('bot@example.com'), ip: freshIp() })).status).toBe(401);
  });

  it('login certo e errado têm a mesma mensagem para e-mail inexistente e senha errada', async () => {
    const u = await signUp();
    const wrong = await call(login, '/api/auth/login', { body: creds(u.email, 'senha-errada-123'), ip: freshIp() });
    const ghost = await call(login, '/api/auth/login', { body: creds('ninguem@example.com'), ip: freshIp() });
    expect(wrong.status).toBe(401);
    expect(ghost.status).toBe(401);
    expect((await wrong.json()).error.message).toBe((await ghost.json()).error.message);
    expect((await call(login, '/api/auth/login', { body: creds(u.email), ip: freshIp() })).status).toBe(200);
  });

  it('bloqueia tentativas erradas na mesma conta mesmo vindas de IPs diferentes; acerto não consome o limite', async () => {
    const u = await signUp();
    for (let i = 0; i < 8; i++) expect((await call(login, '/api/auth/login', { body: creds(u.email), ip: freshIp() })).status).toBe(200);
    for (let i = 0; i < 10; i++) expect((await call(login, '/api/auth/login', { body: creds(u.email, 'errada-errada'), ip: freshIp() })).status).toBe(401);
    const blocked = await call(login, '/api/auth/login', { body: creds(u.email), ip: freshIp() });
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).error.code).toBe('rate_limited');
    expect(blocked.headers.get('retry-after')).toBeTruthy();
  });

  it('limita logins por IP', async () => {
    const ip = freshIp();
    let last = 0;
    for (let i = 0; i < 21; i++) last = (await call(login, '/api/auth/login', { body: creds(`x${i}@example.com`), ip })).status;
    expect(last).toBe(429);
  });

  it('limita cadastros por IP', async () => {
    const ip = freshIp();
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await call(register, '/api/auth/register', { body: { name: 'Lote', email: `lote${i}-${Date.now()}@example.com`, password: 'senha-forte-123' }, ip })).status);
    expect(statuses.slice(0, 10).every((s) => s === 201)).toBe(true);
    expect(statuses[10]).toBe(429);
  });
});

describe('sessões', () => {
  it('ignora cookies inventados e exige login', async () => {
    expect((await call(me, '/api/auth/me', { cookie: 'neuraldesk_session=inventado-inventado-inventado' })).status).toBe(401);
    expect((await call(me, '/api/auth/me')).status).toBe(401);
  });

  it('logout encerra só a sessão atual e limpa o cookie', async () => {
    const u = await signUp();
    const second = await call(login, '/api/auth/login', { body: creds(u.email), ip: freshIp() });
    const cookie2 = second.headers.get('set-cookie')!.split(';')[0]!;
    const out = await call(logout, '/api/auth/logout', { method: 'POST', cookie: u.cookie });
    expect(out.status).toBe(204);
    expect(out.headers.get('set-cookie')).toMatch(/Max-Age=0/);
    expect((await call(me, '/api/auth/me', { cookie: u.cookie })).status).toBe(401);
    expect((await call(me, '/api/auth/me', { cookie: cookie2 })).status).toBe(200);
  });

  it('"sair de todos os aparelhos" derruba todas as sessões', async () => {
    const u = await signUp();
    const second = await call(login, '/api/auth/login', { body: creds(u.email), ip: freshIp() });
    const cookie2 = second.headers.get('set-cookie')!.split(';')[0]!;
    expect((await call(logoutAll, '/api/auth/logout-all', { method: 'POST', cookie: u.cookie })).status).toBe(204);
    expect((await call(me, '/api/auth/me', { cookie: cookie2 })).status).toBe(401);
    expect((await call(me, '/api/auth/me', { cookie: u.cookie })).status).toBe(401);
  });

  it('sessão vencida não vale', async () => {
    const u = await signUp();
    const db = await getDb();
    await db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(sessions.userId, u.id));
    expect((await call(me, '/api/auth/me', { cookie: u.cookie })).status).toBe(401);
  });
});

describe('proteção CSRF (Origin)', () => {
  it('recusa POST com Origin de outro site, mesmo com cookie válido', async () => {
    const u = await signUp();
    const evil = await call(logoutAll, '/api/auth/logout-all', { method: 'POST', cookie: u.cookie, headers: { origin: 'https://evil.example' } });
    expect(evil.status).toBe(403);
    expect((await call(me, '/api/auth/me', { cookie: u.cookie })).status).toBe(200);
  });

  it('aceita a própria origem e recusa navegador "cross-site" sem Origin', async () => {
    const u = await signUp();
    const crossNoOrigin = await call(logoutAll, '/api/auth/logout-all', { method: 'POST', cookie: u.cookie, headers: { origin: '', 'sec-fetch-site': 'cross-site' } });
    expect(crossNoOrigin.status).toBe(403);
    expect((await call(logoutAll, '/api/auth/logout-all', { method: 'POST', cookie: u.cookie })).status).toBe(204);
  });

  it('respostas de API não são cacheadas', async () => {
    const u = await signUp();
    expect((await call(me, '/api/auth/me', { cookie: u.cookie })).headers.get('cache-control')).toContain('no-store');
  });

  it('JSON malformado e tipo errado dão erro limpo, sem vazar detalhes', async () => {
    const bad = await call(register, '/api/auth/register', { raw: '{nao-json', headers: { 'content-type': 'application/json' }, ip: freshIp() });
    expect(bad.status).toBe(400);
    const wrongType = await call(register, '/api/auth/register', { raw: 'a=b', headers: { 'content-type': 'text/plain' }, ip: freshIp() });
    expect(wrongType.status).toBe(415);
    const big = await call(register, '/api/auth/register', { raw: JSON.stringify({ name: 'x'.repeat(50_000) }), headers: { 'content-type': 'application/json' }, ip: freshIp() });
    expect(big.status).toBe(413);
  });
});

describe('senha e limites', () => {
  it('scrypt: verifica, recusa errada e detecta custo antigo', async () => {
    const h = await hashPassword('uma-senha-longa');
    expect(await verifyPassword('uma-senha-longa', h)).toBe(true);
    expect(await verifyPassword('outra-senha-aqui', h)).toBe(false);
    expect(needsRehash(h)).toBe(false);
    expect(needsRehash(h.replace('$131072$', '$16384$'))).toBe(true);
    expect(await verifyPassword('x', 'scrypt$1073741824$8$1$AAAA$AAAA')).toBe(false);
  });

  it('contador de limite zera depois da janela', async () => {
    const db = await getDb();
    const a = await hit(db, 't', 'k', 50);
    expect(a.hits).toBe(1);
    expect((await hit(db, 't', 'k', 50)).hits).toBe(2);
    await new Promise((r) => setTimeout(r, 120));
    expect((await hit(db, 't', 'k', 50)).hits).toBe(1);
  });
});
