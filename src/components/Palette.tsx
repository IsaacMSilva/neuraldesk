'use client';

import { BarChart3, BookMarked, FileText, Folder, MessageSquare, Plus, Search, Settings } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { request } from '@/lib/client.ts';
import type { ShellConversation, ShellProject } from './Shell.tsx';
import s from './palette.module.css';

interface Item { id: string; group: string; label: string; hint?: string; icon: ReactNode; run: () => void }

const norm = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const strip = (t: string) => t.replace(/[\u0002\u0003]/g, '');

interface Props { open: boolean; onClose: () => void; projects: ShellProject[]; conversations: ShellConversation[]; activeProject?: string }

export function Palette({ open, onClose, projects, conversations, activeProject }: Props) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const [remote, setRemote] = useState<{ conversations: { id: string; projectId: string; title: string }[]; documents: { id: string; projectId: string; name: string }[] }>({ conversations: [], documents: [] });
  const input = useRef<HTMLInputElement>(null);
  const previous = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) {
      previous.current = document.activeElement as HTMLElement;
      setQ('');
      setSel(0);
      setRemote({ conversations: [], documents: [] });
      setTimeout(() => input.current?.focus(), 0);
    } else previous.current?.focus?.();
  }, [open]);

  // Busca no conteúdo (full-text) enquanto a pessoa digita, com pequena espera entre as teclas.
  useEffect(() => {
    if (!open || q.trim().length < 2) {
      setRemote({ conversations: [], documents: [] });
      return;
    }
    const ac = new AbortController();
    const t = setTimeout(() => {
      request<typeof remote>(`/api/search?q=${encodeURIComponent(q.trim())}`, { signal: ac.signal })
        .then((r) => setRemote({ conversations: r.conversations.slice(0, 4), documents: r.documents.slice(0, 4) }))
        .catch(() => {});
    }, 250);
    return () => {
      clearTimeout(t);
      ac.abort();
    };
  }, [q, open]);

  const go = (href: string) => () => {
    onClose();
    router.push(href);
  };

  const items = useMemo<Item[]>(() => {
    const projName = (id: string) => projects.find((p) => p.id === id)?.name;
    const all: Item[] = [];
    if (activeProject) {
      all.push({ id: 'new', group: 'Ações', label: 'Nova conversa', hint: projName(activeProject), icon: <Plus size={16} aria-hidden />, run: go(`/p/${activeProject}`) });
      all.push({ id: 'docs', group: 'Ações', label: 'Documentos do projeto', icon: <FileText size={16} aria-hidden />, run: go(`/p/${activeProject}/documentos`) });
      all.push({ id: 'cfg', group: 'Ações', label: 'Configurar projeto', icon: <Settings size={16} aria-hidden />, run: go(`/p/${activeProject}/configurar`) });
    }
    all.push({ id: 'prompts', group: 'Ações', label: 'Abrir biblioteca de prompts', icon: <BookMarked size={16} aria-hidden />, run: go('/prompts') });
    all.push({ id: 'usage', group: 'Ações', label: 'Ver uso e custo', icon: <BarChart3 size={16} aria-hidden />, run: go('/uso') });
    for (const p of projects) all.push({ id: `p-${p.id}`, group: 'Projetos', label: p.name, icon: <Folder size={16} aria-hidden />, run: go(`/p/${p.id}`) });
    for (const c of conversations) all.push({ id: `c-${c.id}`, group: 'Conversas', label: c.title, hint: projName(c.projectId), icon: <MessageSquare size={16} aria-hidden />, run: go(`/p/${c.projectId}/c/${c.id}`) });
    const nq = norm(q.trim());
    const filtered = nq ? all.filter((i) => norm(i.label).includes(nq)) : all.filter((i) => i.group !== 'Conversas' || conversations.indexOf(conversations.find((c) => `c-${c.id}` === i.id)!) < 6);
    if (q.trim().length >= 2) {
      filtered.push({ id: 'search', group: 'Buscar', label: `Buscar “${q.trim()}” em conversas e documentos`, icon: <Search size={16} aria-hidden />, run: go(`/buscar?q=${encodeURIComponent(q.trim())}`) });
      for (const c of remote.conversations) filtered.push({ id: `rc-${c.id}`, group: 'Encontrado em conversas', label: c.title || 'Conversa', hint: projName(c.projectId), icon: <MessageSquare size={16} aria-hidden />, run: go(`/p/${c.projectId}/c/${c.id}`) });
      for (const d of remote.documents) filtered.push({ id: `rd-${d.id}`, group: 'Encontrado em documentos', label: strip(d.name), hint: projName(d.projectId), icon: <FileText size={16} aria-hidden />, run: go(`/p/${d.projectId}/documentos`) });
    }
    return filtered;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, projects, conversations, remote, activeProject]);

  useEffect(() => setSel(0), [q]);

  if (!open) return null;

  function onKey(e: React.KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSel((v) => Math.min(v + 1, items.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSel((v) => Math.max(v - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      items[sel]?.run();
    } else if (e.key === 'Tab') {
      e.preventDefault(); // o foco fica na caixa de busca enquanto a paleta está aberta
    }
  }

  let lastGroup = '';
  return (
    <div className={s.backdrop} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={s.box} role="dialog" aria-modal="true" aria-label="Paleta de comandos" onKeyDown={onKey}>
        <input
          ref={input}
          className={s.input}
          placeholder="Ir para um projeto ou conversa, ou buscar…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={items[sel] ? `po-${items[sel]!.id}` : undefined}
          aria-label="Buscar comandos, projetos e conversas"
        />
        <ul className={s.list} id="palette-list" role="listbox">
          {items.length === 0 && <li className={s.empty}>Nada encontrado.</li>}
          {items.map((it, i) => {
            const header = it.group !== lastGroup ? it.group : undefined;
            lastGroup = it.group;
            return (
              <li key={it.id} role="presentation">
                {header && <div className={s.group} role="presentation">{header}</div>}
                <div id={`po-${it.id}`} className={s.opt} role="option" aria-selected={i === sel} onMouseMove={() => setSel(i)} onClick={() => it.run()}>
                  {it.icon}
                  <span className={s.label}>{it.label}</span>
                  {it.hint && <span className={s.hint}>{it.hint}</span>}
                </div>
              </li>
            );
          })}
        </ul>
        <div className={s.foot}>
          <span><kbd>↑</kbd> <kbd>↓</kbd> navegar</span>
          <span><kbd>Enter</kbd> abrir</span>
          <span><kbd>Esc</kbd> fechar</span>
        </div>
      </div>
    </div>
  );
}
