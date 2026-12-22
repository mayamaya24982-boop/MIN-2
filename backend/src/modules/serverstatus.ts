import { z } from 'zod';
import { recordEvent } from './audit.ts';
import type { Ctx } from './context.ts';
import { progressMissions } from './missions.ts';
import { paySalaryTick } from './roleplay.ts';

export const HEARTBEAT = z.object({
  serverId: z.string().min(1).max(40),
  version: z.string().max(80),
  tps: z.number().min(0).max(1000),
  mspt: z.number().min(0).max(100_000),
  memoryUsedMb: z.number().min(0),
  memoryMaxMb: z.number().min(0),
  maxPlayers: z.number().int().min(0),
  players: z.array(z.object({
    uuid: z.string().max(36),
    name: z.string().max(16),
    characterId: z.string().max(36).nullable(),
    characterName: z.string().max(40).nullable(),
    authenticated: z.boolean(),
    client: z.enum(['vanilla', 'enhanced']),
    ping: z.number().int(),
    world: z.string().max(64),
    x: z.number(), y: z.number(), z: z.number(),
    vitals: z.object({ health: z.number(), hunger: z.number(), thirst: z.number(), stamina: z.number(), armor: z.number(), xp: z.number(), temperature: z.number() }).partial().optional(),
  })).max(1000),
});
export type Heartbeat = z.infer<typeof HEARTBEAT>;

const STALE_MS = 15_000;
const samples: { at: number; tps: number; players: number; memoryMb: number }[] = [];

export async function heartbeat(ctx: Ctx, data: Heartbeat) {
  const now = Date.now();
  await ctx.db.run(
    'INSERT INTO server_status (server_id, data_json, updated_at) VALUES (?,?,?) ON CONFLICT (server_id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at',
    [data.serverId, JSON.stringify(data), now],
  );
  if (!samples.length || now - samples[samples.length - 1].at >= 10_000) {
    samples.push({ at: now, tps: data.tps, players: data.players.length, memoryMb: data.memoryUsedMb });
    if (samples.length > 360) samples.shift();
  }
}

export async function serverStatus(ctx: Ctx) {
  const rows = await ctx.db.all('SELECT data_json, updated_at FROM server_status ORDER BY updated_at DESC');
  const now = Date.now();
  const servers = rows.map((r) => ({ ...(JSON.parse(r.data_json) as Heartbeat), updatedAt: r.updated_at as number, online: now - r.updated_at < STALE_MS }));
  const online = servers.filter((s) => s.online);
  return { online: online.length > 0, players: online.flatMap((s) => s.players), servers, samples };
}

export async function livePlayer(ctx: Ctx, uuid: string) {
  return (await serverStatus(ctx)).players.find((p) => p.uuid === uuid);
}

/** Playtime, mission progress and salaries for characters that are online. Runs once a minute. */
export async function gameplayTick(ctx: Ctx) {
  const { players } = await serverStatus(ctx);
  for (const player of players) {
    if (!player.authenticated || !player.characterId) continue;
    await ctx.db.run('UPDATE characters SET playtime_seconds = playtime_seconds + 60, xp = xp + 2 WHERE id = ?', [player.characterId]);
    await progressMissions(ctx, player.characterId, 'playtime_minute');
    await paySalaryTick(ctx, player.characterId);
  }
}

export async function cleanupExpired(ctx: Ctx) {
  const now = Date.now();
  await ctx.db.run('DELETE FROM link_codes WHERE expires_at < ?', [now]);
  await ctx.db.run('DELETE FROM join_tickets WHERE expires_at < ?', [now - 86_400_000]);
  await ctx.db.run('DELETE FROM sessions WHERE expires_at < ?', [now - 7 * 86_400_000]);
  await ctx.db.run('DELETE FROM chat_log WHERE created_at < ?', [now - 30 * 86_400_000]);
}

export const serverEvent = (ctx: Ctx, kind: string, message: string) => recordEvent(ctx, kind, message);
