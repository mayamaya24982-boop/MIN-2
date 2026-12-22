import type { FastifyInstance, FastifyRequest } from 'fastify';
import { hasPermission, permissionsFor, ROLE_LABELS } from '@thamburaan/shared/roles';
import { z } from 'zod';
import { createSession, listSessions, revokeAllSessions, revokeSession } from '../authentication/sessions.ts';
import { verifyPassword } from '../authentication/passwords.ts';
import { forbidden, notFound, tooMany } from '../lib/errors.ts';
import { audit } from '../modules/audit.ts';
import { createCharacter, deleteCharacter, listCharacters, selectCharacter } from '../modules/characters.ts';
import type { Ctx } from '../modules/context.ts';
import { changePassword, checkLogin, createAccount, issueRecoveryCodes, issueTicket, linkForAccount, recoverAccount, redeemLinkCode, unlink } from '../modules/identity.ts';
import { requireAuth, requireCharacter, sessionCookie, setSession } from './http.ts';
import { playerSettings, savePlayerSettings } from '../modules/playersettings.ts';
import { getConfig } from '../modules/settings.ts';
import { publishedDoc } from '../modules/uistudio.ts';
import { phoneAction } from '../phone/actions.ts';
import { phoneView } from '../phone/views.ts';

const credentials = z.object({ username: z.string().max(32), password: z.string().max(200) });
const clientKind = z.enum(['web', 'client']).default('web');

