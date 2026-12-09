import type { MessageSource } from './schema.ts';

interface Exportable { role: string; content: string; sources: MessageSource[]; status: string; stopReason?: string | null }

/** Conversa em Markdown: perguntas em citação, respostas como texto e as fontes numeradas ao final de cada resposta. */
export function exportMarkdown(title: string, msgs: Exportable[]): string {
  const out: string[] = [`# ${title.replace(/\n/g, ' ')}`, ''];
  for (const m of msgs) {
    if (m.role === 'user') {
      out.push(...m.content.split('\n').map((l) => `> ${l}`), '');
      continue;
    }
    out.push(m.content || '_(sem texto)_', '');
    if (m.status === 'interrupted') out.push('_(resposta interrompida)_', '');
    if (m.sources.length) {
      out.push('**Fontes**', '');
      for (const s of m.sources) out.push(`${s.n}. ${s.documentName}: ${s.text.replace(/\s+/g, ' ').slice(0, 200)}…`);
      out.push('');
    }
  }
  return out.join('\n');
}
