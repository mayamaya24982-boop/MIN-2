'use client';
import { useState } from 'react';
import { api, dateTime, useLoad } from '@thamburaan/shared/web';
import { Loading, PageHeader, Table } from '../../components/common';

type Entry = { id: string; actor_name: string; action: string; target: string; details_json: string; ip: string | null; created_at: number };

export default function AuditPage() {
  const { data, error } = useLoad(() => api<{ entries: Entry[] }>('/api/admin/audit'), [], 15_000);
  const [filter, setFilter] = useState('');
  if (!data) return <Loading error={error} />;
  const f = filter.toLowerCase();
  return (
    <>
      <PageHeader title="Audit log" subtitle="Append-only record of staff and security actions.">
        <input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter…" aria-label="Filter audit log" />
      </PageHeader>
      <section className="card">
        <Table
          head={['Time', 'Who', 'Action', 'Target', 'Details']}
          rows={data.entries.filter((e) => !f || `${e.actor_name} ${e.action} ${e.target}`.toLowerCase().includes(f)).map((e) => ({ key: e.id, cells: [dateTime(e.created_at), e.actor_name, <code key="a">{e.action}</code>, <span key="t" className="mono small">{e.target}</span>, <span key="d" className="mono small clamp">{e.details_json}</span>] }))}
        />
      </section>
    </>
  );
}
