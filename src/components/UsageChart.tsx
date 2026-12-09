import { MODEL_LABELS, MODELS, type ModelId } from '@/lib/models.ts';
import { formatUsd } from '@/lib/pricing.ts';

interface Row { day: string; model: string; cost: number }

// Três cores distinguíveis também para quem não enxerga bem cores, com legenda em texto.
const COLORS: Record<ModelId, string> = { 'claude-opus-5-5': 'var(--pen)', 'claude-sonnet-5-5': '#c98a1a', 'claude-haiku-5-5': '#4a8c6a' };

/** Gráfico de barras empilhadas por dia e modelo (SVG próprio, gerado no servidor, sem biblioteca). */
export function UsageChart({ rows }: { rows: Row[] }) {
  const days: string[] = [];
  for (let i = 29; i >= 0; i--) days.push(new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10));
  const byDay = new Map<string, Partial<Record<ModelId, number>>>();
  for (const r of rows) {
    if (!MODELS.includes(r.model as ModelId)) continue;
    const d = byDay.get(r.day) ?? {};
    d[r.model as ModelId] = (d[r.model as ModelId] ?? 0) + r.cost;
    byDay.set(r.day, d);
  }
  const totals = days.map((d) => MODELS.reduce((a, m) => a + (byDay.get(d)?.[m] ?? 0), 0));
  const max = Math.max(...totals, 1);
  const W = 720, H = 220, L = 8, B = 28, T = 10;
  const bw = (W - L) / days.length;
  const innerH = H - B - T;
  const summary = `Custo estimado por dia nos últimos 30 dias. Total no período: ${formatUsd(totals.reduce((a, b) => a + b, 0))}.`;

  return (
    <figure style={{ margin: 0 }}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} style={{ width: '100%', height: 'auto' }}>
        <title>{summary}</title>
        <line x1={L} x2={W} y1={H - B} y2={H - B} stroke="var(--line)" />
        <line x1={L} x2={W} y1={T} y2={T} stroke="var(--line)" strokeDasharray="2 4" />
        <text x={W} y={T - 1} textAnchor="end" fontSize="10" fill="var(--graphite)" className="tabular">{formatUsd(max)}</text>
        {days.map((d, i) => {
          let y = H - B;
          const x = L + i * bw + 2;
          return (
            <g key={d}>
              <title>{`${d.slice(8)}/${d.slice(5, 7)}: ${formatUsd(totals[i]!)}`}</title>
              {MODELS.map((m) => {
                const v = byDay.get(d)?.[m] ?? 0;
                if (!v) return null;
                const h = Math.max((v / max) * innerH, 1);
                y -= h;
                return <rect key={m} x={x} y={y} width={Math.max(bw - 4, 2)} height={h} fill={COLORS[m]} />;
              })}
              {(i % 5 === 0 || i === days.length - 1) && (
                <text x={x + (bw - 4) / 2} y={H - 10} textAnchor="middle" fontSize="10" fill="var(--graphite)">{`${d.slice(8)}/${d.slice(5, 7)}`}</text>
              )}
            </g>
          );
        })}
      </svg>
      <figcaption style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap', fontSize: '0.8125rem', color: 'var(--graphite)', marginTop: '0.4rem' }}>
        {MODELS.map((m) => (
          <span key={m} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            <span aria-hidden style={{ width: 10, height: 10, background: COLORS[m], display: 'inline-block', borderRadius: 2 }} />
            {MODEL_LABELS[m].name}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
