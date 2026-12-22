import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createContext } from '../app.ts';
import { loadConfig } from '../config.ts';
import { backupPath, createBackup, restoreBackup } from '../modules/backup.ts';

// Usage: npm run restore -w backend -- <backup-file> --confirm
const [file, ...flags] = process.argv.slice(2);
if (!file) throw new Error('Usage: npm run restore -w backend -- <backup-file> --confirm');
if (!flags.includes('--confirm')) throw new Error('Restoring replaces ALL current data. Stop the servers, then re-run with --confirm.');
const ctx = await createContext(loadConfig());
// npm runs workspace scripts from backend/; resolve paths from where the command was typed.
const local = resolve(process.env.INIT_CWD ?? '.', file);
const path = existsSync(local) ? local : backupPath(ctx, file);
const safety = await createBackup(ctx, 'prerestore');
console.log(`Safety backup of the current data: ${safety.name}`);
const result = await restoreBackup(ctx, path);
console.log(`Restored ${result.rows} rows from a backup made ${new Date(result.createdAt).toISOString()}.`);
await ctx.db.close();
