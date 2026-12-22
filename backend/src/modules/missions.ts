import { badRequest, conflict } from '../lib/errors.ts';
import { newId } from '../lib/util.ts';
import type { Ctx } from './context.ts';
import { notify } from './notifications.ts';

export type Objective = 'message_sent' | 'transfer_made' | 'job_joined' | 'post_created' | 'item_purchased' | 'playtime_minute';

/** Server-side progress tracking. Clients can never report progress themselves. */
export async function progressMissions(ctx: Ctx, characterId: string, objective: Objective, amount = 1) {
  const completed: string[] = [];
  await ctx.db.tx(async () => {
    const missions = await ctx.db.all(
      `SELECT m.id, m.title, m.target, cm.progress, cm.completed_at FROM missions m
       LEFT JOIN character_missions cm ON cm.mission_id = m.id AND cm.character_id = ?
       WHERE m.enabled = 1 AND m.objective = ?`,
      [characterId, objective],
    );
    for (const m of missions) {
      if (m.completed_at) continue;
      const progress = Math.min(m.target, (m.progress ?? 0) + amount);
      const done = progress >= m.target;
      await ctx.db.run(
        `INSERT INTO character_missions (character_id, mission_id, progress, completed_at) VALUES (?,?,?,?)
         ON CONFLICT (character_id, mission_id) DO UPDATE SET progress = excluded.progress, completed_at = excluded.completed_at`,
        [characterId, m.id, progress, done ? Date.now() : null],
      );
      if (done) completed.push(m.title);
    }
  });
  for (const title of completed) await notify(ctx, characterId, 'mission', 'Mission complete', `${title} - claim your reward in Missions.`);
}

export const listMissions = (ctx: Ctx, characterId: string) =>
  ctx.db.all(
    `SELECT m.id, m.title, m.description, m.target, m.reward_cash, m.reward_xp, COALESCE(cm.progress, 0) AS progress,
            cm.completed_at, cm.claimed_at
     FROM missions m LEFT JOIN character_missions cm ON cm.mission_id = m.id AND cm.character_id = ?
     WHERE m.enabled = 1 ORDER BY m.title`,
    [characterId],
  );

export async function claimMission(ctx: Ctx, characterId: string, missionId: string) {
  const mission = await ctx.db.get('SELECT id, title, reward_cash, reward_xp FROM missions WHERE id = ? AND enabled = 1', [missionId]);
  if (!mission) throw badRequest('Unknown mission.');
  await ctx.db.tx(async () => {
    const claimed = await ctx.db.run(
      'UPDATE character_missions SET claimed_at = ? WHERE character_id = ? AND mission_id = ? AND completed_at IS NOT NULL AND claimed_at IS NULL',
      [Date.now(), characterId, missionId],
    );
    if (claimed.changes !== 1) throw conflict('Complete this mission before claiming it.');
    if (mission.reward_cash > 0) {
      await ctx.db.run('UPDATE wallets SET bank = bank + ? WHERE character_id = ?', [mission.reward_cash, characterId]);
      await ctx.db.run('INSERT INTO transactions (id, kind, to_character_id, amount, memo, created_at) VALUES (?,?,?,?,?,?)', [newId(), 'mission', characterId, mission.reward_cash, mission.title, Date.now()]);
    }
    await ctx.db.run('UPDATE characters SET xp = xp + ?, reputation = reputation + 1 WHERE id = ?', [mission.reward_xp, characterId]);
  });
  return { rewardCash: mission.reward_cash, rewardXp: mission.reward_xp };
}
