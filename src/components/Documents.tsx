'use client';

import { FileText, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { fmtDate, fmtNumber, request } from '@/lib/client.ts';
import { DropZone } from './DropZone.tsx';

interface Doc { id: string; name: string; kind: string; chars: number; createdAt: string }

export function Documents({ projectId, projectName, docs }: { projectId: string; projectName: string; docs: Doc[] }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function paste(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setBusy(true);
    setError('');
    try {
      await request(`/api/projects/${projectId}/documents`, { body: { name: f.get('name') || undefined, text: f.get('text') } });
      form.reset();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar.');
    }
    setBusy(false);
  }

  async function remove(d: Doc) {
    if (!window.confirm(`Excluir "${d.name}"? As conversas que citaram este documento mantêm as notas já salvas.`)) return;
    try {
      await request(`/api/documents/${d.id}`, { method: 'DELETE' });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível excluir.');
    }
  }

  return (
    <div className="page">
      <header>
        <h1>Documentos</h1>
        <p>Projeto {projectName}. Em cada pergunta, o NeuralDesk busca até 6 trechos relevantes destes documentos e os envia ao Claude como fontes.</p>
      </header>
      {error && <div className="alert" role="alert">{error}</div>}
      <DropZone projectId={projectId} onDone={() => router.refresh()} />

      <section style={{ marginTop: '2rem' }}>
        <h2 style={{ marginBottom: '0.75rem' }}>Neste projeto ({docs.length})</h2>
        {docs.length === 0 ? (
          <p className="muted">Nenhum documento ainda.</p>
        ) : (
          <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {docs.map((d) => (
              <li key={d.id} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.6rem 0', borderBottom: '1px solid var(--line)' }}>
                <FileText size={18} aria-hidden style={{ color: 'var(--graphite)', flex: 'none' }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.name}</div>
                  <div className="hint tabular">{d.kind === 'texto' ? 'texto colado' : d.kind.toUpperCase()} · {fmtNumber(d.chars)} caracteres · {fmtDate(d.createdAt)}</div>
                </div>
                <button className="btn quiet small danger" onClick={() => remove(d)} aria-label={`Excluir ${d.name}`}><Trash2 size={15} aria-hidden /></button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section style={{ marginTop: '2.5rem' }}>
        <h2 style={{ marginBottom: '0.75rem' }}>Colar texto</h2>
        <form onSubmit={paste}>
          <div className="field">
            <label htmlFor="pname">Nome (opcional)</label>
            <input id="pname" name="name" className="input" maxLength={120} placeholder="Ex.: Ata da reunião de segunda" />
          </div>
          <div className="field">
            <label htmlFor="ptext">Texto</label>
            <textarea id="ptext" name="text" className="textarea" rows={8} required />
          </div>
          <button className="btn primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar como documento'}</button>
        </form>
      </section>
    </div>
  );
}
