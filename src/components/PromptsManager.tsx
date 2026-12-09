'use client';

import { Pencil, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { request } from '@/lib/client.ts';
import { LIMITS } from '@/lib/models.ts';
import { promptVariables } from '@/lib/promptVars.ts';

interface Prompt { id: string; title: string; body: string }

export function PromptsManager({ prompts }: { prompts: Prompt[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Prompt | 'new' | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function open(p: Prompt | 'new') {
    setEditing(p);
    setTitle(p === 'new' ? '' : p.title);
    setBody(p === 'new' ? '' : p.body);
    setError('');
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (editing === 'new') await request('/api/prompts', { body: { title, body } });
      else await request(`/api/prompts/${(editing as Prompt).id}`, { method: 'PATCH', body: { title, body } });
      setEditing(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar.');
    }
    setBusy(false);
  }

  async function remove(p: Prompt) {
    if (!window.confirm(`Excluir o prompt "${p.title}"?`)) return;
    try {
      await request(`/api/prompts/${p.id}`, { method: 'DELETE' });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível excluir.');
    }
  }

  return (
    <div className="page">
      <header>
        <h1>Biblioteca de prompts</h1>
        <p>Salve pedidos que você repete. Use <code>{'{{variáveis}}'}</code> para as partes que mudam: ao digitar <kbd>/</kbd> no campo de mensagem, o NeuralDesk pergunta os valores e monta o texto.</p>
      </header>
      {error && !editing && <div className="alert" role="alert">{error}</div>}

      {editing ? (
        <form onSubmit={save} style={{ marginBottom: '2rem' }}>
          <h2 style={{ marginBottom: '1rem' }}>{editing === 'new' ? 'Novo prompt' : 'Editar prompt'}</h2>
          {error && <div className="alert" role="alert">{error}</div>}
          <div className="field">
            <label htmlFor="ptitle">Título</label>
            <input id="ptitle" className="input" value={title} maxLength={LIMITS.promptTitle} required onChange={(e) => setTitle(e.target.value)} autoFocus />
          </div>
          <div className="field">
            <label htmlFor="pbody">Texto do prompt</label>
            <textarea id="pbody" className="textarea" rows={7} value={body} maxLength={LIMITS.promptBody} required onChange={(e) => setBody(e.target.value)} placeholder="Ex.: Resuma o texto sobre {{assunto}} em {{palavras}} palavras." />
            <span className="hint">Variáveis encontradas: {promptVariables(body).length ? promptVariables(body).map((v) => `{{${v}}}`).join(', ') : 'nenhuma'}</span>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button className="btn primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</button>
            <button type="button" className="btn" onClick={() => setEditing(null)}>Cancelar</button>
          </div>
        </form>
      ) : (
        <button className="btn primary" onClick={() => open('new')} style={{ marginBottom: '1.5rem' }}>Novo prompt</button>
      )}

      {prompts.length === 0 ? (
        <p className="muted">Você ainda não salvou nenhum prompt.</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {prompts.map((p) => (
            <li key={p.id} style={{ display: 'flex', gap: '0.75rem', padding: '0.85rem 0', borderBottom: '1px solid var(--line)' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="serif" style={{ fontSize: '1.125rem' }}>{p.title}</div>
                <div className="muted" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: '4.5rem', overflow: 'hidden' }}>{p.body}</div>
                {promptVariables(p.body).length > 0 && <div className="hint" style={{ marginTop: '0.3rem' }}>Variáveis: {promptVariables(p.body).join(', ')}</div>}
              </div>
              <button className="btn quiet small" onClick={() => open(p)} aria-label={`Editar ${p.title}`}><Pencil size={15} aria-hidden /></button>
              <button className="btn quiet small danger" onClick={() => remove(p)} aria-label={`Excluir ${p.title}`}><Trash2 size={15} aria-hidden /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
