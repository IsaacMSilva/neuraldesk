
/** Nome de arquivo seguro para guardar e mostrar: sem caminho, sem caracteres de controle. */
export function sanitizeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  const clean = base.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '').replace(/\s+/g, ' ').trim().replace(/^\.+/, '');
  return (clean || 'documento').slice(0, 120);
}

/** Normaliza o texto extraído: sem NUL e controles, quebras de linha unificadas, sem excesso de linhas em branco. */
export function cleanText(s: string): string {
  return s
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Divide em trechos de ~size caracteres com sobreposição, respeitando parágrafos.
 * Parágrafos maiores que o tamanho são cortados em frases (ou, em último caso, no meio).
 */
export function chunkText(text: string, size = 1200, overlap = 150): string[] {
  const pieces: string[] = [];
  for (const para of text.split(/\n{2,}/)) {
    const p = para.trim();
    if (!p) continue;
    if (p.length <= size) {
      pieces.push(p);
      continue;
    }
    let cur = '';
    for (const sentence of p.split(/(?<=[.!?;])\s+|\n/)) {
      if (sentence.length > size) {
        if (cur) pieces.push(cur), (cur = '');
        for (let i = 0; i < sentence.length; i += size) pieces.push(sentence.slice(i, i + size));
      } else if ((cur + ' ' + sentence).trim().length > size) {
        pieces.push(cur);
        cur = sentence;
      } else {
        cur = (cur + ' ' + sentence).trim();
      }
    }
    if (cur) pieces.push(cur);
  }
  const chunks: string[] = [];
  let cur = '';
  for (const piece of pieces) {
    if (cur && cur.length + piece.length + 2 > size) {
      chunks.push(cur);
      // A sobreposição repete o fim do trecho anterior, começando numa palavra inteira.
      const tail = cur.slice(-overlap);
      const cut = tail.indexOf(' ');
      cur = (cut >= 0 && cut < tail.length - 1 ? tail.slice(cut + 1) : '') ;
      cur = cur ? `${cur}\n\n${piece}` : piece;
    } else {
      cur = cur ? `${cur}\n\n${piece}` : piece;
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

export const TITLE_MAX = 60;
export function titleFrom(content: string): string {
  const t = content.replace(/\s+/g, ' ').trim();
  return t.length > TITLE_MAX ? `${t.slice(0, TITLE_MAX - 1).trimEnd()}…` : t || 'Nova conversa';
}

export function slugify(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'conversa';
}

