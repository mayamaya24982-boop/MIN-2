import type { Role } from '@thamburaan/shared/roles';
import { assertPasswordPolicy, hashPassword, verifyDummy, verifyPassword } from '../authentication/passwords.ts';
import { ACCOUNT_COLUMNS, revokeAllSessions, type Account } from '../authentication/sessions.ts';
import { AppError, badRequest, conflict, forbidden, notFound, tooMany, unauthorized } from '../lib/errors.ts';
import { newId, randomCode, sha256 } from '../lib/util.ts';
import { audit, recordEvent } from './audit.ts';
import type { Actor, Ctx } from './context.ts';
import { getConfig } from './settings.ts';

export const USERNAME_PATTERN = /^[A-Za-z0-9_]{3,16}$/;

export async function createAccount(ctx: Ctx, username: string, password: string, role: Role = 'player') {
  if (!USERNAME_PATTERN.test(username)) throw badRequest('Usernames are 3-16 letters, numbers or underscores.', 'invalid_username');
  assertPasswordPolicy(password, username);
  const key = username.toLowerCase();
  if (await ctx.db.get('SELECT 1 AS x FROM accounts WHERE username_key = ?', [key])) throw conflict('That username is taken.', 'username_taken');
  const id = newId();
  const digest = await hashPassword(password);
  const now = Date.now();
  try {
    await ctx.db.tx(async () => {
      await ctx.db.run('INSERT INTO accounts (id, username, username_key, password_hash, role, created_at, updated_at) VALUES (?,?,?,?,?,?,?)', [id, username, key, digest, role, now, now]);
      await ctx.db.run('INSERT INTO account_state (account_id) VALUES (?)', [id]);
    });
  } catch (error) {
    if (await ctx.db.get('SELECT 1 AS x FROM accounts WHERE username_key = ?', [key])) throw conflict('That username is taken.', 'username_taken');
    throw error;
  }
  const recoveryCodes = await issueRecoveryCodes(ctx, id);
  await recordEvent(ctx, 'account', `New account ${username}`);
  return { id, username, role, recoveryCodes };
}

/** Replaces all recovery codes. Codes are shown once and stored hashed. */
export async function issueRecoveryCodes(ctx: Ctx, accountId: string): Promise<string[]> {
  const codes = Array.from({ length: 8 }, () => `${randomCode(4)}-${randomCode(4)}-${randomCode(4)}`);
  await ctx.db.tx(async () => {
    await ctx.db.run('DELETE FROM recovery_codes WHERE account_id = ?', [accountId]);
    for (const code of codes) {
      await ctx.db.run('INSERT INTO recovery_codes (id, account_id, code_hash, created_at) VALUES (?,?,?,?)', [newId(), accountId, sha256(normalizeCode(code)), Date.now()]);
    }
  });
  return codes;
}

export const normalizeCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Verifies a password with brute-force protection. Returns the account or throws. */
export async function checkLogin(ctx: Ctx, username: string, password: string, ip: string): Promise<Account> {
  const key = username.toLowerCase();
  const failKey = `fail:${key}:${ip}`;
  if (ctx.limiter.count(failKey, 15 * 60_000) >= 5) throw tooMany('Too many failed sign-ins. Try again in 15 minutes.');
  if (!ctx.limiter.take(`login:${ip}`, 30, 60_000)) throw tooMany();
  const row = await ctx.db.get('SELECT id, password_hash FROM accounts WHERE username_key = ?', [key]);
  const ok = row ? await verifyPassword(row.password_hash, password) : (await verifyDummy(password), false);
  if (!row || !ok) {
    ctx.limiter.take(failKey, 1000, 15 * 60_000);
    throw unauthorized('Invalid username or password.');
  }
  ctx.limiter.reset(failKey);
  const account = (await ctx.db.get<Account>(`SELECT ${ACCOUNT_COLUMNS} FROM accounts WHERE id = ?`, [row.id]))!;
  assertNotBanned(account);
  await ctx.db.run('UPDATE accounts SET last_login_at = ? WHERE id = ?', [Date.now(), account.id]);
  return account;
}

