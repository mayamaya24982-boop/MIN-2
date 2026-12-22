import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { getConfig, setConfig } from '../src/modules/settings.ts';
import { testServer, type TestServer } from './helpers.ts';

let t: TestServer;
before(async () => { t = await testServer(); });
after(() => t.close());

describe('authentication', () => {
  it('registers with hashed password and one-time recovery codes', async () => {
    const res = await t.ok('POST', '/api/auth/register', { username: 'KXP_Rebel', password: 'sunflower-42-river' }, { ip: '10.1.0.1' });
    assert.equal(res.recoveryCodes.length, 8);
    const row = await t.ctx.db.get('SELECT password_hash FROM accounts WHERE username_key = ?', ['kxp_rebel']);
    assert.match(row!.password_hash, /^\$argon2id\$/);
    assert.ok(!row!.password_hash.includes('sunflower'));
    const dup = await t.request('POST', '/api/auth/register', { username: 'kxp_rebel', password: 'sunflower-42-river' }, { ip: '10.1.0.2' });
    assert.equal(dup.status, 409);
    const weak = await t.request('POST', '/api/auth/register', { username: 'weakling', password: 'password123' }, { ip: '10.1.0.3' });
    assert.equal(weak.status, 400);
  });

  it('sets an HttpOnly cookie and requires the CSRF header for cookie writes', async () => {
    const login = await t.request('POST', '/api/auth/login', { username: 'KXP_Rebel', password: 'sunflower-42-river', remember: true });
    assert.equal(login.status, 200);
    assert.equal(login.body.token, undefined, 'web logins never expose the token to scripts');
    const cookie = String(login.headers['set-cookie']);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);
    assert.match(cookie, /Max-Age=2592000/);
    const session = cookie.split(';')[0];
    assert.equal((await t.request('GET', '/api/me', undefined, { cookie: session })).status, 200);
    assert.equal((await t.request('POST', '/api/auth/logout', {}, { cookie: session })).status, 403);
    assert.equal((await t.request('POST', '/api/auth/logout', {}, { cookie: session, headers: { 'x-thb-csrf': '1' } })).status, 200);
    assert.equal((await t.request('GET', '/api/me', undefined, { cookie: session })).status, 401, 'revoked session');
  });

  it('locks out brute force attempts and does not reveal which usernames exist', async () => {
    const ip = '10.2.2.2';
    const unknown = await t.request('POST', '/api/auth/login', { username: 'nobody_here', password: 'x-x-x-x-x' }, { ip });
    const wrong = await t.request('POST', '/api/auth/login', { username: 'KXP_Rebel', password: 'wrong-password' }, { ip });
    assert.equal(unknown.status, 401);
    assert.deepEqual(unknown.body, wrong.body);
    for (let i = 0; i < 4; i++) await t.request('POST', '/api/auth/login', { username: 'KXP_Rebel', password: 'wrong-password' }, { ip });
    const locked = await t.request('POST', '/api/auth/login', { username: 'KXP_Rebel', password: 'sunflower-42-river' }, { ip });
    assert.equal(locked.status, 429);
    const elsewhere = await t.request('POST', '/api/auth/login', { username: 'KXP_Rebel', password: 'sunflower-42-river' }, { ip: '10.2.2.3' });
    assert.equal(elsewhere.status, 200);
  });

  it('recovers with a single-use code and revokes all sessions', async () => {
    const a = await t.account('forgetful');
    const bad = await t.request('POST', '/api/auth/recover', { username: 'forgetful', code: 'AAAA-BBBB-CCCC', newPassword: 'brand-new-pass-9' }, { ip: '10.3.0.1' });
    assert.equal(bad.status, 401);
    await t.ok('POST', '/api/auth/recover', { username: 'forgetful', code: a.recoveryCodes[0].toLowerCase(), newPassword: 'brand-new-pass-9' }, { ip: '10.3.0.2' });
    assert.equal((await t.request('GET', '/api/me', undefined, { token: a.token })).status, 401);
    const reuse = await t.request('POST', '/api/auth/recover', { username: 'forgetful', code: a.recoveryCodes[0], newPassword: 'another-pass-99' }, { ip: '10.3.0.3' });
    assert.equal(reuse.status, 401);
    await t.ok('POST', '/api/auth/login', { username: 'forgetful', password: 'brand-new-pass-9', kind: 'client' }, { ip: '10.3.0.4' });
  });

  it('lists and revokes sessions', async () => {
    const a = await t.account('two_devices');
    const second = await t.ok('POST', '/api/auth/login', { username: a.username, password: a.password, kind: 'client' }, { ip: '10.4.0.1' });
    const list = await t.ok('GET', '/api/me/sessions', undefined, { token: a.token });
    assert.equal(list.sessions.length, 2);
    await t.ok('POST', '/api/me/sessions/revoke-others', {}, { token: a.token });
    assert.equal((await t.request('GET', '/api/me', undefined, { token: second.token })).status, 401);
    assert.equal((await t.request('GET', '/api/me', undefined, { token: a.token })).status, 200);
  });
});