export function accountRoutes(app: FastifyInstance, ctx: Ctx) {
  const openSession = async (request: FastifyRequest, accountId: string, kind: 'web' | 'client', remember: boolean) => {
    const ttlMs = remember ? ctx.config.rememberDays * 86_400_000 : ctx.config.sessionHours * 3_600_000;
    const session = await createSession(ctx.db, accountId, { kind, remember, ttlMs, ip: request.ip, userAgent: request.headers['user-agent'] });
    return { ...session, ttlMs };
  };

  app.post('/api/auth/register', async (request, reply) => {
    if (!ctx.limiter.take(`register:${request.ip}`, 5, 60 * 60_000)) throw tooMany('Too many new accounts from your address.');
    const body = credentials.extend({ kind: clientKind }).parse(request.body);
    const account = await createAccount(ctx, body.username, body.password);
    const session = await openSession(request, account.id, body.kind, false);
    if (body.kind === 'web') setSession(reply, session.token, session.ttlMs);
    // Registering also signs the player in.
    await ctx.db.run('UPDATE accounts SET last_login_at = ? WHERE id = ?', [Date.now(), account.id]);
    await audit(ctx, { id: account.id, name: account.username, ip: request.ip }, 'auth.register', account.id, { kind: body.kind });
    return { account: { id: account.id, username: account.username, role: account.role }, recoveryCodes: account.recoveryCodes, token: body.kind === 'client' ? session.token : undefined };
  });

  app.post('/api/auth/login', async (request, reply) => {
    const body = credentials.extend({ kind: clientKind, remember: z.boolean().default(false) }).parse(request.body);
    const account = await checkLogin(ctx, body.username, body.password, request.ip);
    const session = await openSession(request, account.id, body.kind, body.remember);
    if (body.kind === 'web') setSession(reply, session.token, session.ttlMs);
    await audit(ctx, { id: account.id, name: account.username, ip: request.ip }, 'auth.login', account.id, { kind: body.kind });
    return { account: { id: account.id, username: account.username, role: account.role }, expiresAt: session.expiresAt, token: body.kind === 'client' ? session.token : undefined };
  });

  app.post('/api/auth/logout', async (request, reply) => {
    const auth = await requireAuth(ctx, request);
    await revokeSession(ctx.db, auth.account.id, auth.session.id);
    reply.header('set-cookie', sessionCookie('', 0));
    return { ok: true };
  });

  app.post('/api/auth/recover', async (request) => {
    const body = z.object({ username: z.string().max(32), code: z.string().max(40), newPassword: z.string().max(200) }).parse(request.body);
    await recoverAccount(ctx, body.username, body.code, body.newPassword, request.ip);
    return { ok: true };
  });

  app.get('/api/me', async (request) => {
    const { account, session } = await requireAuth(ctx, request);
    return {
      account: { id: account.id, username: account.username, role: account.role, roleLabel: ROLE_LABELS[account.role], createdAt: account.created_at, lastLoginAt: account.last_login_at, mutedUntil: account.muted_until },
      permissions: permissionsFor(account.role),
      sessionId: session.id,
      link: (await linkForAccount(ctx, account.id)) ?? null,
      characters: await listCharacters(ctx, account.id),
      maxCharacters: (await getConfig(ctx, 'server')).maxCharacters,
      adminUrl: hasPermission(account.role, 'dashboard.view') ? ctx.config.adminUrl : null,
      minecraftAddress: ctx.config.minecraftAddress,
    };
  });

  // Personal HUD layout: only presentation overrides, never on components an admin locked.
  app.get('/api/me/hud', async (request) => {
    const { account } = await requireAuth(ctx, request);
    return { published: await publishedDoc(ctx, 'hud'), overrides: await playerSettings(ctx, account.id, 'hud') };
  });

  app.put('/api/me/hud', async (request) => {
    const { account } = await requireAuth(ctx, request);
    const { overrides } = z.object({ overrides: z.record(z.string(), z.unknown()) }).parse(request.body);
    return { overrides: await savePlayerSettings(ctx, account.id, 'hud', overrides) };
  });

  app.post('/api/me/password', async (request) => {
    const { account, session } = await requireAuth(ctx, request);
    if (!ctx.limiter.take(`pw:${account.id}`, 5, 15 * 60_000)) throw tooMany();
    const body = z.object({ current: z.string().max(200), next: z.string().max(200) }).parse(request.body);
    await changePassword(ctx, account.id, body.current, body.next, session.id);
    await audit(ctx, { id: account.id, name: account.username, ip: request.ip }, 'auth.password_changed', account.id);
    return { ok: true };
  });

  app.post('/api/me/recovery-codes', async (request) => {
    const { account } = await requireAuth(ctx, request);
    if (!ctx.limiter.take(`codes:${account.id}`, 3, 15 * 60_000)) throw tooMany();
    const { password } = z.object({ password: z.string().max(200) }).parse(request.body);
    const row = await ctx.db.get('SELECT password_hash FROM accounts WHERE id = ?', [account.id]);
    if (!(await verifyPassword(row!.password_hash, password))) throw forbidden('Your password is incorrect.');
    return { recoveryCodes: await issueRecoveryCodes(ctx, account.id) };
  });

  app.get('/api/me/sessions', async (request) => {
    const { account, session } = await requireAuth(ctx, request);
    return { current: session.id, sessions: await listSessions(ctx.db, account.id) };
  });

  app.delete<{ Params: { id: string } }>('/api/me/sessions/:id', async (request) => {
    const { account } = await requireAuth(ctx, request);
    const result = await revokeSession(ctx.db, account.id, request.params.id);
    if (!result.changes) throw notFound('Session not found.');
    return { ok: true };
  });

  app.post('/api/me/sessions/revoke-others', async (request) => {
    const { account, session } = await requireAuth(ctx, request);
    await revokeAllSessions(ctx.db, account.id, session.id);
    return { ok: true };
  });

  // Minecraft linking and the "Play" button.
  app.post('/api/me/link', async (request) => {
    const { account } = await requireAuth(ctx, request);
    const { code } = z.object({ code: z.string().max(16) }).parse(request.body);
    const linked = await redeemLinkCode(ctx, account, code);
    return { uuid: linked.uuid, name: linked.name };
  });

  app.delete('/api/me/link', async (request) => {
    const { account } = await requireAuth(ctx, request);
    await unlink(ctx, account);
    return { ok: true };
  });

  app.post('/api/me/play', async (request) => {
    const { account } = await requireAuth(ctx, request);
    if (!ctx.limiter.take(`play:${account.id}`, 20, 60_000)) throw tooMany();
    const ticket = await issueTicket(ctx, account.id);
    return { expiresAt: ticket.expiresAt, address: ctx.config.minecraftAddress };
  });

  app.get('/api/characters', async (request) => {
    const { account } = await requireAuth(ctx, request);
    return { characters: await listCharacters(ctx, account.id) };
  });

  app.post('/api/characters', async (request) => {
    const { account } = await requireAuth(ctx, request);
    const body = z.object({ firstName: z.string().max(32), lastName: z.string().max(32), backstory: z.string().max(400).optional() }).parse(request.body);
    return createCharacter(ctx, account.id, body);
  });

  app.post<{ Params: { id: string } }>('/api/characters/:id/select', async (request) => {
    const { account } = await requireAuth(ctx, request);
    return selectCharacter(ctx, account.id, request.params.id);
  });

  app.delete<{ Params: { id: string } }>('/api/characters/:id', async (request) => {
    const { account } = await requireAuth(ctx, request);
    await deleteCharacter(ctx, account.id, request.params.id);
    return { ok: true };
  });

  // The phone, for the website and the enhanced client.
  app.get<{ Params: { view: string }; Querystring: { id?: string; q?: string } }>('/api/phone/:view', async (request) => {
    const me = await requireCharacter(ctx, request);
    return phoneView(ctx, me, request.params.view, request.query);
  });

  app.post<{ Params: { action: string } }>('/api/phone/:action', async (request) => {
    const me = await requireCharacter(ctx, request);
    if (!ctx.limiter.take(`phone:${me.account.id}`, 120, 60_000)) throw tooMany('Slow down a little.');
    return phoneAction(ctx, me, request.params.action, request.body);
  });
}
