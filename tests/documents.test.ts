import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { GET as listDocs, POST as uploadDoc } from '@/app/api/projects/[id]/documents/route.ts';
import { GET as search } from '@/app/api/search/route.ts';
import { getDb } from '@/server/db.ts';
import { retrieve, orQuery } from '@/server/documents.ts';
import { chunks } from '@/server/schema.ts';
import { chunkText, sanitizeFilename } from '@/server/text.ts';
import { call, signUp, type TestUser } from './helpers.ts';

/** PDF mínimo com uma linha de texto (o leitor reconstrói a tabela de referências se estiver imprecisa). */
function tinyPdf(text: string): Uint8Array<ArrayBuffer> {
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${`BT /F1 18 Tf 20 80 Td (${text}) Tj ET`.length} >>\nstream\nBT /F1 18 Tf 20 80 Td (${text}) Tj ET\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(out) as Uint8Array<ArrayBuffer>;
}

const form = (name: string, data: BlobPart, type = 'application/octet-stream') => {
  const f = new FormData();
  f.set('file', new File([data], name, { type }));
  return f;
};
const upload = (u: TestUser, f: FormData) => call(uploadDoc, '/x', { method: 'POST', raw: f, cookie: u.cookie, params: { id: u.projectId } });
const paste = (u: TestUser, name: string, text: string) => call(uploadDoc, '/x', { body: { name, text }, cookie: u.cookie, params: { id: u.projectId } });

describe('upload de documentos', () => {
  it('aceita multipart com boundary em maiúsculas (como o Chrome e o Safari enviam)', async () => {
    const u = await signUp();
    const b = '----WebKitFormBoundaryAbCdEf123XYZ';
    const body = ['--' + b, 'Content-Disposition: form-data; name="file"; filename="notas.md"', 'Content-Type: text/markdown', '', '# Notas\nO prazo do relatório é sexta-feira.', '--' + b + '--', ''].join('\r\n');
    const res = await call(uploadDoc, '/x', { method: 'POST', raw: body, headers: { 'content-type': 'multipart/form-data; boundary=' + b }, cookie: u.cookie, params: { id: u.projectId } });
    expect(res.status).toBe(201);
  });
  it('aceita .txt, .md e .csv e divide em trechos', async () => {
    const u = await signUp();
    for (const [name, body] of [['a.txt', 'Primeiro parágrafo.\n\nSegundo parágrafo.'], ['b.md', '# Título\n\ntexto'], ['c.csv', 'a,b\n1,2\n']] as const) {
      const r = await upload(u, form(name, body));
      expect(r.status, name).toBe(201);
    }
    const list = await (await call(listDocs, '/x', { cookie: u.cookie, params: { id: u.projectId } })).json();
    expect(list.documents.map((d: { kind: string }) => d.kind).sort()).toEqual(['csv', 'md', 'txt']);
  });

  it('extrai o texto de um PDF e o torna pesquisável', async () => {
    const u = await signUp();
    const r = await upload(u, form('relatorio.pdf', tinyPdf('Orcamento trimestral aprovado'), 'application/pdf'));
    expect(r.status).toBe(201);
    const found = await (await call(search, '/api/search?q=orcamento', { cookie: u.cookie })).json();
    expect(found.documents[0].name).toBe('relatorio.pdf');
  });

  it('recusa tipo errado, binário disfarçado, PDF falso e extensão que não bate com o conteúdo', async () => {
    const u = await signUp();
    expect((await upload(u, form('virus.exe', 'MZ...'))).status).toBe(415);
    expect((await upload(u, form('foto.png', 'texto'))).status).toBe(415);
    expect((await upload(u, form('sem-extensao', 'texto'))).status).toBe(415);
    expect((await upload(u, form('falso.txt', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 1, 2])))).status).toBe(415);
    expect((await upload(u, form('falso.pdf', 'isto não é um pdf'))).status).toBe(415);
    expect((await upload(u, form('disfarce.txt', tinyPdf('x')))).status).toBe(415);
    expect((await upload(u, form('latin1.txt', new Uint8Array([0x63, 0x61, 0x66, 0xe9, 0xff])))).status).toBe(415);
    expect((await upload(u, form('vazio.txt', ''))).status).toBe(422);
    expect((await upload(u, form('pdf-quebrado.pdf', '%PDF-1.4 lixo lixo'))).status).toBe(422);
  });

  it('recusa arquivo maior que 4 MB e corpo gigante, mesmo sem Content-Length confiável', async () => {
    const u = await signUp();
    expect((await upload(u, form('grande.txt', 'a'.repeat(4 * 1024 * 1024 + 10)))).status).toBe(413);
    const huge = await call(uploadDoc, '/x', { method: 'POST', raw: 'x'.repeat(5_000_000), headers: { 'content-type': 'multipart/form-data; boundary=zz' }, cookie: u.cookie, params: { id: u.projectId } });
    expect(huge.status).toBe(413);
  });

  it('recusa documento com texto demais e texto colado vazio', async () => {
    const u = await signUp();
    expect((await paste(u, 'enorme', 'palavra '.repeat(70_000))).status).toBe(413);
    expect((await paste(u, 'vazio', '   \n  ')).status).toBe(422);
    expect((await paste(u, 'ok', 'Anotações da reunião de segunda.')).status).toBe(201);
  });

  it('sanitiza o nome do arquivo', () => {
    expect(sanitizeFilename('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFilename('C:\\Users\\x\\relatório final.pdf')).toBe('relatório final.pdf');
    expect(sanitizeFilename('<script>a".txt')).toBe('scripta.txt');
    expect(sanitizeFilename('..')).toBe('documento');
    expect(sanitizeFilename('a'.repeat(300)).length).toBe(120);
  });

  it('respeita o teto de 200 documentos por conta', async () => {
    const u = await signUp();
    const { documents } = await import('@/server/schema.ts');
    const db = await getDb();
    await db.insert(documents).values(Array.from({ length: 200 }, (_, i) => ({ userId: u.id, projectId: u.projectId, name: `d${i}`, kind: 'txt', chars: 10 })));
    expect((await paste(u, 'um a mais', 'texto')).status).toBe(409);
  });

  it('respeita o teto de 20 MB de texto extraído', async () => {
    const u = await signUp();
    const { documents } = await import('@/server/schema.ts');
    const db = await getDb();
    await db.insert(documents).values({ userId: u.id, projectId: u.projectId, name: 'cheio', kind: 'txt', chars: 19_999_990 });
    expect((await paste(u, 'estoura', 'x'.repeat(100))).status).toBe(409);
  });
});

