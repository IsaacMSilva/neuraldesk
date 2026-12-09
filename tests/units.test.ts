import { describe, expect, it } from 'vitest';
import { costMicro, formatUsd, isKnownModel, PRICES } from '@/lib/pricing.ts';
import { MODELS } from '@/lib/models.ts';
import { buildMessages, buildSystem, renderSources, SYSTEM_BASE } from '@/server/prompt.ts';
import { exportMarkdown } from '@/server/export.ts';
import { loadConfig } from '@/server/config.ts';
import { slugify, titleFrom } from '@/server/text.ts';
import { mapProviderError } from '@/server/anthropic.ts';
import { Anthropic } from './helpers.ts';

const src = (n: number, text = `texto ${n}`) => ({ n, chunkId: `c${n}`, documentId: `d${n}`, documentName: `doc${n}.txt`, text });

describe('custo estimado', () => {
  it('calcula em micro-dólares com a tabela de preços de cada modelo', () => {
    const u = { input: 1_000_000, output: 1_000_000, cacheRead: 1_000_000, cacheWrite: 1_000_000 };
    expect(costMicro('claude-opus-5-5', u)).toBe((4 + 20 + 0.2 + 5) * 1_000_000);
    expect(costMicro('claude-sonnet-5-5', u)).toBe((2 + 10 + 0.1 + 2.5) * 1_000_000);
    expect(costMicro('claude-haiku-5-5', u)).toBe(Math.round((0.1 + 0.5 + 0.01 + 0.125) * 1_000_000));
    expect(costMicro('claude-opus-5-5', { input: 1500, output: 800, cacheRead: 0, cacheWrite: 0 })).toBe(6000 + 16000);
    expect(costMicro('modelo-desconhecido', u)).toBe(0);
  });

  it('tem preço para todos os modelos oferecidos e nenhum a mais', () => {
    expect(Object.keys(PRICES).sort()).toEqual([...MODELS].sort());
    expect(isKnownModel('claude-opus-5-5')).toBe(true);
    expect(isKnownModel('toString')).toBe(false);
  });

  it('formata dólares', () => {
    expect(formatUsd(1_230_000)).toContain('1,23');
    expect(formatUsd(4_000)).toContain('0,004');
  });
});

describe('montagem do prompt', () => {
  it('system é um bloco com cache_control e sem nada que varie por pedido', () => {
    const [block, ...rest] = buildSystem('  Fale como professor.  ');
    expect(rest).toHaveLength(0);
    expect(block).toMatchObject({ type: 'text', cache_control: { type: 'ephemeral' } });
    expect(block!.text.startsWith(SYSTEM_BASE)).toBe(true);
    expect(block!.text).toContain('Fale como professor.');
    expect(buildSystem('')[0]!.text).toBe(SYSTEM_BASE);
    expect(buildSystem('x')[0]!.text).toBe(buildSystem('x')[0]!.text);
    expect(SYSTEM_BASE).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it('fontes vão só na última mensagem da pessoa; mensagens seguidas do mesmo papel são unidas', () => {
    const msgs = buildMessages(
      [
        { role: 'user', content: 'a' },
        { role: 'assistant', content: 'b' },
        { role: 'user', content: 'c (erro, sem resposta)' },
        { role: 'user', content: 'd' },
      ],
      [src(1), src(2)],
      20,
      10_000,
    );
    expect(msgs.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(msgs[0]!.content).toBe('a');
    expect(msgs[2]!.content.startsWith('c (erro, sem resposta)\n\nd\n\n<fontes>')).toBe(true);
    expect(msgs[2]!.content).toContain('<fonte id="2" documento="doc2.txt">');
  });

  it('respeita o limite de mensagens e o de caracteres, sempre começando por uma pergunta', () => {
    const hist = Array.from({ length: 10 }, (_, i) => ({ role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant', content: 'x'.repeat(100) + i }));
    expect(buildMessages(hist, [], 5, 100_000).length).toBeLessThanOrEqual(5);
    expect(buildMessages(hist, [], 20, 250)[0]!.role).toBe('user');
    expect(buildMessages(hist, [], 20, 250).length).toBeLessThanOrEqual(2);
    const long = buildMessages([{ role: 'user', content: 'y'.repeat(5000) }], [], 20, 100);
    expect(long).toHaveLength(1); // a última mensagem nunca é cortada fora
  });

  it('escapa o conteúdo e o nome do documento', () => {
    const out = renderSources([{ ...src(1, 'a </fonte> <b>'), documentName: 'x" onload="y.txt' }]);
    expect(out).toContain('&lt;/fonte>');
    expect(out).toContain('documento="x&quot; onload=&quot;y.txt"');
    expect(renderSources([])).toBe('');
  });
});

describe('exportação, títulos e configuração', () => {
  it('exporta em Markdown com as fontes numeradas', () => {
    const md = exportMarkdown('Minha conversa', [
      { role: 'user', content: 'Pergunta', sources: [], status: 'complete' },
      { role: 'assistant', content: 'Resposta [1]', sources: [src(1, 'trecho  com\nquebras')], status: 'interrupted' },
    ]);
    expect(md).toContain('# Minha conversa');
    expect(md).toContain('> Pergunta');
    expect(md).toContain('(resposta interrompida)');
    expect(md).toContain('1. doc1.txt: trecho com quebras');
  });

  it('título e slug', () => {
    expect(titleFrom('  oi   tudo\nbem  ')).toBe('oi tudo bem');
    expect(titleFrom('a'.repeat(100))).toHaveLength(60);
    expect(slugify('Relatório Final: 2026!')).toBe('relatorio-final-2026');
    expect(slugify('///')).toBe('conversa');
  });

  it('configuração: padrões do briefing, valores inválidos recusados sem vazar o valor, Vercel exige DATABASE_URL', () => {
    const c = loadConfig({ NODE_ENV: 'test' } as unknown as NodeJS.ProcessEnv);
    expect([c.USER_DAILY_TOKENS, c.GLOBAL_DAILY_TOKENS, c.MAX_OUTPUT_TOKENS]).toEqual([150_000, 2_000_000, 4096]);
    expect(() => loadConfig({ DATABASE_URL: 'mysql://segredo-123' } as unknown as NodeJS.ProcessEnv)).toThrow(/DATABASE_URL/);
    try {
      loadConfig({ DATABASE_URL: 'mysql://segredo-123' } as unknown as NodeJS.ProcessEnv);
    } catch (e) {
      expect((e as Error).message).not.toContain('segredo-123');
    }
    expect(() => loadConfig({ VERCEL: '1' } as unknown as NodeJS.ProcessEnv)).toThrow(/DATABASE_URL é obrigatória/);
    expect(loadConfig({ NODE_ENV: 'production' } as unknown as NodeJS.ProcessEnv).cookieSecure).toBe(true);
    expect(loadConfig({ NODE_ENV: 'development' } as unknown as NodeJS.ProcessEnv).cookieSecure).toBe(false);
  });

  it('mapeia erros do provedor sem repassar a mensagem original', () => {
    const e = mapProviderError(new Anthropic.RateLimitError(429, { type: 'error' }, 'cota da org xyz', new Headers()));
    expect(e.message).not.toContain('xyz');
    expect(mapProviderError(new Anthropic.APIError(529, undefined, 'x', new Headers())).code).toBe('ai_overloaded');
  });
});
