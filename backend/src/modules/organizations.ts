import { badRequest, conflict, forbidden, notFound } from '../lib/errors.ts';
import { newId } from '../lib/util.ts';
import { nameOf } from './communication.ts';
import type { Ctx } from './context.ts';
import { assertAmount, credit, debit, record, walletChanged } from './economy.ts';
import { notify } from './notifications.ts';
import { getConfig } from './settings.ts';

const RANK = { member: 0, officer: 1, owner: 2 } as const;
type Rank = keyof typeof RANK;

async function membershipOf(ctx: Ctx, characterId: string) {
  return ctx.db.get<{ org_id: string; rank: Rank }>('SELECT org_id, rank FROM org_members WHERE character_id = ?', [characterId]);
}

async function requireRank(ctx: Ctx, characterId: string, rank: Rank) {
  const m = await membershipOf(ctx, characterId);
  if (!m) throw badRequest('You are not in an organization.');
  if (RANK[m.rank] < RANK[rank]) throw forbidden(`Only ${rank}s and above can do that.`);
  return m;
}

export async function myOrganization(ctx: Ctx, characterId: string) {
  const invites = await ctx.db.all('SELECT i.id, o.name, o.tag, o.kind FROM org_invites i JOIN organizations o ON o.id = i.org_id WHERE i.character_id = ?', [characterId]);
  const m = await membershipOf(ctx, characterId);
  if (!m) return { organization: null, invites };
  const org = (await ctx.db.get('SELECT id, name, tag, kind, description, balance FROM organizations WHERE id = ?', [m.org_id]))!;
  const members = await ctx.db.all(
    'SELECT c.id, c.first_name, c.last_name, o.rank FROM org_members o JOIN characters c ON c.id = o.character_id WHERE o.org_id = ? ORDER BY o.joined_at',
    [m.org_id],
  );
  const chat = await ctx.db.get('SELECT id FROM conversations WHERE org_id = ?', [m.org_id]);
  return {
    organization: { ...org, rank: m.rank, conversationId: chat?.id ?? null, members: members.map((r) => ({ id: r.id, name: `${r.first_name} ${r.last_name}`, rank: r.rank })) },
    invites,
  };
}

export const listOrganizations = (ctx: Ctx) =>
  ctx.db.all('SELECT o.id, o.name, o.tag, o.kind, o.description, (SELECT COUNT(*) FROM org_members m WHERE m.org_id = o.id) AS members FROM organizations o ORDER BY o.name LIMIT 50');

async function joinChat(ctx: Ctx, orgId: string, characterId: string) {
  const chat = await ctx.db.get('SELECT id FROM conversations WHERE org_id = ?', [orgId]);
  if (chat) await ctx.db.run('INSERT INTO conversation_members (conversation_id, character_id, joined_at) VALUES (?,?,?) ON CONFLICT (conversation_id, character_id) DO NOTHING', [chat.id, characterId, Date.now()]);
}

