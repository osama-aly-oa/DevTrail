import { Suspense, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import {
  ArrowDown, ArrowUpRight, BookOpen, ChevronRight, FolderKanban, GitBranch, LayoutDashboard, List, LogOut,
  Menu, Moon, NotebookPen, PanelLeftClose, PanelLeftOpen, Plus, Search, Settings2, Sun, X,
} from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { signOut } from './api';
import { authActions, useAppDispatch } from './store';
import { Brand } from './Brand';
import { ApiError } from '../shared/api';
import { readTheme, usePreference } from '../shared/preferences';
import { Loading } from '../shared/ui';

const workspaceLinks = [
  { to: '/overview', label: 'Overview', icon: LayoutDashboard },
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/sessions', label: 'Sessions', icon: List },
  { to: '/journey', label: 'Journey', icon: GitBranch },
  { to: '/knowledge', label: 'Knowledge Hub', icon: BookOpen },
];

const commands = [
  { to: '/sessions/new', label: 'New Session', icon: NotebookPen },
  { to: '/projects/new', label: 'Create a project', icon: Plus },
  ...workspaceLinks,
  { to: '/settings', label: 'Settings', icon: Settings2 },
  { to: '/search', label: 'Search records', icon: Search },
];

const recordPages = new Map(Object.entries({
  analytics: 'Analytics', github: 'GitHub', insights: 'Insights',
  learning: 'Learning', reports: 'Reports', roadmap: 'Roadmap',
  search: 'Search', timeline: 'Daily Timeline',
}));

function pageTrail(pathname: string) {
  const [, root = '', record, action] = pathname.split('/');
  if (root === 'projects' && record) {
    return { parent: { to: '/projects', label: 'Projects' }, title: record === 'new' ? 'New project' : action === 'edit' ? 'Edit project' : 'Project workspace' };
  }
  if (root === 'sessions' && record) {
    return { parent: { to: '/sessions', label: 'Sessions' }, title: record === 'new' ? 'New Session' : action === 'edit' ? 'Edit session' : 'Session record' };
  }
  return { parent: null, title: recordPages.get(root) ?? commands.find(item => item.to === pathname)?.label ?? 'Workspace' };
}

function readSidebar(): 'expanded' | 'collapsed' {
  try { return localStorage.getItem('devtrail.sidebar') === 'collapsed' ? 'collapsed' : 'expanded'; }
  catch { return 'expanded'; }
}

function CommandPalette({ close }: { close: () => void }) {
  const navigate = useNavigate();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const destination = '/search?' + new URLSearchParams({ q: query.trim() });
  const relevant = commands.filter(command => command.label.toLowerCase().includes(query.trim().toLowerCase()));
  const options = query.trim() ? [{ to: destination, label: 'Search records for “' + query.trim() + '”', icon: Search }, ...relevant] : relevant;

  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    element?.showModal();
    input.current?.focus();
    return () => {
      element?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  function choose(to: string) {
    close();
    void navigate(to);
  }

  return <dialog ref={dialog} className="command-dialog" aria-label="Command palette"
    onCancel={event => { event.preventDefault(); close(); }}>
    <form className="command-input" onSubmit={event => { event.preventDefault(); choose(options[active]?.to ?? destination); }}>
      <Search size={20} aria-hidden="true" />
      <input ref={input} type="search" role="combobox" aria-label="Search records or jump to a page" placeholder="Search records or jump to a page"
        aria-autocomplete="list" aria-expanded="true" aria-controls="workspace-commands" aria-activedescendant={'workspace-command-' + active}
        value={query} maxLength={100} onChange={event => { setQuery(event.target.value); setActive(0); }}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const step = event.key === 'ArrowDown' ? 1 : -1;
            const index = (active + step + options.length) % options.length;
            setActive(index);
            document.getElementById('workspace-command-' + index)?.scrollIntoView({ block: 'nearest' });
          }
        }} />
      <button className="keyboard-key" type="button" onClick={close} aria-label="Close command palette">Esc</button>
    </form>
    <div className="command-options" id="workspace-commands" role="listbox" aria-label="Commands">
      {options.map(({ to, label, icon: Icon }, index) => <button type="button" role="option" tabIndex={-1}
        id={'workspace-command-' + index} aria-selected={index === active} key={to}
        className={index === active ? 'active' : ''} onClick={() => choose(to)}>
        <Icon size={17} aria-hidden="true" /><span>{label}</span><ArrowUpRight size={15} aria-hidden="true" />
      </button>)}
    </div>
    <div className="command-footer"><span><ArrowDown size={13} /> Navigate</span><span><kbd>Enter</kbd> Open</span></div>
  </dialog>;
}

