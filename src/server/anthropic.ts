import Anthropic from '@anthropic-ai/sdk';
import { HttpError } from './errors.ts';
import { getConfig } from './config.ts';
import type { Effort, ModelId } from '@/lib/models.ts';
import type { ApiMessage, SystemBlock } from './prompt.ts';

/** Parâmetros que o NeuralDesk envia. Interface mínima: facilita injetar um cliente falso nos testes. */
export interface StreamParams {
  model: ModelId;
  max_tokens: number;
  system: SystemBlock[];
  messages: ApiMessage[];
  output_config: { effort: Effort };
  betas?: string[];
  fallbacks?: 'default';
}

export interface FinalMessage {
  model: string;
  stop_reason: string | null;
  usage: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null };
}

export interface MessageStreamLike extends AsyncIterable<{ type: string; [k: string]: unknown }> {
  finalMessage(): Promise<FinalMessage>;
}

export interface AnthropicLike {
  beta: { messages: { stream(params: StreamParams, options?: { signal?: AbortSignal }): MessageStreamLike } };
}

let injected: AnthropicLike | undefined;
let real: AnthropicLike | undefined;

/** Só para testes: troca o cliente por um falso (nunca chama a API de verdade). */
export function setAnthropicClient(c: AnthropicLike | undefined) {
  injected = c;
}

/** Cliente da Anthropic, criado só no servidor. Sem ANTHROPIC_API_KEY devolve undefined (chat desativado). */
export function getAnthropic(): AnthropicLike | undefined {
  if (injected) return injected;
  const key = getConfig().ANTHROPIC_API_KEY;
  if (!key) return undefined;
  return (real ??= new Anthropic({ apiKey: key }) as unknown as AnthropicLike);
}

export const chatEnabled = () => !!getAnthropic();

export interface ProviderFailure { code: string; message: string; status: number; log: boolean }

/** Traduz erros do SDK para mensagens em português. Nunca repassa a mensagem crua do provedor. */
export function mapProviderError(err: unknown): ProviderFailure {
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return { code: 'ai_unavailable', status: 503, log: true, message: 'O serviço de IA está indisponível no momento. O administrador foi avisado.' };
  }
  if (err instanceof Anthropic.RateLimitError) return { code: 'ai_rate_limited', status: 429, log: false, message: 'Muitas requisições à IA. Tente em instantes.' };
  if (err instanceof Anthropic.APIError && (err.status === 529 || err instanceof Anthropic.OverloadedError)) {
    return { code: 'ai_overloaded', status: 503, log: false, message: 'A IA está sobrecarregada. Tente novamente em instantes.' };
  }
  if (err instanceof Anthropic.BadRequestError) return { code: 'ai_bad_request', status: 502, log: true, message: 'Não foi possível processar este pedido. Tente reformular.' };
  if (err instanceof Anthropic.APIConnectionError) return { code: 'ai_connection', status: 502, log: false, message: 'Sem conexão com a IA. Verifique sua rede e tente de novo.' };
  return { code: 'ai_error', status: 502, log: true, message: 'Ocorreu um erro ao falar com a IA. Tente novamente.' };
}

export const isAbortError = (err: unknown) => err instanceof Anthropic.APIUserAbortError || (err instanceof Error && err.name === 'AbortError');

export function chatDisabledError() {
  return new HttpError(503, 'chat_disabled', 'O chat está desativado: falta configurar a chave ANTHROPIC_API_KEY no servidor.');
}
