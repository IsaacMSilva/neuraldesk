/** Lista fechada de modelos. O navegador só escolhe entre estes IDs; o servidor valida de novo. */
export const MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'] as const;
export type ModelId = (typeof MODELS)[number];
export const DEFAULT_MODEL: ModelId = 'claude-opus-5-5';

export const EFFORTS = ['low', 'medium', 'high'] as const;
export type Effort = (typeof EFFORTS)[number];
export const DEFAULT_EFFORT: Effort = 'medium';

export const MODEL_LABELS: Record<ModelId, { name: string; hint: string }> = {
  'claude-opus-5-5': { name: 'Opus 5.5', hint: 'o mais capaz' },
  'claude-sonnet-5-5': { name: 'Sonnet 5.5', hint: 'equilibrado' },
  'claude-haiku-5-5': { name: 'Haiku 5.5', hint: 'o mais rápido e barato' },
};

export const EFFORT_LABELS: Record<Effort, string> = { low: 'Baixo', medium: 'Médio', high: 'Alto' };

/** Modelos que aceitam o fallback no servidor da Anthropic (o Haiku 5.5 não aceita). */
export const FALLBACK_MODELS: readonly ModelId[] = ['claude-opus-5-5', 'claude-sonnet-5-5'];

export const LIMITS = {
  messageChars: 20_000,
  instructionsChars: 8_000,
  projectName: 80,
  promptTitle: 80,
  promptBody: 8_000,
  maxProjects: 50,
  maxConversations: 500,
  maxDocuments: 200,
  maxTotalDocChars: 20_000_000,
  maxDocChars: 500_000,
  maxPrompts: 100,
  uploadBytes: 4 * 1024 * 1024,
} as const;
