import websocket from '@fastify/websocket';
import Fastify from 'fastify';
import { z } from 'zod';
import { accountRoutes } from './api/routes-account.ts';
import { adminRoutes } from './api/routes-admin.ts';
import { gameRoutes } from './api/routes-game.ts';
import { publicRoutes } from './api/routes-public.ts';
import { loadConfig, type Config } from './config.ts';
import { openDb } from './db/index.ts';
import { migrate } from './db/migrate.ts';
import { Bus } from './lib/bus.ts';
import { AppError } from './lib/errors.ts';
import { RateLimiter } from './lib/ratelimit.ts';
import type { Ctx } from './modules/context.ts';
import { ensureUiDefaults } from './modules/uistudio.ts';
import { eventRoutes } from './websocket/events.ts';

export async function createContext(config: Config = loadConfig()): Promise<Ctx> {
  const db = openDb(config.databaseUrl);
  await migrate(db, config.migrationsDir);
  const ctx: Ctx = { db, bus: new Bus(), config, limiter: new RateLimiter() };
  await ensureUiDefaults(ctx);
  return ctx;
}

export async function buildApp(ctx: Ctx) {
  const app = Fastify({
    logger: ctx.config.logLevel === 'silent' ? false : { level: ctx.config.logLevel, redact: ['req.headers.authorization', 'req.headers.cookie', 'req.headers["x-server-key"]'] },
    bodyLimit: 64 * 1024,
    trustProxy: 'loopback',
  });
  await app.register(websocket, { options: { maxPayload: 16 * 1024 } });

  app.addHook('onRequest', async (request, reply) => {
    reply.header('x-content-type-options', 'nosniff').header('referrer-policy', 'no-referrer');
    if (request.url.startsWith('/api/') && !request.url.startsWith('/api/packs/')) reply.header('cache-control', 'no-store');
    // The game server is authenticated by key and sends many requests; everyone else is rate limited.
    if (!request.url.startsWith('/api/game/') && !ctx.limiter.take(`req:${request.ip}`, 600, 60_000)) {
      return reply.status(429).send({ error: { code: 'rate_limited', message: 'Too many requests.' } });
    }
  });

  app.setErrorHandler((error: any, request, reply) => {
    if (error instanceof AppError) return reply.status(error.status).send({ error: { code: error.code, message: error.message } });
    if (error instanceof z.ZodError) {
      const issue = error.issues[0];
      return reply.status(400).send({ error: { code: 'invalid_input', message: `${issue?.path.join('.') || 'input'}: ${issue?.message}` } });
    }
    if (error.statusCode && error.statusCode < 500) return reply.status(error.statusCode).send({ error: { code: 'bad_request', message: error.message } });
    request.log.error(error);
    if (ctx.config.env === 'test') console.error(error);
    return reply.status(500).send({ error: { code: 'internal', message: 'Something went wrong on our side.' } });
  });
  app.setNotFoundHandler((_request, reply) => reply.status(404).send({ error: { code: 'not_found', message: 'Not found.' } }));

  publicRoutes(app, ctx);
  accountRoutes(app, ctx);
  adminRoutes(app, ctx);
  gameRoutes(app, ctx);
  eventRoutes(app, ctx);
  return app;
}
