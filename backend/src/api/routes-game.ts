import type { FastifyInstance, FastifyRequest } from 'fastify';
import { effectiveHud } from '@thamburaan/shared/ui';
import { z } from 'zod';
import { activeCharacterId, createCharacter, getCharacter, listCharacters, selectCharacter } from '../modules/characters.ts';
import type { Ctx } from '../modules/context.ts';
import { serverEvent, heartbeat, HEARTBEAT } from '../modules/serverstatus.ts';
import { gameLogin, join, quit, redeemWaiting, requireGamePlayer } from '../modules/gamesessions.ts';
import { checkChat } from '../modules/moderation.ts';
import { packManifest } from '../modules/packs.ts';
import { playerSettings } from '../modules/playersettings.ts';
import { claimDeliveries } from '../modules/roleplay.ts';
import { createPost } from '../modules/social.ts';
import { getConfig } from '../modules/settings.ts';
import { allPublished, publishedDoc } from '../modules/uistudio.ts';
import { getUiDocument } from '../modules/uistudio.ts';
import { AppError } from '../lib/errors.ts';
import { move, transfer, wallet } from '../modules/economy.ts';
import { phoneAction } from '../phone/actions.ts';
import { phoneView } from '../phone/views.ts';
import { requireServer } from './http.ts';

const uuid = z.uuid();
const ip = z.string().max(64).default('');

