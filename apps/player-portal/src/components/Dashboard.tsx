'use client';
import { useEffect, useMemo, useState } from 'react';
import { Gamepad2, LayoutDashboard, LogOut, MonitorSmartphone, ShieldCheck, ShieldUser, SlidersHorizontal, Smartphone } from 'lucide-react';
import { api, Phone, subscribeEvents, useLoad, Wordmark, type PhoneBackend } from '@thamburaan/shared/web';
import { Characters } from './Characters';
import { PlayCard } from './PlayCard';
import { HudSettings } from './HudSettings';
import { Security } from './Security';
import type { Me } from './types';

type Tab = 'play' | 'phone' | 'hud' | 'security';

export function Dashboard({ me, refresh, onSignedOut }: { me: Me; refresh: () => Promise<void>; onSignedOut: () => void }) {
  const [tab, setTab] = useState<Tab>('play');
  const status = useLoad(() => api<{ server: { online: boolean; players: number } }>('/api/public'), [], 10_000);
  const active = me.characters.find((c) => c.active) ?? null;

  // Keep account data fresh when the server reports changes (wallet, link, moderation).
  useEffect(() => subscribeEvents((event) => {
    if (['wallet.changed', 'character.changed', 'link.completed', 'moderation', 'account.updated'].includes(event)) void refresh();
  }), [refresh]);

  const backend = useMemo<PhoneBackend>(() => ({
    view: (name, params) => api(`/api/phone/${name}${params && Object.keys(params).length ? `?${new URLSearchParams(params)}` : ''}`),
    action: (name, body) => api(`/api/phone/${name}`, { method: 'POST', body: body ?? {} }),
    subscribe: subscribeEvents,
  }), [active?.id]);

  const logout = async () => {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    onSignedOut();
  };

  const tabs: [Tab, string, React.ReactNode][] = [
    ['play', 'Play', <Gamepad2 key="p" size={17} />],
    ['phone', 'Phone', <Smartphone key="s" size={17} />],
    ['hud', 'My HUD', <SlidersHorizontal key="h" size={17} />],
    ['security', 'Security', <ShieldCheck key="k" size={17} />],
  ];

  return (
    <div className="portal">
      <header className="topbar">
        <Wordmark size={26} />
        <nav aria-label="Sections">
          {tabs.map(([id, label, icon]) => (
            <button key={id} type="button" className={`${tab === id ? 'active' : ''}${id === 'phone' ? ' phone-tab' : ''}`} onClick={() => setTab(id)} aria-current={tab === id ? 'page' : undefined}>
              {icon}<span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="row">
          <span className={`status-pill ${status.data?.server.online ? 'on' : 'off'}`}><i />{status.data?.server.online ? `${status.data.server.players} online` : 'Offline'}</span>
          {me.adminUrl && <a className="btn small ghost" href={me.adminUrl}><LayoutDashboard size={14} /> Admin</a>}
          <span className="badge"><ShieldUser size={13} /> {me.account.username} · {me.account.roleLabel}</span>
          <button type="button" className="btn small" onClick={() => void logout()}><LogOut size={14} /> Sign out</button>
        </div>
      </header>

      <main className={`layout tab-${tab}`}>
        <section className="content">
          {tab === 'play' || tab === 'phone' ? (
            <>
              <PlayCard me={me} refresh={refresh} />
              <Characters me={me} refresh={refresh} />
            </>
          ) : tab === 'hud' ? <HudSettings /> : <Security me={me} />}
        </section>
        <aside className="phone-column" aria-label="Your phone">
          {active ? (
            <Phone key={active.id} backend={backend} />
          ) : (
            <div className="card phone-locked">
              <MonitorSmartphone size={34} />
              <h2>Your phone</h2>
              <p className="muted">Create a character to get a phone, a bank account and a place in the city.</p>
            </div>
          )}
        </aside>
      </main>
    </div>
  );
}
