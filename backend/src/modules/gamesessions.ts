import { assertNotBanned, checkLogin, consumeTicket, linkCodeFor, linkForUuid } from './identity.ts';
import { ACCOUNT_COLUMNS, type Account } from '../authentication/sessions.ts';
import { forbidden, unauthorized } from '../lib/errors.ts';
import { audit, playerActor } from './audit.ts';
import type { Ctx } from './context.ts';
import { getConfig } from './settings.ts';

export type JoinResult =
  | { status: 'authenticated'; method: string }
  | { status: 'unlinked'; code: string; expiresAt: number }
  | { status: 'locked'; mode: 'limbo' | 'strict' }
  | { status: 'banned'; message: string };

const accountById = (ctx: Ctx, id: string) => ctx.db.get<Account>(`SELECT ${ACCOUNT_COLUMNS} FROM accounts WHERE id = ?`, [id]);

async function start(ctx: Ctx, uuid: string, accountId: string, ip: string, method: string, authenticatedAt = Date.now()) {
  await ctx.db.run(
    `INSERT INTO game_sessions (uuid, account_id, ip, method, authenticated_at, ended_at) VALUES (?,?,?,?,?,NULL)
     ON CONFLICT (uuid) DO UPDATE SET account_id = excluded.account_id, ip = excluded.ip, method = excluded.method, authenticated_at = excluded.authenticated_at, ended_at = NULL`,
    [uuid, accountId, ip, method, authenticatedAt],
  );
  // Every successful sign-in remembers the address for the remember-this-IP rule.
  await ctx.db.run('UPDATE minecraft_links SET last_ip = ? WHERE uuid = ?', [ip, uuid]);
  await audit(ctx, await playerActor(ctx, accountId, ip), 'game.authenticated', uuid, { method });
}

/**
 * Called by the game server when a player connects. The server runs in online mode, so the UUID is
 * verified by Mojang; this decides whether the linked website account has authorised this session.
 */
export async function join(ctx: Ctx, input: { uuid: string; name: string; ip: string }): Promise<JoinResult> {
  await ctx.db.run('UPDATE game_sessions SET ended_at = ? WHERE uuid = ? AND ended_at IS NULL', [Date.now(), input.uuid]);
  const link = await linkForUuid(ctx, input.uuid);
  if (!link) {
    const { code, expiresAt } = await linkCodeFor(ctx, input.uuid, input.name);
    return { status: 'unlinked', code, expiresAt };
  }
  const account = (await accountById(ctx, link.account_id))!;
  try {
    assertNotBanned(account);
  } catch (error) {
    return { status: 'banned', message: (error as Error).message };
  }
  await ctx.db.run('UPDATE minecraft_links SET name = ?, last_seen_at = ? WHERE uuid = ?', [input.name, Date.now(), input.uuid]);
  const { mode, rememberIpHours } = await getConfig(ctx, 'auth');
  if (await consumeTicket(ctx, input.uuid)) {
    await start(ctx, input.uuid, account.id, input.ip, 'ticket');
    return { status: 'authenticated', method: 'ticket' };
  }
  if (rememberIpHours > 0 && link.last_ip === input.ip) {
    const previous = await ctx.db.get('SELECT authenticated_at FROM game_sessions WHERE uuid = ? AND account_id = ?', [input.uuid, account.id]);
    if (previous && Date.now() - previous.authenticated_at < rememberIpHours * 3_600_000) {
      // Keep the time of the real sign-in, so rejoining does not extend the window.
      await start(ctx, input.uuid, account.id, input.ip, 'remembered-ip', previous.authenticated_at);
      return { status: 'authenticated', method: 'remembered-ip' };
    }
  }
  return { status: 'locked', mode };
}

/** A ticket issued while the player waits at the gate (portal "Play" or link code). */
export async function redeemWaiting(ctx: Ctx, uuid: string, ip: string): Promise<boolean> {
  const link = await linkForUuid(ctx, uuid);
  if (!link || !(await consumeTicket(ctx, uuid))) return false;
  const account = (await accountById(ctx, link.account_id))!;
  assertNotBanned(account);
  await start(ctx, uuid, account.id, ip, 'ticket');
  return true;
}

/** In-game /login <password> fallback (limbo mode). Uses the same brute-force protection as the website. */
export async function gameLogin(ctx: Ctx, uuid: string, password: string, ip: string) {
  if ((await getConfig(ctx, 'auth')).mode === 'strict') throw forbidden('Password login in game is disabled. Use the website.');
  const link = await linkForUuid(ctx, uuid);
  if (!link) throw unauthorized('Link your account first.');
  const { username } = (await ctx.db.get('SELECT username FROM accounts WHERE id = ?', [link.account_id]))!;
  const account = await checkLogin(ctx, username, password, ip);
  await start(ctx, uuid, account.id, ip, 'password');
}

export async function quit(ctx: Ctx, uuid: string) {
  await ctx.db.run('UPDATE game_sessions SET ended_at = ? WHERE uuid = ? AND ended_at IS NULL', [Date.now(), uuid]);
}

/** Every game API call for a player goes through here. */
export async function requireGamePlayer(ctx: Ctx, uuid: string): Promise<Account> {
  const session = await ctx.db.get('SELECT account_id FROM game_sessions WHERE uuid = ? AND ended_at IS NULL', [uuid]);
  if (!session) throw unauthorized('That player is not authenticated.');
  const account = (await accountById(ctx, session.account_id))!;
  assertNotBanned(account);
  return account;
}
