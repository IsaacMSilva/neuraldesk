'use client';

import { Check, Copy } from 'lucide-react';
import { memo, useRef, useState } from 'react';
import ReactMarkdown, { defaultUrlTransform, type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { linkCitations } from '@/lib/citations.ts';
import s from './reading.module.css';

function CodeBlock({ children }: { children?: React.ReactNode }) {
  const ref = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(ref.current?.textContent ?? '');
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* sem permissão para a área de transferência */
    }
  }
  return (
    <div className={s.codeblock}>
      <button type="button" className={`btn quiet small ${s.copy}`} onClick={copy} aria-label="Copiar código">
        {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />} {copied ? 'Copiado' : 'Copiar'}
      </button>
      <pre ref={ref}>{children}</pre>
    </div>
  );
}

/**
 * Markdown sem HTML cru (não há rehype-raw: tags viram texto). Links externos abrem em outra aba com
 * rel="noopener noreferrer nofollow"; imagens não são carregadas (poderiam vazar dados pela URL).
 */
export const Markdown = memo(function Markdown({ text, sourceCount, onCite }: { text: string; sourceCount: number; onCite?: (n: number) => void }) {
  const components: Components = {
    a({ href, children }) {
      if (href?.startsWith('cite:')) {
        const n = Number(href.slice(5));
        return (
          <button type="button" className={s.cite} data-cite={n} onClick={() => onCite?.(n)} aria-label={`Ver fonte ${n}`}>
            {n}
          </button>
        );
      }
      return (
        <a href={href} target="_blank" rel="noopener noreferrer nofollow">
          {children}
        </a>
      );
    },
    pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
    table: ({ children }) => (
      <div className={s.tableWrap}>
        <table>{children}</table>
      </div>
    ),
    img: ({ alt }) => <span className="muted">[imagem{alt ? `: ${alt}` : ''}]</span>,
  };
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={components}
      urlTransform={(url) => (url.startsWith('cite:') ? url : defaultUrlTransform(url))}
    >
      {linkCitations(text, sourceCount)}
    </ReactMarkdown>
  );
});
