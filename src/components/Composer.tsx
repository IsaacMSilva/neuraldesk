'use client';

import { SendHorizontal, Square } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { EFFORT_LABELS, EFFORTS, LIMITS, MODEL_LABELS, MODELS, type Effort, type ModelId } from '@/lib/models.ts';
import { fillPrompt, promptVariables } from '@/lib/promptVars.ts';
import s from './composer.module.css';

export interface PromptItem { id: string; title: string; body: string }

interface Props {
  onSend: (text: string, opts: { model: ModelId; effort: Effort }) => void;
  onStop?: () => void;
  streaming?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  prompts: PromptItem[];
  defaultModel: ModelId;
  defaultEffort: Effort;
  /** Preenche o campo de fora (sugestões da primeira visita). */
  fill?: { text: string; nonce: number };
  autoFocus?: boolean;
}

export function Composer({ onSend, onStop, streaming, disabled, disabledReason, prompts, defaultModel, defaultEffort, fill, autoFocus }: Props) {
  const [text, setText] = useState('');
  const [model, setModel] = useState<ModelId>(defaultModel);
  const [effort, setEffort] = useState<Effort>(defaultEffort);
  const [sel, setSel] = useState(0);
  const [menuClosed, setMenuClosed] = useState(false);
  const [filling, setFilling] = useState<PromptItem | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (fill?.nonce) {
      setText(fill.text);
      setTimeout(() => area.current?.focus(), 0);
    }
  }, [fill]);

  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 224)}px`;
  }, [text]);

  useEffect(() => {
    if (autoFocus) area.current?.focus();
  }, [autoFocus]);

  // "/" no começo abre a biblioteca de prompts, filtrando pelo que vem depois.
  const slash = /^\/([^\s]*)$/.exec(text);
  const matches = useMemo(() => {
    if (!slash || menuClosed) return [];
    const q = slash[1]!.toLowerCase();
    return prompts.filter((p) => p.title.toLowerCase().includes(q)).slice(0, 8);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, prompts, menuClosed]);
  const menuOpen = !!slash && !menuClosed && !filling;

  function choose(p: PromptItem) {
    const vars = promptVariables(p.body);
    if (vars.length === 0) {
      setText(p.body);
      setTimeout(() => area.current?.focus(), 0);
      return;
    }
    setValues(Object.fromEntries(vars.map((v) => [v, ''])));
    setFilling(p);
  }

  function applyVars(e: React.FormEvent) {
    e.preventDefault();
    setText(fillPrompt(filling!.body, values));
    setFilling(null);
    setTimeout(() => area.current?.focus(), 0);
  }

  function submit() {
    const t = text.trim();
    if (!t || streaming || disabled || t.length > LIMITS.messageChars) return;
    onSend(t, { model, effort });
    setText('');
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (menuOpen && matches.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setSel((v) => (v + 1) % matches.length); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setSel((v) => (v - 1 + matches.length) % matches.length); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); choose(matches[sel] ?? matches[0]!); return; }
    }
    if (e.key === 'Escape' && menuOpen) { setMenuClosed(true); return; }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  }

  const over = text.length > LIMITS.messageChars;

  return (
    <div className={s.wrap}>
      {menuOpen && (
        <div className={s.menu} role="listbox" aria-label="Biblioteca de prompts">
          {matches.length === 0 && <div className="muted" style={{ padding: '0.5rem 0.6rem' }}>{prompts.length ? 'Nenhum prompt com esse nome.' : 'Você ainda não salvou prompts. Crie na biblioteca de prompts.'}</div>}
          {matches.map((p, i) => (
            <button key={p.id} type="button" role="option" aria-selected={i === sel} className={s.menuItem} onMouseEnter={() => setSel(i)} onMouseDown={(e) => { e.preventDefault(); choose(p); }}>
              {p.title}
              <small>{p.body.replace(/\s+/g, ' ')}</small>
            </button>
          ))}
        </div>
      )}
      {filling && (
        <div className={`${s.menu} ${s.vars}`}>
          <form onSubmit={applyVars}>
            <h3>{filling.title}</h3>
            {Object.keys(values).map((v, i) => (
              <div className="field" key={v} style={{ marginBottom: '0.6rem' }}>
                <label htmlFor={`var-${i}`}>{v}</label>
                <input id={`var-${i}`} className="input" value={values[v]} autoFocus={i === 0} onChange={(e) => setValues((o) => ({ ...o, [v]: e.target.value }))} />
              </div>
            ))}
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button className="btn primary small">Inserir no campo</button>
              <button type="button" className="btn quiet small" onClick={() => { setFilling(null); setText(''); }}>Cancelar</button>
            </div>
          </form>
        </div>
      )}
      <div className={s.sheet}>
        <label htmlFor="composer" className="sr-only">Mensagem</label>
        <textarea
          id="composer"
          ref={area}
          rows={2}
          value={text}
          placeholder={disabled ? (disabledReason ?? 'O chat está desativado.') : 'Pergunte algo sobre os seus documentos…  ( / abre os seus prompts )'}
          disabled={disabled}
          onChange={(e) => { setText(e.target.value); setMenuClosed(false); setSel(0); }}
          onKeyDown={onKeyDown}
          aria-describedby="composer-help"
        />
        <div className={s.bar}>
          <label className="sr-only" htmlFor="sel-model">Modelo</label>
          <select id="sel-model" className="select" value={model} onChange={(e) => setModel(e.target.value as ModelId)}>
            {MODELS.map((m) => <option key={m} value={m}>{MODEL_LABELS[m].name}</option>)}
          </select>
          <label className="sr-only" htmlFor="sel-effort">Esforço de raciocínio</label>
          <select id="sel-effort" className="select" value={effort} onChange={(e) => setEffort(e.target.value as Effort)} title="Esforço de raciocínio">
            {EFFORTS.map((x) => <option key={x} value={x}>Esforço {EFFORT_LABELS[x].toLowerCase()}</option>)}
          </select>
          <span className={s.spacer} />
          {text.length > LIMITS.messageChars * 0.8 && <span className={s.count} data-warn={over} role={over ? 'alert' : undefined}>{text.length.toLocaleString('pt-BR')} / {LIMITS.messageChars.toLocaleString('pt-BR')}</span>}
          {streaming ? (
            <button type="button" className="btn" onClick={onStop}><Square size={14} aria-hidden /> Parar</button>
          ) : (
            <button type="button" className="btn primary" onClick={submit} disabled={disabled || !text.trim() || over}><SendHorizontal size={15} aria-hidden /> Enviar</button>
          )}
        </div>
      </div>
      <div className={s.help} id="composer-help">
        <span><kbd>Enter</kbd> envia</span>
        <span><kbd>Shift</kbd> + <kbd>Enter</kbd> quebra a linha</span>
        <span><kbd>/</kbd> prompts salvos</span>
        <span><kbd>Ctrl</kbd> + <kbd>K</kbd> paleta</span>
      </div>
    </div>
  );
}
