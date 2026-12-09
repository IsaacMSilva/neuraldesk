'use client';

import { Copy, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { citedNumbers } from '@/lib/citations.ts';
import { MODEL_LABELS, type ModelId } from '@/lib/models.ts';
import { formatUsd } from '@/lib/pricing.ts';
import type { MessageSource } from '@/server/schema.ts';
import { Markdown } from './Markdown.tsx';
import s from './message.module.css';
import r from './reading.module.css';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources: MessageSource[];
  status: string;
  stopReason: string | null;
  model: string | null;
  costMicro: number;
  streaming?: boolean;
}

const EXCERPT = 240;

export function AssistantMessage({ msg, canRegenerate, onRegenerate }: { msg: ChatMessage; canRegenerate: boolean; onRegenerate: () => void }) {
  const rowRef = useRef<HTMLDivElement>(null);
  const notesRef = useRef<HTMLDivElement>(null);
  const [tops, setTops] = useState<Record<number, number>>({});
  const [active, setActive] = useState<number | null>(null);
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const [tick, setTick] = useState(0);
  const [ready, setReady] = useState(false);
  const [copied, setCopied] = useState(false);

  const cited = useMemo(() => citedNumbers(msg.content, msg.sources.length), [msg.content, msg.sources.length]);
  const others = msg.sources.filter((src) => !cited.includes(src.n));

  // Alinha cada nota ao marcador que a cita; notas vizinhas não se sobrepõem.
  useLayoutEffect(() => {
    const row = rowRef.current;
    const notes = notesRef.current;
    if (!row || !notes) return;
    if (getComputedStyle(notes.querySelector('[data-note]') ?? notes).position !== 'absolute') {
      setTops((prev) => (Object.keys(prev).length ? {} : prev));
      return;
    }
    const rowTop = row.getBoundingClientRect().top;
    let cursor = 0;
    const next: Record<number, number> = {};
    for (const n of cited) {
      const marker = row.querySelector<HTMLElement>(`[data-cite="${n}"]`);
      const note = notes.querySelector<HTMLElement>(`[data-note="${n}"]`);
      if (!marker || !note) continue;
      const top = Math.max(marker.getBoundingClientRect().top - rowTop - 4, cursor);
      next[n] = Math.round(top);
      cursor = top + note.offsetHeight + 10;
    }
    setTops((prev) => (cited.every((n) => prev[n] === next[n]) && Object.keys(prev).length === Object.keys(next).length ? prev : next));
  }, [msg.content, cited, open, tick]);

  useEffect(() => setReady(true), []);

  useEffect(() => {
    const row = rowRef.current;
    if (!row || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setTick((t) => t + 1));
    ro.observe(row);
    return () => ro.disconnect();
  }, []);

  // Destaca o marcador e a nota correspondentes (clique, foco ou mouse).
  useEffect(() => {
    rowRef.current?.querySelectorAll<HTMLElement>('[data-cite]').forEach((el) => {
      if (active !== null && el.dataset.cite === String(active)) el.setAttribute('data-active', '');
      else el.removeAttribute('data-active');
    });
  }, [active, msg.content]);

  const onCite = useCallback((n: number) => {
    setActive(n);
    notesRef.current?.querySelector<HTMLElement>(`[data-note="${n}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* sem permissão para a área de transferência */
    }
  }

  const model = msg.model && msg.model in MODEL_LABELS ? MODEL_LABELS[msg.model as ModelId].name : msg.model;
  const thinking = msg.streaming && !msg.content;

  return (
    <div>
      <div className={s.row} ref={rowRef}>
        <div className={s.body} aria-busy={msg.streaming || undefined}>
          {thinking && <p className={s.thinking} role="status">Pensando</p>}
          {msg.content && (
            <div className={r.prose} aria-live={msg.streaming ? 'polite' : 'off'}>
              <Markdown text={msg.content} sourceCount={msg.sources.length} onCite={onCite} />
              {msg.streaming && <span className={s.cursor} aria-hidden />}
            </div>
          )}
          {msg.stopReason === 'refusal' && <p className={s.notice}>O modelo recusou este pedido.</p>}
          {msg.stopReason === 'max_tokens' && <p className={s.notice}>A resposta foi cortada ao atingir o limite de tamanho. Peça para continuar, se precisar do resto.</p>}
          {msg.status === 'interrupted' && !msg.streaming && <p className={s.notice}>Resposta interrompida.</p>}
        </div>

        <div className={s.notes} ref={notesRef} data-ready={ready || undefined} role={cited.length ? 'group' : undefined} aria-label={cited.length ? 'Notas de margem com as fontes citadas' : undefined}>
          {cited.map((n) => {
            const src = msg.sources.find((x) => x.n === n)!;
            const expanded = open[n];
            const text = src.text.replace(/\s+/g, ' ').trim();
            return (
              <aside
                key={n}
                className={s.note}
                data-note={n}
                data-active={active === n ? '' : undefined}
                style={{ '--top': `${tops[n] ?? 0}px` } as React.CSSProperties}
                onMouseEnter={() => setActive(n)}
                onMouseLeave={() => setActive(null)}
              >
                <button type="button" className={s.noteBtn} aria-expanded={!!expanded} onClick={() => setOpen((o) => ({ ...o, [n]: !o[n] }))} onFocus={() => setActive(n)} onBlur={() => setActive(null)}>
                  <span className={s.noteHead}>
                    <span className={s.num}>{n}</span>
                    <span>{src.documentName}</span>
                  </span>
                  <mark>{expanded || text.length <= EXCERPT ? text : `${text.slice(0, EXCERPT).trimEnd()}…`}</mark>
                </button>
              </aside>
            );
          })}
        </div>
      </div>

      {others.length > 0 && !msg.streaming && (
        <details className={s.others}>
          <summary>{cited.length ? 'Outras fontes consultadas' : 'Fontes consultadas'} ({others.length})</summary>
          <ol start={1} style={{ listStyle: 'none', paddingLeft: 0 }}>
            {others.map((src) => (
              <li key={src.n}>
                <strong>{src.n} · {src.documentName}</strong>: {src.text.replace(/\s+/g, ' ').slice(0, EXCERPT)}…
              </li>
            ))}
          </ol>
        </details>
      )}

      {!msg.streaming && msg.id && (
        <div className={s.meta}>
          {model && <span>{model}</span>}
          {msg.costMicro > 0 && <span className="tabular" title="Estimativa com a tabela de preços da Anthropic">custo estimado {formatUsd(msg.costMicro)}</span>}
          {msg.content && (
            <button className="btn quiet small" onClick={copy}>
              <Copy size={13} aria-hidden /> {copied ? 'Copiado' : 'Copiar'}
            </button>
          )}
          {canRegenerate && (
            <button className="btn quiet small" onClick={onRegenerate}>
              <RefreshCw size={13} aria-hidden /> Gerar de novo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
