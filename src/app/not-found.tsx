import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="page" style={{ textAlign: 'center', paddingTop: '6rem' }}>
      <h1>Não encontrei esta página</h1>
      <p className="muted">Ela pode ter sido excluída ou o endereço está errado.</p>
      <Link className="btn primary" href="/">Voltar ao início</Link>
    </main>
  );
}
