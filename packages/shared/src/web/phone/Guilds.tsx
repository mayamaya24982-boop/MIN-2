import { ArrowUp, ArrowDown, MessageCircle, Shield, UserMinus } from 'lucide-react';
import { useState } from 'react';
import { money } from '../api.ts';
import { AppHeader, Avatar, Body, ConfirmButton, Empty, Row } from './common.tsx';
import { usePhone, useView } from './context.tsx';

type Orgs = {
  organization: null | {
    name: string; tag: string; kind: string; description: string; balance: number; rank: 'owner' | 'officer' | 'member'; conversationId: string | null;
    members: { id: string; name: string; rank: 'owner' | 'officer' | 'member' }[];
  };
  invites: { id: string; name: string; tag: string; kind: string }[];
  directory: { id: string; name: string; tag: string; kind: string; members: number }[];
  creationCost: number;
};
const LEVEL = { member: 0, officer: 1, owner: 2 };

export function Guilds() {
  const { run, push } = usePhone();
  const { data, error } = useView<Orgs>('orgs');
  const [form, setForm] = useState({ name: '', tag: '', kind: 'organization', description: '' });
  const [invitee, setInvitee] = useState('');
  const [amount, setAmount] = useState('');
  const org = data?.organization;
  const value = Number(amount);
  return (
    <>
      <AppHeader title="Guilds" />
      <Body loading={!data} error={error}>
        {data?.invites.map((i) => (
          <div key={i.id} className="p-card p-item highlight">
            <strong>Invitation: [{i.tag}] {i.name}</strong>
            <div className="p-inline">
              <button type="button" className="p-btn primary" onClick={() => void run('org.respond', { inviteId: i.id, accept: true }, `Joined ${i.name}`)}>Join</button>
              <button type="button" className="p-btn" onClick={() => void run('org.respond', { inviteId: i.id, accept: false })}>Decline</button>
            </div>
          </div>
        ))}
        {org ? (
          <>
            <div className="p-card p-item">
              <header><span className="p-circle"><Shield size={16} /></span><span className="p-row-text"><strong>[{org.tag}] {org.name}</strong><small>{org.kind} · your rank: {org.rank}</small></span></header>
              {org.description && <p>{org.description}</p>}
              <div className="p-inline spread"><small>Treasury</small><strong>{money(org.balance)}</strong></div>
              <form className="p-inline" onSubmit={(e) => e.preventDefault()}>
                <input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} placeholder="Amount" aria-label="Treasury amount" />
                <button type="button" className="p-btn" disabled={!value} onClick={async () => { if (await run('org.deposit', { amount: value }, 'Deposited')) setAmount(''); }}>Deposit</button>
                {org.rank !== 'member' && <button type="button" className="p-btn" disabled={!value} onClick={async () => { if (await run('org.withdraw', { amount: value }, 'Withdrawn')) setAmount(''); }}>Withdraw</button>}
              </form>
              <div className="p-inline">
                {org.conversationId && <button type="button" className="p-btn primary" onClick={() => push('chat', { id: org.conversationId! })}><MessageCircle size={14} /> Org chat</button>}
                <ConfirmButton onConfirm={() => run('org.leave', {}, 'You left')} confirmLabel="Really leave?">Leave</ConfirmButton>
              </div>
            </div>
            {org.rank !== 'member' && (
              <form className="p-inline" onSubmit={async (e) => { e.preventDefault(); if (invitee.trim() && (await run('org.invite', { name: invitee }, 'Invitation sent'))) setInvitee(''); }}>
                <input value={invitee} onChange={(e) => setInvitee(e.target.value)} placeholder="Invite by character name" aria-label="Invite by name" />
                <button type="submit" className="p-btn">Invite</button>
              </form>
            )}
            <div className="p-section"><strong>Members</strong><small>{org.members.length}</small></div>
            <div className="p-list">
              {org.members.map((m) => (
                <Row
                  key={m.id}
                  icon={<Avatar name={m.name} size={32} />}
                  title={m.name}
                  subtitle={m.rank}
                  right={LEVEL[org.rank] > LEVEL[m.rank] ? (
                    <span className="p-actions">
                      {org.rank === 'owner' && m.rank === 'member' && <button type="button" className="p-icon-btn" aria-label={`Promote ${m.name}`} onClick={() => void run('org.rank', { characterId: m.id, rank: 'officer' })}><ArrowUp size={14} /></button>}
                      {org.rank === 'owner' && m.rank === 'officer' && (
                        <>
                          <ConfirmButton className="p-icon-btn" confirmLabel="Make owner?" onConfirm={() => run('org.rank', { characterId: m.id, rank: 'owner' })}><ArrowUp size={14} /></ConfirmButton>
                          <button type="button" className="p-icon-btn" aria-label={`Demote ${m.name}`} onClick={() => void run('org.rank', { characterId: m.id, rank: 'member' })}><ArrowDown size={14} /></button>
                        </>
                      )}
                      <ConfirmButton className="p-icon-btn" confirmLabel="Kick?" onConfirm={() => run('org.kick', { characterId: m.id }, 'Removed')}><UserMinus size={14} /></ConfirmButton>
                    </span>
                  ) : undefined}
                />
              ))}
            </div>
          </>
        ) : data && (
          <form className="p-card p-form" onSubmit={async (e) => { e.preventDefault(); await run('org.create', form, 'Organization created'); }}>
            <strong>Found your own ({money(data.creationCost)})</strong>
            <label>Name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={28} required /></label>
            <label>Tag<input value={form.tag} onChange={(e) => setForm({ ...form, tag: e.target.value.toUpperCase() })} maxLength={5} required /></label>
            <label>Type<select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}><option value="organization">Organization</option><option value="faction">Faction</option></select></label>
            <label>Description<input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={200} /></label>
            <button type="submit" className="p-btn primary">Create</button>
          </form>
        )}
        <div className="p-section"><strong>Directory</strong></div>
        <div className="p-list">
          {data?.directory.length === 0 && <Empty>No organizations yet.</Empty>}
          {data?.directory.map((o) => <Row key={o.id} icon={<Avatar name={o.tag} size={32} />} title={`[${o.tag}] ${o.name}`} subtitle={`${o.kind} · ${o.members} members`} />)}
        </div>
      </Body>
    </>
  );
}
