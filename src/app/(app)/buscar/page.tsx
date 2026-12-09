import type { Metadata } from 'next';
import Link from 'next/link';
import { Fragment } from 'react';
import { pageContext } from '@/server/page-data.ts';
import { searchAll } from '@/server/queries.ts';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Busca' };

/** Trecho com marcadores \u0002 \u0003 do Postgres vira texto com <mark>, sem HTML cru. */
function Snippet({ text }: { text: string }) {
  const parts = text.split(/[\u0002\u0003]/);
  return (
    <>
      {parts.map((p, i) => (
        <Fragment key={i}>{i % 2 === 1 ? <mark>{p}</mark> : p}</Fragment>
      ))}
    </>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const sp = await searchParams;
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q)?.trim().slice(0, 100) ?? '';
  const { user, db } = await pageContext();
  const results = q.length >= 2 ? await searchAll(db, user.id, q) : undefined;
  return (
    <div className="page">
      <header>
        <h1>Busca</h1>
        <p>Procura em todas as suas conversas e documentos.</p>
      </header>
      <form action="/buscar" role="search" style={{ display: 'flex', gap: '0.5rem', marginBottom: '2rem' }}>
        <label className="sr-only" htmlFor="q">Termo de busca</label>
        <input id="q" name="q" className="input" defaultValue={q} minLength={2} maxLength={100} placeholder="Ex.: prazo de entrega" required />
        <button className="btn primary">Buscar</button>
      </form>
      {results && (
        <>
          <section style={{ marginBottom: '2rem' }}>
            <h2 style={{ marginBottom: '0.5rem' }}>Conversas ({results.conversations.length})</h2>
            {results.conversations.length === 0 && <p className="muted">Nada encontrado nas conversas.</p>}
            {results.conversations.map((c) => (
              <div key={c.id} style={{ padding: '0.6rem 0', borderBottom: '1px solid var(--line)' }}>
                <Link href={`/p/${c.projectId}/c/${c.id}`}>{c.title || 'Conversa'}</Link>
                <div className="muted" style={{ overflowWrap: 'anywhere' }}><Snippet text={c.snippet} /></div>
              </div>
            ))}
          </section>
          <section>
            <h2 style={{ marginBottom: '0.5rem' }}>Documentos ({results.documents.length})</h2>
            {results.documents.length === 0 && <p className="muted">Nada encontrado nos documentos.</p>}
            {results.documents.map((d) => (
              <div key={d.id} style={{ padding: '0.6rem 0', borderBottom: '1px solid var(--line)' }}>
                <Link href={`/p/${d.projectId}/documentos`}>{d.name}</Link>
                <div className="muted" style={{ overflowWrap: 'anywhere' }}><Snippet text={d.snippet} /></div>
              </div>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
