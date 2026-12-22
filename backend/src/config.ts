import { existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

export type Config = {
  env: 'development' | 'production' | 'test';
  host: string;
  port: number;
  databaseUrl: string;
  serverApiKey: string;
  publicApiUrl: string;
  portalUrl: string;
  adminUrl: string;
  minecraftAddress: string;
  sessionHours: number;
  rememberDays: number;
  packsDir: string;
  backupsDir: string;
  migrationsDir: string;
  logLevel: string;
};

export function loadConfig(overrides: Partial<Config> = {}): Config {
  const envFile = resolve(ROOT, '.env');
  if (existsSync(envFile) && process.env.THB_SKIP_ENV_FILE !== '1') process.loadEnvFile(envFile);
  const e = process.env;
  const env = (e.NODE_ENV as Config['env']) || 'development';
  let serverApiKey = overrides.serverApiKey ?? e.SERVER_API_KEY ?? '';
  if (serverApiKey.length < 24) {
    if (env === 'production') throw new Error('SERVER_API_KEY (24+ chars) is required in production. Run install first.');
    serverApiKey = randomBytes(32).toString('base64url');
    if (env !== 'test') console.warn('[config] SERVER_API_KEY not set; the game server cannot connect until you run install.');
  }
  return {
    env,
    host: e.API_HOST || '0.0.0.0',
    port: Number(e.API_PORT || 8080),
    databaseUrl: e.DATABASE_URL || `sqlite:${resolve(ROOT, 'data/thamburaan.sqlite')}`,
    serverApiKey,
    publicApiUrl: (e.PUBLIC_API_URL || 'http://localhost:8080').replace(/\/$/, ''),
    portalUrl: (e.PORTAL_URL || 'http://localhost:3001').replace(/\/$/, ''),
    adminUrl: (e.ADMIN_URL || 'http://localhost:3000').replace(/\/$/, ''),
    minecraftAddress: e.MINECRAFT_ADDRESS || 'localhost:25565',
    sessionHours: Number(e.SESSION_HOURS || 12),
    rememberDays: Number(e.REMEMBER_DAYS || 30),
    packsDir: e.PACKS_DIR || resolve(ROOT, 'resource-packs/dist'),
    backupsDir: e.BACKUPS_DIR || resolve(ROOT, 'backups'),
    migrationsDir: resolve(ROOT, 'database/migrations'),
    logLevel: e.LOG_LEVEL || (env === 'test' ? 'silent' : 'info'),
    ...overrides,
  };
}
