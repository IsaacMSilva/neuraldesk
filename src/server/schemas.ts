import { z } from 'zod';
import { EFFORTS, LIMITS, MODELS } from '@/lib/models.ts';

export const emailSchema = z.string().trim().toLowerCase().email('E-mail inválido.').max(254);

export const projectCreate = z.object({
  name: z.string().trim().min(1, 'Informe um nome.').max(LIMITS.projectName),
  instructions: z.string().max(LIMITS.instructionsChars, `As instruções podem ter no máximo ${LIMITS.instructionsChars.toLocaleString('pt-BR')} caracteres.`).default(''),
  model: z.enum(MODELS).default('claude-opus-5-5'),
  effort: z.enum(EFFORTS).default('medium'),
}).strict();

export const projectUpdate = projectCreate.partial().strict();

export const promptInput = z.object({
  title: z.string().trim().min(1, 'Informe um título.').max(LIMITS.promptTitle),
  body: z.string().trim().min(1, 'Escreva o prompt.').max(LIMITS.promptBody),
}).strict();
