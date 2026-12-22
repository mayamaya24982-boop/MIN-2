import type { FastifyInstance } from 'fastify';
import { authenticateToken } from '../authentication/sessions.ts';
import { safeEqual } from '../lib/util.ts';
import type { AppEvent } from '../lib/bus.ts';
import type { Ctx } from '../modules/context.ts';
import { requireAuth } from '../api/http.ts';

type Subscriber = { server: boolean; accountId: string | null; characterIds: Set<string> };

export function wants(sub: Subscriber, event: AppEvent): boolean {
  if (event.to.broadcast) return true;
  if (sub.server) return !!event.to.server;
  if (sub.accountId && event.to.accounts?.includes(sub.accountId)) return true;
  return !!event.to.characters?.some((c) => sub.characterIds.has(c));
}

async function charactersOf(ctx: Ctx, accountId: string) {
  return new Set((await ctx.db.all('SELECT id FROM characters WHERE account_id = ? AND deleted_at IS NULL', [accountId])).map((r) => r.id as string));
}

async function subscriberFor(ctx: Ctx, accountId: string): Promise<Subscriber> {
  return { server: false, accountId, characterIds: await charactersOf(ctx, accountId) };
}

export function eventRoutes(app: FastifyInstance, ctx: Ctx) {
  /** Server-sent events for browsers (works through the web apps' reverse proxy). */
  app.get('/api/events', async (request, reply) => {
    const { account, session } = await requireAuth(ctx, request);
    const sub = await subscriberFor(ctx, account.id);
    reply.hijack();
    reply.raw.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', connection: 'keep-alive', 'x-accel-buffering': 'no' });
    reply.raw.write('retry: 3000\n\n');
    const off = ctx.bus.on((event) => {
      if (event.event === 'character.changed' && wants(sub, event)) charactersOf(ctx, account.id).then((ids) => (sub.characterIds = ids)).catch(() => {});
      if (wants(sub, event)) reply.raw.write(`event: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`);
    });
    const ping = setInterval(async () => {
      // Close the stream once the session is revoked.
      const alive = await ctx.db.get('SELECT 1 AS x FROM sessions WHERE id = ? AND revoked_at IS NULL AND expires_at > ?', [session.id, Date.now()]).catch(() => undefined);
      if (!alive) return reply.raw.end();
      reply.raw.write(': ping\n\n');
    }, 20_000);
    request.raw.on('close', () => { clearInterval(ping); off(); });
  });

  /** WebSocket for the game server (server key) and the enhanced client (session token). */
  app.get('/ws', { websocket: true }, (socket) => {
    let off: (() => void) | undefined;
    const timeout = setTimeout(() => socket.close(4001, 'auth timeout'), 5000);
    socket.once('message', async (raw: Buffer) => {
      try {
        const message = JSON.parse(raw.toString('utf8'));
        let sub: Subscriber;
        if (message.type === 'auth' && typeof message.serverKey === 'string' && safeEqual(message.serverKey, ctx.config.serverApiKey)) {
          sub = { server: true, accountId: null, characterIds: new Set() };
        } else if (message.type === 'auth' && typeof message.token === 'string') {
          const auth = await authenticateToken(ctx.db, message.token);
          if (!auth) return socket.close(4003, 'unauthorized');
          sub = await subscriberFor(ctx, auth.account.id);
        } else {
          return socket.close(4003, 'unauthorized');
        }
        clearTimeout(timeout);
        off = ctx.bus.on((event) => {
          if (wants(sub, event) && socket.readyState === 1) socket.send(JSON.stringify({ event: event.event, data: event.data }));
        });
        socket.send(JSON.stringify({ event: 'ready', data: {} }));
      } catch {
        socket.close(4002, 'bad message');
      }
    });
    socket.on('close', () => { clearTimeout(timeout); off?.(); });
  });
}
