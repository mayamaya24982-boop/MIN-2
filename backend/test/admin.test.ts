import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { restoreBackup, backupPath, TABLES } from '../src/modules/backup.ts';
import { freshDatabase, testServer, type TestServer } from './helpers.ts';

const dir = mkdtempSync(join(tmpdir(), 'thb-persist-'));
let shared: Awaited<ReturnType<typeof freshDatabase>>;
let database: { databaseUrl: string; backupsDir: string };
let t: TestServer;
let owner: Awaited<ReturnType<TestServer['account']>>;

before(async () => {
  shared = await freshDatabase(dir);
  database = { databaseUrl: shared.url, backupsDir: join(dir, 'backups') };
  t = await testServer(database);
  owner = await t.account('owner_one', 'owner');
});
after(async () => {
  await t.close();
  await shared.drop();
  rmSync(dir, { recursive: true, force: true });
});

describe('role based access', () => {
  it('limits each role to its permissions', async () => {
    const player = await t.account('plain_player');
    const staff = await t.account('helper', 'staff');
    const mod = await t.account('mod_person', 'moderator');
    const admin = await t.account('admin_person', 'admin');
    const get = (who: { token: string }, url: string) => t.request('GET', url, undefined, { token: who.token });
    assert.equal((await get(player, '/api/admin/overview')).status, 403);
    assert.equal((await get(staff, '/api/admin/overview')).status, 200);
    assert.equal((await get(staff, '/api/admin/economy')).status, 403);
    assert.equal((await get(admin, '/api/admin/economy')).status, 200);
    assert.equal((await t.request('PUT', '/api/admin/config/economy', {}, { token: admin.token })).status, 403);
    assert.equal((await t.request('POST', `/api/admin/players/${player.id}/role`, { role: 'owner' }, { token: admin.token })).status, 403);

    const moderate = (by: { token: string }, id: string, body: object) => t.request('POST', `/api/admin/players/${id}/moderate`, body, { token: by.token });
    assert.equal((await moderate(staff, player.id, { action: 'warn', reason: 'x' })).status, 403);
    assert.equal((await moderate(mod, admin.id, { action: 'warn', reason: 'x' })).status, 403);
    assert.equal((await moderate(mod, mod.id, { action: 'warn', reason: 'x' })).status, 403);
    assert.equal((await moderate(mod, player.id, { action: 'ban', reason: 'forever' })).status, 403, 'mods can only temp-ban');
    assert.equal((await moderate(mod, player.id, { action: 'ban', reason: 'cheating', minutes: 60 })).status, 200);
    assert.equal((await get(player, '/api/me')).status, 401, 'ban revokes sessions');
    const login = await t.request('POST', '/api/auth/login', { username: player.username, password: player.password, kind: 'client' }, { ip: '10.9.9.9' });
    assert.equal(login.status, 403);
    assert.match(login.body.error.message, /cheating/);
    assert.equal((await moderate(admin, player.id, { action: 'unban', reason: '' })).status, 200);

    const audit = await t.ok('GET', '/api/admin/audit', undefined, { token: admin.token });
    assert.ok(audit.entries.some((e: any) => e.action === 'moderation.ban'));
  });
});

