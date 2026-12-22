'use client';
import { useState, type FormEvent } from 'react';
import { Send, Trash2 } from 'lucide-react';
import { api, dateTime, useLoad } from '@thamburaan/shared/web';
import { Confirm, Loading, PageHeader, useAction } from '../../components/common';

export default function AnnouncementsPage() {
  const run = useAction();
  const { data, error, reload } = useLoad(() => api<{ announcements: { id: string; title: string; body: string; created_at: number }[] }>('/api/admin/announcements'), []);
  const [form, setForm] = useState({ title: '', body: '' });
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (await run(() => api('/api/admin/announcements', { body: form }), 'Announcement sent')) { setForm({ title: '', body: '' }); await reload(); }
  };
  return (
    <>
      <PageHeader title="Announcements" subtitle="Shown in game chat, on the sign-in screen and in the phone." />
      <form className="card stack" onSubmit={send}>
        <label className="label">Title<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required minLength={2} maxLength={60} /></label>
        <label className="label">Message<textarea value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} required minLength={2} maxLength={300} /></label>
        <button type="submit" className="btn primary"><Send size={15} /> Broadcast</button>
      </form>
      {!data ? <Loading error={error} /> : (
        <div className="stack">
          {data.announcements.map((a) => (
            <div key={a.id} className="card row spread">
              <div className="grow"><strong>{a.title}</strong><p>{a.body}</p><span className="muted small">{dateTime(a.created_at)}</span></div>
              <Confirm className="btn small ghost" onConfirm={() => void run(() => api(`/api/admin/announcements/${a.id}`, { method: 'DELETE' }), 'Deleted').then(() => reload())}><Trash2 size={14} /></Confirm>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
