import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from './index.ts';

/** Applies database/migrations/*.sql in order. Applied files are never edited or re-run. */
export async function migrate(db: Db, dir: string): Promise<string[]> {
  await db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at BIGINT NOT NULL)');
  const applied = new Map((await db.all('SELECT name, checksum FROM schema_migrations')).map((r) => [r.name, r.checksum]));
  const ran: string[] = [];
  for (const name of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    const sql = readFileSync(join(dir, name), 'utf8').replace(/\r\n/g, '\n');
    const checksum = createHash('sha256').update(sql).digest('hex');
    const previous = applied.get(name);
    if (previous) {
      if (previous !== checksum) throw new Error(`Migration ${name} was modified after being applied. Add a new migration instead.`);
      continue;
    }
    await db.tx(async () => {
      await db.exec(sql);
      await db.run('INSERT INTO schema_migrations (name, checksum, applied_at) VALUES (?, ?, ?)', [name, checksum, Date.now()]);
    });
    ran.push(name);
  }
  return ran;
}
