import { describe, expect, it } from 'vitest';
import { citedNumbers, linkCitations } from '@/lib/citations.ts';
import { fillPrompt, promptVariables } from '@/lib/promptVars.ts';
import { readSse } from '@/lib/client.ts';

describe('citações', () => {
  it('transforma [n] em link, só para fontes que existem e fora de código', () => {
    expect(linkCitations('Fato [1] e outro [2]. Falso [9].', 2)).toBe('Fato [1](cite:1) e outro [2](cite:2). Falso [9].');
    expect(linkCitations('use `a[1]` aqui [1]', 1)).toBe('use `a[1]` aqui [1](cite:1)');
    expect(linkCitations('```js\nx[1]\n```\ntexto [1]', 1)).toBe('```js\nx[1]\n```\ntexto [1](cite:1)');
    expect(linkCitations('[1](https://x.com) fica', 1)).toBe('[1](https://x.com) fica');
    expect(linkCitations('sem fontes [1]', 0)).toBe('sem fontes [1]');
  });
  it('lista os números citados na ordem', () => {
    expect(citedNumbers('a [2] b [1] c [2] d [7]', 3)).toEqual([2, 1]);
    expect(citedNumbers('`[1]` só em código', 3)).toEqual([]);
  });
});

describe('variáveis de prompt', () => {
  it('encontra e preenche {{variáveis}}', () => {
    const body = 'Resuma {{assunto}} em {{ palavras }} palavras. Repita {{assunto}}.';
    expect(promptVariables(body)).toEqual(['assunto', 'palavras']);
    expect(fillPrompt(body, { assunto: 'o contrato', palavras: '100' })).toBe('Resuma o contrato em 100 palavras. Repita o contrato.');
    expect(promptVariables('sem variáveis')).toEqual([]);
    expect(promptVariables('{{ação}} e {{nome_2}}')).toEqual(['ação', 'nome_2']);
  });
});

describe('leitor de SSE do navegador', () => {
  it('junta pedaços partidos no meio e entrega eventos completos', async () => {
    const enc = new TextEncoder();
    const chunks = ['event: delta\ndata: {"text":"Ol', 'á"}\n\nevent: done\ndata: {"ok":true}\n\n'];
    const res = new Response(new ReadableStream({ start(c) { chunks.forEach((x) => c.enqueue(enc.encode(x))); c.close(); } }));
    const got: unknown[] = [];
    await readSse(res, (e) => got.push(e));
    expect(got).toEqual([{ event: 'delta', data: { text: 'Olá' } }, { event: 'done', data: { ok: true } }]);
  });
});
