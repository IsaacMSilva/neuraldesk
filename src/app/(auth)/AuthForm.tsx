'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { request } from '@/lib/client.ts';
import s from './auth.module.css';

export function AuthForm({ mode }: { mode: 'login' | 'cadastro' }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const register = mode === 'cadastro';

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      await request(register ? '/api/auth/register' : '/api/auth/login', {
        body: register
          ? { name: f.get('name'), email: f.get('email'), password: f.get('password'), website: f.get('website') || undefined }
          : { email: f.get('email'), password: f.get('password') },
      });
      router.push('/');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível continuar.');
      setBusy(false);
    }
  }

  return (
    <div className={s.right}>
      <div className={s.formWrap}>
        <h1>{register ? 'Criar conta' : 'Entrar'}</h1>
        <p>{register ? 'Leva menos de um minuto. Você começa com um projeto chamado Geral.' : 'Bem-vindo de volta à sua mesa de trabalho.'}</p>
        <form onSubmit={submit} noValidate={false}>
          {error && <div className="alert" role="alert">{error}</div>}
          {register && (
            <div className="field">
              <label htmlFor="name">Nome</label>
              <input id="name" name="name" className="input" autoComplete="name" required minLength={2} maxLength={80} />
            </div>
          )}
          <div className="field">
            <label htmlFor="email">E-mail</label>
            <input id="email" name="email" type="email" className="input" autoComplete="email" required maxLength={254} />
          </div>
          <div className="field">
            <label htmlFor="password">Senha</label>
            <input id="password" name="password" type="password" className="input" autoComplete={register ? 'new-password' : 'current-password'} required minLength={register ? 10 : 1} maxLength={200} aria-describedby={register ? 'pw-hint' : undefined} />
            {register && <span id="pw-hint" className="hint">Pelo menos 10 caracteres.</span>}
          </div>
          {register && (
            <div className={s.trap} aria-hidden>
              <label htmlFor="website">Não preencha este campo</label>
              <input id="website" name="website" tabIndex={-1} autoComplete="off" />
            </div>
          )}
          <button className={`btn primary ${s.submit}`} disabled={busy}>
            {busy ? 'Aguarde…' : register ? 'Criar conta' : 'Entrar'}
          </button>
        </form>
        <p className={s.switch}>
          {register ? (
            <>Já tem conta? <Link href="/login">Entrar</Link></>
          ) : (
            <>Ainda não tem conta? <Link href="/cadastro">Criar conta</Link></>
          )}
        </p>
      </div>
    </div>
  );
}
