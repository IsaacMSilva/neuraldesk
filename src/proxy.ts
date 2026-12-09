import { NextResponse, type NextRequest } from 'next/server';

/**
 * Content Security Policy com nonce novo a cada requisição (o Next injeta o nonce nos próprios scripts).
 * 'strict-dynamic' deixa só o código autorizado pelo nonce carregar outros scripts.
 * style-src mantém 'unsafe-inline' porque o React usa atributos style (posição das notas e gráfico de uso);
 * scripts, o vetor que importa para XSS, continuam sem 'unsafe-inline'.
 */
export function buildCsp(nonce: string, opts: { dev: boolean; upgrade: boolean }): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${opts.dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(opts.upgrade ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const csp = buildCsp(nonce, {
    dev: process.env.NODE_ENV === 'development',
    upgrade: process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE !== 'false',
  });
  const headers = new Headers(request.headers);
  headers.set('x-nonce', nonce);
  headers.set('Content-Security-Policy', csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  // Páginas recebem o CSP com nonce; arquivos estáticos e a API não precisam.
  matcher: [{ source: '/((?!api|_next/static|_next/image|favicon.ico).*)', missing: [{ type: 'header', key: 'next-router-prefetch' }, { type: 'header', key: 'purpose', value: 'prefetch' }] }],
};
