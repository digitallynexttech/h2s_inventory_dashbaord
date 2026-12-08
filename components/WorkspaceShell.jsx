'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { getSession, signOut } from 'next-auth/react';
import { hasPermission } from '../server/services/permissions.js';
import { requestApi } from './http.js';
import InventoryDialogs from './InventoryDialogs.jsx';
import { modules, visibleModules } from './navigation.js';
import { WorkspaceContext } from './workspace-context.js';

const paths = {
  dashboard: 'M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  manufacturing: 'M4 6h16v4H4zM4 14h16v4H4z',
  sales: 'M6 8h12l2 12H4L6 8zm3 0V6a3 3 0 0 1 6 0v2',
  box: 'M12 3l8 4v10l-8 4-8-4V7zM4 7l8 4 8-4m-8 4v10',
  file: 'M6 3h8l4 4v14H6zm3 9h6m-6 4h6',
  sheet: 'M4 5h16v14H4zm0 5h16m-11 0v9',
  chart: 'M5 20V12h3v8m3 0V8h3v12m3 0V4h3v16',
  purchases: 'M6 5h12v16H6zm3 0V3h6v2m-6 6h6m-6 4h6',
  audit: 'M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  backups: 'M5 11v9h14v-9m-7-7v12m-4-4 4 4 4-4',
  members: 'M15 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2m18-13v6m3-3h-6M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z'
};
const periods = [['TODAY', 'Today'], ['MONTH', 'Month'], ['YEAR', 'Year'], ['ALL', 'All Time']];

