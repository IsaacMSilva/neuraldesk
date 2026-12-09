import type { Metadata } from 'next';
import Link from 'next/link';
import { UsageChart } from '@/components/UsageChart.tsx';
import { fmtNumber } from '@/lib/client.ts';
import { MODEL_LABELS, type ModelId } from '@/lib/models.ts';
import { formatUsd, PRICING_DATE, PRICING_SOURCE_URL } from '@/lib/pricing.ts';
import { tokensUsed } from '@/server/budget.ts';
import { getConfig } from '@/server/config.ts';
import { pageContext } from '@/server/page-data.ts';
import { usageSummary } from '@/server/queries.ts';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Uso e custo' };

export default async function Page() {
  const { user, db } = await pageContext();
  const config = getConfig();
  const [u, usedToday] = await Promise.all([usageSummary(db, user.id), tokensUsed(db, `u:${user.id}`)]);
  const pct = Math.min(100, Math.round((usedToday / config.USER_DAILY_TOKENS) * 100));
  const Stat = ({ label, tokens, cost, count }: { label: string; tokens: number; cost: number; count: number }) => (
    <div>
      <div className="muted" style={{ fontSize: '0.8125rem', fontWeight: 600 }}>{label}</div>
      <div className="serif tabular" style={{ fontSize: '2.2rem', lineHeight: 1.1 }}>{formatUsd(cost)}</div>
      <div className="muted tabular" style={{ fontSize: '0.875rem' }}>{fmtNumber(count)} {count === 1 ? 'resposta' : 'respostas'} · {fmtNumber(tokens)} tokens</div>
    </div>
  );

  return (
    <div className="page">
      <header>
        <h1>Uso e custo</h1>
        <p>Os valores em dólar são uma <strong>estimativa</strong> calculada com a tabela de preços da Anthropic ({PRICING_DATE}). A cobrança oficial está no console da Anthropic.</p>
      </header>

      <section style={{ display: 'flex', gap: '3rem', flexWrap: 'wrap', marginBottom: '2rem' }}>
        <Stat label="Hoje (UTC)" {...u.day} />
        <Stat label="Neste mês (UTC)" {...u.month} />
      </section>

      <section style={{ marginBottom: '2.5rem', maxWidth: '34rem' }} aria-labelledby="limite">
        <h2 id="limite" style={{ marginBottom: '0.5rem', fontSize: '1.1rem' }}>Seu limite diário de tokens</h2>
        <div role="meter" aria-valuemin={0} aria-valuemax={config.USER_DAILY_TOKENS} aria-valuenow={Math.min(usedToday, config.USER_DAILY_TOKENS)} aria-label="Tokens usados hoje" style={{ height: 10, background: 'var(--line)', borderRadius: 5, overflow: 'hidden' }}>
          <div style={{ width: `${pct}%`, height: '100%', background: pct >= 90 ? 'var(--danger)' : 'var(--pen)' }} />
        </div>
        <p className="muted tabular" style={{ marginTop: '0.4rem' }}>{fmtNumber(usedToday)} de {fmtNumber(config.USER_DAILY_TOKENS)} tokens ({pct}%). O contador zera à meia-noite UTC e inclui entrada, saída e cache.</p>
      </section>

      <section style={{ marginBottom: '2.5rem' }}>
        <h2 style={{ marginBottom: '0.75rem' }}>Custo estimado por dia (30 dias)</h2>
        {u.daily.length === 0 ? <p className="muted">Ainda não há respostas registradas.</p> : <UsageChart rows={u.daily} />}
      </section>

      <section style={{ marginBottom: '2rem' }}>
        <h2 style={{ marginBottom: '0.75rem' }}>Respostas mais caras</h2>
        {u.top.length === 0 ? (
          <p className="muted">Nada por aqui ainda.</p>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
            <thead>
              <tr style={{ textAlign: 'left', color: 'var(--graphite)' }}>
                <th scope="col" style={{ padding: '0.4rem 0.5rem 0.4rem 0' }}>Conversa</th>
                <th scope="col">Modelo</th>
                <th scope="col" style={{ textAlign: 'right' }}>Tokens</th>
                <th scope="col" style={{ textAlign: 'right' }}>Custo estimado</th>
              </tr>
            </thead>
            <tbody className="tabular">
              {u.top.map((r) => (
                <tr key={r.id} style={{ borderTop: '1px solid var(--line)' }}>
                  <td style={{ padding: '0.5rem 0.5rem 0.5rem 0', maxWidth: '22rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    <Link href={`/p/${r.projectId}/c/${r.conversationId}`}>{r.title || 'Conversa'}</Link>
                  </td>
                  <td>{MODEL_LABELS[r.model as ModelId]?.name ?? r.model}</td>
                  <td style={{ textAlign: 'right' }}>{fmtNumber(r.tokens)}</td>
                  <td style={{ textAlign: 'right' }}>{formatUsd(r.cost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <p className="hint">
        Preços por 1 milhão de tokens: fonte <a href={PRICING_SOURCE_URL} target="_blank" rel="noopener noreferrer">tabela de preços da Anthropic</a>, valores de {PRICING_DATE}. No Haiku 5.5 os preços de cache são estimados.
      </p>
    </div>
  );
}
