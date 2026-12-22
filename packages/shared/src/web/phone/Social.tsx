import { Heart, Laugh, MessageCircle, SendHorizontal, Sparkles, ThumbsUp, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { timeAgo } from '../api.ts';
import { AppHeader, Avatar, Body, ConfirmButton, Empty } from './common.tsx';
import { usePhone, useView } from './context.tsx';

type Post = {
  id: string; body: string; source: string; at: number; author: string; mine: boolean; reactions: number; myReaction: string | null; commentCount: number;
  comments: { id: string; body: string; author: string; at: number }[];
};
const REACTIONS = [['like', ThumbsUp], ['love', Heart], ['laugh', Laugh], ['wow', Sparkles]] as const;

export function Social({ params }: { params: Record<string, string> }) {
  const { run } = usePhone();
  const { data, error } = useView<{ posts: Post[] }>('social');
  const [text, setText] = useState('');
  const [replying, setReplying] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  return (
    <>
      <AppHeader title="Buzz" />
      <Body loading={!data} error={error}>
        <form className="p-card p-post-new" onSubmit={async (e) => { e.preventDefault(); if (text.trim() && (await run('post.create', { body: text }, 'Posted'))) setText(''); }}>
          <textarea autoFocus={params.compose === '1'} value={text} onChange={(e) => setText(e.target.value)} placeholder="What's happening in the city?" maxLength={280} aria-label="New post" />
          <div><small>{text.length}/280</small><button type="submit" className="p-btn" disabled={!text.trim()}>Post</button></div>
        </form>
        {data?.posts.length === 0 && <Empty>No posts yet. Be the first!</Empty>}
        {data?.posts.map((p) => (
          <article key={p.id} className="p-card p-post">
            <header>
              <Avatar name={p.author} size={32} />
              <span className="p-row-text"><strong>{p.author}</strong><small>{timeAgo(p.at)}{p.source === 'twt' ? ' · from chat' : ''}</small></span>
              {p.mine && <ConfirmButton className="p-icon-btn" confirmLabel="Delete?" onConfirm={() => run('post.delete', { postId: p.id }, 'Deleted')}><Trash2 size={14} /></ConfirmButton>}
            </header>
            <p>{p.body}</p>
            <footer>
              {REACTIONS.map(([kind, Icon]) => (
                <button key={kind} type="button" className={p.myReaction === kind ? 'active' : ''} aria-label={kind} aria-pressed={p.myReaction === kind} onClick={() => void run('post.react', { postId: p.id, kind })}>
                  <Icon size={15} />
                </button>
              ))}
              <span>{p.reactions}</span>
              <button type="button" onClick={() => { setReplying(replying === p.id ? null : p.id); setReply(''); }}><MessageCircle size={15} /> {p.commentCount}</button>
            </footer>
            {p.comments.map((c) => <div key={c.id} className="p-comment"><strong>{c.author}</strong> {c.body}</div>)}
            {replying === p.id && (
              <form className="p-inline" onSubmit={async (e) => { e.preventDefault(); if (reply.trim() && (await run('post.comment', { postId: p.id, body: reply }))) { setReply(''); setReplying(null); } }}>
                <input autoFocus value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Write a comment…" maxLength={200} aria-label="Comment" />
                <button type="submit" className="p-btn" aria-label="Send comment"><SendHorizontal size={15} /></button>
              </form>
            )}
          </article>
        ))}
      </Body>
    </>
  );
}
