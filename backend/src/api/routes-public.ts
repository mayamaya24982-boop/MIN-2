import type { FastifyInstance } from 'fastify';
import { createReadStream } from 'node:fs';
import { join } from 'node:path';
import { notFound } from '../lib/errors.ts';
import type { Ctx } from '../modules/context.ts';
import { packManifest } from '../modules/packs.ts';
import { serverStatus } from '../modules/serverstatus.ts';
import { getConfig } from '../modules/settings.ts';
import { publishedDoc } from '../modules/uistudio.ts';
import { announcements } from '../phone/views.ts';

export function publicRoutes(app: FastifyInstance, ctx: Ctx) {
  app.get('/api/health', async () => {
    await ctx.db.get('SELECT 1 AS x');
    return { ok: true, database: ctx.db.dialect, time: Date.now() };
  });

  /** Everything the sign-in screen needs, on the website and the enhanced client. */
  app.get('/api/public', async () => {
    const status = await serverStatus(ctx);
    const pack = packManifest(ctx.config.packsDir);
    return {
      name: (await getConfig(ctx, 'server')).name,
      login: await publishedDoc(ctx, 'login'),
      announcements: await announcements(ctx, 3),
      server: { online: status.online, players: status.players.length, address: ctx.config.minecraftAddress, maxPlayers: status.servers[0]?.maxPlayers ?? null },
      pack: pack ? { version: pack.version, sha256: pack.sha256, url: `${ctx.config.publicApiUrl}/api/packs/${pack.file}` } : null,
    };
  });

  app.get('/api/packs/manifest', async () => {
    const pack = packManifest(ctx.config.packsDir);
    if (!pack) throw notFound('The resource pack has not been built. Run: npm run pack');
    return { ...pack, url: `${ctx.config.publicApiUrl}/api/packs/${pack.file}` };
  });

  app.get<{ Params: { file: string } }>('/api/packs/:file', async (request, reply) => {
    const pack = packManifest(ctx.config.packsDir);
    // Only the current manifest entry can be downloaded, so request paths never touch the filesystem.
    if (!pack || request.params.file !== pack.file) throw notFound();
    reply.header('content-type', 'application/zip').header('content-length', pack.bytes);
    return reply.send(createReadStream(join(ctx.config.packsDir, pack.file)));
  });
}
