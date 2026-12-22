import { buildApp, createContext } from './app.ts';
import { loadConfig } from './config.ts';
import { cleanupExpired, gameplayTick } from './modules/serverstatus.ts';

const config = loadConfig();
const ctx = await createContext(config);
const app = await buildApp(ctx);

const tick = setInterval(() => void gameplayTick(ctx).catch((error) => app.log.error(error, 'gameplay tick failed')), 60_000);
const cleanup = setInterval(() => void cleanupExpired(ctx).catch((error) => app.log.error(error, 'cleanup failed')), 3_600_000);

let closing = false;
async function shutdown(signal: string) {
  if (closing) return;
  closing = true;
  app.log.info(`${signal}: shutting down`);
  clearInterval(tick);
  clearInterval(cleanup);
  await app.close();
  await ctx.db.close();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

await app.listen({ host: config.host, port: config.port });
const owners = await ctx.db.get("SELECT COUNT(*) AS n FROM accounts WHERE role = 'owner'");
if (!owners!.n) console.warn('No owner account yet. Create one with: npm run create-owner -w backend');
