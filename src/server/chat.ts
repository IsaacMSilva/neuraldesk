import { after } from 'next/server';
import { and, count, desc, eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import { EFFORTS, FALLBACK_MODELS, LIMITS, MODELS, type Effort, type ModelId } from '@/lib/models.ts';
import { costMicro, isKnownModel } from '@/lib/pricing.ts';
import { chatDisabledError, getAnthropic, isAbortError, mapProviderError, type StreamParams } from './anthropic.ts';
import { estimateInputTokens, reserveBudget, settleBudget } from './budget.ts';
import { retrieve } from './documents.ts';
import { notFound, HttpError } from './errors.ts';
import { type Ctx, isUuid, readJson } from './http.ts';
import { logger } from './logger.ts';
import { buildMessages, buildSystem } from './prompt.ts';
import { enforce } from './ratelimit.ts';
import { conversations, documents, messages, projects, type MessageSource } from './schema.ts';
import { titleFrom } from './text.ts';

const bodySchema = z
  .object({
    content: z.string().max(LIMITS.messageChars, `A mensagem pode ter no máximo ${LIMITS.messageChars.toLocaleString('pt-BR')} caracteres.`).optional(),
    regenerate: z.boolean().optional(),
    model: z.enum(MODELS).optional(),
    effort: z.enum(EFFORTS).optional(),
  })
  .strict()
  .refine((b) => (b.regenerate ? !b.content : !!b.content?.trim()), { message: 'Escreva uma mensagem.' });

const enc = new TextEncoder();
const sse = (event: string, data: unknown) => enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

/** POST /api/conversations/:id/messages: responde por SSE (meta, delta, done, error). */
export async function handleChat(c: Ctx<{ id: string }>): Promise<Response> {
  const { req, db, config, user, params } = c;
  const body = await readJson(req, bodySchema, 120_000);
  if (!isUuid(params.id)) throw notFound('Conversa');

  const [conv] = await db.select().from(conversations).where(and(eq(conversations.id, params.id), eq(conversations.userId, user.id)));
  if (!conv) throw notFound('Conversa');
  const [project] = await db.select().from(projects).where(and(eq(projects.id, conv.projectId), eq(projects.userId, user.id)));
  if (!project) throw notFound('Projeto');
  const client = getAnthropic();
  if (!client) throw chatDisabledError();

  // Limites que protegem a conta do dono, todos antes de qualquer chamada à API.
  await enforce(db, 'chat-min', user.id, { windowMs: 60_000, limit: config.CHAT_PER_MINUTE, message: 'Você está enviando mensagens rápido demais. Aguarde um minuto.' });
  await enforce(db, 'chat-hour', user.id, { windowMs: 3_600_000, limit: config.CHAT_PER_HOUR, message: 'Limite de mensagens por hora atingido. Tente mais tarde.' });

  const model: ModelId = body.model ?? (MODELS.includes(project.model as ModelId) ? (project.model as ModelId) : 'claude-opus-5-5');
  const effort: Effort = body.effort ?? (EFFORTS.includes(project.effort as Effort) ? (project.effort as Effort) : 'medium');

  // Nada é gravado antes da reserva de orçamento: se ela for recusada, a conversa fica intacta.
  let dropId: string | undefined;
  if (body.regenerate) {
    const [last] = await db.select({ id: messages.id, role: messages.role }).from(messages).where(eq(messages.conversationId, conv.id)).orderBy(desc(messages.createdAt)).limit(1);
    if (last?.role === 'assistant') dropId = last.id;
  }
  const history = (
    await db
      .select({ id: messages.id, role: messages.role, content: messages.content })
      .from(messages)
      .where(and(eq(messages.conversationId, conv.id), ne(messages.content, '')))
      .orderBy(desc(messages.createdAt))
      .limit(100)
  )
    .reverse()
    .filter((m) => m.id !== dropId)
    .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));
  let question: string;
  if (body.regenerate) {
    const lastUser = [...history].reverse().find((m) => m.role === 'user');
    if (!lastUser) throw new HttpError(409, 'nothing_to_regenerate', 'Não há resposta para gerar de novo.');
    question = lastUser.content;
  } else {
    question = body.content!.trim();
    history.push({ role: 'user', content: question });
  }

  const [{ n: docCount } = { n: 0 }] = await db.select({ n: count() }).from(documents).where(eq(documents.projectId, project.id));
  const sources: MessageSource[] = docCount > 0 ? await retrieve(db, user.id, project.id, question, 6) : [];

  const fallback = FALLBACK_MODELS.includes(model);
  const params_: StreamParams = {
    model,
    max_tokens: config.MAX_OUTPUT_TOKENS,
    system: buildSystem(project.instructions),
    messages: buildMessages(history, sources, config.HISTORY_MESSAGES, config.HISTORY_CHARS),
    output_config: { effort },
    ...(fallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
  };

  // Reserva atômica de tokens (usuário e global) ANTES de chamar a API; o ajuste vem depois da resposta.
  const estInput = estimateInputTokens(params_.system.map((b) => b.text), params_.messages.map((m) => m.content));
  const reserved = estInput + config.MAX_OUTPUT_TOKENS;
  await reserveBudget(db, user.id, config, reserved);

  try {
    if (dropId) await db.delete(messages).where(eq(messages.id, dropId));
    if (!body.regenerate) await db.insert(messages).values({ conversationId: conv.id, userId: user.id, role: 'user', content: question });
    if (!conv.title) await db.update(conversations).set({ title: titleFrom(question) }).where(eq(conversations.id, conv.id));
  } catch (err) {
    await settleBudget(db, user.id, reserved, 0);
    throw err;
  }

  const ac = new AbortController();
  req.signal.addEventListener('abort', () => ac.abort());
  let closed = false;
  let finished!: Promise<void>;

  const body$ = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(sse(event, data));
        } catch {
          closed = true;
        }
      };

      finished = (async () => {
        let text = '';
        const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
        let stopReason: string | null = null;
        let finalModel: string = model;
        let failure: { code: string; message: string } | undefined;
        let interrupted = false;
        let gotEvent = false;
        let sawStart = false;
        let finalReceived = false;

        send('meta', { sources, model, effort });
        try {
          const stream = client.beta.messages.stream(params_, { signal: ac.signal });
          for await (const ev of stream) {
            gotEvent = true;
            if (ev.type === 'message_start') {
              sawStart = true;
              const u = (ev.message as { usage?: Record<string, number | null> } | undefined)?.usage;
              if (u) {
                usage.input = u.input_tokens ?? usage.input;
                usage.output = u.output_tokens ?? usage.output;
                usage.cacheRead = u.cache_read_input_tokens ?? usage.cacheRead;
                usage.cacheWrite = u.cache_creation_input_tokens ?? usage.cacheWrite;
              }
            } else if (ev.type === 'message_delta') {
              const u = ev.usage as Record<string, number | null> | undefined;
              if (u?.output_tokens != null) usage.output = u.output_tokens;
            } else if (ev.type === 'content_block_delta') {
              const d = ev.delta as { type?: string; text?: string } | undefined;
              if (d?.type === 'text_delta' && d.text) {
                text += d.text;
                send('delta', { text: d.text });
              }
            }
          }
          const final = await stream.finalMessage();
          usage.input = final.usage.input_tokens;
          usage.output = final.usage.output_tokens;
          usage.cacheRead = final.usage.cache_read_input_tokens ?? 0;
          usage.cacheWrite = final.usage.cache_creation_input_tokens ?? 0;
          finalReceived = true;
          stopReason = final.stop_reason;
          finalModel = final.model;
        } catch (err) {
          interrupted = true;
          if (!isAbortError(err)) {
            const f = mapProviderError(err);
            if (f.log) logger.error({ userId: user.id, errName: err instanceof Error ? err.name : 'desconhecido', status: (err as { status?: number }).status }, 'falha na chamada à IA');
            failure = { code: f.code, message: f.message };
          }
        }

        const pricedModel = isKnownModel(finalModel) ? finalModel : model;
        // Contabilidade: usage final recebido = valor real. Falha de API antes de qualquer evento = devolve a reserva.
        // Interrupção (parar ou erro no meio) = estimativa conservadora e a reserva inteira é mantida.
        if (!finalReceived && (gotEvent || text || !failure)) {
          if (!sawStart) usage.input = estInput;
          usage.output = Math.max(usage.output, Math.ceil(text.length / 3));
        }
        const cost = costMicro(pricedModel, usage);
        const tokens = usage.input + usage.output + usage.cacheRead + usage.cacheWrite;
        const charged = finalReceived ? tokens : !gotEvent && !text && failure ? 0 : Math.max(reserved, tokens);
        let messageId: string | undefined;
        try {
          {
            await db.transaction(async (tx) => {
              if (text || stopReason === 'refusal') {
                const [row] = await tx
                  .insert(messages)
                  .values({
                    conversationId: conv.id,
                    userId: user.id,
                    role: 'assistant',
                    content: text,
                    sources,
                    status: interrupted ? 'interrupted' : 'complete',
                    stopReason: interrupted ? (failure ? 'error' : 'user_stop') : stopReason,
                    model: pricedModel,
                    inputTokens: usage.input,
                    outputTokens: usage.output,
                    cacheReadInputTokens: usage.cacheRead,
                    cacheCreationInputTokens: usage.cacheWrite,
                    costMicro: cost,
                  })
                  .returning({ id: messages.id });
                messageId = row?.id;
              }
              await settleBudget(tx, user.id, reserved, charged);
              await tx.update(conversations).set({ updatedAt: new Date() }).where(eq(conversations.id, conv.id));
            });
          }
        } catch (err) {
          logger.error({ userId: user.id, errName: err instanceof Error ? err.name : 'desconhecido' }, 'falha ao salvar a resposta');
          failure ??= { code: 'save_failed', message: 'A resposta foi gerada, mas não consegui salvá-la.' };
        }

        if (failure) send('error', { ...failure, messageId });
        else
          send('done', {
            messageId,
            status: interrupted ? 'interrupted' : 'complete',
            stopReason: interrupted ? 'user_stop' : stopReason,
            truncated: stopReason === 'max_tokens',
            refused: stopReason === 'refusal',
            model: pricedModel,
            usage: { input: usage.input, output: usage.output, cacheRead: usage.cacheRead, cacheWrite: usage.cacheWrite },
            costMicro: cost,
          });
        try {
          controller.close();
        } catch {
          /* o navegador já foi embora */
        }
      })();
      // Em serverless, garante que a resposta parcial seja salva mesmo se o navegador desconectar.
      try {
        after(finished);
      } catch {
        /* fora de uma requisição do Next (testes): nada a fazer */
      }
    },
    cancel() {
      closed = true;
      ac.abort();
    },
  });

  const res = new Response(body$, {
    headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' },
  });
  // Para os testes aguardarem o fim do salvamento sem depender do leitor do stream.
  (res as unknown as { finished: Promise<void> }).finished = finished;
  return res;
}

