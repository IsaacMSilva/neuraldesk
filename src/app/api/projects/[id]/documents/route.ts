import { z } from 'zod';
import { LIMITS } from '@/lib/models.ts';
import { extractFromFile, ingestDocument, listDocuments } from '@/server/documents.ts';
import { HttpError } from '@/server/errors.ts';
import { api, json, readBody, readJson } from '@/server/http.ts';
import { requireProject } from '@/server/queries.ts';
import { sanitizeFilename } from '@/server/text.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type P = { id: string };
const pasted = z.object({ name: z.string().trim().max(120).optional(), text: z.string().min(1, 'Cole algum texto.') }).strict();

export const GET = api<P>(async ({ db, user, params }) => {
  await requireProject(db, user.id, params.id);
  return { documents: await listDocuments(db, user.id, params.id) };
});

/** Aceita multipart (campo "file") ou JSON { name, text } com texto colado. */
export const POST = api<P>(async ({ req, db, user, params }) => {
  await requireProject(db, user.id, params.id);
  // O boundary do multipart diferencia maiúsculas (navegadores usam ----WebKitFormBoundaryAbC...):
  // só a checagem do tipo usa minúsculas; o formulário é lido com o cabeçalho original.
  const rawType = req.headers.get('content-type') ?? '';
  const type = rawType.toLowerCase();
  if (type.startsWith('multipart/form-data')) {
    // Lemos o corpo com teto de bytes (o Content-Length pode mentir) e só então interpretamos o formulário.
    const bytes = await readBody(req, LIMITS.uploadBytes + 64 * 1024);
    const form = await new Response(bytes as BodyInit, { headers: { 'content-type': rawType } }).formData().catch(() => {
      throw new HttpError(400, 'invalid_form', 'Formulário inválido.');
    });
    const file = form.get('file');
    if (!(file instanceof File)) throw new HttpError(400, 'no_file', 'Envie um arquivo no campo "file".');
    if (file.size > LIMITS.uploadBytes) throw new HttpError(413, 'too_large', 'O arquivo passa de 4 MB.');
    const doc = await extractFromFile(file.name, new Uint8Array(await file.arrayBuffer()));
    const row = await ingestDocument(db, { userId: user.id, projectId: params.id, name: doc.name, kind: doc.kind, text: doc.text });
    return json({ document: { id: row.id, name: row.name, kind: row.kind, chars: row.chars, chunks: row.chunks } }, 201);
  }
  const body = await readJson(req, pasted, 2_200_000);
  const row = await ingestDocument(db, { userId: user.id, projectId: params.id, name: sanitizeFilename(body.name || 'Texto colado'), kind: 'texto', text: body.text });
  return json({ document: { id: row.id, name: row.name, kind: row.kind, chars: row.chars, chunks: row.chunks } }, 201);
});