export function Workspace({ owner }: { owner: string }) {
  const dispatch = useAppDispatch();
  const { pathname } = useLocation();
  const main = useRef<HTMLElement>(null);
  const mobileMenu = useRef<HTMLButtonElement>(null);
  const mobileClose = useRef<HTMLButtonElement>(null);
  const previousPath = useRef(pathname);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [sidebar, setSidebar] = usePreference('sidebar', readSidebar);
  const [theme, setTheme] = usePreference('theme', readTheme);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const { parent, title } = pageTrail(pathname);

  useEffect(() => { document.title = title + ' · DevTrail'; }, [title]);

  useEffect(() => {
    if (!mobileOpen) return;
    const viewport = window.matchMedia('(max-width: 760px)');
    const bodyOverflow = document.body.style.overflow;
    const closeOnBack = () => setMobileOpen(false);
    const closeAtDesktop = () => {
      if (!viewport.matches) {
        setMobileOpen(false);
        requestAnimationFrame(() => main.current?.focus({ preventScroll: true }));
      }
    };
    const focusFrame = requestAnimationFrame(() => mobileClose.current?.focus({ preventScroll: true }));
    document.body.style.overflow = 'hidden';
    viewport.addEventListener('change', closeAtDesktop);
    window.addEventListener('popstate', closeOnBack);
    return () => {
      cancelAnimationFrame(focusFrame);
      document.body.style.overflow = bodyOverflow;
      viewport.removeEventListener('change', closeAtDesktop);
      window.removeEventListener('popstate', closeOnBack);
    };
  }, [mobileOpen]);

  useEffect(() => {
    if (previousPath.current !== pathname) {
      previousPath.current = pathname;
      main.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }, [pathname]);

  useEffect(() => {
    function shortcuts(event: KeyboardEvent) {
      if (!mobileOpen && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandOpen(open => !open);
      }
    }
    window.addEventListener('keydown', shortcuts);
    return () => window.removeEventListener('keydown', shortcuts);
  }, [mobileOpen]);

  function dismissNavigation(destination?: string) {
    if (!mobileOpen) return;
    setMobileOpen(false);
    if (!destination || destination === pathname) {
      requestAnimationFrame(() => mobileMenu.current?.focus({ preventScroll: true }));
    }
  }

  function navigateDrawer(event: ReactKeyboardEvent<HTMLElement>) {
    if (!mobileOpen) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      dismissNavigation();
    }
    if (event.key !== 'Tab') return;
    const focusable = event.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)');
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  async function logout() {
    setBusy(true);
    setFailure('');
    try {
      await signOut();
      dispatch(authActions.signedOut(false));
    } catch (error) {
      if (error instanceof ApiError && error.code === 'UNAUTHENTICATED') dispatch(authActions.signedOut(false));
      else setFailure(error instanceof Error ? error.message : 'Sign-out failed. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="workspace" data-sidebar={sidebar} data-mobile-open={mobileOpen} data-page={pathname.split('/')[1]}>
    <a className="skip-link" href="#main-content" inert={mobileOpen}>Skip to content</a>
    {mobileOpen && <div className="mobile-scrim" aria-hidden="true" onClick={() => dismissNavigation()} />}
    <aside className="sidebar" id="workspace-navigation" role={mobileOpen ? 'dialog' : undefined}
      aria-modal={mobileOpen || undefined} aria-label={mobileOpen ? 'Navigation menu' : undefined} onKeyDown={navigateDrawer}>
      <div className="sidebar-brand-row">
        <Link to="/overview" aria-label="DevTrail home" className="brand-link" onClick={() => dismissNavigation('/overview')}><Brand /></Link>
        <button ref={mobileClose} className="icon-button mobile-close" aria-label="Close navigation" onClick={() => dismissNavigation()} type="button">
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <nav className="app-nav" aria-label="Workspace navigation">
        {workspaceLinks.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} title={label} aria-label={label}
          onClick={() => dismissNavigation(to)}>
            <Icon size={17} strokeWidth={1.8} aria-hidden="true" /><span>{label}</span>
          </NavLink>)}
      </nav>
      <Link to="/sessions/new" title="New Session" aria-label="New Session" className="button primary sidebar-action"
        onClick={() => dismissNavigation('/sessions/new')}>
        <Plus size={17} aria-hidden="true" /><span>New Session</span>
      </Link>
      <div className="sidebar-account">
        <div className="sidebar-preferences">
          <span className="workspace-owner-label"><i aria-hidden="true" /> Private workspace</span>
          <button type="button" className="icon-button" aria-label="Toggle light and dark theme" title="Toggle theme"
            onClick={() => setTheme(getComputedStyle(document.documentElement).colorScheme === 'dark' ? 'light' : 'dark')}>
            {theme === 'light' ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
          </button>
          <NavLink className="icon-button" to="/settings" title="Settings" aria-label="Settings" onClick={() => dismissNavigation('/settings')}>
            <Settings2 size={17} aria-hidden="true" />
          </NavLink>
        </div>
        <div className="sidebar-owner">
          <span className="account-avatar" aria-hidden="true">{owner.slice(0, 1).toUpperCase()}</span>
          <span className="account-name" title={owner}>{owner}</span>
          <button type="button" className="icon-button" aria-label="Sign out" title="Sign out" disabled={busy}
            onClick={() => void logout()}><LogOut aria-hidden="true" size={17} /></button>
        </div>
      </div>
      {failure && <p className="inline-error" role="alert">{failure}</p>}
    </aside>
    <div className="workspace-content" inert={mobileOpen}>
      <header className="workspace-topbar">
        <button type="button" className="icon-button desktop-collapse" aria-label={sidebar === 'expanded' ? 'Collapse sidebar' : 'Expand sidebar'}
          onClick={() => setSidebar(sidebar === 'expanded' ? 'collapsed' : 'expanded')}>
          {sidebar === 'expanded' ? <PanelLeftClose size={18} aria-hidden="true" /> : <PanelLeftOpen size={18} aria-hidden="true" />}
        </button>
        <button ref={mobileMenu} type="button" className="icon-button mobile-menu" aria-label="Open navigation" aria-expanded={mobileOpen}
          aria-haspopup="dialog" aria-controls="workspace-navigation"
          onClick={() => setMobileOpen(true)}><Menu size={20} aria-hidden="true" /></button>
        <nav className="breadcrumbs" aria-label="Breadcrumb">
          {parent && <><Link to={parent.to}>{parent.label}</Link><ChevronRight size={13} aria-hidden="true" /></>}
          <strong aria-current="page">{title}</strong>
        </nav>
        <button type="button" className="top-search" aria-label="Open global search and command palette" onClick={() => setCommandOpen(true)}>
          <Search size={16} aria-hidden="true" /><span>Quick jump…</span><kbd>Ctrl K</kbd>
        </button>
        <Link to="/settings" className="top-owner account-avatar" title={owner} aria-label="Owner account settings">{owner.slice(0, 1).toUpperCase()}</Link>
        <Link className="button primary mobile-new-session" aria-label="New Session" to="/sessions/new" title="New Session">
          <NotebookPen size={17} aria-hidden="true" />
        </Link>
      </header>
      <main ref={main} id="main-content" className="workspace-main" tabIndex={-1}><Suspense fallback={<Loading>Loading workspace…</Loading>}><Outlet /></Suspense></main>
    </div>
    {commandOpen && <CommandPalette close={() => setCommandOpen(false)} />}
  </div>;
}
