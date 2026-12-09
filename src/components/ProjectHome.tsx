'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { request } from '@/lib/client.ts';
import type { Effort, ModelId } from '@/lib/models.ts';
import { SUGGESTIONS } from '@/lib/suggestions.ts';
import { Composer, type PromptItem } from './Composer.tsx';
import { CHAT_DISABLED_TEXT } from './ConversationView.tsx';
import { DropZone } from './DropZone.tsx';
import s from './home.module.css';

interface Props {
  project: { id: string; name: string; model: ModelId; effort: Effort };
  docCount: number;
  recent: { id: string; title: string }[];
  prompts: PromptItem[];
  chatEnabled: boolean;
}

/** Página em branco do projeto: serve de primeira visita e de "nova conversa". */
export function ProjectHome({ project, docCount, recent, prompts, chatEnabled }: Props) {
  const router = useRouter();
  const [fill, setFill] = useState({ text: '', nonce: 0 });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function start(text: string, opts: { model: ModelId; effort: Effort }) {
    setError('');
    setBusy(true);
    try {
      const { conversation } = await request<{ conversation: { id: string } }>(`/api/projects/${project.id}/conversations`, { method: 'POST', body: {} });
      sessionStorage.setItem(`nd-pending:${conversation.id}`, JSON.stringify({ text, ...opts }));
      router.push(`/p/${project.id}/c/${conversation.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível iniciar a conversa.');
      setBusy(false);
    }
  }

  return (
    <div className={s.home}>
      <section className={s.hero}>
        <h1>{recent.length === 0 && docCount === 0 ? 'Uma mesa em branco.' : project.name}</h1>
        <p>
          {docCount === 0
            ? 'Envie os documentos de que você precisa e converse com o Claude sobre eles. Cada afirmação vem com a fonte na margem.'
            : `${docCount} ${docCount === 1 ? 'documento neste projeto' : 'documentos neste projeto'}. Pergunte e as respostas citam os trechos usados.`}
        </p>
      </section>

      {!chatEnabled && <div className="alert info" role="status" style={{ maxWidth: 'var(--measure)' }}>{CHAT_DISABLED_TEXT}</div>}
      {error && <div className="alert" role="alert" style={{ maxWidth: 'var(--measure)' }}>{error}</div>}

      <Composer
        onSend={start}
        streaming={busy}
        disabled={!chatEnabled}
        disabledReason="O chat está desativado (falta ANTHROPIC_API_KEY)."
        prompts={prompts}
        defaultModel={project.model}
        defaultEffort={project.effort}
        fill={fill}
        autoFocus={chatEnabled}
      />

      <div className={s.two}>
        <div>
          <div className={s.sectionLabel}>Para começar</div>
          <div className={s.suggestions}>
            {SUGGESTIONS.map((x) => (
              <button key={x.title} className={s.suggestion} onClick={() => setFill((f) => ({ text: x.text, nonce: f.nonce + 1 }))}>
                <strong>{x.title}</strong>
                <span>{x.text}</span>
              </button>
            ))}
          </div>
        </div>
        <div>
          <div className={s.sectionLabel}>Documentos</div>
          <DropZone projectId={project.id} compact onDone={() => router.refresh()} />
          <div className={s.sectionLabel} style={{ marginTop: '1.5rem' }}>Atalhos</div>
          <ul className={s.keys}>
            <li><kbd>Ctrl</kbd> + <kbd>K</kbd> paleta de comandos e busca</li>
            <li><kbd>/</kbd> no campo de mensagem abre seus prompts</li>
            <li><kbd>Enter</kbd> envia, <kbd>Shift</kbd> + <kbd>Enter</kbd> quebra a linha</li>
          </ul>
        </div>
      </div>

      {recent.length > 0 && (
        <section>
          <div className={s.sectionLabel}>Conversas recentes</div>
          <nav className={s.recent} aria-label="Conversas recentes">
            {recent.slice(0, 8).map((c) => <Link key={c.id} href={`/p/${project.id}/c/${c.id}`}>{c.title || 'Nova conversa'}</Link>)}
          </nav>
        </section>
      )}
    </div>
  );
}