export async function createOrganization(ctx: Ctx, characterId: string, input: { name: string; tag: string; kind: 'organization' | 'faction'; description?: string }) {
  const name = input.name.trim();
  const tag = input.tag.trim().toUpperCase();
  if (!/^[\p{L}\p{N} '&-]{3,28}$/u.test(name)) throw badRequest('Names are 3-28 letters or numbers.');
  if (!/^[A-Z0-9]{2,5}$/.test(tag)) throw badRequest('Tags are 2-5 letters or numbers.');
  const { orgCreationCost } = await getConfig(ctx, 'economy');
  const id = newId();
  await ctx.db.tx(async () => {
    if (await membershipOf(ctx, characterId)) throw conflict('Leave your current organization first.');
    if (await ctx.db.get('SELECT 1 AS x FROM organizations WHERE name_key = ?', [name.toLowerCase()])) throw conflict('That name is taken.');
    if (orgCreationCost > 0) {
      await debit(ctx, characterId, 'bank', orgCreationCost);
      await record(ctx, { kind: 'org_creation', from: characterId, amount: orgCreationCost, memo: name });
    }
    await ctx.db.run('INSERT INTO organizations (id, name, name_key, tag, kind, description, created_at) VALUES (?,?,?,?,?,?,?)', [id, name, name.toLowerCase(), tag, input.kind, (input.description ?? '').slice(0, 200), Date.now()]);
    await ctx.db.run("INSERT INTO org_members (character_id, org_id, rank, joined_at) VALUES (?,?,'owner',?)", [characterId, id, Date.now()]);
    const conversationId = newId();
    await ctx.db.run("INSERT INTO conversations (id, kind, title, org_id, created_at, last_message_at) VALUES (?,'org',?,?,?,?)", [conversationId, `[${tag}] ${name}`, id, Date.now(), Date.now()]);
    await joinChat(ctx, id, characterId);
  });
  await walletChanged(ctx, characterId);
  return { id };
}

export async function invite(ctx: Ctx, characterId: string, targetId: string) {
  const m = await requireRank(ctx, characterId, 'officer');
  if (!(await ctx.db.get('SELECT 1 AS x FROM characters WHERE id = ? AND deleted_at IS NULL', [targetId]))) throw notFound('That person does not exist.');
  if (await membershipOf(ctx, targetId)) throw conflict('They are already in an organization.');
  await ctx.db.run('INSERT INTO org_invites (id, org_id, character_id, invited_by, created_at) VALUES (?,?,?,?,?) ON CONFLICT (org_id, character_id) DO NOTHING', [newId(), m.org_id, targetId, characterId, Date.now()]);
  const org = (await ctx.db.get('SELECT name FROM organizations WHERE id = ?', [m.org_id]))!;
  await notify(ctx, targetId, 'org', 'Organization invite', `${await nameOf(ctx, characterId)} invited you to ${org.name}.`);
}

export async function respondInvite(ctx: Ctx, characterId: string, inviteId: string, accept: boolean) {
  const row = await ctx.db.get('SELECT org_id FROM org_invites WHERE id = ? AND character_id = ?', [inviteId, characterId]);
  if (!row) throw notFound('Invite not found.');
  await ctx.db.tx(async () => {
    await ctx.db.run('DELETE FROM org_invites WHERE id = ?', [inviteId]);
    if (!accept) return;
    if (await membershipOf(ctx, characterId)) throw conflict('Leave your current organization first.');
    await ctx.db.run("INSERT INTO org_members (character_id, org_id, rank, joined_at) VALUES (?,?,'member',?)", [characterId, row.org_id, Date.now()]);
    await joinChat(ctx, row.org_id, characterId);
  });
}

async function removeMember(ctx: Ctx, orgId: string, characterId: string) {
  await ctx.db.run('DELETE FROM org_members WHERE character_id = ? AND org_id = ?', [characterId, orgId]);
  const chat = await ctx.db.get('SELECT id FROM conversations WHERE org_id = ?', [orgId]);
  if (chat) await ctx.db.run('DELETE FROM conversation_members WHERE conversation_id = ? AND character_id = ?', [chat.id, characterId]);
}

export async function leaveOrganization(ctx: Ctx, characterId: string) {
  const m = await requireRank(ctx, characterId, 'member');
  await ctx.db.tx(async () => {
    if (m.rank === 'owner') {
      const others = (await ctx.db.get('SELECT COUNT(*) AS n FROM org_members WHERE org_id = ? AND character_id <> ?', [m.org_id, characterId]))!.n;
      if (others > 0) throw forbidden('Promote another member to owner first.');
      const org = (await ctx.db.get('SELECT balance, name FROM organizations WHERE id = ?', [m.org_id]))!;
      if (org.balance > 0) {
        await credit(ctx, characterId, 'bank', org.balance);
        await record(ctx, { kind: 'org_disband', to: characterId, amount: org.balance, memo: org.name });
      }
      await ctx.db.run('DELETE FROM organizations WHERE id = ?', [m.org_id]);
    } else {
      await removeMember(ctx, m.org_id, characterId);
    }
  });
  await walletChanged(ctx, characterId);
}

export async function kickMember(ctx: Ctx, characterId: string, targetId: string) {
  const m = await requireRank(ctx, characterId, 'officer');
  const target = await membershipOf(ctx, targetId);
  if (!target || target.org_id !== m.org_id) throw notFound('They are not a member.');
  if (RANK[target.rank] >= RANK[m.rank]) throw forbidden('You can only remove members below your rank.');
  await removeMember(ctx, m.org_id, targetId);
  await notify(ctx, targetId, 'org', 'Removed from organization', 'You are no longer a member.');
}

export async function setRank(ctx: Ctx, characterId: string, targetId: string, rank: Rank) {
  const m = await requireRank(ctx, characterId, 'owner');
  const target = await membershipOf(ctx, targetId);
  if (!target || target.org_id !== m.org_id || targetId === characterId) throw notFound('Pick another member.');
  await ctx.db.tx(async () => {
    await ctx.db.run('UPDATE org_members SET rank = ? WHERE character_id = ?', [rank, targetId]);
    if (rank === 'owner') await ctx.db.run("UPDATE org_members SET rank = 'officer' WHERE character_id = ?", [characterId]);
  });
  await notify(ctx, targetId, 'org', 'Rank changed', `You are now ${rank}.`);
}

export async function treasury(ctx: Ctx, characterId: string, direction: 'deposit' | 'withdraw', amount: number) {
  await assertAmount(ctx, amount);
  const m = await requireRank(ctx, characterId, direction === 'withdraw' ? 'officer' : 'member');
  await ctx.db.tx(async () => {
    if (direction === 'deposit') {
      await debit(ctx, characterId, 'bank', amount);
      await ctx.db.run('UPDATE organizations SET balance = balance + ? WHERE id = ?', [amount, m.org_id]);
    } else {
      const result = await ctx.db.run('UPDATE organizations SET balance = balance - ? WHERE id = ? AND balance >= ?', [amount, m.org_id, amount]);
      if (result.changes !== 1) throw conflict('The treasury does not hold that much.');
      await credit(ctx, characterId, 'bank', amount);
    }
    await record(ctx, { kind: `org_${direction}`, from: direction === 'deposit' ? characterId : null, to: direction === 'withdraw' ? characterId : null, amount });
  });
  await walletChanged(ctx, characterId);
}
