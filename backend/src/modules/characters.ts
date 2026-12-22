import { badRequest, conflict, forbidden, notFound } from '../lib/errors.ts';
import { newId } from '../lib/util.ts';
import { audit, playerActor } from './audit.ts';
import type { Ctx } from './context.ts';
import { getConfig } from './settings.ts';

const NAME_PATTERN = /^[\p{L}][\p{L}'-]{1,15}$/u;
export const levelFor = (xp: number) => Math.floor(Math.sqrt(xp / 100)) + 1;

export type Character = {
  id: string; account_id: string; slot: number; first_name: string; last_name: string; backstory: string;
  xp: number; playtime_seconds: number; reputation: number; created_at: number;
};

const publicCharacter = (c: any) => ({
  id: c.id as string,
  slot: c.slot as number,
  firstName: c.first_name as string,
  lastName: c.last_name as string,
  name: `${c.first_name} ${c.last_name}`,
  backstory: c.backstory as string,
  level: levelFor(c.xp),
  xp: c.xp as number,
  reputation: c.reputation as number,
  playtimeSeconds: c.playtime_seconds as number,
  cash: (c.cash ?? 0) as number,
  bank: (c.bank ?? 0) as number,
  job: (c.job_name ?? null) as string | null,
});

const SELECT = `SELECT c.*, w.cash, w.bank, j.name AS job_name FROM characters c
  LEFT JOIN wallets w ON w.character_id = c.id
  LEFT JOIN character_jobs cj ON cj.character_id = c.id
  LEFT JOIN jobs j ON j.id = cj.job_id`;

export async function listCharacters(ctx: Ctx, accountId: string) {
  const rows = await ctx.db.all(`${SELECT} WHERE c.account_id = ? AND c.deleted_at IS NULL ORDER BY c.slot`, [accountId]);
  const active = await activeCharacterId(ctx, accountId);
  return rows.map((r) => ({ ...publicCharacter(r), active: r.id === active }));
}

export async function getCharacter(ctx: Ctx, characterId: string) {
  const row = await ctx.db.get(`${SELECT} WHERE c.id = ? AND c.deleted_at IS NULL`, [characterId]);
  return row ? { ...publicCharacter(row), accountId: row.account_id as string } : undefined;
}

export async function activeCharacterId(ctx: Ctx, accountId: string): Promise<string | null> {
  const row = await ctx.db.get(
    'SELECT s.active_character_id AS id FROM account_state s JOIN characters c ON c.id = s.active_character_id WHERE s.account_id = ? AND c.deleted_at IS NULL',
    [accountId],
  );
  return row?.id ?? null;
}

export async function createCharacter(ctx: Ctx, accountId: string, input: { firstName: string; lastName: string; backstory?: string }) {
  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  if (!NAME_PATTERN.test(firstName) || !NAME_PATTERN.test(lastName)) throw badRequest('Names are 2-16 letters (apostrophes and hyphens allowed).', 'invalid_name');
  const { maxCharacters } = await getConfig(ctx, 'server');
  const economy = await getConfig(ctx, 'economy');
  const id = newId();
  await ctx.db.tx(async () => {
    const used = new Set((await ctx.db.all('SELECT slot FROM characters WHERE account_id = ? AND deleted_at IS NULL', [accountId])).map((r) => r.slot));
    if (used.size >= maxCharacters) throw conflict(`You can have at most ${maxCharacters} characters.`, 'character_limit');
    const slot = Array.from({ length: maxCharacters }, (_, i) => i + 1).find((s) => !used.has(s))!;
    const nameKey = `${firstName} ${lastName}`.toLowerCase();
    if (await ctx.db.get('SELECT 1 AS x FROM characters WHERE name_key = ? AND deleted_at IS NULL', [nameKey])) throw conflict('That character name is taken.', 'name_taken');
    await ctx.db.run(
      'INSERT INTO characters (id, account_id, slot, first_name, last_name, name_key, backstory, created_at) VALUES (?,?,?,?,?,?,?,?)',
      [id, accountId, slot, firstName, lastName, nameKey, (input.backstory ?? '').slice(0, 400), Date.now()],
    );
    await ctx.db.run('INSERT INTO wallets (character_id, cash, bank) VALUES (?,?,?)', [id, economy.startingCash, economy.startingBank]);
    if (!(await activeCharacterId(ctx, accountId))) await setActive(ctx, accountId, id);
  });
  await audit(ctx, await playerActor(ctx, accountId), 'character.created', id, { name: `${firstName} ${lastName}` });
  await notifyCharacterChanged(ctx, accountId);
  return (await getCharacter(ctx, id))!;
}

async function setActive(ctx: Ctx, accountId: string, characterId: string | null) {
  await ctx.db.run(
    'INSERT INTO account_state (account_id, active_character_id) VALUES (?,?) ON CONFLICT (account_id) DO UPDATE SET active_character_id = excluded.active_character_id',
    [accountId, characterId],
  );
}

export async function notifyCharacterChanged(ctx: Ctx, accountId: string) {
  const link = await ctx.db.get('SELECT uuid FROM minecraft_links WHERE account_id = ?', [accountId]);
  ctx.bus.emit('character.changed', { accountId, uuid: link?.uuid ?? null }, { server: true, accounts: [accountId] });
}

export async function selectCharacter(ctx: Ctx, accountId: string, characterId: string) {
  const c = await getCharacter(ctx, characterId);
  if (!c || c.accountId !== accountId) throw notFound('Character not found.');
  await setActive(ctx, accountId, characterId);
  await notifyCharacterChanged(ctx, accountId);
  return c;
}

export async function deleteCharacter(ctx: Ctx, accountId: string, characterId: string) {
  const c = await getCharacter(ctx, characterId);
  if (!c || c.accountId !== accountId) throw notFound('Character not found.');
  await ctx.db.tx(async () => {
    const membership = await ctx.db.get('SELECT rank, org_id FROM org_members WHERE character_id = ?', [characterId]);
    if (membership?.rank === 'owner') throw forbidden('Transfer or disband your organization before deleting this character.');
    await ctx.db.run('DELETE FROM org_members WHERE character_id = ?', [characterId]);
    await ctx.db.run('DELETE FROM character_jobs WHERE character_id = ?', [characterId]);
    await ctx.db.run('UPDATE properties SET owner_character_id = NULL, purchased_at = NULL WHERE owner_character_id = ?', [characterId]);
    await ctx.db.run('UPDATE characters SET deleted_at = ? WHERE id = ?', [Date.now(), characterId]);
    const next = await ctx.db.get('SELECT id FROM characters WHERE account_id = ? AND deleted_at IS NULL ORDER BY slot LIMIT 1', [accountId]);
    await setActive(ctx, accountId, next?.id ?? null);
  });
  await audit(ctx, await playerActor(ctx, accountId), 'character.deleted', characterId, { name: c.name });
  await notifyCharacterChanged(ctx, accountId);
}
