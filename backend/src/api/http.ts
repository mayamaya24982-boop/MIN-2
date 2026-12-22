import type { FastifyReply, FastifyRequest } from 'fastify';
import { hasPermission, type Permission } from '@thamburaan/shared/roles';
import { authenticateToken, type AuthContext } from '../authentication/sessions.ts';
import { AppError, forbidden, unauthorized } from '../lib/errors.ts';
import { safeEqual } from '../lib/util.ts';
import { activeCharacterId } from '../modules/characters.ts';
import type { Ctx } from '../modules/context.ts';

export const COOKIE = 'thb_session';

export function readCookie(header: string | undefined, name: string): string | undefined {
  for (const part of (header ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return undefined;
}

export function sessionCookie(token: string, maxAgeSeconds: number): string {
  const sameSite = (process.env.COOKIE_SAMESITE || 'strict').toLowerCase();
  const secure = process.env.NODE_ENV === 'production' || sameSite === 'none';
  const attributes = [`${COOKIE}=${token}`, 'Path=/', 'HttpOnly', `Max-Age=${maxAgeSeconds}`, `SameSite=${sameSite === 'none' ? 'None' : sameSite === 'lax' ? 'Lax' : 'Strict'}`];
  if (secure) attributes.push('Secure');
  if (sameSite === 'none') attributes.push('Partitioned');
  return attributes.join('; ');
}

/** Resolves the bearer token or session cookie. Cookie requests that change state need the CSRF header. */
export async function requireAuth(ctx: Ctx, request: FastifyRequest, permission?: Permission): Promise<AuthContext> {
  const header = request.headers.authorization;
  const bearer = header?.startsWith('Bearer ') ? header.slice(7).trim() : undefined;
  const cookie = bearer ? undefined : readCookie(request.headers.cookie, COOKIE);
  const token = bearer ?? cookie;
  if (!token) throw unauthorized();
  if (cookie && request.method !== 'GET' && request.method !== 'HEAD' && request.headers['x-thb-csrf'] !== '1') {
    throw new AppError(403, 'csrf', 'Missing request verification header.');
  }
  const auth = await authenticateToken(ctx.db, token);
  if (!auth) throw unauthorized('Your session has expired. Please sign in again.');
  if (permission && !hasPermission(auth.account.role, permission)) throw forbidden();
  return { ...auth, viaCookie: !!cookie };
}

export async function requireCharacter(ctx: Ctx, request: FastifyRequest) {
  const auth = await requireAuth(ctx, request);
  const characterId = await activeCharacterId(ctx, auth.account.id);
  if (!characterId) throw new AppError(409, 'no_character', 'Create or select a character first.');
  return { account: auth.account, characterId };
}

export function requireServer(ctx: Ctx, request: FastifyRequest) {
  const key = request.headers['x-server-key'];
  if (typeof key !== 'string' || !safeEqual(key, ctx.config.serverApiKey)) throw unauthorized('Invalid server key.');
}

export function setSession(reply: FastifyReply, token: string, ttlMs: number) {
  reply.header('set-cookie', sessionCookie(token, Math.floor(ttlMs / 1000)));
}
