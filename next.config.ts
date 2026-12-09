import type { NextConfig } from 'next';

/** Cabeçalhos de segurança para todas as respostas (o CSP com nonce vem do src/proxy.ts). */
export const securityHeaders = [
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
];

const config: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  reactStrictMode: true,
  agentRules: false,
  // Pacotes que carregam binários/WASM ou arquivos próprios: ficam fora do bundle do servidor.
  serverExternalPackages: ['@electric-sql/pglite', 'pg', 'pino', 'unpdf'],
  // As migrações SQL são lidas do disco em runtime; precisam entrar no pacote das funções.
  outputFileTracingIncludes: { '/**': ['./drizzle/**/*'] },
  experimental: {
    // Limite do corpo que passa pelo proxy (o upload de documentos tem teto de 4 MB).
    proxyClientMaxBodySize: '5mb',
    agentUpgrade: false,
  },
  async headers() {
    return [{ source: '/(.*)', headers: securityHeaders }];
  },
};

export default config;
