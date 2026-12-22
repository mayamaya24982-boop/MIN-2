import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { badRequest, notFound } from '../lib/errors.ts';
import type { Ctx } from './context.ts';

/** Every table in foreign-key-safe insert order. Keep in sync with database/migrations. */
export const TABLES = [
  'accounts', 'recovery_codes', 'sessions', 'minecraft_links', 'link_codes', 'join_tickets', 'game_sessions', 'characters', 'account_state',
  'wallets', 'transactions', 'jobs', 'character_jobs', 'job_applications', 'properties', 'shop_items', 'deliveries', 'contacts',
  'organizations', 'org_members', 'org_invites', 'conversations', 'conversation_members', 'messages', 'notifications', 'posts', 'comments',
  'reactions', 'missions', 'character_missions', 'moderation_actions', 'chat_log', 'ui_documents', 'ui_versions', 'player_settings',
  'server_config', 'server_status', 'events', 'audit_log', 'announcements',
] as const;

type Backup = { format: 'thamburaan-backup'; version: 1; createdAt: number; dialect: string; migrations: string[]; tables: Record<string, Record<string, unknown>[]> };

const FILE_PATTERN = /^backup-[0-9TZ-]+(-[a-z0-9]+)?\.json\.gz$/;

export async function createBackup(ctx: Ctx, label = '') {
  const tables: Backup['tables'] = {};
  // A single transaction gives a consistent snapshot.
  await ctx.db.tx(async () => {
    if (ctx.db.dialect === 'postgres') await ctx.db.exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    for (const table of TABLES) tables[table] = await ctx.db.all(`SELECT * FROM ${table}`);
  });
  const migrations = (await ctx.db.all('SELECT name FROM schema_migrations ORDER BY name')).map((r) => r.name);
  const backup: Backup = { format: 'thamburaan-backup', version: 1, createdAt: Date.now(), dialect: ctx.db.dialect, migrations, tables };
  mkdirSync(ctx.config.backupsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').replace('Z', 'Z');
  const suffix = label.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16);
  const name = `backup-${stamp}${suffix ? `-${suffix}` : ''}.json.gz`;
  const data = gzipSync(JSON.stringify(backup));
  writeFileSync(join(ctx.config.backupsDir, name), data, { flag: 'wx' });
  return { name, bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') };
}

export function listBackups(ctx: Ctx) {
  let names: string[] = [];
  try {
    names = readdirSync(ctx.config.backupsDir);
  } catch {
    return [];
  }
  return names
    .filter((n) => FILE_PATTERN.test(n))
    .map((n) => { const s = statSync(join(ctx.config.backupsDir, n)); return { name: n, bytes: s.size, createdAt: Math.round(s.mtimeMs) }; })
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function backupPath(ctx: Ctx, name: string): string {
  if (!FILE_PATTERN.test(name)) throw badRequest('Invalid backup name.');
  const path = resolve(ctx.config.backupsDir, name);
  if (!path.startsWith(resolve(ctx.config.backupsDir) + sep)) throw badRequest('Invalid backup name.');
  try {
    statSync(path);
  } catch {
    throw notFound('Backup not found.');
  }
  return path;
}

/** Replaces all data with the backup's contents. The caller should take a safety backup first. */
export async function restoreBackup(ctx: Ctx, file: string) {
  const backup = JSON.parse(gunzipSync(readFileSync(file)).toString('utf8')) as Backup;
  if (backup.format !== 'thamburaan-backup' || backup.version !== 1) throw badRequest('Not a Thamburaan backup file.');
  const applied = new Set((await ctx.db.all('SELECT name FROM schema_migrations')).map((r) => r.name));
  const missing = backup.migrations.filter((m) => !applied.has(m));
  if (missing.length) throw badRequest(`This backup was made with newer migrations: ${missing.join(', ')}`);
  let rows = 0;
  await ctx.db.tx(async () => {
    for (const table of [...TABLES].reverse()) await ctx.db.run(`DELETE FROM ${table}`);
    for (const table of TABLES) {
      const columnsSql = ctx.db.dialect === 'sqlite'
        ? (await ctx.db.all(`SELECT name FROM pragma_table_info('${table}')`)).map((r) => r.name as string)
        : (await ctx.db.all('SELECT column_name AS name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = ?', [table])).map((r) => r.name as string);
      const allowed = new Set(columnsSql);
      for (const row of backup.tables[table] ?? []) {
        const columns = Object.keys(row).filter((c) => allowed.has(c));
        if (!columns.length) continue;
        await ctx.db.run(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`, columns.map((c) => row[c]));
        rows++;
      }
    }
  });
  return { rows, createdAt: backup.createdAt };
}