/** API used only by the Paper plugin, authenticated with SERVER_API_KEY. */
export function gameRoutes(app: FastifyInstance, ctx: Ctx) {
  const server = (request: FastifyRequest) => requireServer(ctx, request);

  const player = async (request: FastifyRequest<{ Params: { uuid: string } }>) => {
    server(request);
    return requireGamePlayer(ctx, uuid.parse(request.params.uuid));
  };
  const withCharacter = async (request: FastifyRequest<{ Params: { uuid: string } }>) => {
    const account = await player(request);
    const characterId = await activeCharacterId(ctx, account.id);
    if (!characterId) throw new AppError(409, 'no_character', 'Create or select a character first.');
    return { account, characterId };
  };

  app.get('/api/game/bootstrap', async (request) => {
    server(request);
    const pack = packManifest(ctx.config.packsDir);
    return {
      ui: await allPublished(ctx),
      gameplay: await getConfig(ctx, 'gameplay'),
      chat: await getConfig(ctx, 'chat'),
      auth: await getConfig(ctx, 'auth'),
      server: await getConfig(ctx, 'server'),
      portalUrl: ctx.config.portalUrl,
      pack: pack ? { url: `${ctx.config.publicApiUrl}/api/packs/${pack.file}`, sha1: pack.sha1 } : null,
    };
  });

  app.post('/api/game/heartbeat', async (request) => {
    server(request);
    await heartbeat(ctx, HEARTBEAT.parse(request.body));
    return { ok: true };
  });

  app.post('/api/game/events', async (request) => {
    server(request);
    const body = z.object({ kind: z.enum(['server', 'join', 'quit', 'death', 'alert']), message: z.string().max(300) }).parse(request.body);
    await serverEvent(ctx, body.kind, body.message);
    return { ok: true };
  });

  app.post('/api/game/join', async (request) => {
    server(request);
    const body = z.object({ uuid, name: z.string().max(16), ip }).parse(request.body);
    return join(ctx, body);
  });

  app.post('/api/game/redeem', async (request) => {
    server(request);
    const body = z.object({ uuid, ip }).parse(request.body);
    return { authenticated: await redeemWaiting(ctx, body.uuid, body.ip) };
  });

  app.post('/api/game/login', async (request) => {
    server(request);
    const body = z.object({ uuid, password: z.string().max(200), ip }).parse(request.body);
    await gameLogin(ctx, body.uuid, body.password, body.ip);
    return { authenticated: true };
  });

  app.post('/api/game/quit', async (request) => {
    server(request);
    await quit(ctx, z.object({ uuid }).parse(request.body).uuid);
    return { ok: true };
  });

  /** Everything the plugin needs to draw HUD and apply state for one authenticated player. */
  app.get<{ Params: { uuid: string } }>('/api/game/players/:uuid', async (request) => {
    const account = await player(request);
    const characterId = await activeCharacterId(ctx, account.id);
    const hud = effectiveHud(await publishedDoc(ctx, 'hud'), await playerSettings(ctx, account.id, 'hud'));
    const unread = characterId ? (await ctx.db.get('SELECT COUNT(*) AS n FROM notifications WHERE character_id = ? AND read_at IS NULL', [characterId]))!.n : 0;
    return {
      account: { id: account.id, username: account.username, role: account.role, mutedUntil: account.muted_until },
      character: characterId ? await getCharacter(ctx, characterId) : null,
      characters: await listCharacters(ctx, account.id),
      hud,
      phone: await playerSettings(ctx, account.id, 'phone'),
      unreadNotifications: unread,
    };
  });

  app.post<{ Params: { uuid: string } }>('/api/game/players/:uuid/characters', async (request) => {
    const account = await player(request);
    const body = z.object({ firstName: z.string().max(32), lastName: z.string().max(32) }).parse(request.body);
    const created = await createCharacter(ctx, account.id, body);
    await selectCharacter(ctx, account.id, created.id);
    return created;
  });

  app.post<{ Params: { uuid: string } }>('/api/game/players/:uuid/select', async (request) => {
    const account = await player(request);
    const { characterId } = z.object({ characterId: z.string().max(64) }).parse(request.body);
    return selectCharacter(ctx, account.id, characterId);
  });

  app.get<{ Params: { uuid: string; view: string }; Querystring: { id?: string; q?: string } }>('/api/game/players/:uuid/view/:view', async (request) => {
    const me = await withCharacter(request);
    return phoneView(ctx, me, request.params.view, request.query);
  });

  app.post<{ Params: { uuid: string; action: string } }>('/api/game/players/:uuid/action/:action', async (request) => {
    const me = await withCharacter(request);
    return phoneAction(ctx, me, request.params.action, request.body);
  });

  /** In-game /pay hands cash to a nearby player; the plugin checks distance, the API checks money. */
  app.post<{ Params: { uuid: string } }>('/api/game/players/:uuid/pay', async (request) => {
    const me = await withCharacter(request);
    const body = z.object({ targetUuid: uuid, amount: z.number().int().positive() }).parse(request.body);
    const target = await requireGamePlayer(ctx, body.targetUuid);
    const to = await activeCharacterId(ctx, target.id);
    if (!to) throw new AppError(409, 'no_character', 'They have no active character.');
    return transfer(ctx, { from: me.characterId, to, amount: body.amount, purse: 'cash', memo: 'Cash', actorAccountId: me.account.id });
  });

  app.post<{ Params: { uuid: string } }>('/api/game/players/:uuid/atm', async (request) => {
    const me = await withCharacter(request);
    const body = z.object({ direction: z.enum(['deposit', 'withdraw']), amount: z.number().int().positive() }).parse(request.body);
    await move(ctx, me.characterId, body.direction, body.amount, me.account.id);
    return wallet(ctx, me.characterId);
  });

  app.post<{ Params: { uuid: string } }>('/api/game/players/:uuid/post', async (request) => {
    const me = await withCharacter(request);
    const body = z.object({ body: z.string().max(280) }).parse(request.body);
    return createPost(ctx, me.characterId, body.body, 'twt');
  });

  app.post<{ Params: { uuid: string } }>('/api/game/players/:uuid/deliveries', async (request) => {
    const me = await withCharacter(request);
    return { items: await claimDeliveries(ctx, me.characterId) };
  });

  app.post('/api/game/chat', async (request) => {
    server(request);
    const body = z.object({ uuid, channel: z.string().max(20), message: z.string().max(300), characterName: z.string().max(40).default('') }).parse(request.body);
    const account = await requireGamePlayer(ctx, body.uuid);
    return checkChat(ctx, { ...body, accountId: account.id });
  });

  app.get<{ Params: { surface: string } }>('/api/game/ui/:surface', async (request) => {
    server(request);
    const surface = z.enum(['hud', 'login', 'phone', 'chat', 'notifications']).parse(request.params.surface);
    const doc = await getUiDocument(ctx, surface);
    return { version: doc.publishedVersion, doc: doc.published };
  });
}
