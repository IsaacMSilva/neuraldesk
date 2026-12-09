import { z } from 'zod';

const optionalString = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() ? v.trim() : undefined));

const int = (def: number, min: number, max: number) => z.coerce.number().int().min(min).max(max).default(def);

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//, 'precisa começar com postgres://')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  DATABASE_PATH: z.string().min(1).default('./data/pg'),
  VERCEL: z.string().optional(),
  APP_ORIGINS: z
    .string()
    .default('http://localhost:3000')
    .transform((s) => s.split(',').map((o) => o.trim()).filter(Boolean)),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  SESSION_DAYS: int(7, 1, 90),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  ANTHROPIC_API_KEY: optionalString,
  MAX_OUTPUT_TOKENS: int(4096, 256, 32_000),
  USER_DAILY_TOKENS: int(150_000, 1_000, 1_000_000_000),
  GLOBAL_DAILY_TOKENS: int(2_000_000, 1_000, 1_000_000_000),
  CHAT_PER_MINUTE: int(8, 1, 120),
  CHAT_PER_HOUR: int(60, 1, 2_000),
  HISTORY_MESSAGES: int(20, 2, 100),
  HISTORY_CHARS: int(60_000, 2_000, 400_000),
});

export type Config = z.infer<typeof schema> & { cookieSecure: boolean };

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    // Só o nome da variável e o problema: nunca o valor (pode ser uma senha ou chave).
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Configuração inválida: ${issues}`);
  }
  const c = parsed.data;
  if (c.VERCEL && !c.DATABASE_URL) {
    throw new Error('Configuração inválida: DATABASE_URL é obrigatória na Vercel (o banco local não persiste lá). Crie um banco Postgres (ex.: Neon) e defina a variável.');
  }
  return { ...c, cookieSecure: c.COOKIE_SECURE ?? (c.NODE_ENV === 'production' || !!c.VERCEL) };
}

let cached: Config | undefined;
export function getConfig(): Config {
  return (cached ??= loadConfig());
}
/** Só para testes: recarrega a configuração depois de mudar process.env. */
export function resetConfig() {
  cached = undefined;
}
