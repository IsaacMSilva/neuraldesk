'use client';

import { BarChart3, BookOpenText, BookMarked, FileText, Folder, LogOut, Menu, MessageSquare, Plus, Search, Settings, X } from 'lucide-react';
import Link from 'next/link';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { request } from '@/lib/client.ts';
import { Palette } from './Palette.tsx';
import s from './shell.module.css';

export interface ShellProject { id: string; name: string }
export interface ShellConversation { id: string; title: string; projectId: string }

interface Props {
  user: { name: string; email: string };
  projects: ShellProject[];
  conversations: ShellConversation[];
  chatEnabled: boolean;
  children: React.ReactNode;
}

export function Shell({ user, projects, conversations, children }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams<{ projectId?: string; conversationId?: string }>();
  const [open, setOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [error, setError] = useState('');
  const activeProject = params.projectId ?? projects[0]?.id;

  // Ctrl/Cmd+K abre a paleta de comandos de qualquer tela.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => setOpen(false), [pathname]);

  async function createProject(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const { project } = await request<{ project: { id: string } }>('/api/projects', { body: { name: newName } });
      setAdding(false);
      setNewName('');
      router.push(`/p/${project.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar.');
    }
  }

  async function signOut(all: boolean) {
    await request(all ? '/api/auth/logout-all' : '/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  }

  return (
    <div className={s.app}>
      <nav className={s.rail} data-open={open} aria-label="Navegação principal">
        <div className={s.railTop}>
          <Link href="/" className={s.brand}>
            <BookOpenText size={22} aria-hidden /> NeuralDesk
          </Link>
          <div className={s.railActions}>
            {activeProject && (
              <Link className="btn primary" href={`/p/${activeProject}`}>
                <Plus size={16} aria-hidden /> Nova conversa
              </Link>
            )}
            <button className={`btn ${s.paletteBtn}`} onClick={() => setPaletteOpen(true)} aria-keyshortcuts="Control+K Meta+K">
              <span style={{ display: 'inline-flex', gap: '0.4rem', alignItems: 'center' }}><Search size={15} aria-hidden /> Buscar e ir para</span>
              <kbd>Ctrl K</kbd>
            </button>
          </div>
        </div>

        <div className={s.scroll}>
          <div className={s.sectionTitle}>
            Projetos
            <button className="btn quiet small" onClick={() => setAdding((v) => !v)} aria-label="Novo projeto" aria-expanded={adding}>
              <Plus size={14} aria-hidden />
            </button>
          </div>
          {adding && (
            <form className={s.newProject} onSubmit={createProject}>
              <label className="sr-only" htmlFor="np">Nome do projeto</label>
              <input id="np" className="input" placeholder="Nome do projeto" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={80} required autoFocus />
              <button className="btn primary small">Criar</button>
            </form>
          )}
          {error && <div className="alert" role="alert" style={{ margin: '0.25rem 0.5rem' }}>{error}</div>}
          {projects.map((p) => {
            const active = p.id === activeProject;
            const convs = conversations.filter((c) => c.projectId === p.id);
            return (
              <div key={p.id}>
                <Link href={`/p/${p.id}`} className={s.folder} data-active={active} aria-current={pathname === `/p/${p.id}` ? 'page' : undefined}>
                  <Folder size={16} aria-hidden />
                  <span className={s.folderName}>{p.name}</span>
                </Link>
                {active && (
                  <div className={s.sub}>
                    <Link href={`/p/${p.id}/documentos`} className={s.item} aria-current={pathname === `/p/${p.id}/documentos` ? 'page' : undefined}>
                      <span className={s.itemRow}><FileText size={14} aria-hidden /> Documentos</span>
                    </Link>
                    <Link href={`/p/${p.id}/configurar`} className={s.item} aria-current={pathname === `/p/${p.id}/configurar` ? 'page' : undefined}>
                      <span className={s.itemRow}><Settings size={14} aria-hidden /> Configurar</span>
                    </Link>
                    {convs.map((c) => (
                      <Link key={c.id} href={`/p/${p.id}/c/${c.id}`} className={s.item} aria-current={params.conversationId === c.id ? 'page' : undefined} title={c.title}>
                        <span className={s.itemRow}><MessageSquare size={14} aria-hidden /> <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.title}</span></span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className={s.foot}>
          <Link href="/prompts" className={s.item} aria-current={pathname === '/prompts' ? 'page' : undefined}>
            <span className={s.itemRow}><BookMarked size={15} aria-hidden /> Biblioteca de prompts</span>
          </Link>
          <Link href="/uso" className={s.item} aria-current={pathname === '/uso' ? 'page' : undefined}>
            <span className={s.itemRow}><BarChart3 size={15} aria-hidden /> Uso e custo</span>
          </Link>
          <div className={s.user}>
            <strong>{user.name}</strong>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{user.email}</span>
            <div className={s.userActions}>
              <button className="btn quiet small" onClick={() => signOut(false)}><LogOut size={14} aria-hidden /> Sair</button>
              <button className="btn quiet small" onClick={() => signOut(true)} title="Encerra a sessão em todos os aparelhos">Sair de todos</button>
            </div>
          </div>
        </div>
      </nav>

      <div className={s.main}>
        <div className={s.topbar}>
          <button className="btn quiet" onClick={() => setOpen((v) => !v)} aria-label={open ? 'Fechar menu' : 'Abrir menu'} aria-expanded={open}>
            {open ? <X size={18} aria-hidden /> : <Menu size={18} aria-hidden />}
          </button>
          <span className="serif" style={{ fontSize: '1.1rem' }}>NeuralDesk</span>
          <button className="btn quiet" style={{ marginLeft: 'auto' }} onClick={() => setPaletteOpen(true)} aria-label="Buscar e ir para"><Search size={18} aria-hidden /></button>
        </div>
        <div className={s.content} id="conteudo">{children}</div>
      </div>

      <Palette open={paletteOpen} onClose={() => setPaletteOpen(false)} projects={projects} conversations={conversations} activeProject={activeProject} />
    </div>
  );
}
