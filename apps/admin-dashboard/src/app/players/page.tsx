'use client';
import { useState } from 'react';
import { Ban, Gavel, MicOff, Mic, ShieldCheck, UserMinus, Megaphone } from 'lucide-react';
import { api, canActOn, dateTime, money, ROLE_LABELS, ROLES, timeAgo, useLoad, type Role } from '@thamburaan/shared/web';
import { Confirm, Loading, Modal, PageHeader, Table, useAction, useMe } from '../../components/common';

type Row = { id: string; username: string; role: Role; banned_until: number | null; muted_until: number | null; last_login_at: number | null; minecraft_name: string | null; characters: number };
type Profile = {
  account: { id: string; username: string; role: Role; banned_until: number | null; ban_reason: string | null; muted_until: number | null; mute_reason: string | null; created_at: number; last_login_at: number | null };
  link: { uuid: string; name: string; linked_at: number } | null;
  characters: { id: string; name: string; level: number; job: string | null; cash: number; bank: number; active: boolean; playtimeSeconds: number }[];
  transactions: { id: string; kind: string; amount: number; memo: string; created_at: number; from_name: string | null; to_name: string | null }[];
  moderation: { id: string; action: string; reason: string; duration_minutes: number | null; created_by: string; created_at: number }[];
  sessions: { id: string; kind: string; ip: string | null; last_seen_at: number }[];
  chat: { channel: string; message: string; blocked_reason: string | null; created_at: number }[];
};

const until = (ms: number) => (ms > Date.UTC(9000, 0, 1) ? 'permanently' : `until ${dateTime(ms)}`);
const active = (ms: number | null) => !!ms && ms > Date.now();

function Adjust({ characterId, onDone }: { characterId: string; onDone: () => void }) {
  const run = useAction();
  const [form, setForm] = useState({ purse: 'bank', delta: '', reason: '' });
  return (
    <form className="row adjust" onSubmit={async (e) => { e.preventDefault(); if (await run(() => api(`/api/admin/characters/${characterId}/adjust`, { body: { ...form, delta: Number(form.delta) } }), 'Balance adjusted')) { setForm({ ...form, delta: '', reason: '' }); onDone(); } }}>
      <select value={form.purse} onChange={(e) => setForm({ ...form, purse: e.target.value })} aria-label="Purse"><option value="bank">Bank</option><option value="cash">Cash</option></select>
      <input type="number" step="1" value={form.delta} onChange={(e) => setForm({ ...form, delta: e.target.value })} placeholder="+/- amount" required aria-label="Amount" />
      <input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Reason (audited)" required minLength={3} aria-label="Reason" className="grow" />
      <button type="submit" className="btn small">Apply</button>
    </form>
  );
}

