'use client';
import { useState, type FormEvent } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { api, dateTime, money, useLoad } from '@thamburaan/shared/web';
import { Loading, Modal, PageHeader, Table, useAction, useMe } from '../../components/common';

type Row = Record<string, any>;
type Data = { transactions: Row[]; richest: Row[]; jobs: Row[]; shop: Row[]; properties: Row[]; missions: Row[] };
type Kind = 'jobs' | 'shop' | 'properties' | 'missions';
type FieldDef = { key: string; label: string; type: 'text' | 'number' | 'bool' | 'select'; options?: string[]; def: string | number | boolean };

const OBJECTIVES = ['message_sent', 'transfer_made', 'job_joined', 'post_created', 'item_purchased', 'playtime_minute'];
const name = (def = ''): FieldDef => ({ key: 'name', label: 'Name', type: 'text', def });
const desc: FieldDef = { key: 'description', label: 'Description', type: 'text', def: '' };
const enabled: FieldDef = { key: 'enabled', label: 'Enabled', type: 'bool', def: true };
const FIELDS: Record<Kind, FieldDef[]> = {
  jobs: [name(), desc, { key: 'salary', label: 'Salary per pay', type: 'number', def: 100 }, { key: 'max_slots', label: 'Max slots', type: 'number', def: 10 }, { key: 'requires_approval', label: 'Needs approval', type: 'bool', def: false }, enabled],
  shop: [name(), desc, { key: 'price', label: 'Price', type: 'number', def: 100 }, { key: 'material', label: 'Minecraft material', type: 'text', def: 'BREAD' }, { key: 'quantity', label: 'Quantity (1-64)', type: 'number', def: 1 }, enabled],
  properties: [name(), desc, { key: 'location', label: 'Location', type: 'text', def: '' }, { key: 'price', label: 'Price', type: 'number', def: 5000 }, enabled],
  missions: [{ key: 'title', label: 'Title', type: 'text', def: '' }, desc, { key: 'objective', label: 'Objective', type: 'select', options: OBJECTIVES, def: 'message_sent' }, { key: 'target', label: 'Target', type: 'number', def: 1 }, { key: 'reward_cash', label: 'Cash reward', type: 'number', def: 50 }, { key: 'reward_xp', label: 'XP reward', type: 'number', def: 25 }, enabled],
};
const LABEL: Record<Kind, string> = { jobs: 'Jobs', shop: 'Shop items', properties: 'Properties', missions: 'Missions' };

function Editor({ kind, row, onClose, onSaved }: { kind: Kind; row: Row | null; onClose: () => void; onSaved: () => void }) {
  const run = useAction();
  const [id, setId] = useState<string>(row?.id ?? '');
  const [form, setForm] = useState<Row>(() => Object.fromEntries(FIELDS[kind].map((f) => [f.key, f.type === 'bool' ? !!(row ? row[f.key] : f.def) : row ? row[f.key] : f.def])));
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const body = Object.fromEntries(FIELDS[kind].map((f) => [f.key, f.type === 'number' ? Number(form[f.key]) : form[f.key]]));
    if (await run(() => api(`/api/admin/content/${kind}/${id}`, { method: 'PUT', body }), 'Saved')) { onSaved(); onClose(); }
  };
  return (
    <Modal title={row ? `Edit ${row.name ?? row.title}` : `New ${LABEL[kind].toLowerCase().replace(/s$/, '')}`} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        {!row && <label className="label">ID (lowercase, dashes)<input value={id} onChange={(e) => setId(e.target.value.toLowerCase())} pattern="[a-z0-9\-]{2,40}" required /></label>}
        {FIELDS[kind].map((f) => f.type === 'bool' ? (
          <label key={f.key} className="row small"><input type="checkbox" checked={!!form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.checked })} /> {f.label}</label>
        ) : (
          <label key={f.key} className="label">{f.label}
            {f.type === 'select' ? (
              <select value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}>{f.options!.map((o) => <option key={o} value={o}>{o.replaceAll('_', ' ')}</option>)}</select>
            ) : (
              <input type={f.type} min={f.type === 'number' ? 0 : undefined} value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} required={f.key === 'name' || f.key === 'title' || f.type === 'number'} />
            )}
          </label>
        ))}
        <button type="submit" className="btn primary">Save</button>
      </form>
    </Modal>
  );
}

export default function EconomyPage() {
  const me = useMe();
  const { data, error, reload } = useLoad(() => api<Data>('/api/admin/economy'), [], 20_000);
  const [tab, setTab] = useState<Kind>('jobs');
  const [editing, setEditing] = useState<{ row: Row | null } | null>(null);
  if (!data) return <Loading error={error} />;
  const columns: Record<Kind, [string, (r: Row) => React.ReactNode][]> = {
    jobs: [['Name', (r) => r.name], ['Salary', (r) => money(r.salary)], ['Slots', (r) => r.max_slots], ['Approval', (r) => (r.requires_approval ? 'Yes' : 'No')]],
    shop: [['Name', (r) => r.name], ['Price', (r) => money(r.price)], ['Item', (r) => `${r.quantity}× ${r.material}`]],
    properties: [['Name', (r) => r.name], ['Price', (r) => money(r.price)], ['Location', (r) => r.location], ['Owner', (r) => r.owner ?? '—']],
    missions: [['Title', (r) => r.title], ['Objective', (r) => `${r.objective.replaceAll('_', ' ')} × ${r.target}`], ['Reward', (r) => `${money(r.reward_cash)} + ${r.reward_xp} XP`]],
  };
  return (
    <>
      <PageHeader title="Economy & content" subtitle="Every balance change is a recorded transaction." />
      <div className="two-col">
        <section className="card">
          <div className="card-head"><h2>Richest characters</h2></div>
          <Table head={['Character', 'Cash', 'Bank']} rows={data.richest.map((r) => ({ key: r.id, cells: [r.name, money(r.cash), money(r.bank)] }))} />
        </section>
        <section className="card">
          <div className="card-head"><h2>Latest transactions</h2></div>
          <div className="scroll">
            <Table head={['When', 'Type', 'From / to', 'Amount']} rows={data.transactions.map((t) => ({ key: t.id, cells: [dateTime(t.created_at), t.kind.replaceAll('_', ' '), `${t.from_name ?? 'System'} › ${t.to_name ?? 'System'}`, money(t.amount)] }))} />
          </div>
        </section>
      </div>
      <section className="card">
        <div className="card-head">
          <div className="tabs" role="tablist">
            {(Object.keys(FIELDS) as Kind[]).map((k) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{LABEL[k]}</button>)}
          </div>
          {me.can('content.manage') && <button type="button" className="btn small primary" onClick={() => setEditing({ row: null })}><Plus size={14} /> New</button>}
        </div>
        <Table
          head={[...columns[tab].map(([h]) => h), 'Status', '']}
          rows={data[tab].map((r) => ({
            key: r.id,
            cells: [
              ...columns[tab].map(([, render]) => render(r)),
              r.enabled ? <span className="badge ok">Enabled</span> : <span className="badge">Disabled</span>,
              me.can('content.manage') ? <button type="button" className="btn small ghost" onClick={() => setEditing({ row: r })} aria-label={`Edit ${r.name ?? r.title}`}><Pencil size={14} /></button> : null,
            ],
          }))}
        />
      </section>
      {editing && <Editor kind={tab} row={editing.row} onClose={() => setEditing(null)} onSaved={() => void reload()} />}
    </>
  );
}