describe('trechos e busca full-text', () => {
  it('divide respeitando parágrafos, com sobreposição e sem passar muito do tamanho', () => {
    const para = (n: number) => `Parágrafo ${n}. ` + 'palavra '.repeat(60);
    const text = Array.from({ length: 12 }, (_, i) => para(i)).join('\n\n');
    const parts = chunkText(text, 1200, 150);
    expect(parts.length).toBeGreaterThan(3);
    expect(Math.max(...parts.map((p) => p.length))).toBeLessThanOrEqual(1400);
    expect(parts[0]!.startsWith('Parágrafo 0.')).toBe(true);
    // sobreposição: o começo do trecho seguinte repete palavras do fim do anterior
    const tail = parts[0]!.slice(-100).trim().split(' ').slice(-2).join(' ');
    expect(parts[1]!.includes(tail)).toBe(true);
    expect(chunkText('curto')).toEqual(['curto']);
    expect(chunkText('x'.repeat(3000), 1200, 150).every((p) => p.length <= 1200)).toBe(true);
  });

  it('ranqueia pelo que mais combina e filtra por projeto e por dono', async () => {
    const a = await signUp();
    const b = await signUp();
    await paste(a, 'gatos.txt', 'Os gatos domésticos dormem muito durante o dia e caçam à noite.');
    await paste(a, 'cachorros.txt', 'Cachorros precisam de passeios diários e gostam de brincar.');
    await paste(a, 'misto.txt', 'Gatos e cachorros convivem bem quando apresentados com calma. Gatos preferem lugares altos.');
    await paste(b, 'segredo.txt', 'Gatos do vizinho são segredo de estado.');
    const db = await getDb();
    const res = await retrieve(db, a.id, a.projectId, 'Como os gatos dormem durante o dia?');
    expect(res.length).toBeGreaterThan(0);
    expect(res[0]!.documentName).toBe('gatos.txt');
    expect(res.map((r) => r.n)).toEqual(res.map((_, i) => i + 1));
    expect(res.some((r) => r.documentName === 'segredo.txt')).toBe(false);
    expect(await retrieve(db, a.id, a.projectId, 'astronomia quântica')).toEqual([]);
    expect(await retrieve(db, a.id, a.projectId, 'e o de a')).toEqual([]);
  });

  it('usa stemming do português e limita a 6 trechos', async () => {
    const u = await signUp();
    const parts = Array.from({ length: 10 }, (_, i) => `Seção ${i}: a corrida de rua exige preparo.`).join('\n\n');
    await paste(u, 'muitos.txt', parts);
    const db = await getDb();
    // "chunks" juntos num só documento curto: força vários trechos com texto grande
    const long = Array.from({ length: 12 }, (_, i) => `Capítulo ${i}. ` + 'corredores treinam corrida '.repeat(60)).join('\n\n');
    await paste(u, 'longo.txt', long);
    const hits = await retrieve(db, u.id, u.projectId, 'corredor corrida');
    expect(hits.length).toBe(6);
    const total = await db.select().from(chunks).where(eq(chunks.userId, u.id));
    expect(total.length).toBeGreaterThan(6);
  });

  it('busca global só encontra o que é seu e marca o trecho; consultas maliciosas não quebram', async () => {
    const u = await signUp();
    await paste(u, 'nota.txt', 'A reunião sobre orçamento acontece na quinta-feira.');
    const r = await (await call(search, '/api/search?q=orçamento', { cookie: u.cookie })).json();
    expect(r.documents[0].snippet).toContain('\u0002');
    for (const q of ["'; DROP TABLE users; --", '""', '&|!(', 'a'.repeat(100)]) {
      const res = await call(search, `/api/search?q=${encodeURIComponent(q)}`, { cookie: u.cookie });
      expect(res.status).toBe(200);
    }
    expect((await call(search, '/api/search?q=a', { cookie: u.cookie })).status).toBe(400);
    expect((await call(search, '/api/search?q=' + 'a'.repeat(101), { cookie: u.cookie })).status).toBe(400);
  });

  it('orQuery ignora palavras curtas e limita o tamanho', () => {
    expect(orQuery('de a e')).toBeUndefined();
    expect(orQuery('Resumo do relatório financeiro')).toBe('resumo or relatório or financeiro');
    expect(orQuery(Array.from({ length: 40 }, (_, i) => `palavra${i}`).join(' '))!.split(' or ').length).toBe(16);
  });
});
