'use client';

import { Download, Pencil, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, readSse, request } from '@/lib/client.ts';
import type { Effort, ModelId } from '@/lib/models.ts';
import type { MessageSource } from '@/server/schema.ts';
import { AssistantMessage, type ChatMessage } from './AssistantMessage.tsx';
import { Composer, type PromptItem } from './Composer.tsx';
import s from './conversation.module.css';
import m from './message.module.css';

export const CHAT_DISABLED_TEXT = 'O chat está desativado neste servidor porque falta a chave da API do Claude. Para ativar: crie uma chave em platform.claude.com (menu API Keys), copie o arquivo .env.example para .env.local e preencha ANTHROPIC_API_KEY. Projetos, documentos, busca, prompts e uso continuam funcionando.';

interface Props {
  conversation: { id: string; projectId: string; title: string };
  project: { id: string; name: string; model: ModelId; effort: Effort };
  initialMessages: ChatMessage[];
  prompts: PromptItem[];
  chatEnabled: boolean;
}

let tmp = 0;

export function ConversationView({ conversation, project, initialMessages, prompts, chatEnabled }: Props) {
  const router = useRouter();
  const [msgs, setMsgs] = useState<ChatMessage[]>(initialMessages);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; retry: boolean } | undefined>();
  const [title, setTitle] = useState(conversation.title || 'Nova conversa');
  const [editing, setEditing] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const started = useRef(false);

  const patchLast = (id: string, f: (m: ChatMessage) => ChatMessage) => setMsgs((list) => list.map((x) => (x.id === id ? f(x) : x)));

  const run = useCallback(
    async (body: Record<string, unknown>, userText?: string) => {
      setError(undefined);
      const aid = `tmp-a-${++tmp}`;
      setMsgs((list) => {
        const base = body.regenerate && list.at(-1)?.role === 'assistant' ? list.slice(0, -1) : list;
        const withUser = userText ? [...base, { id: `tmp-u-${++tmp}`, role: 'user' as const, content: userText, sources: [], status: 'complete', stopReason: null, model: null, costMicro: 0 }] : base;
        return [...withUser, { id: aid, role: 'assistant', content: '', sources: [], status: 'complete', stopReason: null, model: null, costMicro: 0, streaming: true }];
      });
      stick.current = true;
      const ac = new AbortController();
      abortRef.current = ac;
      setBusy(true);
            try {
        const res = await fetch(`/api/conversations/${conversation.id}/messages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: ac.signal,
          credentials: 'same-origin',
        });
        if (!res.ok || !res.body) {
          const data = await res.json().catch(() => undefined);
          throw new ApiError(res.status, data?.error?.code ?? 'error', data?.error?.message ?? 'Não foi possível enviar a mensagem.');
        }
        await readSse(res, ({ event, data }) => {
          const d = data as Record<string, any>;
          if (event === 'meta') patchLast(aid, (x) => ({ ...x, sources: d.sources as MessageSource[], model: d.model }));
          else if (event === 'delta') patchLast(aid, (x) => ({ ...x, content: x.content + d.text }));
          else if (event === 'done') {
            patchLast(aid, (x) => ({ ...x, id: d.messageId ?? aid, streaming: false, status: d.status, stopReason: d.refused ? 'refusal' : d.truncated ? 'max_tokens' : null, model: d.model, costMicro: d.costMicro }));
          } else if (event === 'error') {
            setError({ message: d.message, retry: !d.messageId });
            patchLast(aid, (x) => ({ ...x, id: d.messageId ?? aid, streaming: false, status: 'interrupted' }));
          }
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          patchLast(aid, (x) => ({ ...x, streaming: false, status: 'interrupted' }));
        } else {
          setError({ message: err instanceof Error ? err.message : 'Erro ao enviar.', retry: true });
        }
      } finally {
        // Placeholder sem texto e sem registro salvo (erro ou parada antes da primeira palavra): sai da tela.
        setMsgs((list) => list.filter((x) => !(x.id === aid && !x.content)));
        patchLast(aid, (x) => ({ ...x, streaming: false }));
        setBusy(false);
        abortRef.current = null;
        router.refresh(); // atualiza o título e a lista de conversas no trilho
      }
    },
    [conversation.id, router],
  );

  const onSend = useCallback((text: string, opts: { model: ModelId; effort: Effort }) => void run({ content: text, model: opts.model, effort: opts.effort }, text), [run]);

  // Primeira mensagem enviada pela página do projeto chega por sessionStorage (nada vai na URL).
  useEffect(() => {
    if (started.current) return;
    const key = `nd-pending:${conversation.id}`;
    const raw = sessionStorage.getItem(key);
    if (!raw) return;
    started.current = true;
    sessionStorage.removeItem(key);
    try {
      const p = JSON.parse(raw) as { text: string; model: ModelId; effort: Effort };
      void run({ content: p.text, model: p.model, effort: p.effort }, p.text);
    } catch {
      /* ignora dados inválidos */
    }
  }, [conversation.id, run]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [msgs, error]);

  useEffect(() => () => abortRef.current?.abort(), []);

  async function rename(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = String(new FormData(e.currentTarget).get('title') ?? '').trim();
    setEditing(false);
    if (!value || value === title) return;
    try {
      await request(`/api/conversations/${conversation.id}`, { method: 'PATCH', body: { title: value } });
      setTitle(value);
      router.refresh();
    } catch (err) {
      setError({ message: err instanceof Error ? err.message : 'Não foi possível renomear.', retry: false });
    }
  }

  async function remove() {
    if (!window.confirm('Excluir esta conversa? Esta ação não pode ser desfeita.')) return;
    try {
      await request(`/api/conversations/${conversation.id}`, { method: 'DELETE' });
      router.push(`/p/${project.id}`);
      router.refresh();
    } catch (err) {
      setError({ message: err instanceof Error ? err.message : 'Não foi possível excluir.', retry: false });
    }
  }

  const last = msgs.at(-1);

  return (
    <div className={s.view}>
      <div className={s.scroll} ref={scrollRef} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90; }}>
        <div className={s.col}>
          <header className={s.head}>
            <div className={s.crumb}><Link href={`/p/${project.id}`}>{project.name}</Link></div>
            {editing ? (
              <form onSubmit={rename} style={{ flex: 1 }}>
                <label className="sr-only" htmlFor="rename">Título da conversa</label>
                <input id="rename" name="title" className={`input ${s.titleInput}`} defaultValue={title} maxLength={120} autoFocus onBlur={(e) => e.currentTarget.form?.requestSubmit()} />
              </form>
            ) : (
              <h1 className={s.title}>{title}</h1>
            )}
            <div className={s.tools}>
              <button className="btn quiet small" onClick={() => setEditing(true)} aria-label="Renomear conversa"><Pencil size={15} aria-hidden /></button>
              <a className="btn quiet small" href={`/api/conversations/${conversation.id}/export`} download aria-label="Exportar em Markdown" title="Exportar em Markdown"><Download size={15} aria-hidden /></a>
              <button className="btn quiet small danger" onClick={remove} aria-label="Excluir conversa"><Trash2 size={15} aria-hidden /></button>
            </div>
          </header>

          {msgs.length === 0 && <p className={s.empty}>Esta conversa está vazia. Escreva a primeira mensagem abaixo.</p>}
          {msgs.map((msg, i) => (
            <div className={m.turn} key={msg.id}>
              {msg.role === 'user' ? (
                <p className={m.ask}>{msg.content}</p>
              ) : (
                <AssistantMessage msg={msg} canRegenerate={i === msgs.length - 1 && !busy && chatEnabled} onRegenerate={() => void run({ regenerate: true })} />
              )}
            </div>
          ))}
          {error && (
            <div className={`alert ${s.banner}`} role="alert">
              {error.message}{' '}
              {error.retry && chatEnabled && last?.role !== undefined && (
                <button className="btn small" onClick={() => void run({ regenerate: true })} disabled={busy}>Tentar de novo</button>
              )}
            </div>
          )}
        </div>
      </div>
      <div className={s.dock}>
        <div>
          {!chatEnabled && <div className="alert info" role="status">{CHAT_DISABLED_TEXT}</div>}
          <Composer
            onSend={onSend}
            onStop={() => abortRef.current?.abort()}
            streaming={busy}
            disabled={!chatEnabled}
            disabledReason="O chat está desativado (falta ANTHROPIC_API_KEY)."
            prompts={prompts}
            defaultModel={project.model}
            defaultEffort={project.effort}
            autoFocus={chatEnabled}
          />
        </div>
      </div>
      <div className="sr-only" role="status" aria-live="polite">{busy ? 'Resposta em andamento' : ''}</div>
    </div>
  );
}
