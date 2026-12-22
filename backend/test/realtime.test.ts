import assert from 'node:assert/strict';
import { once } from 'node:events';
import { after, before, describe, it } from 'node:test';
import { SERVER_KEY, testServer, type TestServer } from './helpers.ts';

let t: TestServer;
let base: string;
before(async () => {
  t = await testServer();
  await t.app.listen({ host: '127.0.0.1', port: 0 });
  base = `127.0.0.1:${(t.app.server.address() as { port: number }).port}`;
});
after(() => t.close());

function socket(auth: object) {
  const ws = new WebSocket(`ws://${base}/ws`);
  const messages: any[] = [];
  const waiters: (() => void)[] = [];
  ws.addEventListener('open', () => ws.send(JSON.stringify(auth)));
  ws.addEventListener('message', (e) => { messages.push(JSON.parse(String(e.data))); waiters.splice(0).forEach((w) => w()); });
  const next = async (event: string) => {
    for (let i = 0; i < 50; i++) {
      const found = messages.findIndex((m) => m.event === event);
      if (found >= 0) return messages.splice(found, 1)[0].data;
      await new Promise<void>((resolve) => { waiters.push(resolve); setTimeout(resolve, 100); });
    }
    throw new Error(`no ${event} event`);
  };
  return { ws, next, messages };
}

describe('real-time events', () => {
  it('pushes game events to the server socket and private events only to their owner', async () => {
    const a = await t.citizen('rt_alice', 'Real', 'Alice');
    const b = await t.citizen('rt_bob', 'Real', 'Bob');
    const c = await t.citizen('rt_carl', 'Real', 'Carl');
    const uuid = await t.inGame(b, 'BobRT');
    const server = socket({ type: 'auth', serverKey: SERVER_KEY });
    const bob = socket({ type: 'auth', token: b.token });
    const carl = socket({ type: 'auth', token: c.token });
    await Promise.all([server.next('ready'), bob.next('ready'), carl.next('ready')]);

    await t.ok('POST', '/api/phone/message.direct', { characterId: b.characterId, body: 'ping' }, { token: a.token });
    const toServer = await server.next('message.new');
    assert.deepEqual(toServer.uuids, [uuid]);
    assert.equal((await bob.next('message.new')).body, 'ping');
    await new Promise((r) => setTimeout(r, 200));
    assert.ok(!carl.messages.some((m) => m.event === 'message.new'), 'other players must not receive it');

    await t.ok('POST', '/api/me/play', {}, { token: b.token });
    assert.equal((await server.next('ticket.issued')).uuid, uuid);
    for (const s of [server, bob, carl]) s.ws.close();
  });

  it('closes unauthenticated sockets', async () => {
    const ws = new WebSocket(`ws://${base}/ws`);
    ws.addEventListener('open', () => ws.send(JSON.stringify({ type: 'auth', serverKey: 'nope' })));
    const [event] = await once(ws as any, 'close');
    assert.equal((event as CloseEvent).code, 4003);
  });

  it('streams server-sent events to a signed-in browser', async () => {
    const a = await t.citizen('sse_user', 'Sse', 'User');
    const listeners = () => (t.ctx.bus as any).listeners.size as number;
    const before = listeners();
    const controller = new AbortController();
    const res = await fetch(`http://${base}/api/events`, { headers: { authorization: `Bearer ${a.token}` }, signal: controller.signal });
    assert.equal(res.headers.get('content-type'), 'text/event-stream');
    const reader = res.body!.getReader();
    await reader.read();
    await t.ok('POST', '/api/phone/bank.withdraw', { amount: 10 }, { token: a.token });
    let text = '';
    while (!text.includes('wallet.changed')) text += new TextDecoder().decode((await reader.read()).value);
    assert.equal(listeners(), before + 1);
    controller.abort();
    for (let i = 0; i < 40 && listeners() > before; i++) await new Promise((r) => setTimeout(r, 50));
    assert.equal(listeners(), before, 'disconnecting removes the subscription');
  });
});
