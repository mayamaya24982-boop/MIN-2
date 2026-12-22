import type { Role } from '@thamburaan/shared/roles';
import type { Db } from '../db/index.ts';
import { newId, newToken, sha256 } from '../lib/util.ts';

export type Account = {
  id: string; username: string; role: Role; banned_until: number | null; ban_reason: string | null;
  muted_until: number | null; mute_reason: string | null; created_at: number; last_login_at: number | null;
};
export type Session = { id: string; account_id: string; kind: 'web' | 'client'; remember: number; expires_at: number; created_at: number; last_seen_at: number };
export type AuthContext = { account: Account; session: Session; viaCookie: boolean };

export const ACCOUNT_COLUMNS = 'id, username, role, banned_until, ban_reason, muted_until, mute_reason, created_at, last_login_at';

export async function createSession(db: Db, accountId: string, options: { kind: 'web' | 'client'; remember: boolean; ttlMs: number; ip?: string; userAgent?: string }) {
  const token = newToken();
  const now = Date.now();
  await db.run(
    'INSERT INTO sessions (id, account_id, token_hash, kind, remember, ip, user_agent, created_at, last_seen_at, expires_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    [newId(), accountId, sha256(token), options.kind, options.remember, options.ip ?? null, (options.userAgent ?? '').slice(0, 200), now, now, now + options.ttlMs],
  );
  return { token, expiresAt: now + options.ttlMs };
}

export async function authenticateToken(db: Db, token: string): Promise<{ account: Account; session: Session } | undefined> {
  if (!token || token.length > 100) return undefined;
  const now = Date.now();
  const session = await db.get<Session>(
    'SELECT id, account_id, kind, remember, expires_at, created_at, last_seen_at FROM sessions WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ?',
    [sha256(token), now],
  );
  if (!session) return undefined;
  const account = await db.get<Account>(`SELECT ${ACCOUNT_COLUMNS} FROM accounts WHERE id = ?`, [session.account_id]);
  if (!account || (account.banned_until && account.banned_until > now)) return undefined;
  if (now - session.last_seen_at > 60_000) await db.run('UPDATE sessions SET last_seen_at = ? WHERE id = ?', [now, session.id]);
  return { account, session };
}

export const revokeSession = (db: Db, accountId: string, sessionId: string) =>
  db.run('UPDATE sessions SET revoked_at = ? WHERE id = ? AND account_id = ? AND revoked_at IS NULL', [Date.now(), sessionId, accountId]);

export const revokeAllSessions = (db: Db, accountId: string, exceptSessionId = '') =>
  db.run('UPDATE sessions SET revoked_at = ? WHERE account_id = ? AND id <> ? AND revoked_at IS NULL', [Date.now(), accountId, exceptSessionId]);

export const listSessions = (db: Db, accountId: string) =>
  db.all('SELECT id, kind, remember, ip, user_agent, created_at, last_seen_at, expires_at FROM sessions WHERE account_id = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY last_seen_at DESC', [accountId, Date.now()]);
