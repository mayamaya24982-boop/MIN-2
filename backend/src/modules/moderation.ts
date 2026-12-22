import { canActOn, hasPermission, type Permission, type Role } from '@thamburaan/shared/roles';
import { revokeAllSessions } from '../authentication/sessions.ts';
import { badRequest, forbidden, notFound } from '../lib/errors.ts';
import { newId } from '../lib/util.ts';
import { audit, recordEvent } from './audit.ts';
import type { Actor, Ctx } from './context.ts';
import { getConfig } from './settings.ts';

export const PERMANENT = Date.UTC(9999, 0, 1);
export type ModAction = 'warn' | 'mute' | 'unmute' | 'kick' | 'ban' | 'unban';

const requiredPermission = (action: ModAction, minutes?: number): Permission =>
  action === 'ban' ? (minutes ? 'moderation.tempban' : 'moderation.ban')
    : action === 'unban' ? 'moderation.ban'
      : action === 'warn' ? 'moderation.warn'
        : action === 'kick' ? 'moderation.kick' : 'moderation.mute';

export async function moderate(ctx: Ctx, actor: Actor & { role: Role }, targetId: string, action: ModAction, reason: string, minutes?: number) {
  const needed = requiredPermission(action, minutes);
  if (!hasPermission(actor.role, needed)) throw forbidden(`Your role cannot ${action}.`);
  const target = await ctx.db.get('SELECT id, username, role FROM accounts WHERE id = ?', [targetId]);
  if (!target) throw notFound('Account not found.');
  if (target.id === actor.id || !canActOn(actor.role, target.role)) throw forbidden('You can only moderate accounts below your own role.');
  if (action !== 'unmute' && action !== 'unban' && !reason.trim()) throw badRequest('A reason is required.');
  const now = Date.now();
  const until = minutes ? now + minutes * 60_000 : PERMANENT;
  await ctx.db.tx(async () => {
    if (action === 'mute') await ctx.db.run('UPDATE accounts SET muted_until = ?, mute_reason = ? WHERE id = ?', [until, reason, targetId]);
    if (action === 'unmute') await ctx.db.run('UPDATE accounts SET muted_until = NULL, mute_reason = NULL WHERE id = ?', [targetId]);
    if (action === 'ban') {
      await ctx.db.run('UPDATE accounts SET banned_until = ?, ban_reason = ? WHERE id = ?', [until, reason, targetId]);
      await revokeAllSessions(ctx.db, targetId);
      await ctx.db.run('DELETE FROM join_tickets WHERE account_id = ?', [targetId]);
    }
    if (action === 'unban') await ctx.db.run('UPDATE accounts SET banned_until = NULL, ban_reason = NULL WHERE id = ?', [targetId]);
    await ctx.db.run('INSERT INTO moderation_actions (id, account_id, action, reason, duration_minutes, created_by, created_at) VALUES (?,?,?,?,?,?,?)', [newId(), targetId, action, reason, minutes ?? null, actor.name, now]);
    await audit(ctx, actor, `moderation.${action}`, targetId, { username: target.username, reason, minutes: minutes ?? null });
  });
  await recordEvent(ctx, 'moderation', `${actor.name}: ${action} ${target.username}`);
  const link = await ctx.db.get('SELECT uuid FROM minecraft_links WHERE account_id = ?', [targetId]);
  ctx.bus.emit('moderation', { accountId: targetId, uuid: link?.uuid ?? null, action, reason, until: action === 'mute' || action === 'ban' ? until : null }, { server: true, accounts: [targetId] });
}

// ------------------------------------------------------------------ Chat moderation

export type ChatVerdict = { allowed: boolean; reason?: string; mutedUntil?: number };

const normalizeText = (s: string) => s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[@4]/g, 'a').replace(/3/g, 'e').replace(/[1!|]/g, 'i').replace(/0/g, 'o').replace(/[$5]/g, 's');

export function containsBannedWord(message: string, banned: string[]): boolean {
  if (!banned.length) return false;
  const words = normalizeText(message).split(/[^\p{L}\p{N}]+/u);
  const joined = words.join('');
  return banned.some((raw) => {
    const word = normalizeText(raw);
    return words.includes(word) || (word.length >= 5 && joined.includes(word));
  });
}

const recent = new Map<string, { text: string; at: number }[]>();
const strikes = new Map<string, number[]>();

/** Server-authoritative chat checks: mute, spam, repeats and word filter. Every message is logged. */
export async function checkChat(ctx: Ctx, input: { uuid: string; accountId: string | null; characterName: string; channel: string; message: string }): Promise<ChatVerdict> {
  const now = Date.now();
  const config = await getConfig(ctx, 'chat');
  const account = input.accountId ? await ctx.db.get('SELECT muted_until, mute_reason FROM accounts WHERE id = ?', [input.accountId]) : undefined;
  let verdict: ChatVerdict = { allowed: true };
  const history = (recent.get(input.uuid) ?? []).filter((m) => now - m.at < 30_000);

  if (account?.muted_until && account.muted_until > now) {
    verdict = { allowed: false, reason: `You are muted${account.mute_reason ? `: ${account.mute_reason}` : ''}.`, mutedUntil: account.muted_until };
  } else if (history.filter((m) => now - m.at < 10_000).length >= config.spamPer10s) {
    verdict = { allowed: false, reason: 'Slow down - you are sending messages too quickly.' };
  } else if (history.filter((m) => m.text === input.message.toLowerCase()).length >= 2) {
    verdict = { allowed: false, reason: 'Please do not repeat the same message.' };
  } else if (containsBannedWord(input.message, config.bannedWords)) {
    const list = [...(strikes.get(input.uuid) ?? []).filter((t) => now - t < 10 * 60_000), now];
    strikes.set(input.uuid, list);
    verdict = { allowed: false, reason: `Blocked by the chat filter (warning ${list.length}/${config.strikeLimit}).` };
    if (list.length >= config.strikeLimit && input.accountId) {
      const until = now + config.muteMinutes * 60_000;
      await ctx.db.run('UPDATE accounts SET muted_until = ?, mute_reason = ? WHERE id = ?', [until, 'Automatic: chat filter', input.accountId]);
      await audit(ctx, { id: null, name: 'chat-filter' }, 'moderation.mute', input.accountId, { minutes: config.muteMinutes });
      await recordEvent(ctx, 'alert', `Auto-muted ${input.characterName || input.uuid} for ${config.muteMinutes} min`);
      strikes.delete(input.uuid);
      verdict = { allowed: false, reason: `You have been muted for ${config.muteMinutes} minutes for repeated filtered words.`, mutedUntil: until };
    }
  }
  history.push({ text: input.message.toLowerCase(), at: now });
  recent.set(input.uuid, history.slice(-20));
  await ctx.db.run('INSERT INTO chat_log (id, uuid, account_id, character_name, channel, message, blocked_reason, created_at) VALUES (?,?,?,?,?,?,?,?)', [
    newId(), input.uuid, input.accountId, input.characterName, input.channel, input.message.slice(0, 300), verdict.reason ?? null, now,
  ]);
  return verdict;
}
