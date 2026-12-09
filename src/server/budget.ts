import { and, eq, sql } from 'drizzle-orm';
import type { DB } from './db.ts';
import type { Config } from './config.ts';
import { HttpError } from './errors.ts';
import { dailyTokens } from './schema.ts';

/** Dia no fuso UTC (o contador zera às 21h no horário de Brasília). */
export const today = (d = new Date()) => d.toISOString().slice(0, 10);

export async function tokensUsed(db: DB, scope: string, day = today()): Promise<number> {
  const [row] = await db.select({ tokens: dailyTokens.tokens }).from(dailyTokens).where(and(eq(dailyTokens.scope, scope), eq(dailyTokens.day, day)));
  return row?.tokens ?? 0;
}

/** Estimativa conservadora da entrada: 1 token a cada 3 caracteres do system e das mensagens. */
export function estimateInputTokens(system: string[], msgs: string[]): number {
  return Math.ceil([...system, ...msgs].reduce((a, t) => a + t.length, 0) / 3);
}

/** Soma `amount` ao contador SOMENTE se continuar dentro do teto (um único comando atômico). */
async function tryReserve(db: DB, scope: string, day: string, amount: number, cap: number): Promise<boolean> {
  if (amount > cap) return false;
  const res = await db.execute(sql`
    INSERT INTO daily_tokens (scope, day, tokens) VALUES (${scope}, ${day}, ${amount})
    ON CONFLICT (scope, day) DO UPDATE SET tokens = daily_tokens.tokens + ${amount}
      WHERE daily_tokens.tokens + ${amount} <= ${cap}
    RETURNING tokens`);
  return res.rows.length > 0;
}

/**
 * Reserva tokens no usuário e no global ANTES de chamar a API. Requisições simultâneas não passam todas:
 * cada reserva é condicional e atômica. Se uma das duas falhar, a outra é desfeita (mesma transação).
 */
export async function reserveBudget(db: DB, userId: string, config: Config, amount: number) {
  const day = today();
  await db.transaction(async (tx) => {
    if (!(await tryReserve(tx, 'global', day, amount, config.GLOBAL_DAILY_TOKENS))) {
      throw new HttpError(429, 'global_budget', 'O limite diário de uso da IA neste servidor foi atingido. Tente novamente amanhã.');
    }
    if (!(await tryReserve(tx, `u:${userId}`, day, amount, config.USER_DAILY_TOKENS))) {
      throw new HttpError(429, 'user_budget', 'Você atingiu o limite diário de tokens. O contador zera à meia-noite (UTC).');
    }
  });
}

/** Ajusta a reserva pelo valor final: soma a diferença (real - reservado), que pode ser negativa (devolução). */
export async function settleBudget(db: DB, userId: string, reserved: number, actual: number) {
  const delta = actual - reserved;
  if (delta === 0) return;
  const day = today();
  for (const scope of [`u:${userId}`, 'global']) {
    await db.execute(sql`UPDATE daily_tokens SET tokens = GREATEST(tokens + ${delta}, 0) WHERE scope = ${scope} AND day = ${day}`);
  }
}
