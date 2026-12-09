import { describe, expect, it } from 'vitest';
import { POST as createProject, GET as listProjects } from '@/app/api/projects/route.ts';
import { GET as getProject, PATCH as patchProject, DELETE as deleteProject } from '@/app/api/projects/[id]/route.ts';
import { GET as listConvs, POST as createConv } from '@/app/api/projects/[id]/conversations/route.ts';
import { GET as getConv, PATCH as patchConv, DELETE as deleteConv } from '@/app/api/conversations/[id]/route.ts';
import { GET as exportConv } from '@/app/api/conversations/[id]/export/route.ts';
import { GET as listDocs, POST as uploadDoc } from '@/app/api/projects/[id]/documents/route.ts';
import { DELETE as deleteDoc } from '@/app/api/documents/[id]/route.ts';
import { GET as listPrompts, POST as createPrompt } from '@/app/api/prompts/route.ts';
import { PATCH as patchPrompt, DELETE as deletePrompt } from '@/app/api/prompts/[id]/route.ts';
import { GET as search } from '@/app/api/search/route.ts';
import { POST as chat } from '@/app/api/conversations/[id]/messages/route.ts';
import { resetConfig } from '@/server/config.ts';
import { setAnthropicClient } from '@/server/anthropic.ts';
import { call, fakeAnthropic, readSse, signUp, type TestUser } from './helpers.ts';

const txt = (name: string, content: string) => {
  const form = new FormData();
  form.set('file', new File([content], name, { type: 'text/plain' }));
  return form;
};
const up = (u: TestUser, form: FormData) => call(uploadDoc, `/api/projects/${u.projectId}/documents`, { method: 'POST', raw: form, cookie: u.cookie, params: { id: u.projectId } });

describe('isolamento entre usuários (recurso alheio devolve 404)', () => {
  it('projetos, conversas, documentos e prompts de outra pessoa não existem para você', async () => {
    const a = await signUp('Ana');
    const b = await signUp('Beto');
    const conv = (await (await call(createConv, '/x', { method: 'POST', cookie: a.cookie, params: { id: a.projectId } })).json()).conversation;
    const doc = (await (await up(a, txt('nota.txt', 'conteúdo secreto da Ana sobre baleias'))).json()).document;
    const prompt = (await (await call(createPrompt, '/x', { body: { title: 'p', body: 'b' }, cookie: a.cookie })).json()).prompt;

    const as = (u: TestUser) => ({ cookie: u.cookie });
    expect((await call(getProject, '/x', { ...as(b), params: { id: a.projectId } })).status).toBe(404);
    expect((await call(patchProject, '/x', { ...as(b), method: 'PATCH', body: { name: 'invadido' }, params: { id: a.projectId } })).status).toBe(404);
    expect((await call(deleteProject, '/x', { ...as(b), method: 'DELETE', params: { id: a.projectId } })).status).toBe(404);
    expect((await call(listConvs, '/x', { ...as(b), params: { id: a.projectId } })).status).toBe(404);
    expect((await call(createConv, '/x', { ...as(b), method: 'POST', params: { id: a.projectId } })).status).toBe(404);
    expect((await call(listDocs, '/x', { ...as(b), params: { id: a.projectId } })).status).toBe(404);
    expect((await up({ ...b, projectId: a.projectId }, txt('x.txt', 'invasão'))).status).toBe(404);
    expect((await call(getConv, '/x', { ...as(b), params: { id: conv.id } })).status).toBe(404);
    expect((await call(patchConv, '/x', { ...as(b), method: 'PATCH', body: { title: 'x' }, params: { id: conv.id } })).status).toBe(404);
    expect((await call(deleteConv, '/x', { ...as(b), method: 'DELETE', params: { id: conv.id } })).status).toBe(404);
    expect((await call(exportConv, '/x', { ...as(b), params: { id: conv.id } })).status).toBe(404);
    expect((await call(chat, '/x', { ...as(b), body: { content: 'oi' }, params: { id: conv.id } })).status).toBe(404);
    expect((await call(deleteDoc, '/x', { ...as(b), method: 'DELETE', params: { id: doc.id } })).status).toBe(404);
    expect((await call(patchPrompt, '/x', { ...as(b), method: 'PATCH', body: { title: 't', body: 'b' }, params: { id: prompt.id } })).status).toBe(404);
    expect((await call(deletePrompt, '/x', { ...as(b), method: 'DELETE', params: { id: prompt.id } })).status).toBe(404);
    // ids que nem são UUID também dão 404, sem erro de banco
    expect((await call(getProject, '/x', { ...as(a), params: { id: "1'; DROP TABLE users;--" } })).status).toBe(404);
    // a busca de Beto não enxerga o conteúdo da Ana
    const found = await (await call(search, '/api/search?q=baleias', { ...as(b) })).json();
    expect(found.documents).toEqual([]);
    expect((await (await call(search, '/api/search?q=baleias', { ...as(a) })).json()).documents).toHaveLength(1);
    // e tudo continua intacto para a Ana
    expect((await call(getProject, '/x', { ...as(a), params: { id: a.projectId } })).status).toBe(200);
    expect((await call(getConv, '/x', { ...as(a), params: { id: conv.id } })).status).toBe(200);
  });
});

