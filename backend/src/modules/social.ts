import { badRequest, notFound, tooMany } from '../lib/errors.ts';
import { monotonicNow, newId } from '../lib/util.ts';
import type { Ctx } from './context.ts';
import { progressMissions } from './missions.ts';
import { notify } from './notifications.ts';
import { nameOf } from './communication.ts';

export async function feed(ctx: Ctx, characterId: string) {
  const posts = await ctx.db.all(
    `SELECT p.id, p.body, p.source, p.created_at, p.author_id, c.first_name, c.last_name,
       (SELECT COUNT(*) FROM reactions r WHERE r.post_id = p.id) AS reactions,
       (SELECT kind FROM reactions r WHERE r.post_id = p.id AND r.character_id = ?) AS mine,
       (SELECT COUNT(*) FROM comments k WHERE k.post_id = p.id) AS comments
     FROM posts p JOIN characters c ON c.id = p.author_id WHERE p.deleted_at IS NULL ORDER BY p.created_at DESC LIMIT 30`,
    [characterId],
  );
  return Promise.all(posts.map(async (p) => {
    const replies = await ctx.db.all(
      `SELECT k.id, k.body, k.created_at, c.first_name, c.last_name FROM comments k JOIN characters c ON c.id = k.author_id
       WHERE k.post_id = ? ORDER BY k.created_at DESC LIMIT 3`,
      [p.id],
    );
    return {
      id: p.id, body: p.body, source: p.source, at: p.created_at, author: `${p.first_name} ${p.last_name}`, mine: p.author_id === characterId,
      reactions: p.reactions, myReaction: p.mine ?? null, commentCount: p.comments,
      comments: replies.reverse().map((k) => ({ id: k.id, body: k.body, author: `${k.first_name} ${k.last_name}`, at: k.created_at })),
    };
  }));
}

export async function createPost(ctx: Ctx, characterId: string, body: string, source: 'feed' | 'twt' = 'feed') {
  const text = body.trim();
  if (!text || text.length > 280) throw badRequest('Posts are 1-280 characters.');
  if (!ctx.limiter.take(`post:${characterId}`, 5, 60_000)) throw tooMany('Slow down before posting again.');
  const id = newId();
  await ctx.db.run('INSERT INTO posts (id, author_id, body, source, created_at) VALUES (?,?,?,?,?)', [id, characterId, text, source, monotonicNow()]);
  await progressMissions(ctx, characterId, 'post_created');
  return { id };
}

async function livePost(ctx: Ctx, postId: string) {
  const post = await ctx.db.get('SELECT id, author_id FROM posts WHERE id = ? AND deleted_at IS NULL', [postId]);
  if (!post) throw notFound('Post not found.');
  return post;
}

export async function comment(ctx: Ctx, characterId: string, postId: string, body: string) {
  const text = body.trim();
  if (!text || text.length > 200) throw badRequest('Comments are 1-200 characters.');
  if (!ctx.limiter.take(`comment:${characterId}`, 10, 60_000)) throw tooMany('Slow down before commenting again.');
  const post = await livePost(ctx, postId);
  await ctx.db.run('INSERT INTO comments (id, post_id, author_id, body, created_at) VALUES (?,?,?,?,?)', [newId(), postId, characterId, text, monotonicNow()]);
  if (post.author_id !== characterId) await notify(ctx, post.author_id, 'social', 'New comment', `${await nameOf(ctx, characterId)}: ${text}`);
}

export async function react(ctx: Ctx, characterId: string, postId: string, kind: 'like' | 'love' | 'laugh' | 'wow') {
  await livePost(ctx, postId);
  const current = await ctx.db.get('SELECT kind FROM reactions WHERE post_id = ? AND character_id = ?', [postId, characterId]);
  if (current?.kind === kind) {
    await ctx.db.run('DELETE FROM reactions WHERE post_id = ? AND character_id = ?', [postId, characterId]);
    return { reaction: null };
  }
  await ctx.db.run(
    'INSERT INTO reactions (post_id, character_id, kind, created_at) VALUES (?,?,?,?) ON CONFLICT (post_id, character_id) DO UPDATE SET kind = excluded.kind',
    [postId, characterId, kind, Date.now()],
  );
  return { reaction: kind };
}

export async function deletePost(ctx: Ctx, characterId: string, postId: string) {
  const result = await ctx.db.run('UPDATE posts SET deleted_at = ? WHERE id = ? AND author_id = ? AND deleted_at IS NULL', [Date.now(), postId, characterId]);
  if (result.changes !== 1) throw notFound('Post not found.');
}
