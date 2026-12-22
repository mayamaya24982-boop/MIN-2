import type { FastifyInstance, FastifyRequest } from 'fastify';
import { createReadStream } from 'node:fs';
import { canActOn, ROLES, type Role } from '@thamburaan/shared/roles';
import { HUD_PRESETS } from '@thamburaan/shared/ui';
import { z } from 'zod';
import { forbidden } from '../lib/errors.ts';
import { auditLog, chatLog, CONTENT, deleteAnnouncement, economyOverview, overview, playerProfile, saveContent, searchPlayers, setAnnouncement, type ContentKind } from '../modules/admin.ts';
import { audit } from '../modules/audit.ts';
import { backupPath, createBackup, listBackups } from '../modules/backup.ts';
import type { Ctx } from '../modules/context.ts';
import { adminAdjust } from '../modules/economy.ts';
import { setRole } from '../modules/identity.ts';
import { moderate } from '../modules/moderation.ts';
import { packManifest } from '../modules/packs.ts';
import { decideApplication, listApplications } from '../modules/roleplay.ts';
import { CONFIG_KEYS, getConfig, setConfig, type ConfigKey } from '../modules/settings.ts';
import { assertSurface, getUiDocument, publish, rollback, saveDraft, versions } from '../modules/uistudio.ts';
import { announcements } from '../phone/views.ts';
import { requireAuth } from './http.ts';
import type { Permission } from '@thamburaan/shared/roles';

