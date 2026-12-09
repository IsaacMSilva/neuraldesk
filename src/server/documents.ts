import { and, count, desc, eq, sql } from 'drizzle-orm';
import { LIMITS } from '@/lib/models.ts';
import type { DB } from './db.ts';
import { HttpError } from './errors.ts';
import { chunks, documents, type MessageSource } from './schema.ts';
import { chunkText, cleanText, sanitizeFilename } from './text.ts';

export type DocKind = 'txt' | 'md' | 'csv' | 'pdf' | 'texto';
const EXT_KIND: Record<string, DocKind> = { txt: 'txt', md: 'md', csv: 'csv', pdf: 'pdf' };

/**
 * Confere o tipo pelo nome E pelo conteúdo: PDF precisa começar com "%PDF-"; os outros precisam ser
 * UTF-8 válido sem bytes nulos (binário). Um arquivo cujo conteúdo não bate com a extensão é recusado.
 */
export async function extractFromFile(filename: string, bytes: Uint8Array): Promise<{ kind: DocKind; text: string; name: string }> {
  const name = sanitizeFilename(filename);
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
  const kind = EXT_KIND[ext];
  if (!kind) throw new HttpError(415, 'unsupported_type', 'Tipo de arquivo não aceito. Envie .txt, .md, .csv ou .pdf.');
  if (bytes.byteLength === 0) throw new HttpError(422, 'empty_file', 'O arquivo está vazio.');
  const isPdf = Buffer.from(bytes.subarray(0, 5)).toString('latin1') === '%PDF-';
  if (kind === 'pdf') {
    if (!isPdf) throw new HttpError(415, 'type_mismatch', 'O conteúdo não é um PDF válido.');
    return { kind, name, text: await pdfText(bytes) };
  }
  if (isPdf) throw new HttpError(415, 'type_mismatch', 'O conteúdo do arquivo não bate com a extensão.');
  if (bytes.includes(0)) throw new HttpError(415, 'type_mismatch', 'O arquivo parece ser binário, não texto.');
  try {
    return { kind, name, text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch {
    throw new HttpError(415, 'bad_encoding', 'O arquivo precisa estar codificado em UTF-8.');
  }
}

async function pdfText(bytes: Uint8Array): Promise<string> {
  try {
    const { extractText, getDocumentProxy } = await import('unpdf');
    const pdf = await getDocumentProxy(new Uint8Array(bytes), { useSystemFonts: false, disableFontFace: true });
    const { text } = await extractText(pdf, { mergePages: true });
    return text;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(422, 'pdf_unreadable', 'Não consegui ler este PDF. Ele pode estar corrompido ou protegido por senha.');
  }
}

export interface NewDocument { userId: string; projectId: string; name: string; kind: DocKind; text: string }

/** Limpa o texto, confere os tetos da conta e grava o documento com seus trechos. */
export async function ingestDocument(db: DB, d: NewDocument) {
  const text = cleanText(d.text);
  if (!text) throw new HttpError(422, 'no_text', 'Não encontrei texto neste documento (um PDF escaneado, por exemplo, só tem imagens).');
  if (text.length > LIMITS.maxDocChars) {
    throw new HttpError(413, 'doc_too_long', `O texto tem ${text.length.toLocaleString('pt-BR')} caracteres; o máximo por documento é ${LIMITS.maxDocChars.toLocaleString('pt-BR')}.`);
  }
  const parts = chunkText(text);
  return db.transaction(async (tx) => {
    const [n] = await tx.select({ n: count(), chars: sql<number>`coalesce(sum(${documents.chars}), 0)::int` }).from(documents).where(eq(documents.userId, d.userId));
    if ((n?.n ?? 0) >= LIMITS.maxDocuments) throw new HttpError(409, 'limit_documents', `Limite de ${LIMITS.maxDocuments} documentos por conta atingido.`);
    if ((n?.chars ?? 0) + text.length > LIMITS.maxTotalDocChars) throw new HttpError(409, 'limit_doc_chars', 'O limite de texto total dos seus documentos (20 MB) seria ultrapassado.');
    const [doc] = await tx.insert(documents).values({ userId: d.userId, projectId: d.projectId, name: d.name, kind: d.kind, chars: text.length }).returning();
    await tx.insert(chunks).values(parts.map((content, position) => ({ documentId: doc!.id, userId: d.userId, projectId: d.projectId, position, content })));
    return { ...doc!, chunks: parts.length };
  });
}

export async function listDocuments(db: DB, userId: string, projectId: string) {
  return db
    .select({ id: documents.id, name: documents.name, kind: documents.kind, chars: documents.chars, createdAt: documents.createdAt })
    .from(documents)
    .where(and(eq(documents.userId, userId), eq(documents.projectId, projectId)))
    .orderBy(desc(documents.createdAt));
}

/** Palavras da pergunta ligadas por "or": basta uma delas bater (o ranking ordena pelas que mais batem). */
export function orQuery(question: string): string | undefined {
  const words = [...new Set(question.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])].slice(0, 16);
  return words.length ? words.join(' or ') : undefined;
}

/** Até `limit` trechos mais relevantes do projeto para a pergunta (busca full-text em português). */
export async function retrieve(db: DB, userId: string, projectId: string, question: string, limit = 6): Promise<MessageSource[]> {
  const q = orQuery(question);
  if (!q) return [];
  const res = await db.execute(sql`
    SELECT c.id AS chunk_id, c.document_id, d.name AS document_name, c.content,
           ts_rank_cd(c.search, query) AS rank
    FROM chunks c
    JOIN documents d ON d.id = c.document_id,
         websearch_to_tsquery('portuguese', ${q}) AS query
    WHERE c.user_id = ${userId} AND c.project_id = ${projectId} AND c.search @@ query
    ORDER BY rank DESC, c.position ASC
    LIMIT ${limit}`);
  return (res.rows as { chunk_id: string; document_id: string; document_name: string; content: string }[]).map((r, i) => ({
    n: i + 1,
    chunkId: r.chunk_id,
    documentId: r.document_id,
    documentName: r.document_name,
    text: r.content,
  }));
}
