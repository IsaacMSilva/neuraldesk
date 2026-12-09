'use client';

import { BookOpenText } from 'lucide-react';
import { useEffect, useState } from 'react';
import s from './auth.module.css';

/** Conteúdo do exemplo: texto da resposta com marcadores [n] e as notas que eles puxam para a margem. */
const SEGMENTS: ({ t: string } | { cite: 1 | 2 } | { br: true })[] = [
  { t: 'O relatório precisa ser entregue até o último dia útil do mês' },
  { cite: 1 },
  { t: ', e antes do envio ao cliente a equipe jurídica faz a revisão' },
  { cite: 2 },
  { t: '.' },
  { br: true },
  { t: 'Os documentos enviados não dizem quem assina o relatório final.' },
];
const NOTES = {
  1: { doc: 'plano-trimestral.pdf', text: 'a entrega do relatório está prevista para o último dia útil do mês' },
  2: { doc: 'reuniao-segunda.md', text: 'o jurídico revisa antes de qualquer envio externo' },
} as const;

// Cada trecho de texto conta seus caracteres; marcadores e quebras contam como 1 passo.
const STEPS = SEGMENTS.map((x) => ('t' in x ? x.t.length : 1));
const TOTAL = STEPS.reduce((a, b) => a + b, 0);
const SPEED_MS = 32;

/** Página de exemplo, ilustrativa: a resposta é "escrita" uma única vez e cada [n] faz surgir sua nota, com o trecho sendo marcado. */
export function ExamplePage() {
  // Começa completa (sem JS ou com movimento reduzido tudo aparece pronto); a animação só roda se for permitida.
  const [progress, setProgress] = useState(TOTAL);
  const [animated, setAnimated] = useState(false);
  const [hl, setHl] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setHl(true), 60);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setReady(true);
      return;
    }
    setAnimated(true);
    setProgress(0);
    setReady(true);
    const start = setTimeout(() => {
      const id = setInterval(() => {
        setProgress((p) => {
          if (p >= TOTAL) {
            clearInterval(id);
            return p;
          }
          return p + 1;
        });
      }, SPEED_MS);
    }, 700);
    return () => clearTimeout(start);
  }, []);

  let left = progress;
  let seen1 = false;
  let seen2 = false;
  const nodes = SEGMENTS.map((seg, i) => {
    const size = STEPS[i]!;
    const shown = Math.max(0, Math.min(size, left));
    left -= size;
    if ('t' in seg) return <span key={i}>{seg.t.slice(0, shown)}</span>;
    if ('br' in seg) return shown ? <br key={i} /> : null;
    if (shown) {
      if (seg.cite === 1) seen1 = true;
      else seen2 = true;
    }
    return shown ? <span key={i} className={s.cite} data-new={animated || undefined}>{seg.cite}</span> : null;
  });
  const typing = animated && progress < TOTAL;

  return (
    <section className={s.left} aria-label="Exemplo ilustrativo">
      <div className={s.brand}>
        <BookOpenText size={28} aria-hidden /> NeuralDesk
      </div>

      <p className={s.headline}>
        Pergunte aos seus documentos. Confira cada resposta <span className={s.hl} data-on={hl ? '' : undefined}>na margem</span>.
      </p>

      <div className={s.sample} data-init={ready ? undefined : ''}>
        <span className={s.sampleLabel}>Exemplo ilustrativo, não é uma conversa real</span>
        <div className={s.grid}>
          <div>
            <p className={s.q}>Qual é o prazo para entregar o relatório e quem revisa?</p>
            <div className={s.answer} aria-label="Resposta de exemplo">
              {nodes}
              {typing && <span className={s.caret} aria-hidden />}
            </div>
          </div>
          <aside className={s.notes} aria-hidden>
            {([1, 2] as const).map((n) => {
              const on = n === 1 ? seen1 : seen2;
              return (
                <div key={n} className={s.note} data-on={on ? '' : undefined}>
                  <b>{n} · {NOTES[n].doc}</b>
                  <mark className={s.mark}>{NOTES[n].text}</mark>
                </div>
              );
            })}
          </aside>
        </div>
      </div>
    </section>
  );
}
