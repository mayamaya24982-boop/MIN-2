import { ArrowDown, ArrowUp, BellOff, Copy, Eye, EyeOff, Megaphone, Users } from 'lucide-react';
import { useEffect } from 'react';
import { dateTime, timeAgo } from '../api.ts';
import { AppIcon } from '../icons.tsx';
import type { PhoneAppId } from '../../ui.ts';
import { AppHeader, Avatar, Body, Empty, Row } from './common.tsx';
import { usePhone, useView } from './context.tsx';

type InfoData = { name: string; rules: string[]; address: string; online: boolean; players: { name: string; client: string }[]; announcements: { id: string; title: string; body: string; created_at: number }[] };

export function Info() {
  const { toast } = usePhone();
  const { data, error } = useView<InfoData>('info');
  return (
    <>
      <AppHeader title="Server" />
      <Body loading={!data} error={error}>
        {data && (
          <>
            <div className="p-card p-item">
              <header><span className="p-circle"><Users size={16} /></span><span className="p-row-text"><strong>{data.name}</strong><small>{data.online ? `${data.players.length} online` : 'Offline'}</small></span></header>
              <div className="p-inline spread">
                <code>{data.address}</code>
                <button type="button" className="p-icon-btn" aria-label="Copy address" onClick={() => navigator.clipboard?.writeText(data.address).then(() => toast('Address copied'), () => toast('Copy failed', 'error'))}><Copy size={14} /></button>
              </div>
            </div>
            {data.announcements.map((a) => (
              <div key={a.id} className="p-card p-item"><header><span className="p-circle gold"><Megaphone size={15} /></span><span className="p-row-text"><strong>{a.title}</strong><small>{dateTime(a.created_at)}</small></span></header><p>{a.body}</p></div>
            ))}
            <div className="p-section"><strong>Rules</strong></div>
            <ol className="p-card p-rules">{data.rules.map((r) => <li key={r}>{r}</li>)}</ol>
            {data.players.length > 0 && (
              <>
                <div className="p-section"><strong>Online now</strong></div>
                <div className="p-list">{data.players.map((p) => <Row key={p.name} icon={<Avatar name={p.name} size={28} />} title={p.name} subtitle={p.client === 'enhanced' ? 'Enhanced client' : 'Vanilla client'} />)}</div>
              </>
            )}
          </>
        )}
      </Body>
    </>
  );
}

export function Notifications() {
  const { backend } = usePhone();
  const { data, error } = useView<{ notifications: { id: string; kind: string; title: string; body: string; created_at: number; read_at: number | null }[] }>('notifications');
  useEffect(() => {
    if (data?.notifications.some((n) => !n.read_at)) void backend.action('notifications.read').catch(() => {});
  }, [backend, data]);
  return (
    <>
      <AppHeader title="Notifications" />
      <Body loading={!data} error={error}>
        {data?.notifications.length === 0 && <Empty><BellOff size={20} /> Nothing yet.</Empty>}
        <div className="p-list">
          {data?.notifications.map((n) => (
            <div key={n.id} className={`p-card p-notice ${n.read_at ? '' : 'unread'}`}><strong>{n.title}</strong><span>{n.body}</span><time>{timeAgo(n.created_at)}</time></div>
          ))}
        </div>
      </Body>
    </>
  );
}

type SettingsData = {
  phone: { wallpaper: string; theme: string; notifications: boolean; sound: boolean; appOrder: string[]; hiddenApps: string[]; privacy: string };
  wallpapers: string[]; apps: { id: PhoneAppId; label: string }[];
};

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="p-toggle">
      <span>{label}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <i aria-hidden="true" />
    </label>
  );
}

export function Settings() {
  const { run } = usePhone();
  const { data, error } = useView<SettingsData>('settings');
  const save = (patch: Record<string, unknown>) => void run('settings.phone', patch);
  const order = data ? [...data.apps].sort((a, b) => {
    const i = (id: string) => { const n = data.phone.appOrder.indexOf(id); return n === -1 ? 100 : n; };
    return i(a.id) - i(b.id);
  }) : [];
  const move = (index: number, delta: number) => {
    const ids = order.map((a) => a.id);
    [ids[index], ids[index + delta]] = [ids[index + delta], ids[index]];
    save({ appOrder: ids });
  };
  return (
    <>
      <AppHeader title="Settings" />
      <Body loading={!data} error={error}>
        {data && (
          <>
            <div className="p-section"><strong>Wallpaper</strong></div>
            <div className="p-wallpapers">
              {data.wallpapers.map((w) => (
                <button key={w} type="button" className={`wall-${w} ${data.phone.wallpaper === w ? 'active' : ''}`} onClick={() => save({ wallpaper: w })} aria-pressed={data.phone.wallpaper === w}>{w}</button>
              ))}
            </div>
            <div className="p-card p-form">
              <Toggle label="Dark mode" checked={data.phone.theme === 'dark'} onChange={(v) => save({ theme: v ? 'dark' : 'light' })} />
              <Toggle label="Notifications" checked={data.phone.notifications} onChange={(v) => save({ notifications: v })} />
              <Toggle label="Sounds" checked={data.phone.sound} onChange={(v) => save({ sound: v })} />
              <label>Who can message me
                <select value={data.phone.privacy} onChange={(e) => save({ privacy: e.target.value })}><option value="everyone">Everyone</option><option value="contacts">Contacts only</option></select>
              </label>
            </div>
            <div className="p-section"><strong>Arrange apps</strong></div>
            <div className="p-list">
              {order.map((app, index) => {
                const hidden = data.phone.hiddenApps.includes(app.id);
                return (
                  <Row
                    key={app.id}
                    icon={<AppIcon id={app.id} size={30} />}
                    title={app.label}
                    right={(
                      <span className="p-actions">
                        <button type="button" className="p-icon-btn" aria-label={`Move ${app.label} up`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={14} /></button>
                        <button type="button" className="p-icon-btn" aria-label={`Move ${app.label} down`} disabled={index === order.length - 1} onClick={() => move(index, 1)}><ArrowDown size={14} /></button>
                        {app.id !== 'settings' && (
                          <button type="button" className="p-icon-btn" aria-label={`${hidden ? 'Show' : 'Hide'} ${app.label}`} onClick={() => save({ hiddenApps: hidden ? data.phone.hiddenApps.filter((h) => h !== app.id) : [...data.phone.hiddenApps, app.id] })}>
                            {hidden ? <EyeOff size={14} /> : <Eye size={14} />}
                          </button>
                        )}
                      </span>
                    )}
                  />
                );
              })}
            </div>
          </>
        )}
      </Body>
    </>
  );
}
