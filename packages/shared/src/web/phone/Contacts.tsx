import { MessageCircle, Send, Trash2, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { AppHeader, Avatar, Body, ConfirmButton, Empty, Row } from './common.tsx';
import { usePhone, useView } from './context.tsx';

type Person = { id: string; name: string; online: boolean };

export function Contacts() {
  const { run, replace, push } = usePhone();
  const [query, setQuery] = useState('');
  const { data, error } = useView<{ contacts: Person[]; results: Person[] }>('contacts', query.trim().length >= 2 ? { q: query.trim() } : {});
  const saved = new Set(data?.contacts.map((c) => c.id));
  const message = async (id: string) => {
    const result = await run<{ conversationId: string }>('message.direct', { characterId: id });
    if (result) replace('chat', { id: result.conversationId });
  };
  const actions = (p: Person, isContact: boolean) => (
    <span className="p-actions">
      <button type="button" className="p-icon-btn" aria-label={`Message ${p.name}`} onClick={() => void message(p.id)}><MessageCircle size={16} /></button>
      <button type="button" className="p-icon-btn" aria-label={`Send money to ${p.name}`} onClick={() => push('bank', { tab: 'send', to: p.id, name: p.name })}><Send size={15} /></button>
      {isContact ? (
        <ConfirmButton className="p-icon-btn" confirmLabel="Remove?" onConfirm={() => run('contact.remove', { characterId: p.id }, 'Contact removed')}><Trash2 size={15} /></ConfirmButton>
      ) : (
        <button type="button" className="p-icon-btn" aria-label={`Add ${p.name}`} onClick={() => void run('contact.add', { characterId: p.id }, `${p.name} added`)}><UserPlus size={16} /></button>
      )}
    </span>
  );
  return (
    <>
      <AppHeader title="People" />
      <Body loading={!data} error={error}>
        <input className="p-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search all citizens…" aria-label="Search citizens" />
        {query.trim().length >= 2 && (
          <>
            <div className="p-section"><strong>Search results</strong></div>
            <div className="p-list">
              {data?.results.length === 0 && <Empty>No citizen matches “{query}”.</Empty>}
              {data?.results.map((p) => <Row key={p.id} icon={<Avatar name={p.name} online={p.online} />} title={p.name} subtitle={p.online ? 'Online' : 'Offline'} right={actions(p, saved.has(p.id))} />)}
            </div>
          </>
        )}
        <div className="p-section"><strong>My contacts</strong><small>{data?.contacts.length ?? 0}</small></div>
        <div className="p-list">
          {data?.contacts.length === 0 && <Empty>No contacts yet. Search for someone above.</Empty>}
          {data?.contacts.map((p) => <Row key={p.id} icon={<Avatar name={p.name} online={p.online} />} title={p.name} subtitle={p.online ? 'Online' : 'Offline'} right={actions(p, true)} />)}
        </div>
      </Body>
    </>
  );
}
