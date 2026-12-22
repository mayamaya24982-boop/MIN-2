import { z } from 'zod';
import { listSessions } from '../authentication/sessions.ts';
import { badRequest, notFound } from '../lib/errors.ts';
import { newId } from '../lib/util.ts';
import { audit } from './audit.ts';
import { listCharacters } from './characters.ts';
import type { Actor, Ctx } from './context.ts';
import { history } from './economy.ts';
import { linkForAccount } from './identity.ts';
import { serverStatus } from './serverstatus.ts';

export async function overview(ctx: Ctx) {
  const status = await serverStatus(ctx);
  const count = async (sql: string) => (await ctx.db.get(sql))!.n as number;
  return {
    status: { online: status.online, players: status.players, servers: status.servers.map(({ players, ...s }) => ({ ...s, playerCount: players.length })), samples: status.samples },
    stats: {
      accounts: await count('SELECT COUNT(*) AS n FROM accounts'),
      characters: await count('SELECT COUNT(*) AS n FROM characters WHERE deleted_at IS NULL'),
      linked: await count('SELECT COUNT(*) AS n FROM minecraft_links'),
      moneySupply: await count('SELECT COALESCE(SUM(w.cash + w.bank), 0) AS n FROM wallets w JOIN characters c ON c.id = w.character_id WHERE c.deleted_at IS NULL'),
      transactionsToday: await count(`SELECT COUNT(*) AS n FROM transactions WHERE created_at > ${Date.now() - 86_400_000}`),
      pendingApplications: await count("SELECT COUNT(*) AS n FROM job_applications WHERE status = 'pending'"),
    },
    events: await ctx.db.all('SELECT id, kind, message, created_at FROM events ORDER BY created_at DESC LIMIT 30'),
    alerts: await ctx.db.all("SELECT id, kind, message, created_at FROM events WHERE kind = 'alert' AND created_at > ? ORDER BY created_at DESC LIMIT 10", [Date.now() - 86_400_000]),
  };
}

export async function searchPlayers(ctx: Ctx, q: string) {
  const term = `%${q.trim().toLowerCase().replace(/[%_]/g, '')}%`;
  return ctx.db.all(
    `SELECT a.id, a.username, a.role, a.banned_until, a.muted_until, a.last_login_at, m.name AS minecraft_name,
       (SELECT COUNT(*) FROM characters c WHERE c.account_id = a.id AND c.deleted_at IS NULL) AS characters
     FROM accounts a LEFT JOIN minecraft_links m ON m.account_id = a.id
     WHERE a.username_key LIKE ? OR LOWER(COALESCE(m.name, '')) LIKE ?
        OR EXISTS (SELECT 1 FROM characters c WHERE c.account_id = a.id AND c.name_key LIKE ?)
     ORDER BY a.last_login_at DESC LIMIT 50`,
    [term, term, term],
  );
}

export async function playerProfile(ctx: Ctx, accountId: string) {
  const account = await ctx.db.get('SELECT id, username, role, banned_until, ban_reason, muted_until, mute_reason, created_at, last_login_at FROM accounts WHERE id = ?', [accountId]);
  if (!account) throw notFound('Account not found.');
  const characters = await listCharacters(ctx, accountId);
  return {
    account,
    link: (await linkForAccount(ctx, accountId)) ?? null,
    characters,
    transactions: characters.length ? await history(ctx, characters.find((c) => c.active)?.id ?? characters[0].id, 20) : [],
    moderation: await ctx.db.all('SELECT id, action, reason, duration_minutes, created_by, created_at FROM moderation_actions WHERE account_id = ? ORDER BY created_at DESC LIMIT 30', [accountId]),
    sessions: await listSessions(ctx.db, accountId),
    chat: await ctx.db.all('SELECT channel, message, blocked_reason, created_at FROM chat_log WHERE account_id = ? ORDER BY created_at DESC LIMIT 30', [accountId]),
  };
}