export function adminRoutes(app: FastifyInstance, ctx: Ctx) {
  const staff = async (request: FastifyRequest, permission: Permission) => {
    const auth = await requireAuth(ctx, request, permission);
    return { ...auth, actor: { id: auth.account.id, name: auth.account.username, role: auth.account.role, ip: request.ip } };
  };

  app.get('/api/admin/overview', async (request) => {
    await staff(request, 'dashboard.view');
    return { ...(await overview(ctx)), memory: process.memoryUsage().rss };
  });

  app.get<{ Querystring: { q?: string } }>('/api/admin/players', async (request) => {
    await staff(request, 'players.view');
    return { players: await searchPlayers(ctx, request.query.q ?? '') };
  });

  app.get<{ Params: { id: string } }>('/api/admin/players/:id', async (request) => {
    const { account } = await staff(request, 'players.view');
    const profile = await playerProfile(ctx, request.params.id);
    // Network addresses are only visible to administrators.
    if (!canActOn(account.role, 'moderator')) profile.sessions = profile.sessions.map((s) => ({ ...s, ip: null }));
    return profile;
  });

  app.post<{ Params: { id: string } }>('/api/admin/players/:id/moderate', async (request) => {
    const { actor } = await staff(request, 'dashboard.view');
    const body = z.object({ action: z.enum(['warn', 'mute', 'unmute', 'kick', 'ban', 'unban']), reason: z.string().max(200).default(''), minutes: z.number().int().min(1).max(525_600).optional() }).parse(request.body);
    await moderate(ctx, actor, request.params.id, body.action, body.reason, body.minutes);
    return { ok: true };
  });

  app.post<{ Params: { id: string } }>('/api/admin/players/:id/role', async (request) => {
    const { actor } = await staff(request, 'roles.manage');
    const { role } = z.object({ role: z.enum(ROLES) }).parse(request.body);
    if (request.params.id === actor.id) throw forbidden('You cannot change your own role.');
    await setRole(ctx, actor, request.params.id, role as Role);
    return { ok: true };
  });

  app.post<{ Params: { id: string } }>('/api/admin/characters/:id/adjust', async (request) => {
    const { actor } = await staff(request, 'economy.adjust');
    const body = z.object({ purse: z.enum(['cash', 'bank']), delta: z.number().int(), reason: z.string().min(3).max(120) }).parse(request.body);
    return adminAdjust(ctx, actor, request.params.id, body.purse, body.delta, body.reason);
  });

  app.get('/api/admin/economy', async (request) => {
    await staff(request, 'economy.view');
    return economyOverview(ctx);
  });

  app.put<{ Params: { kind: string; id: string } }>('/api/admin/content/:kind/:id', async (request) => {
    const { actor } = await staff(request, 'content.manage');
    if (!Object.hasOwn(CONTENT, request.params.kind)) throw forbidden('Unknown content type.');
    await saveContent(ctx, actor, request.params.kind as ContentKind, request.params.id, request.body);
    return { ok: true };
  });

  app.get('/api/admin/applications', async (request) => {
    await staff(request, 'players.manage');
    return { applications: await listApplications(ctx) };
  });

  app.post<{ Params: { id: string } }>('/api/admin/applications/:id', async (request) => {
    const { actor } = await staff(request, 'players.manage');
    const { accept } = z.object({ accept: z.boolean() }).parse(request.body);
    await decideApplication(ctx, actor, request.params.id, accept);
    return { ok: true };
  });

  // UI Studio
  app.get<{ Params: { surface: string } }>('/api/admin/ui/:surface', async (request) => {
    await staff(request, 'ui.edit');
    const surface = assertSurface(request.params.surface);
    return { ...(await getUiDocument(ctx, surface)), versions: await versions(ctx, surface), presets: surface === 'hud' ? HUD_PRESETS : undefined };
  });

  app.put<{ Params: { surface: string } }>('/api/admin/ui/:surface', async (request) => {
    const { actor } = await staff(request, 'ui.edit');
    return saveDraft(ctx, actor, assertSurface(request.params.surface), (request.body as { draft?: unknown })?.draft);
  });

  app.post<{ Params: { surface: string } }>('/api/admin/ui/:surface/publish', async (request) => {
    const { actor } = await staff(request, 'ui.publish');
    const { note } = z.object({ note: z.string().max(120).default('') }).parse(request.body ?? {});
    return { version: await publish(ctx, actor, assertSurface(request.params.surface), note) };
  });

  app.post<{ Params: { surface: string } }>('/api/admin/ui/:surface/rollback', async (request) => {
    const { actor } = await staff(request, 'ui.publish');
    const { version } = z.object({ version: z.number().int().min(1) }).parse(request.body);
    return { version: await rollback(ctx, actor, assertSurface(request.params.surface), version) };
  });

  // Server configuration
  app.get('/api/admin/config', async (request) => {
    await staff(request, 'dashboard.view');
    const entries = await Promise.all(CONFIG_KEYS.map(async (k) => [k, await getConfig(ctx, k)] as const));
    const pack = packManifest(ctx.config.packsDir);
    return {
      config: Object.fromEntries(entries),
      system: {
        database: ctx.db.dialect, environment: ctx.config.env, minecraftAddress: ctx.config.minecraftAddress,
        publicApiUrl: ctx.config.publicApiUrl, node: process.version, resourcePack: pack ?? null,
        migrations: await ctx.db.all('SELECT name, applied_at FROM schema_migrations ORDER BY name'),
      },
    };
  });

  app.put<{ Params: { key: string } }>('/api/admin/config/:key', async (request) => {
    const { actor } = await staff(request, 'config.manage');
    if (!(CONFIG_KEYS as string[]).includes(request.params.key)) throw forbidden('Unknown setting.');
    const value = await setConfig(ctx, request.params.key as ConfigKey, request.body);
    await audit(ctx, actor, 'config.updated', request.params.key, value as Record<string, unknown>);
    return { value };
  });

  app.get('/api/admin/audit', async (request) => {
    await staff(request, 'audit.view');
    return { entries: await auditLog(ctx, 200) };
  });

  app.get('/api/admin/chatlog', async (request) => {
    await staff(request, 'chatlog.view');
    return { entries: await chatLog(ctx, 200) };
  });

  app.get('/api/admin/announcements', async (request) => {
    await staff(request, 'dashboard.view');
    return { announcements: await announcements(ctx, 50) };
  });

  app.post('/api/admin/announcements', async (request) => {
    const { actor } = await staff(request, 'announcements.manage');
    const body = z.object({ title: z.string().min(2).max(60), body: z.string().min(2).max(300) }).parse(request.body);
    return setAnnouncement(ctx, actor, body.title, body.body);
  });

  app.delete<{ Params: { id: string } }>('/api/admin/announcements/:id', async (request) => {
    const { actor } = await staff(request, 'announcements.manage');
    await deleteAnnouncement(ctx, actor, request.params.id);
    return { ok: true };
  });

  // Backups (owner only). Restoring is a deliberate offline CLI operation: npm run restore.
  app.get('/api/admin/backups', async (request) => {
    await staff(request, 'backups.manage');
    return { backups: listBackups(ctx) };
  });

  app.post('/api/admin/backups', async (request) => {
    const { actor } = await staff(request, 'backups.manage');
    const result = await createBackup(ctx, 'manual');
    await audit(ctx, actor, 'backup.created', result.name, { bytes: result.bytes });
    return result;
  });

  app.get<{ Params: { name: string } }>('/api/admin/backups/:name', async (request, reply) => {
    const { actor } = await staff(request, 'backups.manage');
    const path = backupPath(ctx, request.params.name);
    await audit(ctx, actor, 'backup.downloaded', request.params.name);
    reply.header('content-type', 'application/gzip').header('content-disposition', `attachment; filename="${request.params.name}"`);
    return reply.send(createReadStream(path));
  });
}
