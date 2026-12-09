import Anthropic from '@anthropic-ai/sdk';
import { randomUUID } from 'node:crypto';
import type { AnthropicLike, FinalMessage, StreamParams } from '@/server/anthropic.ts';
import { getDb } from '@/server/db.ts';
import { POST as register } from '@/app/api/auth/register/route.ts';

export const ORIGIN = 'http://localhost:3000';

interface CallOpts { method?: string; body?: unknown; raw?: BodyInit; cookie?: string; headers?: Record<string, string>; ip?: string; params?: Record<string, string>; signal?: AbortSignal }

type Handler = (req: Request, ctx?: { params: Promise<any> }) => Promise<Response>;

/** Chama um route handler direto, como o Next faria, sem abrir servidor. */
export async function call(handler: Handler, path: string, o: CallOpts = {}): Promise<Response> {
  const headers: Record<string, string> = { ...(o.headers ?? {}) };
  if (o.cookie) headers.cookie = o.cookie;
  if (o.ip) headers['x-forwarded-for'] = o.ip;
  let body: BodyInit | undefined = o.raw;
  if (o.body !== undefined) {
    body = JSON.stringify(o.body);
    headers['content-type'] ??= 'application/json';
  }
  const method = o.method ?? (body ? 'POST' : 'GET');
  if (method !== 'GET') headers.origin ??= ORIGIN;
  const req = new Request(`${ORIGIN}${path}`, { method, headers, body, signal: o.signal });
  return handler(req, { params: Promise.resolve(o.params ?? {}) });
}

let ipSeq = 0;
export const freshIp = () => `10.${(ipSeq >> 16) & 255}.${(ipSeq >> 8) & 255}.${++ipSeq & 255}`;

export interface TestUser { cookie: string; email: string; id: string; projectId: string }

export async function signUp(name = 'Pessoa'): Promise<TestUser> {
  const email = `p${randomUUID().slice(0, 8)}@example.com`;
  const res = await call(register, '/api/auth/register', { body: { name, email, password: 'senha-forte-123' }, ip: freshIp() });
  if (res.status !== 201) throw new Error(`cadastro falhou: ${res.status} ${await res.text()}`);
  const cookie = res.headers.get('set-cookie')!.split(';')[0]!;
  const data = await res.json();
  const { listProjects } = await import('@/server/queries.ts');
  const [p] = await listProjects(await getDb(), data.user.id);
  return { cookie, email, id: data.user.id, projectId: p!.id };
}

export interface SseEvent { event: string; data: any }
export async function readSse(res: Response): Promise<SseEvent[]> {
  const text = await res.text();
  return text
    .split('\n\n')
    .filter(Boolean)
    .map((block) => {
      const event = /^event: (.*)$/m.exec(block)![1]!;
      const data = JSON.parse(/^data: (.*)$/m.exec(block)![1]!);
      return { event, data };
    });
}

export interface Script {
  texts?: string[];
  usage?: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
  stop_reason?: string;
  model?: string;
  /** Erro lançado depois dos textos. */
  fail?: Error;
  /** Espera o cancelamento depois dos textos (simula resposta longa que o usuário interrompe). */
  hang?: boolean;
  /** Erro lançado antes de qualquer evento do stream (ex.: chave inválida). */
  failImmediately?: Error;
  onFirstText?: () => void;
}

/** Cliente falso: emite eventos de stream e um finalMessage com usage. Nunca chama a API de verdade. */
export function fakeAnthropic(script: Script | ((p: StreamParams) => Script) = { texts: ['Olá!'] }) {
  const calls: StreamParams[] = [];
  const client: AnthropicLike & { calls: StreamParams[] } = {
    calls,
    beta: {
      messages: {
        stream(params, options) {
          calls.push(JSON.parse(JSON.stringify(params)));
          const s = typeof script === 'function' ? script(params) : script;
          const usage = s.usage ?? { input_tokens: 100, output_tokens: 20 };
          const final: FinalMessage = { model: s.model ?? params.model, stop_reason: s.stop_reason ?? 'end_turn', usage };
          const iterator = async function* () {
            if (s.failImmediately) throw s.failImmediately;
            yield { type: 'message_start', message: { usage: { input_tokens: usage.input_tokens, output_tokens: 1, cache_read_input_tokens: usage.cache_read_input_tokens ?? 0, cache_creation_input_tokens: usage.cache_creation_input_tokens ?? 0 } } };
            for (const t of s.texts ?? []) {
              yield { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: t } };
              s.onFirstText?.();
            }
            if (s.hang) {
              await new Promise<void>((resolve) => (options?.signal?.aborted ? resolve() : options?.signal?.addEventListener('abort', () => resolve())));
              throw new Anthropic.APIUserAbortError();
            }
            if (s.fail) throw s.fail;
            yield { type: 'message_delta', delta: { stop_reason: final.stop_reason }, usage: { output_tokens: usage.output_tokens } };
            yield { type: 'message_stop' };
          };
          return Object.assign(iterator(), { finalMessage: async () => final });
        },
      },
    },
  };
  return client;
}

export { Anthropic };