export default function WorkspaceShell({ user, children }) {
  const router = useRouter();
  const pathname = usePathname();
  const [controller, setController] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [period, setPeriod] = useState('ALL');
  const [moduleError, setModuleError] = useState('');
  const workspace = useRef(null);
  const account = useRef(null);
  const menuButton = useRef(null);
  const closeMenuButton = useRef(null);
  const liveUser = useRef(user);
  const view = pathname.split('/')[2];
  const active = modules.find(module => module.id === view);
  const navigation = visibleModules(user);
  const filterable = ['manufacturing', 'sales', 'analytics'].includes(view) ||
    (view === 'dashboard' && hasPermission(user, 'finance.read'));
  const inventoryView = active && view !== 'members' && view !== 'orders';

  useEffect(() => {
    liveUser.current = user;
    controller?.setUser(user);
  }, [user, controller]);

  useEffect(() => {
    if (!controller) return;
    const element = workspace.current;
    const events = ['click', 'input', 'change', 'submit'];
    const dispatch = event => void controller.dispatch(event.type, event);
    for (const event of events) element.addEventListener(event, dispatch);
    return () => {
      for (const event of events) element.removeEventListener(event, dispatch);
    };
  }, [controller]);

  useEffect(() => {
    let active = true;
    let instance;
    import('./inventory-controller.js').then(({ createInventoryController }) => {
      if (!active) return;
      instance = createInventoryController({ user: liveUser.current, push: path => router.push(path) });
      setController(instance);
    }).catch(() => { if (active) setModuleError('The inventory controls could not be loaded. Reload this page.'); });
    return () => {
      active = false;
      instance?.clearView();
    };
  }, [router]);

  useEffect(() => {
    const check = setInterval(async () => {
      try {
        const session = await getSession();
        if (!session?.user) window.location.replace('/');
        else if (JSON.stringify(session.user) !== JSON.stringify(liveUser.current)) router.refresh();
      } catch {}
    }, 15_000);
    return () => clearInterval(check);
  }, [router]);

  useEffect(() => {
    if (!menuOpen) return;
    closeMenuButton.current?.focus();
    const mobile = window.matchMedia('(max-width: 650px)');
    function resetMenu(event) {
      if (!event.matches) setMenuOpen(false);
    }
    mobile.addEventListener('change', resetMenu);
    return () => mobile.removeEventListener('change', resetMenu);
  }, [menuOpen]);

  function closeMenu() {
    setMenuOpen(false);
    requestAnimationFrame(() => menuButton.current?.focus());
  }

  function applyPeriod(value) {
    setPeriod(value);
    void controller?.setQuickFilter(value);
  }

  return (
    <WorkspaceContext.Provider value={controller}>
      <div id="workspace" ref={workspace} className={menuOpen ? 'nav-open' : undefined}
        onKeyDown={event => { if (menuOpen && event.key === 'Escape' && !event.defaultPrevented && !account.current.open) closeMenu(); }}>
        {menuOpen && <button type="button" className="workspace-nav-backdrop" tabIndex={-1} aria-label="Close menu" onClick={closeMenu} />}
        <aside id="workspaceSidebar" className="w-64 shrink-0 flex flex-col border-r border-slate-800 bg-slate-900 text-slate-300">
          <div className="h-16 flex items-center px-4 gap-3 border-b border-slate-800">
            <img className="w-10 h-10 rounded-xl bg-white object-contain" width="40" height="40" src="/logo.png" alt="" />
            <div><strong className="text-white font-extrabold">BABLI</strong><p className="text-[10px] font-mono tracking-wider text-slate-400">HARD2SOFT INVENTORY</p></div>
            <button type="button" className="mobile-nav-close" ref={closeMenuButton} onClick={closeMenu} aria-label="Close menu">×</button>
          </div>
          <div className="p-3 mx-3 my-3 bg-slate-800/70 border border-slate-700 rounded-xl">
            <div className="flex justify-between items-center gap-2">
              <p className="truncate text-xs font-bold text-white" title={user.name}>{user.name}</p>
              <p className="uppercase font-mono text-[10px] text-emerald-200">{user.role}</p>
            </div>
            <div className="flex justify-between gap-1 text-[11px] text-slate-300 mt-2">
              <button onClick={() => account.current.showModal()} className="hover:text-white">Account settings</button>
              <button onClick={() => void signOut({ redirectTo: '/' })} className="hover:text-white">Sign out</button>
            </div>
          </div>
          <nav aria-label="Workspace modules" className="flex-1 px-3 space-y-1 overflow-y-auto custom-scrollbar text-sm">
            {navigation.map((module, index) => (
              <div key={module.id}>
                {module.group === 'management' && navigation[index - 1]?.group !== 'management' &&
                  <p className="px-3 pt-4 pb-1 text-[10px] font-mono uppercase text-slate-400">Management</p>}
                <Link href={'/workspace/' + module.id} prefetch={false} aria-current={view === module.id ? 'page' : undefined}
                  onClick={() => setMenuOpen(false)}
                  className="workspace-nav-link flex w-full items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-slate-800 hover:text-white">
                  <svg aria-hidden="true" className="w-5 h-5 shrink-0 text-emerald-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={paths[module.icon]} /></svg>
                  <span>{module.name}</span>
                </Link>
              </div>
            ))}
          </nav>
        </aside>
        <main className="min-w-0 flex-1 flex flex-col h-dvh overflow-hidden bg-slate-50" inert={menuOpen}>
          <header className="h-16 bg-white border-b border-slate-200 px-8 flex items-center justify-between flex-shrink-0">
            <div className="flex items-center gap-4">
              <button id="mobileMenu" ref={menuButton} className="work-button" type="button" aria-expanded={menuOpen}
                aria-controls="workspaceSidebar" onClick={() => setMenuOpen(true)}>Menu</button>
              <h1 id="pageTitle" className="text-xl font-extrabold tracking-tight">{active?.title || 'Workspace'}</h1>
              {filterable && <div id="periodFilterContainer" role="group" aria-label="Date range" className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
                {periods.map(([key, label]) => <button key={key} type="button" aria-pressed={period === key}
                  className={period === key ? 'work-button !bg-white' : 'px-2 py-1 text-xs font-semibold text-slate-600'}
                  onClick={() => applyPeriod(key)} disabled={!controller}>{label}</button>)}
              </div>}
            </div>
          </header>
          <div id="contentViewport" className="flex-1 overflow-y-auto p-8 custom-scrollbar">
            {moduleError && inventoryView && <p role="alert" className="sign-error">{moduleError}</p>}
            {children}
          </div>
        </main>
        <AccountDialog account={account} />
        <InventoryDialogs />
        <div id="toastContainer" aria-live="polite" className="fixed bottom-5 right-5 z-50 space-y-2 pointer-events-none"></div>
      </div>
    </WorkspaceContext.Provider>
  );
}

function AccountDialog({ account }) {
  const form = useRef(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await requestApi('/account/password', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))) });
      await signOut({ redirectTo: '/' });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return <dialog ref={account} id="accountDialog" className="work-card w-full max-w-md" aria-labelledby="account-title"
    onCancel={event => { if (submitting) event.preventDefault(); }} onClose={() => { setError(''); form.current.reset(); }}>
    <div className="work-lead"><h3 id="account-title">Change password</h3><button className="work-button" type="button"
      onClick={() => account.current.close()} disabled={submitting}>Close</button></div>
    <form ref={form} className="work-form" onSubmit={submit}>
      <label className="work-field">Current password<input className="work-control" name="current" type="password" autoComplete="current-password" required /></label>
      <label className="work-field">New password<input className="work-control" name="password" type="password" autoComplete="new-password" minLength={12} required /></label>
      {error && <p className="sign-error" role="alert">{error}</p>}
      <button type="submit" className="work-primary" disabled={submitting}>Update password</button>
    </form>
  </dialog>;
}
