import { monotonicNow, newId } from '../lib/util.ts';
import type { Ctx } from './context.ts';

/** Stored notification plus a real-time push to the game server and the owner's web sessions. */
export async function notify(ctx: Ctx, characterId: string, kind: string, title: string, body: string) {
  const id = newId();
  const createdAt = monotonicNow();
  await ctx.db.run('INSERT INTO notifications (id, character_id, kind, title, body, created_at) VALUES (?,?,?,?,?,?)', [id, characterId, kind, title, body.slice(0, 200), createdAt]);
  const owner = await ctx.db.get('SELECT c.account_id, m.uuid FROM characters c LEFT JOIN minecraft_links m ON m.account_id = c.account_id WHERE c.id = ?', [characterId]);
  ctx.bus.emit('notification', { id, characterId, uuid: owner?.uuid ?? null, kind, title, body: body.slice(0, 200), createdAt }, { server: true, characters: [characterId] });
}

export const listNotifications = (ctx: Ctx, characterId: string) =>
  ctx.db.all('SELECT id, kind, title, body, created_at, read_at FROM notifications WHERE character_id = ? ORDER BY created_at DESC LIMIT 40', [characterId]);

export const unreadNotifications = async (ctx: Ctx, characterId: string) =>
  (await ctx.db.get('SELECT COUNT(*) AS n FROM notifications WHERE character_id = ? AND read_at IS NULL', [characterId]))!.n as number;

export const markNotificationsRead = (ctx: Ctx, characterId: string) =>
  ctx.db.run('UPDATE notifications SET read_at = ? WHERE character_id = ? AND read_at IS NULL', [Date.now(), characterId]);