describe('characters', () => {
  it('creates, selects, limits and deletes characters', async () => {
    const a = await t.account('actor_one');
    const me = { token: a.token };
    const first = await t.ok('POST', '/api/characters', { firstName: 'Maya', lastName: 'Menon' }, me);
    assert.equal(first.cash, 500);
    assert.equal(first.bank, 2500);
    assert.equal((await t.request('POST', '/api/characters', { firstName: 'Maya', lastName: 'MENON' }, me)).status, 409);
    assert.equal((await t.request('POST', '/api/characters', { firstName: 'R2D2', lastName: 'Droid' }, me)).status, 400);
    const second = await t.ok('POST', '/api/characters', { firstName: 'Ravi', lastName: 'Nair' }, me);
    await t.ok('POST', '/api/characters', { firstName: 'Anu', lastName: "D'Souza" }, me);
    assert.equal((await t.request('POST', '/api/characters', { firstName: 'Too', lastName: 'Many' }, me)).status, 409);
    await t.ok('POST', `/api/characters/${second.id}/select`, {}, me);
    const list = await t.ok('GET', '/api/characters', undefined, me);
    assert.equal(list.characters.find((c: any) => c.active).id, second.id);
    await t.ok('DELETE', `/api/characters/${second.id}`, undefined, me);
    const after = await t.ok('GET', '/api/characters', undefined, me);
    assert.equal(after.characters.length, 2);
    assert.equal(after.characters.filter((c: any) => c.active).length, 1);
    const other = await t.account('intruder');
    assert.equal((await t.request('POST', `/api/characters/${first.id}/select`, {}, { token: other.token })).status, 404);
  });
});

describe('minecraft linking and in-game authentication', () => {
  it('links with the in-game code, then uses single-use play tickets', async () => {
    const a = await t.citizen('gamer_1', 'Arjun', 'Das');
    const uuid = await t.inGame(a, 'ArjunMC');
    const profile = await t.ok('GET', `/api/game/players/${uuid}`, undefined, { server: true });
    assert.equal(profile.character.name, 'Arjun Das');
    await t.ok('POST', '/api/game/quit', { uuid }, { server: true });
    assert.equal((await t.request('GET', `/api/game/players/${uuid}`, undefined, { server: true })).status, 401);

    const locked = await t.ok('POST', '/api/game/join', { uuid, name: 'ArjunMC', ip: '1.2.3.4' }, { server: true });
    assert.equal(locked.status, 'locked');
    await t.ok('POST', '/api/me/play', {}, { token: a.token });
    const joined = await t.ok('POST', '/api/game/join', { uuid, name: 'ArjunMC', ip: '1.2.3.4' }, { server: true });
    assert.deepEqual(joined, { status: 'authenticated', method: 'ticket' });
    const again = await t.ok('POST', '/api/game/join', { uuid, name: 'ArjunMC', ip: '1.2.3.4' }, { server: true });
    assert.equal(again.status, 'locked', 'a ticket works once');

    const wrong = await t.request('POST', '/api/game/login', { uuid, password: 'nope-nope', ip: '1.2.3.4' }, { server: true });
    assert.equal(wrong.status, 401);
    await t.ok('POST', '/api/game/login', { uuid, password: a.password, ip: '1.2.3.4' }, { server: true });
  });

  it('remembers the same IP for a fixed time after a real sign-in, when enabled', async () => {
    const a = await t.account('remembered');
    const uuid = await t.inGame(a, 'Remembered');
    const join = (ip: string) => t.ok('POST', '/api/game/join', { uuid, name: 'Remembered', ip }, { server: true });
    const signedInAt = async (at: number) => t.ctx.db.run('UPDATE game_sessions SET authenticated_at = ? WHERE uuid = ?', [at, uuid]);
    assert.equal((await join('127.0.0.1')).status, 'locked', 'off by default');

    await setConfig(t.ctx, 'auth', { ...(await getConfig(t.ctx, 'auth')), rememberIpHours: 1 });
    await t.ok('POST', '/api/me/play', {}, { token: a.token });
    assert.equal((await join('5.5.5.5')).method, 'ticket');
    assert.equal((await join('6.6.6.6')).status, 'locked', 'a different address');
    const realSignIn = Date.now() - 40 * 60_000;
    await signedInAt(realSignIn);
    assert.deepEqual(await join('5.5.5.5'), { status: 'authenticated', method: 'remembered-ip' }, 'the ticket join stored the address');
    const row = await t.ctx.db.get('SELECT authenticated_at FROM game_sessions WHERE uuid = ?', [uuid]);
    assert.equal(Number(row!.authenticated_at), realSignIn, 'rejoining does not extend the window');
    await signedInAt(Date.now() - 61 * 60_000);
    assert.equal((await join('5.5.5.5')).status, 'locked', 'expired');
    await setConfig(t.ctx, 'auth', { ...(await getConfig(t.ctx, 'auth')), rememberIpHours: 0 });
  });

  it('rejects game API calls without the server key', async () => {
    const res = await t.request('GET', '/api/game/bootstrap', undefined, { headers: { 'x-server-key': 'wrong' } });
    assert.equal(res.status, 401);
    assert.equal((await t.request('POST', '/api/game/join', { uuid: '00000000-0000-4000-8000-000000000001', name: 'x', ip: '' })).status, 401);
  });
});
