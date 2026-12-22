import { newId } from '../lib/util.ts';
import type { Actor, Ctx } from './context.ts';

export async function audit(ctx: Ctx, actor: Actor, action: string, target = '', details: Record<string, unknown> = {}) {
  await ctx.db.run(
    'INSERT INTO audit_log (id, actor_id, actor_name, action, target, details_json, ip, created_at) VALUES (?,?,?,?,?,?,?,?)',
    [newId(), actor.id, actor.name, action, target, JSON.stringify(details), actor.ip ?? null, Date.now()],
  );
}

/** An actor for actions a player takes on their own account. */
export async function playerActor(ctx: Ctx, accountId: string, ip?: string): Promise<Actor> {
  const row = await ctx.db.get('SELECT username FROM accounts WHERE id = ?', [accountId]);
  return { id: accountId, name: row?.username ?? accountId, ip };
}

export async function recordEvent(ctx: Ctx, kind: string, message: string) {
  await ctx.db.run('INSERT INTO events (id, kind, message, created_at) VALUES (?,?,?,?)', [newId(), kind, message.slice(0, 300), Date.now()]);
}
