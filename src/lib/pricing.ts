import type { ModelId } from './models.ts';

/**
 * Preços em dólares por 1 milhão de tokens.
 * Fonte: tabela de preços da Anthropic, https://platform.claude.com/docs/en/about-claude/pricing
 * Valores de referência de 03/11/2026. Os valores podem mudar: o custo mostrado no app é uma ESTIMATIVA
 * calculada com esta tabela, não a cobrança oficial (essa está no console da Anthropic).
 */
export const PRICING_SOURCE_URL = 'https://platform.claude.com/docs/en/about-claude/pricing';
export const PRICING_DATE = '2026-11-03';

export interface Price { input: number; output: number; cacheRead: number; cacheWrite: number }

export const PRICES: Record<ModelId, Price> = {
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  // No Haiku 5.5 o cache está estimado como 0,1x (leitura) e 1,25x (escrita) do preço de entrada.
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
};

export interface Usage { input: number; output: number; cacheRead: number; cacheWrite: number }

export function isKnownModel(model: string): model is ModelId {
  return Object.hasOwn(PRICES, model);
}

/** US$ por 1 milhão de tokens equivale a micro-dólares por token, então a conta é direta. */
export function costMicro(model: string, u: Usage): number {
  const p = isKnownModel(model) ? PRICES[model] : undefined;
  if (!p) return 0;
  return Math.round(u.input * p.input + u.output * p.output + u.cacheRead * p.cacheRead + u.cacheWrite * p.cacheWrite);
}

export function formatUsd(micro: number): string {
  const usd = micro / 1_000_000;
  return usd.toLocaleString('pt-BR', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: usd < 1 ? 4 : 2 });
}
