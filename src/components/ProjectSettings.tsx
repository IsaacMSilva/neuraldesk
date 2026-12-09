'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { request } from '@/lib/client.ts';
import { EFFORT_LABELS, EFFORTS, LIMITS, MODEL_LABELS, MODELS, type Effort, type ModelId } from '@/lib/models.ts';

interface P { id: string; name: string; instructions: string; model: ModelId; effort: Effort }

export function ProjectSettings({ project }: { project: P }) {
  const router = useRouter();
  const [p, setP] = useState(project);
  const [state, setState] = useState<{ kind: 'ok' | 'err'; text: string } | undefined>();
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setState(undefined);
    try {
      await request(`/api/projects/${p.id}`, { method: 'PATCH', body: { name: p.name, instructions: p.instructions, model: p.model, effort: p.effort } });
      setState({ kind: 'ok', text: 'Salvo.' });
      router.refresh();
    } catch (err) {
      setState({ kind: 'err', text: err instanceof Error ? err.message : 'Não foi possível salvar.' });
    }
    setBusy(false);
  }

  async function remove() {
    if (!window.confirm(`Excluir o projeto "${project.name}" com todas as conversas e documentos? Esta ação não pode ser desfeita.`)) return;
    try {
      await request(`/api/projects/${p.id}`, { method: 'DELETE' });
      router.push('/');
      router.refresh();
    } catch (err) {
      setState({ kind: 'err', text: err instanceof Error ? err.message : 'Não foi possível excluir.' });
    }
  }

  return (
    <div className="page">
      <header>
        <h1>Configurar projeto</h1>
        <p>As instruções valem para todas as conversas deste projeto.</p>
      </header>
      <form onSubmit={save}>
        {state && <div className={state.kind === 'err' ? 'alert' : 'alert info'} role={state.kind === 'err' ? 'alert' : 'status'}>{state.text}</div>}
        <div className="field">
          <label htmlFor="name">Nome</label>
          <input id="name" className="input" value={p.name} maxLength={LIMITS.projectName} required onChange={(e) => setP({ ...p, name: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="instr">Instruções personalizadas</label>
          <textarea id="instr" className="textarea" rows={10} maxLength={LIMITS.instructionsChars} value={p.instructions} onChange={(e) => setP({ ...p, instructions: e.target.value })} aria-describedby="instr-hint" placeholder="Ex.: Responda sempre em tópicos curtos. Trate os documentos como contratos de aluguel." />
          <span id="instr-hint" className="hint tabular">{p.instructions.length.toLocaleString('pt-BR')} / {LIMITS.instructionsChars.toLocaleString('pt-BR')} caracteres. Fazem parte do prompt de sistema e ficam em cache entre as mensagens.</span>
        </div>
        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
          <div className="field" style={{ flex: 1, minWidth: '12rem' }}>
            <label htmlFor="model">Modelo padrão</label>
            <select id="model" className="select" value={p.model} onChange={(e) => setP({ ...p, model: e.target.value as ModelId })}>
              {MODELS.map((m) => <option key={m} value={m}>{MODEL_LABELS[m].name} ({MODEL_LABELS[m].hint})</option>)}
            </select>
          </div>
          <div className="field" style={{ flex: 1, minWidth: '12rem' }}>
            <label htmlFor="effort">Esforço de raciocínio</label>
            <select id="effort" className="select" value={p.effort} onChange={(e) => setP({ ...p, effort: e.target.value as Effort })}>
              {EFFORTS.map((x) => <option key={x} value={x}>{EFFORT_LABELS[x]}</option>)}
            </select>
          </div>
        </div>
        <button className="btn primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</button>
      </form>
      <section style={{ marginTop: '3rem', borderTop: '1px solid var(--line)', paddingTop: '1.5rem' }}>
        <h2>Excluir projeto</h2>
        <p className="muted">Apaga as conversas, os documentos e os trechos deste projeto. Não dá para desfazer.</p>
        <button className="btn danger" onClick={remove}>Excluir este projeto</button>
      </section>
    </div>
  );
}
