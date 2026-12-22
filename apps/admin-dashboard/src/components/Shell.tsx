'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Activity, Archive, BadgeCheck, Briefcase, Coins, Eye, EyeOff, LayoutDashboard, Lock, LogOut, Megaphone, MessagesSquare, Palette, ScrollText, ShieldAlert, SlidersHorizontal, User, Users } from 'lucide-react';
import { api, ApiError, CrownLogo, Field, LoginScreen, useLoad, Wordmark, type LoginDoc, type Permission } from '@thamburaan/shared/web';
import { MeContext, ToastProvider, type Me } from './common';

const NAV: { href: string; label: string; icon: typeof Users; permission: Permission }[] = [
  { href: '/', label: 'Overview', icon: LayoutDashboard, permission: 'dashboard.view' },
  { href: '/players', label: 'Players', icon: Users, permission: 'players.view' },
  { href: '/applications', label: 'Job applications', icon: Briefcase, permission: 'players.manage' },
  { href: '/economy', label: 'Economy & content', icon: Coins, permission: 'economy.view' },
  { href: '/studio', label: 'UI Studio', icon: Palette, permission: 'ui.edit' },
  { href: '/announcements', label: 'Announcements', icon: Megaphone, permission: 'announcements.manage' },
  { href: '/chatlog', label: 'Chat log', icon: MessagesSquare, permission: 'chatlog.view' },
  { href: '/audit', label: 'Audit log', icon: ScrollText, permission: 'audit.view' },
  { href: '/settings', label: 'Configuration', icon: SlidersHorizontal, permission: 'dashboard.view' },
  { href: '/backups', label: 'Backups', icon: Archive, permission: 'backups.manage' },
];

const LOGIN_DOC: LoginDoc = {
  title: 'ADMIN', subtitle: 'THAMBURAAN CONTROL ROOM', description: 'Staff sign-in. Use your own account; actions are recorded in the audit log.',
  accent: '#8b5cf6', accent2: '#c084fc', background: 'chevrons', discordUrl: '', websiteUrl: '', showServerStatus: true,
};

function AdminLogin({ onSignedIn }: { onSignedIn: () => Promise<void> }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [reveal, setReveal] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const status = useLoad(() => api<{ server: { online: boolean; players: number } }>('/api/public'), [], 10_000);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/api/auth/login', { body: { username, password, remember: false } });
      await onSignedIn();
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <LoginScreen
      doc={LOGIN_DOC}
      status={status.data?.server ?? (status.error ? { online: false, players: 0 } : null)}
      brand={<Wordmark size={30} sub="ADMIN" />}
      action={<button type="submit" form="admin-login" className="btn big primary login-cta" disabled={busy}>{busy ? 'Please wait…' : 'LOGIN'}</button>}
    >
      <form id="admin-login" className="login-form" onSubmit={submit}>
        {error && <div className="alert error" role="alert">{error}</div>}
        <Field icon={<User size={19} />} placeholder="Username" aria-label="Username" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
        <Field
          icon={<Lock size={19} />} placeholder="Password" aria-label="Password" type={reveal ? 'text' : 'password'} autoComplete="current-password" value={password}
          onChange={(e) => setPassword(e.target.value)} required
          trailing={<button type="button" className="icon-toggle" onClick={() => setReveal(!reveal)} aria-label={reveal ? 'Hide password' : 'Show password'}>{reveal ? <EyeOff size={18} /> : <Eye size={18} />}</button>}
        />
      </form>
    </LoginScreen>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const path = usePathname();
  const refresh = useCallback(async () => {
    try {
      setMe(await api<Me>('/api/me'));
    } catch (e) {
      if ((e as ApiError).status === 401) setMe(null);
      else setTimeout(() => void refresh(), 3000);
    }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const status = useLoad(() => (me ? api<{ server: { online: boolean; players: number } }>('/api/public') : Promise.resolve(null)), [me?.account.id], 10_000);
  const logout = async () => {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setMe(null);
  };

  if (me === undefined) return <div className="splash"><CrownLogo size={72} /><div className="splash-bar"><i /></div></div>;
  if (me === null) return <AdminLogin onSignedIn={refresh} />;
  if (!me.permissions.includes('dashboard.view')) {
    return (
      <div className="splash">
        <ShieldAlert size={48} />
        <h2>No dashboard access</h2>
        <p className="muted">{me.account.username} is a {me.account.roleLabel}. Ask the owner for a staff role.</p>
        <button type="button" className="btn" onClick={() => void logout()}>Sign out</button>
      </div>
    );
  }
  const items = NAV.filter((n) => me.permissions.includes(n.permission));
  return (
    <MeContext.Provider value={me}>
      <ToastProvider>
        <div className="shell">
          <aside className="sidebar">
            <div className="side-brand"><Wordmark size={34} sub="ADMIN" /></div>
            <nav aria-label="Dashboard">
              {items.map((n) => {
                const active = n.href === '/' ? path === '/' : path.startsWith(n.href);
                return <Link key={n.href} href={n.href} className={active ? 'active' : ''} aria-current={active ? 'page' : undefined}><n.icon size={17} /><span>{n.label}</span></Link>;
              })}
            </nav>
            <div className="side-user">
              <span className={`status-pill ${status.data?.server.online ? 'on' : 'off'}`}><Activity size={13} />{status.data?.server.online ? `${status.data.server.players} online` : 'Server offline'}</span>
              <div><strong>{me.account.username}</strong><span className="muted small"><BadgeCheck size={12} /> {me.account.roleLabel}</span></div>
              <button type="button" className="btn small ghost" onClick={() => void logout()}><LogOut size={14} /> Sign out</button>
            </div>
          </aside>
          <main className="page">{children}</main>
        </div>
      </ToastProvider>
    </MeContext.Provider>
  );
}
