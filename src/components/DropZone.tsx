'use client';

import { Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { request } from '@/lib/client.ts';
import { LIMITS } from '@/lib/models.ts';
import s from './dropzone.module.css';

interface Row { name: string; state: 'enviando' | 'ok' | 'erro'; message?: string }

/** Área para soltar arquivos (.txt, .md, .csv, .pdf). Envia um por vez e mostra o resultado de cada um. */
export function DropZone({ projectId, onDone, compact }: { projectId: string; onDone?: () => void; compact?: boolean }) {
  const [over, setOver] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const input = useRef<HTMLInputElement>(null);

  async function upload(files: File[]) {
    for (const file of files) {
      setRows((r) => [...r, { name: file.name, state: 'enviando' }]);
      const set = (patch: Partial<Row>) => setRows((r) => r.map((x) => (x.name === file.name && x.state === 'enviando' ? { ...x, ...patch } : x)));
      if (file.size > LIMITS.uploadBytes) {
        set({ state: 'erro', message: 'passa de 4 MB' });
        continue;
      }
      const form = new FormData();
      form.set('file', file);
      try {
        await request(`/api/projects/${projectId}/documents`, { form });
        set({ state: 'ok' });
      } catch (err) {
        set({ state: 'erro', message: err instanceof Error ? err.message : 'falhou' });
      }
    }
    onDone?.();
  }

  return (
    <div
      className={s.zone}
      data-over={over}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); void upload([...e.dataTransfer.files]); }}
    >
      <p>
        <strong>{compact ? 'Solte documentos aqui' : 'Solte arquivos aqui'}</strong>
        <span className="muted"> ou </span>
        <button type="button" className="btn small" onClick={() => input.current?.click()}><Upload size={14} aria-hidden /> Escolher arquivos</button>
      </p>
      <p className="hint">PDF, TXT, MD ou CSV, até 4 MB cada. O texto é extraído e dividido em trechos para a busca.</p>
      <input ref={input} type="file" multiple accept=".txt,.md,.csv,.pdf" className="sr-only" tabIndex={-1} aria-label="Escolher arquivos para enviar" onChange={(e) => { void upload([...(e.target.files ?? [])]); e.target.value = ''; }} />
      {rows.length > 0 && (
        <ul className={s.list} aria-live="polite">
          {rows.map((r, i) => (
            <li key={i} className={r.state === 'erro' ? s.err : undefined}>
              {r.state === 'enviando' ? 'Enviando' : r.state === 'ok' ? 'Pronto' : 'Erro'}: {r.name}{r.message ? ` (${r.message})` : ''}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