describe('UI studio', () => {
  it('drafts, publishes, keeps history, rolls back and survives a restart', async () => {
    const auth = { token: owner.token };
    const start = await t.ok('GET', '/api/admin/ui/hud', undefined, auth);
    assert.equal(start.publishedVersion, 1);
    assert.equal(start.published.components.hunger.anchor, 'bottom-left');

    const draft = structuredClone(start.draft);
    Object.assign(draft.components.hunger, { x: 300, width: 420, color: '#ff8800', locked: true });
    await t.ok('PUT', '/api/admin/ui/hud', { draft }, auth);
    assert.equal((await t.ok('GET', '/api/game/bootstrap', undefined, { server: true })).ui.hud.components.hunger.x, 24, 'drafts are not live');
    const bad = await t.request('PUT', '/api/admin/ui/hud', { draft: { components: { hunger: { width: 100000 } } } }, auth);
    assert.equal(bad.status, 400);
    const published = await t.ok('POST', '/api/admin/ui/hud/publish', { note: 'bigger hunger' }, auth);
    assert.equal(published.version, 2);

    // Restart the whole API against the same database.
    await t.close();
    t = await testServer(database);
    const login = await t.ok('POST', '/api/auth/login', { username: 'owner_one', password: owner.password, kind: 'client' });
    owner.token = login.token;
    const bootstrap = await t.ok('GET', '/api/game/bootstrap', undefined, { server: true });
    assert.equal(bootstrap.ui.hud.components.hunger.x, 300);
    assert.equal(bootstrap.ui.hud.components.hunger.color, '#ff8800');

    const rolled = await t.ok('POST', '/api/admin/ui/hud/rollback', { version: 1 }, { token: owner.token });
    assert.equal(rolled.version, 3);
    const now = await t.ok('GET', '/api/admin/ui/hud', undefined, { token: owner.token });
    assert.equal(now.published.components.hunger.x, 24);
    assert.equal(now.versions.length, 3);
  });

  it('applies player overrides except on locked components', async () => {
    const auth = { token: owner.token };
    const doc = (await t.ok('GET', '/api/admin/ui/hud', undefined, auth)).draft;
    doc.components.health.locked = true;
    await t.ok('PUT', '/api/admin/ui/hud', { draft: doc }, auth);
    await t.ok('POST', '/api/admin/ui/hud/publish', {}, auth);
    const p = await t.citizen('hud_player', 'Hud', 'Player');
    const uuid = await t.inGame(p, 'HudMC');
    await t.ok('POST', '/api/phone/settings.hud', { health: { x: 500 }, hunger: { x: 77, enabled: false } }, { token: p.token });
    const profile = await t.ok('GET', `/api/game/players/${uuid}`, undefined, { server: true });
    assert.equal(profile.hud.components.health.x, 24, 'locked stays');
    assert.equal(profile.hud.components.hunger.x, 77);
    assert.equal(profile.hud.components.hunger.enabled, false);
  });

  it('configures gameplay and login content', async () => {
    const auth = { token: owner.token };
    await t.ok('PUT', '/api/admin/config/economy', { startingCash: 9, startingBank: 10 }, auth);
    const p = await t.citizen('rich_kid', 'Rich', 'Kid');
    const bank = await t.ok('GET', '/api/phone/bank', undefined, { token: p.token });
    assert.deepEqual([bank.cash, bank.bank], [9, 10]);
    const login = (await t.ok('GET', '/api/admin/ui/login', undefined, auth)).draft;
    login.title = 'ENTER';
    await t.ok('PUT', '/api/admin/ui/login', { draft: login }, auth);
    await t.ok('POST', '/api/admin/ui/login/publish', {}, auth);
    assert.equal((await t.ok('GET', '/api/public')).login.title, 'ENTER');
    await t.ok('POST', '/api/admin/announcements', { title: 'Maintenance', body: 'Server maintenance tonight' }, auth);
    assert.equal((await t.ok('GET', '/api/public')).announcements[0].title, 'Maintenance');
    await t.ok('PUT', '/api/admin/content/shop/apple', { name: 'Apple', description: 'Fresh', price: 3, material: 'APPLE', quantity: 2, enabled: true }, auth);
    assert.ok((await t.ok('GET', '/api/phone/shop', undefined, { token: p.token })).items.some((i: any) => i.id === 'apple'));
  });
});

describe('backup and restore', () => {
  it('covers every table in the schema', async () => {
    const rows = await t.ctx.db.all(t.ctx.db.dialect === 'sqlite'
      ? "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
      : "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'");
    const schema = rows.map((r) => String(r.name)).filter((n) => n !== 'schema_migrations').sort();
    assert.deepEqual([...TABLES].sort(), schema);
  });

  it('round-trips the whole database', async () => {
    const p = await t.citizen('backup_me', 'Back', 'Up');
    const made = await t.ok('POST', '/api/admin/backups', {}, { token: owner.token });
    await t.ok('POST', '/api/phone/bank.withdraw', { amount: 5 }, { token: p.token });
    await t.ok('POST', '/api/admin/characters/' + p.characterId + '/adjust', { purse: 'bank', delta: 1000, reason: 'test grant' }, { token: owner.token });
    const result = await restoreBackup(t.ctx, backupPath(t.ctx, made.name));
    assert.ok(result.rows > 20);
    const w = await t.ctx.db.get('SELECT cash, bank FROM wallets WHERE character_id = ?', [p.characterId]);
    assert.deepEqual([w!.cash, w!.bank], [9, 10]);
    assert.equal((await t.request('GET', '/api/admin/backups/..%2F..%2Fetc%2Fpasswd', undefined, { token: owner.token })).status, 400);
  });
});