export function assertNotBanned(account: Pick<Account, 'banned_until' | 'ban_reason'>) {
  if (account.banned_until && account.banned_until > Date.now()) {
    const until = account.banned_until > Date.UTC(9000, 0) ? 'permanently' : `until ${new Date(account.banned_until).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
    throw new AppError(403, 'banned', `This account is banned ${until}${account.ban_reason ? `: ${account.ban_reason}` : '.'}`);
  }
}

export async function recoverAccount(ctx: Ctx, username: string, code: string, newPassword: string, ip: string) {
  if (!ctx.limiter.take(`recover:${ip}`, 5, 15 * 60_000)) throw tooMany();
  const account = await ctx.db.get('SELECT id, username FROM accounts WHERE username_key = ?', [username.toLowerCase()]);
  const invalid = () => unauthorized('That username and recovery code do not match.');
  if (!account) throw invalid();
  const row = await ctx.db.get('SELECT id FROM recovery_codes WHERE account_id = ? AND code_hash = ? AND used_at IS NULL AND (expires_at IS NULL OR expires_at > ?)', [account.id, sha256(normalizeCode(code)), Date.now()]);
  if (!row) throw invalid();
  assertPasswordPolicy(newPassword, account.username);
  const digest = await hashPassword(newPassword);
  await ctx.db.tx(async () => {
    const used = await ctx.db.run('UPDATE recovery_codes SET used_at = ? WHERE id = ? AND used_at IS NULL', [Date.now(), row.id]);
    if (used.changes !== 1) throw invalid();
    await ctx.db.run('UPDATE accounts SET password_hash = ?, updated_at = ? WHERE id = ?', [digest, Date.now(), account.id]);
    await revokeAllSessions(ctx.db, account.id);
    await audit(ctx, { id: account.id, name: account.username, ip }, 'auth.recovered', account.id);
  });
}

export async function changePassword(ctx: Ctx, accountId: string, current: string, next: string, keepSessionId: string) {
  const row = await ctx.db.get('SELECT username, password_hash FROM accounts WHERE id = ?', [accountId]);
  if (!row || !(await verifyPassword(row.password_hash, current))) throw forbidden('Your current password is incorrect.');
  assertPasswordPolicy(next, row.username);
  const digest = await hashPassword(next);
  await ctx.db.run('UPDATE accounts SET password_hash = ?, updated_at = ? WHERE id = ?', [digest, Date.now(), accountId]);
  await revokeAllSessions(ctx.db, accountId, keepSessionId);
}

// ---------------------------------------------------------------- Minecraft linking and join tickets

export async function linkForAccount(ctx: Ctx, accountId: string) {
  return ctx.db.get('SELECT uuid, name, linked_at, last_seen_at FROM minecraft_links WHERE account_id = ?', [accountId]);
}

export async function linkForUuid(ctx: Ctx, uuid: string) {
  return ctx.db.get('SELECT uuid, account_id, name, last_seen_at, last_ip FROM minecraft_links WHERE uuid = ?', [uuid]);
}

/** Returns the pending link code for an unlinked player, creating one if needed. */
export async function linkCodeFor(ctx: Ctx, uuid: string, name: string): Promise<{ code: string; expiresAt: number }> {
  const now = Date.now();
  const existing = await ctx.db.get('SELECT code, expires_at FROM link_codes WHERE uuid = ? AND expires_at > ?', [uuid, now + 60_000]);
  if (existing) return { code: existing.code, expiresAt: existing.expires_at };
  const { linkCodeMinutes } = await getConfig(ctx, 'auth');
  const code = randomCode(6);
  const expiresAt = now + linkCodeMinutes * 60_000;
  await ctx.db.tx(async () => {
    await ctx.db.run('DELETE FROM link_codes WHERE uuid = ?', [uuid]);
    await ctx.db.run('INSERT INTO link_codes (code, uuid, name, created_at, expires_at) VALUES (?,?,?,?,?)', [code, uuid, name, now, expiresAt]);
  });
  return { code, expiresAt };
}

export async function redeemLinkCode(ctx: Ctx, account: { id: string; username: string }, rawCode: string) {
  if (!ctx.limiter.take(`link:${account.id}`, 10, 15 * 60_000)) throw tooMany();
  const code = normalizeCode(rawCode);
  const row = await ctx.db.get('SELECT uuid, name FROM link_codes WHERE code = ? AND expires_at > ?', [code, Date.now()]);
  if (!row) throw badRequest('That code is invalid or expired. Join the server again to get a new one.', 'invalid_code');
  await ctx.db.tx(async () => {
    if (await linkForAccount(ctx, account.id)) throw conflict('Your account is already linked. Unlink it first.');
    if (await linkForUuid(ctx, row.uuid)) throw conflict('That Minecraft account is linked to another user.');
    await ctx.db.run('INSERT INTO minecraft_links (uuid, account_id, name, linked_at) VALUES (?,?,?,?)', [row.uuid, account.id, row.name, Date.now()]);
    await ctx.db.run('DELETE FROM link_codes WHERE uuid = ?', [row.uuid]);
    await audit(ctx, { id: account.id, name: account.username }, 'link.created', row.uuid, { minecraft: row.name });
  });
  // Entering the code from a signed-in session proves ownership, so this also authorises the waiting player.
  const ticket = await issueTicket(ctx, account.id);
  ctx.bus.emit('link.completed', { uuid: row.uuid, accountId: account.id }, { server: true, accounts: [account.id] });
  return { uuid: row.uuid as string, name: row.name as string, ticket };
}

export async function unlink(ctx: Ctx, account: { id: string; username: string }) {
  const link = await linkForAccount(ctx, account.id);
  if (!link) throw notFound('No Minecraft account is linked.');
  await ctx.db.run('DELETE FROM minecraft_links WHERE account_id = ?', [account.id]);
  await ctx.db.run('DELETE FROM join_tickets WHERE account_id = ?', [account.id]);
  await audit(ctx, { id: account.id, name: account.username }, 'link.removed', link.uuid);
  ctx.bus.emit('link.removed', { uuid: link.uuid }, { server: true });
}

/** "Play" button: a single-use ticket that lets the linked player in without typing a password in game. */
export async function issueTicket(ctx: Ctx, accountId: string) {
  const link = await linkForAccount(ctx, accountId);
  if (!link) throw conflict('Link your Minecraft account first.', 'not_linked');
  const { ticketMinutes } = await getConfig(ctx, 'auth');
  const now = Date.now();
  const expiresAt = now + ticketMinutes * 60_000;
  await ctx.db.tx(async () => {
    await ctx.db.run('DELETE FROM join_tickets WHERE uuid = ?', [link.uuid]);
    await ctx.db.run('INSERT INTO join_tickets (id, account_id, uuid, created_at, expires_at) VALUES (?,?,?,?,?)', [newId(), accountId, link.uuid, now, expiresAt]);
  });
  ctx.bus.emit('ticket.issued', { uuid: link.uuid }, { server: true });
  return { uuid: link.uuid as string, expiresAt };
}

export async function hasTicket(ctx: Ctx, uuid: string) {
  return !!(await ctx.db.get('SELECT 1 AS x FROM join_tickets WHERE uuid = ? AND consumed_at IS NULL AND expires_at > ?', [uuid, Date.now()]));
}

export async function consumeTicket(ctx: Ctx, uuid: string): Promise<boolean> {
  const result = await ctx.db.run('UPDATE join_tickets SET consumed_at = ? WHERE uuid = ? AND consumed_at IS NULL AND expires_at > ?', [Date.now(), uuid, Date.now()]);
  return result.changes > 0;
}

export async function setRole(ctx: Ctx, actor: Actor, targetId: string, role: Role) {
  const target = await ctx.db.get('SELECT username, role FROM accounts WHERE id = ?', [targetId]);
  if (!target) throw notFound('Account not found.');
  await ctx.db.run('UPDATE accounts SET role = ?, updated_at = ? WHERE id = ?', [role, Date.now(), targetId]);
  await audit(ctx, actor, 'role.changed', targetId, { from: target.role, to: role, username: target.username });
  ctx.bus.emit('account.updated', { accountId: targetId, role }, { server: true, accounts: [targetId] });
}
