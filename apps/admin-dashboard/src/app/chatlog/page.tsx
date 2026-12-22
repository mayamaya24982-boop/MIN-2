'use client';
import { useState } from 'react';
import { api, dateTime, useLoad } from '@thamburaan/shared/web';
import { Loading, PageHeader, Table } from '../../components/common';

type Entry = { id: string; character_name: string; channel: string; message: string; blocked_reason: string | null; created_at: number };

export default function ChatLogPage() {
  const { data, error } = useLoad(() => api<{ entries: Entry[] }>('/api/admin/chatlog'), [], 5000);
  const [filter, setFilter] = useState('');
  const [blockedOnly, setBlockedOnly] = useState(false);
  if (!data) return <Loading error={error} />;
  const f = filter.toLowerCase();
  const rows = data.entries.filter((e) => (!blockedOnly || e.blocked_reason) && (!f || `${e.character_name} ${e.message} ${e.channel}`.toLowerCase().includes(f)));
  return (
    <>
      <PageHeader title="Chat log" subtitle="Last 200 messages. Kept for 30 days.">
        <label className="row small"><input type="checkbox" checked={blockedOnly} onChange={(e) => setBlockedOnly(e.target.checked)} /> Blocked only</label>
        <input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter…" aria-label="Filter chat" />
      </PageHeader>
      <section className="card">
        <Table head={['Time', 'Channel', 'Character', 'Message', 'Result']} rows={rows.map((e) => ({ key: e.id, className: e.blocked_reason ? 'flagged' : '', cells: [dateTime(e.created_at), <span key="c" className="badge">{e.channel}</span>, e.character_name, e.message, e.blocked_reason ?? 'Sent'] }))} />
      </section>
    </>
  );
}