export async function economyOverview(ctx: Ctx) {
  return {
    transactions: await ctx.db.all(
      `SELECT t.id, t.kind, t.amount, t.memo, t.created_at, f.first_name || ' ' || f.last_name AS from_name, r.first_name || ' ' || r.last_name AS to_name
       FROM transactions t LEFT JOIN characters f ON f.id = t.from_character_id LEFT JOIN characters r ON r.id = t.to_character_id
       ORDER BY t.created_at DESC LIMIT 100`,
    ),
    richest: await ctx.db.all(
      `SELECT c.id, c.first_name || ' ' || c.last_name AS name, w.cash, w.bank FROM wallets w JOIN characters c ON c.id = w.character_id
       WHERE c.deleted_at IS NULL ORDER BY w.cash + w.bank DESC LIMIT 10`,
    ),
    jobs: await ctx.db.all('SELECT * FROM jobs ORDER BY name'),
    shop: await ctx.db.all('SELECT * FROM shop_items ORDER BY name'),
    properties: await ctx.db.all('SELECT p.*, c.first_name || \' \' || c.last_name AS owner FROM properties p LEFT JOIN characters c ON c.id = p.owner_character_id ORDER BY p.name'),
    missions: await ctx.db.all('SELECT * FROM missions ORDER BY title'),
  };
}

// ------------------------------------------------------------------ Content editing (jobs, shop, properties, missions)

const slug = z.string().regex(/^[a-z0-9-]{2,40}$/, 'Use lowercase letters, numbers and dashes.');
const money = z.number().int().min(0).max(1_000_000_000);
const flag = z.union([z.boolean(), z.literal(0), z.literal(1)]).transform((v) => (v ? 1 : 0));

export const CONTENT = {
  jobs: z.object({ name: z.string().min(2).max(40), description: z.string().max(200), salary: money, max_slots: z.number().int().min(0).max(1000), requires_approval: flag, enabled: flag }),
  shop: z.object({ name: z.string().min(2).max(40), description: z.string().max(200), price: money, material: z.string().regex(/^[A-Z0-9_]{2,64}$/), quantity: z.number().int().min(1).max(64), enabled: flag }),
  properties: z.object({ name: z.string().min(2).max(40), description: z.string().max(200), location: z.string().max(60), price: money, enabled: flag }),
  missions: z.object({ title: z.string().min(2).max(40), description: z.string().max(200), objective: z.enum(['message_sent', 'transfer_made', 'job_joined', 'post_created', 'item_purchased', 'playtime_minute']), target: z.number().int().min(1).max(100_000), reward_cash: money, reward_xp: money, enabled: flag }),
} as const;
export type ContentKind = keyof typeof CONTENT;
const TABLES: Record<ContentKind, string> = { jobs: 'jobs', shop: 'shop_items', properties: 'properties', missions: 'missions' };

export async function saveContent(ctx: Ctx, actor: Actor, kind: ContentKind, id: string, input: unknown) {
  if (!Object.hasOwn(CONTENT, kind)) throw notFound('Unknown content type.');
  if (!slug.safeParse(id).success) throw badRequest('IDs use lowercase letters, numbers and dashes.');
  const data = CONTENT[kind].parse(input) as Record<string, unknown>;
  const columns = Object.keys(data);
  await ctx.db.run(
    `INSERT INTO ${TABLES[kind]} (id, ${columns.join(', ')}) VALUES (?, ${columns.map(() => '?').join(', ')})
     ON CONFLICT (id) DO UPDATE SET ${columns.map((c) => `${c} = excluded.${c}`).join(', ')}`,
    [id, ...columns.map((c) => data[c])],
  );
  await audit(ctx, actor, `content.${kind}.saved`, id, data);
}

export async function setAnnouncement(ctx: Ctx, actor: Actor, title: string, body: string) {
  const id = newId();
  await ctx.db.run('INSERT INTO announcements (id, title, body, created_at, created_by) VALUES (?,?,?,?,?)', [id, title, body, Date.now(), actor.name]);
  await audit(ctx, actor, 'announcement.created', id, { title });
  ctx.bus.emit('announcement', { id, title, body }, { server: true, broadcast: true });
  return { id };
}

export async function deleteAnnouncement(ctx: Ctx, actor: Actor, id: string) {
  const result = await ctx.db.run('DELETE FROM announcements WHERE id = ?', [id]);
  if (!result.changes) throw notFound('Announcement not found.');
  await audit(ctx, actor, 'announcement.deleted', id);
}

export const auditLog = (ctx: Ctx, limit = 100) => ctx.db.all('SELECT id, actor_name, action, target, details_json, ip, created_at FROM audit_log ORDER BY created_at DESC LIMIT ?', [limit]);
export const chatLog = (ctx: Ctx, limit = 100) => ctx.db.all('SELECT id, uuid, character_name, channel, message, blocked_reason, created_at FROM chat_log ORDER BY created_at DESC LIMIT ?', [limit]);
