import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { buildApp, createContext } from '../src/app.ts';
import { loadConfig, type Config } from '../src/config.ts';
import { openDb } from '../src/db/index.ts';
import { createAccount } from '../src/modules/identity.ts';
import type { Role } from '@thamburaan/shared/roles';

process.env.THB_SKIP_ENV_FILE = '1';
export const SERVER_KEY = 'test-server-key-0123456789abcdef';

const POSTGRES = process.env.TEST_DATABASE_URL;

/**
 * A database that can be reopened: SQLite file by default, or a fresh PostgreSQL database when
 * TEST_DATABASE_URL points at a server where the user may CREATE DATABASE.
 */
export async function freshDatabase(dir: string) {
  if (!POSTGRES) return { url: `sqlite:${join(dir, 'db.sqlite')}`, drop: async () => {} };
  const name = `thb_test_${randomUUID().replaceAll('-', '')}`;
  const admin = openDb(POSTGRES);
  await admin.exec(`CREATE DATABASE ${name}`);
  await admin.close();
  const url = new URL(POSTGRES);
  url.pathname = `/${name}`;
  return {
    url: url.toString(),
    drop: async () => {
      const a = openDb(POSTGRES);
      await a.exec(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      await a.close();
    },
  };
}

export async function testServer(overrides: Partial<Config> = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'thb-test-'));
  const database = overrides.databaseUrl ? undefined : await freshDatabase(dir);
  const config = loadConfig({
    env: 'test', logLevel: 'silent', serverApiKey: SERVER_KEY,
    databaseUrl: database?.url, backupsDir: join(dir, 'backups'), packsDir: join(dir, 'packs'), ...overrides,
  });
  const ctx = await createContext(config);
  const app = await buildApp(ctx);

  type Options = { token?: string; server?: boolean; cookie?: string; headers?: Record<string, string>; ip?: string };
  async function request(method: string, url: string, body?: unknown, options: Options = {}) {
    const headers: Record<string, string> = { ...options.headers };
    if (options.token) headers.authorization = `Bearer ${options.token}`;
    if (options.server) headers['x-server-key'] = SERVER_KEY;
    if (options.cookie) headers.cookie = options.cookie;
    const response = await app.inject({ method: method as 'GET', url, payload: body as object, headers, remoteAddress: options.ip ?? '10.0.0.1' });
    let json: any;
    try { json = response.json(); } catch { json = response.body; }
    return { status: response.statusCode, body: json, headers: response.headers };
  }
  const ok = async (method: string, url: string, body?: unknown, options: Options = {}) => {
    const result = await request(method, url, body, options);
    assert.equal(result.status, 200, `${method} ${url} -> ${result.status} ${JSON.stringify(result.body)}`);
    return result.body;
  };

  /** A signed-in account using the enhanced-client style bearer token. */
  async function account(username: string, role: Role = 'player') {
    const password = 'correct-horse-battery';
    const created = await createAccount(ctx, username, password, role);
    const login = await ok('POST', '/api/auth/login', { username, password, kind: 'client' }, { ip: `10.0.${Math.floor(Math.random() * 250)}.9` });
    return { id: created.id, username, password, token: login.token as string, recoveryCodes: created.recoveryCodes };
  }
  /** Account with a character. */
  async function citizen(username: string, first: string, last: string) {
    const a = await account(username);
    const character = await ok('POST', '/api/characters', { firstName: first, lastName: last }, { token: a.token });
    return { ...a, characterId: character.id as string };
  }
  /** Links a Minecraft identity through the real code + join flow and leaves it authenticated in game. */
  async function inGame(a: { token: string }, name: string) {
    const uuid = randomUUID();
    const first = await ok('POST', '/api/game/join', { uuid, name, ip: '127.0.0.1' }, { server: true });
    assert.equal(first.status, 'unlinked');
    await ok('POST', '/api/me/link', { code: first.code }, { token: a.token });
    const second = await ok('POST', '/api/game/redeem', { uuid, ip: '127.0.0.1' }, { server: true });
    assert.equal(second.authenticated, true);
    return uuid;
  }

  return {
    app, ctx, dir, request, ok, account, citizen, inGame,
    async close() {
      await app.close();
      await ctx.db.close();
      await database?.drop();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
export type TestServer = Awaited<ReturnType<typeof testServer>>;
