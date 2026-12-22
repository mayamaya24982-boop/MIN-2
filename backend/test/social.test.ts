import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { testServer, type TestServer } from './helpers.ts';

let t: TestServer;
let a: Awaited<ReturnType<TestServer['citizen']>>;
let b: Awaited<ReturnType<TestServer['citizen']>>;
let c: Awaited<ReturnType<TestServer['citizen']>>;
const act = (who: { token: string }, action: string, body: unknown = {}) => t.request('POST', `/api/phone/${action}`, body, { token: who.token });
const view = (who: { token: string }, path: string) => t.ok('GET', `/api/phone/${path}`, undefined, { token: who.token });

before(async () => {
  t = await testServer();
  a = await t.citizen('maya_kc', 'Maya', 'Kc');
  b = await t.citizen('rebel', 'Kxp', 'Rebel');
  c = await t.citizen('third', 'Third', 'Wheel');
});
after(() => t.close());

describe('messaging', () => {
  it('delivers direct messages with unread counts', async () => {
    const sent = await act(a, 'message.direct', { name: 'kxp rebel', body: 'Hello bro!' });
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    const home = await view(b, 'home');
    assert.equal(home.unreadMessages, 1);
    assert.equal(home.recent[0].title, 'Maya Kc');
    assert.equal(home.recent[0].lastMessage.body, 'Hello bro!');
    const chat = await view(b, `conversation?id=${sent.body.conversationId}`);
    assert.equal(chat.messages.length, 1);
    assert.equal((await view(b, 'home')).unreadMessages, 0);
    assert.equal((await t.request('GET', `/api/phone/conversation?id=${sent.body.conversationId}`, undefined, { token: c.token })).status, 404);
    assert.equal((await act(c, 'message.send', { conversationId: sent.body.conversationId, body: 'snoop' })).status, 404);
  });

  it('supports groups and the contacts-only privacy setting', async () => {
    const group = await act(a, 'group.create', { title: 'Gaming Squad', memberIds: [b.characterId, c.characterId] });
    assert.equal(group.status, 200);
    await act(c, 'message.send', { conversationId: group.body.conversationId, body: "Let's play together!" });
    assert.equal((await view(b, 'messages')).conversations[0].title, 'Gaming Squad');

    await act(b, 'settings.phone', { privacy: 'contacts' });
    assert.equal((await act(c, 'message.direct', { characterId: b.characterId, body: 'psst' })).status, 403);
    await act(b, 'contact.add', { characterId: c.characterId });
    assert.equal((await act(c, 'message.direct', { characterId: b.characterId, body: 'psst' })).status, 200);
    assert.deepEqual((await view(b, 'contacts')).contacts.map((x: any) => x.name), ['Third Wheel']);
    assert.equal((await view(a, 'contacts?q=reb')).results[0].name, 'Kxp Rebel');
  });

  it('runs a social feed with comments and reactions', async () => {
    const post = await act(a, 'post.create', { body: 'Selling bread at the harbor' });
    await act(b, 'post.comment', { postId: post.body.id, body: 'On my way' });
    await act(b, 'post.react', { postId: post.body.id, kind: 'like' });
    const feed = (await view(a, 'social')).posts;
    assert.equal(feed[0].reactions, 1);
    assert.equal(feed[0].comments[0].author, 'Kxp Rebel');
    assert.equal((await view(a, 'notifications')).notifications[0].title, 'New comment');
    assert.equal((await act(b, 'post.delete', { postId: post.body.id })).status, 404, 'only the author');
    assert.equal((await act(a, 'post.delete', { postId: post.body.id })).status, 200);
  });

  it('manages organizations with ranks and a treasury', async () => {
    assert.equal((await act(a, 'org.create', { name: 'Night Watch', tag: 'NW', kind: 'faction' })).status, 200);
    await act(a, 'org.invite', { characterId: b.characterId });
    const invites = (await view(b, 'orgs')).invites;
    assert.equal((await act(b, 'org.respond', { inviteId: invites[0].id, accept: true })).status, 200);
    assert.equal((await act(b, 'org.kick', { characterId: a.characterId })).status, 403);
    await act(b, 'org.deposit', { amount: 200 });
    assert.equal((await act(b, 'org.withdraw', { amount: 100 })).status, 403);
    assert.equal((await act(a, 'org.withdraw', { amount: 201 })).status, 409);
    assert.equal((await act(a, 'org.withdraw', { amount: 200 })).status, 200);
    assert.equal((await act(a, 'org.leave')).status, 403, 'owner must hand over first');
    await act(a, 'org.rank', { characterId: b.characterId, rank: 'owner' });
    assert.equal((await act(a, 'org.leave')).status, 200);
    assert.equal((await view(b, 'orgs')).organization.rank, 'owner');
  });

  it('serves every phone screen and rejects unknown ones', async () => {
    for (const screen of ['home', 'messages', 'contacts', 'social', 'bank', 'jobs', 'properties', 'shop', 'orgs', 'missions', 'info', 'settings', 'notifications']) {
      await view(a, screen);
    }
    assert.equal((await t.request('GET', '/api/phone/constructor', undefined, { token: a.token })).status, 404);
    assert.equal((await act(a, 'toString')).status, 404);
  });
});

describe('chat moderation', () => {
  it('blocks filtered words, repeats and spam, then mutes', async () => {
    const owner = await t.account('chat_owner', 'owner');
    await t.ok('PUT', '/api/admin/config/chat', { bannedWords: ['badword'], strikeLimit: 2, muteMinutes: 5, spamPer10s: 30 }, { token: owner.token });
    const uuid = await t.inGame(c, 'ThirdMC');
    const say = (message: string) => t.ok('POST', '/api/game/chat', { uuid, channel: 'local', message }, { server: true });
    assert.equal((await say('hello there')).allowed, true);
    assert.equal((await say('hello there')).allowed, true);
    assert.equal((await say('hello there')).allowed, false, 'third repeat');
    assert.equal((await say('you b4dw0rd')).allowed, false);
    const muted = await say('badword again');
    assert.equal(muted.allowed, false);
    assert.ok(muted.mutedUntil > Date.now());
    assert.match((await say('normal message')).reason, /muted/);
    const log = await t.ok('GET', '/api/admin/chatlog', undefined, { token: owner.token });
    assert.ok(log.entries.some((e: any) => e.blocked_reason));
  });
});
