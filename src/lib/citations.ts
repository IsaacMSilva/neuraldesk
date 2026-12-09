/**
 * Troca marcadores [n] por links "cite:n" do Markdown, para a interface desenhá-los como marcadores clicáveis.
 * Ignora blocos de código e código em linha, e só converte números de fontes que existem.
 */
export function linkCitations(md: string, maxN: number): string {
  if (maxN < 1) return md;
  const parts = md.split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/g);
  return parts
    .map((p, i) => (i % 2 === 1 ? p : p.replace(/\[(\d{1,2})\](?!\()/g, (m, d: string) => (Number(d) >= 1 && Number(d) <= maxN ? `[${d}](cite:${d})` : m))))
    .join('');
}

/** Números citados no texto, na ordem em que aparecem, sem repetir. */
export function citedNumbers(md: string, maxN: number): number[] {
  const seen: number[] = [];
  const outside = md.split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/g).filter((_, i) => i % 2 === 0).join('\n');
  for (const m of outside.matchAll(/\[(\d{1,2})\]/g)) {
    const n = Number(m[1]);
    if (n >= 1 && n <= maxN && !seen.includes(n)) seen.push(n);
  }
  return seen;
}
