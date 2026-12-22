import { LogOut, SendHorizontal, UserPlus, UsersRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { clockTime, timeAgo } from '../api.ts';
import { AppHeader, Avatar, Body, ConfirmButton, Empty, Row, Tabs } from './common.tsx';
import { usePhone, useView } from './context.tsx';

type Conversation = { id: string; kind: string; title: string; unread: number; online: boolean; lastMessage: { body: string; at: number; mine: boolean } | null };
type Contact = { id: string; name: string; online: boolean };

export function Messages() {
  const { push } = usePhone();
  const { data, error } = useView<{ conversations: Conversation[] }>('messages');
  const [tab, setTab] = useState<'all' | 'direct' | 'group'>('all');
  const list = data?.conversations.filter((c) => tab === 'all' || (tab === 'direct' ? c.kind === 'direct' : c.kind !== 'direct')) ?? [];
  return (
    <>
      <AppHeader title="ThamChat" right={<button type="button" className="p-icon-btn" onClick={() => push('newchat')} aria-label="New chat"><UserPlus size={18} /></button>} />
      <Tabs tabs={[['all', 'All'], ['direct', 'Private'], ['group', 'Groups']]} value={tab} onChange={setTab} />
      <Body loading={!data} error={error}>
        {list.length === 0 ? (
          <Empty>No conversations yet.<button type="button" className="p-btn" onClick={() => push('newchat')}>Start one</button></Empty>
        ) : (
          <div className="p-list">
            {list.map((c) => (
              <Row
                key={c.id}
                icon={<Avatar name={c.title} online={c.kind === 'direct' ? c.online : undefined} />}
                title={c.title}
                subtitle={c.lastMessage ? `${c.lastMessage.mine ? 'You: ' : ''}${c.lastMessage.body}` : c.kind === 'org' ? 'Organization chat' : 'No messages yet'}
                right={<>{c.lastMessage && <small>{timeAgo(c.lastMessage.at)}</small>}{c.unread > 0 && <em className="p-badge static">{c.unread}</em>}</>}
                onClick={() => push('chat', { id: c.id })}
              />
            ))}
          </div>
        )}
      </Body>
    </>
  );
}

type ChatData = { id: string; kind: string; title: string; members: { id: string; name: string }[]; messages: { id: string; body: string; mine: boolean; sender: string; at: number }[] };

export function Chat({ params }: { params: Record<string, string> }) {
  const { run, pop } = usePhone();
  const { data, error } = useView<ChatData>('conversation', { id: params.id });
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [data?.messages.length]);
  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setText('');
    if ((await run('message.send', { conversationId: params.id, body })) === undefined) setText(body);
  };
  return (
    <>
      <AppHeader
        title={data?.title ?? 'Chat'}
        subtitle={data && data.kind !== 'direct' ? `${data.members.length} members` : undefined}
        right={data?.kind === 'group' ? (
          <ConfirmButton className="p-icon-btn" confirmLabel="Leave?" onConfirm={async () => { await run('group.leave', { conversationId: params.id }, 'You left the group'); pop(); }}>
            <LogOut size={17} />
          </ConfirmButton>
        ) : undefined}
      />
      <Body loading={!data} error={error} className="p-chat">
        {data?.messages.length === 0 && <Empty>This is the start of your conversation.</Empty>}
        {data?.messages.map((m, i) => (
          <div key={m.id} className={`p-bubble ${m.mine ? 'mine' : ''}`}>
            {!m.mine && data.kind !== 'direct' && data.messages[i - 1]?.sender !== m.sender && <strong>{m.sender}</strong>}
            <span>{m.body}</span>
            <time>{clockTime(m.at)}</time>
          </div>
        ))}
        <div ref={end} />
      </Body>
      <form className="p-composer" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Message…" maxLength={500} aria-label="Message" />
        <small>{text.length}/500</small>
        <button type="submit" aria-label="Send" disabled={!text.trim()}><SendHorizontal size={18} /></button>
      </form>
    </>
  );
}

export function NewChat() {
  const { run, replace } = usePhone();
  const { data, error } = useView<{ contacts: Contact[] }>('messages');
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const open = async (body: Record<string, unknown>) => {
    const result = await run<{ conversationId: string }>('message.direct', body);
    if (result) replace('chat', { id: result.conversationId });
  };
  const createGroup = async () => {
    const result = await run<{ conversationId: string }>('group.create', { title, memberIds: picked }, 'Group created');
    if (result) replace('chat', { id: result.conversationId });
  };
  return (
    <>
      <AppHeader title="New chat" />
      <Body loading={!data} error={error}>
        <form className="p-inline" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void open({ name }); }}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Character or Minecraft name" aria-label="Name" />
          <button type="submit" className="p-btn">Chat</button>
        </form>
        <div className="p-section"><strong>Contacts</strong><small>Tick two or more for a group</small></div>
        {data?.contacts.length === 0 && <Empty>Add contacts in the People app to chat faster.</Empty>}
        <div className="p-list">
          {data?.contacts.map((c) => (
            <Row
              key={c.id}
              icon={<Avatar name={c.name} online={c.online} />}
              title={c.name}
              onClick={() => void open({ characterId: c.id })}
              right={<input type="checkbox" aria-label={`Add ${c.name} to group`} checked={picked.includes(c.id)} onClick={(e) => e.stopPropagation()} onChange={(e) => setPicked(e.target.checked ? [...picked, c.id] : picked.filter((x) => x !== c.id))} />}
            />
          ))}
        </div>
        {picked.length >= 2 && (
          <form className="p-inline" onSubmit={(e) => { e.preventDefault(); void createGroup(); }}>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Group name" maxLength={40} aria-label="Group name" />
            <button type="submit" className="p-btn"><UsersRound size={15} /> Create</button>
          </form>
        )}
      </Body>
    </>
  );
}
