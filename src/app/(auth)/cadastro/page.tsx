import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentUser } from '@/server/auth-session.ts';
import { AuthForm } from '../AuthForm.tsx';
import { ExamplePage } from '../ExamplePage.tsx';
import s from '../auth.module.css';

export const metadata: Metadata = { title: 'Criar conta' };
export const dynamic = 'force-dynamic';

export default async function Page() {
  if (await currentUser()) redirect('/');
  return (
    <main className={s.split}>
      <ExamplePage />
      <AuthForm mode="cadastro" />
    </main>
  );
}
