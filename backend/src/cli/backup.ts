import { createContext } from '../app.ts';
import { loadConfig } from '../config.ts';
import { createBackup } from '../modules/backup.ts';

const ctx = await createContext(loadConfig());
const result = await createBackup(ctx, 'cli');
console.log(`Backup written: ${result.name} (${result.bytes} bytes, sha256 ${result.sha256})`);
await ctx.db.close();
