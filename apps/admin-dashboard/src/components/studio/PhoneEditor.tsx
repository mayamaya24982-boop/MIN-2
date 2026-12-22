'use client';
import { useMemo } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { AppIcon, Phone, WALLPAPERS, type PhoneBackend, type PhoneDoc } from '@thamburaan/shared/web';
import { ColorField } from './fields';
import type { Editor } from './useUiDoc';

/** Read-only data for the live preview. Real players get their own data from the API. */
function previewBackend(doc: PhoneDoc): PhoneBackend {
  const now = Date.now();
  const home = {
    brand: { name: doc.brand, sub: doc.brandSub, accent: doc.accent, frameColor: doc.frameColor, welcomeTitle: doc.welcomeTitle, welcomeBody: doc.welcomeBody },
    wallpaper: doc.wallpaper, theme: 'dark', sound: false,
    profile: { name: 'Arjun Menon', level: 7, role: 'Player', cash: 1250, bank: 48200, job: 'Miner' },
    apps: doc.apps.filter((a) => a.visible).map(({ id, label }) => ({ id, label })),
    unreadMessages: 2, unreadNotifications: 1,
    recent: [
      { id: 'p1', title: 'Maya Nair', unread: 2, lastMessage: { body: 'Meet at the market?', at: now - 120_000, mine: false } },
      { id: 'p2', title: 'Guild: Vellam', unread: 0, lastMessage: { body: 'Treasury updated', at: now - 3_600_000, mine: true } },
    ],
    announcements: [],
  };
  return {
    view: async (name: string) => {
      if (name === 'home') return home as never;
      throw new Error('Preview mode: this screen shows each player’s own data.');
    },
    action: async () => { throw new Error('Actions are disabled in the preview.'); },
  };
}

export function PhoneEditor({ doc, setDoc }: Editor<'phone'>) {
  const set = <K extends keyof PhoneDoc>(key: K, value: PhoneDoc[K]) => setDoc((d) => ({ ...d, [key]: value }), key);
  const backend = useMemo(() => previewBackend(doc), [doc]);
  const move = (index: number, delta: number) => setDoc((d) => {
    const apps = [...d.apps];
    [apps[index], apps[index + delta]] = [apps[index + delta], apps[index]];
    return { ...d, apps };
  });
  return (
    <div className="split-editor phone-editor">
      <div className="stack">
        <div className="card stack">
          <div className="grid2">
            <label className="label">Brand<input value={doc.brand} maxLength={24} onChange={(e) => set('brand', e.target.value)} /></label>
            <label className="label">Sub-brand<input value={doc.brandSub} maxLength={12} onChange={(e) => set('brandSub', e.target.value)} /></label>
            <label className="label">Welcome title<input value={doc.welcomeTitle} maxLength={40} onChange={(e) => set('welcomeTitle', e.target.value)} /></label>
            <label className="label">Welcome message<input value={doc.welcomeBody} maxLength={80} onChange={(e) => set('welcomeBody', e.target.value)} /></label>
            <ColorField label="Accent" value={doc.accent} onChange={(v) => set('accent', v)} />
            <ColorField label="Frame" value={doc.frameColor} onChange={(v) => set('frameColor', v)} />
            <label className="label">Default wallpaper<select value={doc.wallpaper} onChange={(e) => set('wallpaper', e.target.value as PhoneDoc['wallpaper'])}>{WALLPAPERS.map((w) => <option key={w} value={w}>{w}</option>)}</select></label>
          </div>
        </div>
        <div className="card">
          <div className="card-head"><h3>Apps</h3><span className="muted small">Order, name and visibility</span></div>
          <ul className="app-list">
            {doc.apps.map((app, i) => (
              <li key={app.id}>
                <AppIcon id={app.id} size={30} />
                <input value={app.label} maxLength={14} aria-label={`${app.id} label`} onChange={(e) => setDoc((d) => ({ ...d, apps: d.apps.map((a) => (a.id === app.id ? { ...a, label: e.target.value } : a)) }), `app:${app.id}`)} />
                <label className="row small"><input type="checkbox" checked={app.visible} disabled={app.id === 'settings'} onChange={(e) => setDoc((d) => ({ ...d, apps: d.apps.map((a) => (a.id === app.id ? { ...a, visible: e.target.checked } : a)) }))} /> Visible</label>
                <button type="button" className="btn small ghost" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${app.label} up`}><ArrowUp size={13} /></button>
                <button type="button" className="btn small ghost" disabled={i === doc.apps.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${app.label} down`}><ArrowDown size={13} /></button>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="phone-preview">
        <Phone backend={backend} />
      </div>
    </div>
  );
}
