'use client';
import { useState, type FormEvent } from 'react';
import { KeyRound, LogOut, MonitorSmartphone } from 'lucide-react';
import { api, dateTime, useLoad } from '@thamburaan/shared/web';
import type { Me } from './types';

type Session = { id: string; kind: string; ip: string | null; user_agent: string; created_at: number; last_seen_at: number; expires_at: number };

export function Security({ me }: { me: Me }) {
  const sessions = useLoad(() => api<{ current: string; sessions: Session[] }>('/api/me/sessions'), []);
  const [form, setForm] = useState({ current: '', next: '', repeat: '' });
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [codePassword, setCodePassword] = useState('');
  const [codes, setCodes] = useState<string[]>([]);

  const change = async (e: FormEvent) => {
    e.preventDefault();
    if (form.next !== form.repeat) return setMessage({ ok: false, text: 'The new passwords do not match.' });
    try {
      await api('/api/me/password', { body: { current: form.current, next: form.next } });
      setForm({ current: '', next: '', repeat: '' });
      setMessage({ ok: true, text: 'Password changed. Other devices were signed out.' });
      await sessions.reload();
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    }
  };
  const newCodes = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await api<{ recoveryCodes: string[] }>('/api/me/recovery-codes', { body: { password: codePassword } });
      setCodes(res.recoveryCodes);
      setCodePassword('');
      setMessage(null);
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    }
  };

  return (
    <>
      {message && <div className={`alert ${message.ok ? 'ok' : 'error'}`} role="status">{message.text}</div>}
      <div className="card">
        <div className="card-head"><h2><KeyRound size={18} /> Password</h2></div>
        <form className="stack narrow" onSubmit={change}>
          <label className="label">Current password<input type="password" autoComplete="current-password" value={form.current} onChange={(e) => setForm({ ...form, current: e.target.value })} required /></label>
          <label className="label">New password<input type="password" autoComplete="new-password" value={form.next} onChange={(e) => setForm({ ...form, next: e.target.value })} required minLength={8} /></label>
          <label className="label">Repeat new password<input type="password" autoComplete="new-password" value={form.repeat} onChange={(e) => setForm({ ...form, repeat: e.target.value })} required minLength={8} /></label>
          <button type="submit" className="btn primary">Change password</button>
        </form>
      </div>
      <div className="card">
        <div className="card-head">
          <h2><MonitorSmartphone size={18} /> Signed-in devices</h2>
          <button type="button" className="btn small" onClick={async () => { await api('/api/me/sessions/revoke-others', { method: 'POST' }); await sessions.reload(); }}><LogOut size={13} /> Sign out others</button>
        </div>
        <div className="stack">
          {sessions.data?.sessions.map((s) => (
            <div key={s.id} className="row spread session">
              <div className="grow">
                <strong>{s.kind === 'client' ? 'Enhanced client' : 'Web browser'}</strong> {s.id === sessions.data!.current && <span className="badge ok">This device</span>}
                <div className="muted small">{s.ip ?? 'unknown address'} · last active {dateTime(s.last_seen_at)} · expires {dateTime(s.expires_at)}</div>
              </div>
              {s.id !== sessions.data!.current && <button type="button" className="btn small danger" onClick={async () => { await api(`/api/me/sessions/${s.id}`, { method: 'DELETE' }); await sessions.reload(); }}>Revoke</button>}
            </div>
          ))}
        </div>
      </div>
      <div className="card">
        <div className="card-head"><h2>Recovery codes</h2></div>
        <p className="muted small">Account created {dateTime(me.account.createdAt)}. Generating new codes invalidates the old ones.</p>
        <form className="row" onSubmit={newCodes}>
          <input type="password" placeholder="Your password" value={codePassword} onChange={(e) => setCodePassword(e.target.value)} required aria-label="Password" />
          <button type="submit" className="btn">Generate new codes</button>
        </form>
        {codes.length > 0 && <ul className="codes">{codes.map((c) => <li key={c}>{c}</li>)}</ul>}
      </div>
    </>
  );
}
