import type { Metadata, Viewport } from 'next';
import { Instrument_Sans, Newsreader } from 'next/font/google';
import { headers } from 'next/headers';
import './globals.css';

// Fontes baixadas no build e servidas pelo próprio site (nenhuma chamada ao Google em runtime).
const serif = Newsreader({ subsets: ['latin'], display: 'swap', variable: '--font-newsreader', style: ['normal', 'italic'] });
const sans = Instrument_Sans({ subsets: ['latin'], display: 'swap', variable: '--font-instrument' });

export const metadata: Metadata = {
  title: { default: 'NeuralDesk', template: '%s · NeuralDesk' },
  description: 'Workspace de IA para trabalhar com o Claude sobre os seus próprios documentos, com citações nas margens.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Ler os cabeçalhos torna a renderização dinâmica, requisito para o nonce do CSP chegar aos scripts.
  await headers();
  return (
    <html lang="pt-BR" className={`${serif.variable} ${sans.variable}`}>
      <body>{children}</body>
    </html>
  );
}