describe('projetos, conversas e prompts', () => {
  it('cria, edita e valida projetos (modelo só da lista fechada)', async () => {
    const u = await signUp();
    const ok = await call(createProject, '/x', { body: { name: 'Pesquisa', instructions: 'Seja breve.', model: 'claude-haiku-5-5', effort: 'low' }, cookie: u.cookie });
    expect(ok.status).toBe(201);
    const id = (await ok.json()).project.id;
    expect((await call(createProject, '/x', { body: { name: 'X', model: 'gpt-4' }, cookie: u.cookie })).status).toBe(400);
    expect((await call(createProject, '/x', { body: { name: 'X', model: 'claude-opus-5-5-20260101' }, cookie: u.cookie })).status).toBe(400);
    expect((await call(createProject, '/x', { body: { name: 'X', instructions: 'a'.repeat(8001) }, cookie: u.cookie })).status).toBe(400);
    expect((await call(createProject, '/x', { body: { name: 'X', userId: 'outro' }, cookie: u.cookie })).status).toBe(400);
    const patched = await (await call(patchProject, '/x', { method: 'PATCH', body: { effort: 'high' }, cookie: u.cookie, params: { id } })).json();
    expect(patched.project.effort).toBe('high');
    expect(patched.project.name).toBe('Pesquisa');
  });

  it('respeita o teto de 50 projetos e não deixa excluir o último', async () => {
    const u = await signUp();
    for (let i = 0; i < 49; i++) expect((await call(createProject, '/x', { body: { name: `P${i}` }, cookie: u.cookie })).status).toBe(201);
    expect((await call(createProject, '/x', { body: { name: 'a mais' }, cookie: u.cookie })).status).toBe(409);
    const solo = await signUp();
    expect((await call(deleteProject, '/x', { method: 'DELETE', cookie: solo.cookie, params: { id: solo.projectId } })).status).toBe(409);
  });

  it('exclusão de projeto apaga conversas, documentos e trechos em cascata', async () => {
    const u = await signUp();
    const p = (await (await call(createProject, '/x', { body: { name: 'Temporário' }, cookie: u.cookie })).json()).project;
    const form = txt('a.txt', 'texto de teste');
    const d = await call(uploadDoc, '/x', { method: 'POST', raw: form, cookie: u.cookie, params: { id: p.id } });
    expect(d.status).toBe(201);
    await call(createConv, '/x', { method: 'POST', cookie: u.cookie, params: { id: p.id } });
    expect((await call(deleteProject, '/x', { method: 'DELETE', cookie: u.cookie, params: { id: p.id } })).status).toBe(204);
    const { getDb } = await import('@/server/db.ts');
    const { sql } = await import('drizzle-orm');
    const db = await getDb();
    const left = await db.execute(sql`SELECT (SELECT count(*) FROM chunks WHERE project_id = ${p.id})::int AS c, (SELECT count(*) FROM documents WHERE project_id = ${p.id})::int AS d, (SELECT count(*) FROM conversations WHERE project_id = ${p.id})::int AS v`);
    expect(left.rows[0]).toEqual({ c: 0, d: 0, v: 0 });
  });

  it('renomeia, lista e exclui conversas; exporta em Markdown com nome de arquivo seguro', async () => {
    resetConfig();
    setAnthropicClient(fakeAnthropic({ texts: ['Resposta ', 'com **ênfase**.'] }));
    try {
      const u = await signUp();
      const conv = (await (await call(createConv, '/x', { method: 'POST', cookie: u.cookie, params: { id: u.projectId } })).json()).conversation;
      const res = await call(chat, '/x', { body: { content: 'Qual é a pergunta?\nSegunda linha' }, cookie: u.cookie, params: { id: conv.id } });
      await readSse(res);
      await call(patchConv, '/x', { method: 'PATCH', body: { title: 'Relatório "final"/../x' }, cookie: u.cookie, params: { id: conv.id } });
      const list = await (await call(listConvs, '/x', { cookie: u.cookie, params: { id: u.projectId } })).json();
      expect(list.conversations[0].title).toContain('Relatório');
      const md = await call(exportConv, '/x', { cookie: u.cookie, params: { id: conv.id } });
      expect(md.headers.get('content-type')).toContain('text/markdown');
      expect(md.headers.get('content-disposition')).toBe('attachment; filename="relatorio-final-x.md"');
      const text = await md.text();
      expect(text).toContain('> Qual é a pergunta?');
      expect(text).toContain('> Segunda linha');
      expect(text).toContain('Resposta com **ênfase**.');
      expect((await call(deleteConv, '/x', { method: 'DELETE', cookie: u.cookie, params: { id: conv.id } })).status).toBe(204);
      expect((await call(getConv, '/x', { cookie: u.cookie, params: { id: conv.id } })).status).toBe(404);
    } finally {
      setAnthropicClient(undefined);
    }
  });

  it('biblioteca de prompts: cria, edita, lista, exclui e respeita o teto de 100', async () => {
    const u = await signUp();
    const created = await call(createPrompt, '/x', { body: { title: 'Resumo', body: 'Resuma {{assunto}} em {{palavras}} palavras' }, cookie: u.cookie });
    expect(created.status).toBe(201);
    const id = (await created.json()).prompt.id;
    expect((await call(patchPrompt, '/x', { method: 'PATCH', body: { title: 'Resumo 2', body: 'novo' }, cookie: u.cookie, params: { id } })).status).toBe(200);
    expect((await (await call(listPrompts, '/x', { cookie: u.cookie })).json()).prompts[0].title).toBe('Resumo 2');
    for (let i = 0; i < 99; i++) await call(createPrompt, '/x', { body: { title: `p${i}`, body: 'b' }, cookie: u.cookie });
    expect((await call(createPrompt, '/x', { body: { title: 'extra', body: 'b' }, cookie: u.cookie })).status).toBe(409);
    expect((await call(deletePrompt, '/x', { method: 'DELETE', cookie: u.cookie, params: { id } })).status).toBe(204);
    expect((await call(createPrompt, '/x', { body: { title: '', body: 'b' }, cookie: u.cookie })).status).toBe(400);
  });

  it('listar projetos exige login', async () => {
    expect((await call(listProjects, '/x')).status).toBe(401);
  });
});
