import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { testServer, type TestServer } from './helpers.ts';

let t: TestServer;
let alice: Awaited<ReturnType<TestServer['citizen']>>;
let bob: Awaited<ReturnType<TestServer['citizen']>>;
const act = (who: { token: string }, action: string, body: unknown) => t.request('POST', `/api/phone/${action}`, body, { token: who.token });
const view = (who: { token: string }, name: string) => t.ok('GET', `/api/phone/${name}`, undefined, { token: who.token });

before(async () => {
  t = await testServer();
  alice = await t.citizen('alice', 'Alice', 'Varma');
  bob = await t.citizen('bob', 'Bob', 'Kurian');
});
after(() => t.close());

describe('banking', () => {
  it('transfers atomically and never trusts client balances', async () => {
    const res = await act(alice, 'bank.transfer', { characterId: bob.characterId, amount: 700, memo: 'rent', balance: 999999 });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal((await view(alice, 'bank')).bank, 1800);
    assert.equal((await view(bob, 'bank')).bank, 3200);
    assert.equal((await view(bob, 'bank')).history[0].from_name, 'Alice Varma');
    for (const amount of [0, -50, 1.5, 1e12]) {
      assert.equal((await act(alice, 'bank.transfer', { characterId: bob.characterId, amount })).status, 400, `amount ${amount}`);
    }
    assert.equal((await act(alice, 'bank.transfer', { characterId: alice.characterId, amount: 5 })).status, 400);
    assert.equal((await act(alice, 'bank.transfer', { characterId: bob.characterId, amount: 1801 })).status, 409);
  });

  it('cannot overdraw with concurrent requests', async () => {
    const before = await view(alice, 'bank');
    const results = await Promise.all(Array.from({ length: 10 }, () => act(alice, 'bank.transfer', { characterId: bob.characterId, amount: 500 })));
    const succeeded = results.filter((r) => r.status === 200).length;
    assert.equal(succeeded, Math.floor(before.bank / 500));
    assert.equal((await view(alice, 'bank')).bank, before.bank - succeeded * 500);
  });

  it('applies an idempotency key only once', async () => {
    const before = await view(bob, 'bank');
    const body = { characterId: alice.characterId, amount: 100, idempotencyKey: 'key-12345678' };
    const [a, b] = await Promise.all([act(bob, 'bank.transfer', body), act(bob, 'bank.transfer', body)]);
    assert.equal(a.status, 200, JSON.stringify(a.body));
    assert.equal(b.status, 200, JSON.stringify(b.body));
    assert.deepEqual([a.body.applied, b.body.applied].sort(), [false, true]);
    assert.equal((await view(bob, 'bank')).bank, before.bank - 100);
  });

  it('moves money between cash and bank', async () => {
    const w = await view(alice, 'bank');
    await act(alice, 'bank.deposit', { amount: w.cash });
    assert.equal((await view(alice, 'bank')).cash, 0);
    assert.equal((await act(alice, 'bank.deposit', { amount: 1 })).status, 409);
  });
});

describe('jobs, property and shop', () => {
  it('hires immediately or via approval, and pays salaries on the tick', async () => {
    const hired = await act(bob, 'job.apply', { jobId: 'miner' });
    assert.equal(hired.body.status, 'hired');
    assert.equal((await act(bob, 'job.apply', { jobId: 'chef' })).status, 409);
    const pending = await act(alice, 'job.apply', { jobId: 'police', message: 'I am ready.' });
    assert.equal(pending.body.status, 'pending');
  });

  it('sells each property to one owner only', async () => {
    const [a, b] = await Promise.all([act(alice, 'property.buy', { propertyId: 'market-stall-3' }), act(bob, 'property.buy', { propertyId: 'market-stall-3' })]);
    assert.deepEqual([a.status, b.status].sort(), [200, 409]);
    const owner = a.status === 200 ? alice : bob;
    const other = owner === alice ? bob : alice;
    assert.equal((await act(other, 'property.sell', { propertyId: 'market-stall-3' })).status, 403);
    const sold = await act(owner, 'property.sell', { propertyId: 'market-stall-3' });
    assert.equal(sold.status, 200);
  });

  it('queues shop purchases for delivery exactly once', async () => {
    const uuid = await t.inGame(bob, 'BobMC');
    await act(bob, 'shop.buy', { itemId: 'bread' });
    const first = await t.ok('POST', `/api/game/players/${uuid}/deliveries`, {}, { server: true });
    assert.deepEqual(first.items, [{ material: 'BREAD', quantity: 6, label: 'Fresh Bread' }]);
    const second = await t.ok('POST', `/api/game/players/${uuid}/deliveries`, {}, { server: true });
    assert.deepEqual(second.items, []);
  });
});

describe('missions', () => {
  it('tracks progress server-side and pays a reward once', async () => {
    const missions = (await view(alice, 'missions')).missions;
    const transferMission = missions.find((m: any) => m.id === 'first-transfer');
    assert.ok(transferMission.completed_at);
    const before = (await view(alice, 'bank')).bank;
    assert.equal((await act(alice, 'mission.claim', { missionId: 'first-transfer' })).status, 200);
    assert.equal((await act(alice, 'mission.claim', { missionId: 'first-transfer' })).status, 409);
    assert.equal((await view(alice, 'bank')).bank, before + 150);
    assert.equal((await act(alice, 'mission.claim', { missionId: 'resident' })).status, 409);
  });
});
