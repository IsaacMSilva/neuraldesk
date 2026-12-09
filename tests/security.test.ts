import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import config, { securityHeaders } from '../next.config.ts';
import { buildCsp, proxy } from '@/proxy.ts';
import { GET as health } from '@/app/api/health/route.ts';
import { call } from './helpers.ts';

describe('cabeçalhos de segurança', () => {
  it('next.config aplica HSTS, nosniff, Referrer-Policy, Permissions-Policy, COOP e CORP em todas as rotas', async () => {
    const rules = await config.headers!();
    expect(rules[0]!.source).toBe('/(.*)');
    const h = Object.fromEntries(rules[0]!.headers.map((x) => [x.key, x.value]));
    expect(h['Strict-Transport-Security']).toMatch(/max-age=\d{7,}/);
    expect(h['X-Content-Type-Options']).toBe('nosniff');
    expect(h['X-Frame-Options']).toBe('DENY');
    expect(h['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(h['Permissions-Policy']).toContain('camera=()');
    expect(h['Cross-Origin-Opener-Policy']).toBe('same-origin');
    expect(h['Cross-Origin-Resource-Policy']).toBe('same-origin');
    expect(securityHeaders.length).toBeGreaterThanOrEqual(7);
    expect(config.poweredByHeader).toBe(false);
  });

  it('o proxy gera um CSP com nonce novo a cada requisição', () => {
    const a = proxy(new NextRequest('http://localhost:3000/'));
    const b = proxy(new NextRequest('http://localhost:3000/'));
    const cspA = a.headers.get('content-security-policy')!;
    const cspB = b.headers.get('content-security-policy')!;
    const nonce = /'nonce-([^']+)'/.exec(cspA)![1]!;
    expect(nonce.length).toBeGreaterThan(20);
    expect(/'nonce-([^']+)'/.exec(cspB)![1]).not.toBe(nonce);
    expect(cspA).toContain("'strict-dynamic'");
    for (const d of ["frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "default-src 'self'"]) expect(cspA).toContain(d);
    const script = /script-src ([^;]+)/.exec(cspA)![1]!;
    expect(script).not.toContain("'unsafe-inline'");
    expect(script).not.toContain("'unsafe-eval'");
  });

  it('unsafe-eval só no desenvolvimento e upgrade-insecure-requests só em produção', () => {
    expect(buildCsp('n', { dev: true, upgrade: false })).toContain("'unsafe-eval'");
    expect(buildCsp('n', { dev: false, upgrade: true })).toContain('upgrade-insecure-requests');
    expect(buildCsp('n', { dev: false, upgrade: false })).not.toContain('unsafe-eval');
  });

  it('a rota de saúde responde sem exigir login e sem vazar detalhes', async () => {
    const r = await call(health, '/api/health');
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true });
  });
});