function PlayerModal({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const me = useMe();
  const run = useAction();
  const profile = useLoad(() => api<Profile>(`/api/admin/players/${id}`), [id]);
  const [reason, setReason] = useState('');
  const [minutes, setMinutes] = useState('60');
  const p = profile.data;
  if (!p) return <Modal title="Player" onClose={onClose}><Loading error={profile.error} /></Modal>;
  const manageable = p.account.id !== me.account.id && canActOn(me.account.role, p.account.role);
  const reload = () => { void profile.reload(); onChanged(); };
  const moderate = async (action: string, withMinutes = false, success = 'Done') => {
    if (await run(() => api(`/api/admin/players/${id}/moderate`, { body: { action, reason, ...(withMinutes && minutes ? { minutes: Number(minutes) } : {}) } }), success)) { setReason(''); reload(); }
  };

  return (
    <Modal title={p.account.username} onClose={onClose} wide>
      <div className="row">
        <span className="badge"><ShieldCheck size={12} /> {ROLE_LABELS[p.account.role]}</span>
        {p.link ? <span className="badge ok">Minecraft: {p.link.name}</span> : <span className="badge">Not linked</span>}
        {active(p.account.banned_until) && <span className="badge danger">Banned {until(p.account.banned_until!)} — {p.account.ban_reason}</span>}
        {active(p.account.muted_until) && <span className="badge danger">Muted {until(p.account.muted_until!)} — {p.account.mute_reason}</span>}
      </div>
      <p className="muted small">Joined {dateTime(p.account.created_at)} · last sign-in {p.account.last_login_at ? dateTime(p.account.last_login_at) : 'never'}{p.link ? ` · UUID ${p.link.uuid}` : ''}</p>

      <h3>Characters</h3>
      {p.characters.length === 0 && <p className="muted small">No characters.</p>}
      {p.characters.map((c) => (
        <div key={c.id} className="sub">
          <div className="row spread"><strong>{c.name}{c.active ? ' (active)' : ''}</strong><span className="small">Level {c.level} · {c.job ?? 'Unemployed'} · {money(c.cash)} cash · {money(c.bank)} bank</span></div>
          {me.can('economy.adjust') && <Adjust characterId={c.id} onDone={reload} />}
        </div>
      ))}

      {manageable && me.can('moderation.warn') && (
        <>
          <h3><Gavel size={15} /> Moderation</h3>
          <div className="row">
            <input className="grow" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (required, shown to the player)" aria-label="Reason" maxLength={200} />
            <input type="number" min={1} value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder="Minutes" aria-label="Duration in minutes" className="minutes" />
            <span className="muted small">minutes (blank = permanent)</span>
          </div>
          <div className="row">
            <button type="button" className="btn small" disabled={!reason.trim()} onClick={() => void moderate('warn', false, 'Warning sent')}><Megaphone size={13} /> Warn</button>
            {active(p.account.muted_until)
              ? <button type="button" className="btn small" onClick={() => void moderate('unmute', false, 'Unmuted')}><Mic size={13} /> Unmute</button>
              : <button type="button" className="btn small" disabled={!reason.trim()} onClick={() => void moderate('mute', true, 'Muted')}><MicOff size={13} /> Mute</button>}
            <Confirm disabled={!reason.trim()} onConfirm={() => void moderate('kick', false, 'Kicked')}><UserMinus size={13} /> Kick</Confirm>
            {active(p.account.banned_until)
              ? me.can('moderation.ban') && <button type="button" className="btn small" onClick={() => void moderate('unban', false, 'Unbanned')}>Unban</button>
              : <Confirm className="btn small danger" disabled={!reason.trim() || (!minutes && !me.can('moderation.ban'))} label="Confirm ban" onConfirm={() => void moderate('ban', true, 'Banned')}><Ban size={13} /> {minutes ? 'Temp ban' : 'Ban permanently'}</Confirm>}
          </div>
        </>
      )}

      {me.can('roles.manage') && p.account.id !== me.account.id && (
        <>
          <h3>Role</h3>
          <select value={p.account.role} onChange={async (e) => { if (await run(() => api(`/api/admin/players/${id}/role`, { body: { role: e.target.value } }), 'Role updated')) reload(); }} aria-label="Role">
            {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
        </>
      )}

      <div className="two-col">
        <div>
          <h3>Moderation history</h3>
          <ul className="events">
            {p.moderation.map((m) => <li key={m.id}><span className="grow"><strong>{m.action}</strong> — {m.reason || 'no reason'}<br /><span className="muted small">by {m.created_by} · {dateTime(m.created_at)}</span></span></li>)}
            {p.moderation.length === 0 && <li className="muted small">Clean record.</li>}
          </ul>
        </div>
        <div>
          <h3>Recent chat</h3>
          <ul className="events">
            {p.chat.map((c, i) => <li key={i}><span className={`grow ${c.blocked_reason ? 'danger-text' : ''}`}>[{c.channel}] {c.message}</span><time className="muted small">{timeAgo(c.created_at)}</time></li>)}
            {p.chat.length === 0 && <li className="muted small">No messages.</li>}
          </ul>
        </div>
      </div>
      <h3>Recent transactions</h3>
      <Table head={['When', 'Type', 'From', 'To', 'Amount', 'Memo']} rows={p.transactions.map((t) => ({ key: t.id, cells: [dateTime(t.created_at), t.kind, t.from_name ?? '—', t.to_name ?? '—', money(t.amount), t.memo] }))} />
      <h3>Sessions</h3>
      <Table head={['Type', 'Address', 'Last active']} rows={p.sessions.map((s) => ({ key: s.id, cells: [s.kind === 'client' ? 'Enhanced client' : 'Web', s.ip ?? 'hidden', dateTime(s.last_seen_at)] }))} />
    </Modal>
  );
}

export default function PlayersPage() {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const list = useLoad(() => api<{ players: Row[] }>(`/api/admin/players?q=${encodeURIComponent(q)}`), [q], 15_000);
  return (
    <>
      <PageHeader title="Players" subtitle="Search by account, Minecraft name or character name.">
        <input type="search" placeholder="Search players…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search players" />
      </PageHeader>
      <section className="card">
        {!list.data ? <Loading error={list.error} /> : (
          <Table
            head={['Account', 'Role', 'Minecraft', 'Characters', 'Status', 'Last sign-in']}
            empty="No matching players."
            rows={list.data.players.map((p) => ({
              key: p.id,
              onClick: () => setOpen(p.id),
              cells: [
                <strong key="u">{p.username}</strong>, ROLE_LABELS[p.role], p.minecraft_name ?? '—', p.characters,
                active(p.banned_until) ? <span className="badge danger">Banned</span> : active(p.muted_until) ? <span className="badge danger">Muted</span> : <span className="badge ok">OK</span>,
                p.last_login_at ? dateTime(p.last_login_at) : 'never',
              ],
            }))}
          />
        )}
      </section>
      {open && <PlayerModal id={open} onClose={() => setOpen(null)} onChanged={() => void list.reload()} />}
    </>
  );
}
