import { badRequest, forbidden, notFound, tooMany } from '../lib/errors.ts';
import { monotonicNow, newId } from '../lib/util.ts';
import type { Ctx } from './context.ts';
import { progressMissions } from './missions.ts';
import { playerSettings } from './playersettings.ts';

export const nameOf = async (ctx: Ctx, characterId: string): Promise<string> => {
  const row = await ctx.db.get('SELECT first_name, last_name FROM characters WHERE id = ?', [characterId]);
  return row ? `${row.first_name} ${row.last_name}` : 'Unknown';
};

/** Who is online, from the latest game server heartbeat. */
export async function onlineCharacterIds(ctx: Ctx): Promise<Set<string>> {
  const rows = await ctx.db.all('SELECT data_json FROM server_status WHERE updated_at > ?', [Date.now() - 20_000]);
  return new Set(rows.flatMap((r) => (JSON.parse(r.data_json).players ?? []).map((p: any) => p.characterId).filter(Boolean)));
}

export async function searchDirectory(ctx: Ctx, characterId: string, q: string) {
  const term = `%${q.trim().toLowerCase().replace(/[%_]/g, '')}%`;
  const rows = await ctx.db.all(
    'SELECT id, first_name, last_name FROM characters WHERE deleted_at IS NULL AND id <> ? AND name_key LIKE ? ORDER BY name_key LIMIT 20',
    [characterId, term],
  );
  const online = await onlineCharacterIds(ctx);
  return rows.map((r) => ({ id: r.id, name: `${r.first_name} ${r.last_name}`, online: online.has(r.id) }));
}

export async function findByName(ctx: Ctx, name: string): Promise<string> {
  const row = await ctx.db.get('SELECT id FROM characters WHERE name_key = ? AND deleted_at IS NULL', [name.trim().toLowerCase()]);
  if (row) return row.id;
  // Fall back to the Minecraft name of the linked account's active character.
  const byMinecraft = await ctx.db.get(
    'SELECT s.active_character_id AS id FROM minecraft_links m JOIN account_state s ON s.account_id = m.account_id WHERE LOWER(m.name) = ?',
    [name.trim().toLowerCase()],
  );
  if (byMinecraft?.id) return byMinecraft.id;
  throw notFound(`No citizen named "${name}".`);
}

export async function listContacts(ctx: Ctx, characterId: string) {
  const rows = await ctx.db.all(
    'SELECT c.id, c.first_name, c.last_name FROM contacts k JOIN characters c ON c.id = k.contact_id WHERE k.owner_id = ? AND c.deleted_at IS NULL ORDER BY c.name_key',
    [characterId],
  );
  const online = await onlineCharacterIds(ctx);
  return rows.map((r) => ({ id: r.id, name: `${r.first_name} ${r.last_name}`, online: online.has(r.id) }));
}

export async function addContact(ctx: Ctx, characterId: string, contactId: string) {
  if (characterId === contactId) throw badRequest('You cannot add yourself.');
  const other = await ctx.db.get('SELECT 1 AS x FROM characters WHERE id = ? AND deleted_at IS NULL', [contactId]);
  if (!other) throw notFound('That person does not exist.');
  await ctx.db.run('INSERT INTO contacts (owner_id, contact_id, created_at) VALUES (?,?,?) ON CONFLICT (owner_id, contact_id) DO NOTHING', [characterId, contactId, Date.now()]);
}

export const removeContact = (ctx: Ctx, characterId: string, contactId: string) =>
  ctx.db.run('DELETE FROM contacts WHERE owner_id = ? AND contact_id = ?', [characterId, contactId]);

/** Privacy: recipients can restrict direct messages to their contacts. */
async function assertMayMessage(ctx: Ctx, from: string, to: string) {
  const owner = await ctx.db.get('SELECT account_id FROM characters WHERE id = ? AND deleted_at IS NULL', [to]);
  if (!owner) throw notFound('That person does not exist.');
  const settings = await playerSettings(ctx, owner.account_id, 'phone');
  if (settings.privacy === 'contacts' && !(await ctx.db.get('SELECT 1 AS x FROM contacts WHERE owner_id = ? AND contact_id = ?', [to, from]))) {
    throw forbidden('This person only accepts messages from their contacts.');
  }
}

export async function openDirect(ctx: Ctx, characterId: string, otherId: string): Promise<string> {
  if (characterId === otherId) throw badRequest('You cannot message yourself.');
  const directKey = [characterId, otherId].sort().join(':');
  const existing = await ctx.db.get('SELECT id FROM conversations WHERE direct_key = ?', [directKey]);
  if (existing) return existing.id;
  await assertMayMessage(ctx, characterId, otherId);
  const id = newId();
  await ctx.db.tx(async () => {
    await ctx.db.run('INSERT INTO conversations (id, kind, direct_key, created_at) VALUES (?,?,?,?)', [id, 'direct', directKey, Date.now()]);
    for (const member of [characterId, otherId]) {
      await ctx.db.run('INSERT INTO conversation_members (conversation_id, character_id, joined_at) VALUES (?,?,?)', [id, member, Date.now()]);
    }
  });
  return id;
}

export async function createGroup(ctx: Ctx, characterId: string, title: string, memberIds: string[]) {
  const members = [...new Set(memberIds)].filter((m) => m !== characterId);
  if (members.length < 1 || members.length > 19) throw badRequest('Pick 1 to 19 other people.');
  for (const member of members) await assertMayMessage(ctx, characterId, member);
  const id = newId();
  await ctx.db.tx(async () => {
    await ctx.db.run('INSERT INTO conversations (id, kind, title, created_at, last_message_at) VALUES (?,?,?,?,?)', [id, 'group', title.trim().slice(0, 40) || 'Group', Date.now(), Date.now()]);
    for (const member of [characterId, ...members]) {
      await ctx.db.run('INSERT INTO conversation_members (conversation_id, character_id, joined_at) VALUES (?,?,?)', [id, member, Date.now()]);
    }
  });
  return id;
}

export async function leaveGroup(ctx: Ctx, characterId: string, conversationId: string) {
  const conv = await ctx.db.get('SELECT kind FROM conversations WHERE id = ?', [conversationId]);
  if (conv?.kind !== 'group') throw badRequest('Only group chats can be left.');
  await ctx.db.run('DELETE FROM conversation_members WHERE conversation_id = ? AND character_id = ?', [conversationId, characterId]);
}

async function membership(ctx: Ctx, characterId: string, conversationId: string) {
  const row = await ctx.db.get(
    `SELECT c.id, c.kind, c.title, c.org_id, m.last_read_at FROM conversations c JOIN conversation_members m ON m.conversation_id = c.id
     WHERE c.id = ? AND m.character_id = ?`,
    [conversationId, characterId],
  );
  if (!row) throw notFound('Conversation not found.');
  return row;
}

async function titleFor(ctx: Ctx, conv: { id: string; kind: string; title: string }, viewer: string) {
  if (conv.kind !== 'direct') return conv.title;
  const other = await ctx.db.get('SELECT character_id FROM conversation_members WHERE conversation_id = ? AND character_id <> ?', [conv.id, viewer]);
  return other ? nameOf(ctx, other.character_id) : 'Deleted user';
}

export async function listConversations(ctx: Ctx, characterId: string) {
  const rows = await ctx.db.all(
    `SELECT c.id, c.kind, c.title, c.last_message_at, m.last_read_at,
       (SELECT COUNT(*) FROM messages x WHERE x.conversation_id = c.id AND x.created_at > m.last_read_at AND x.sender_id <> m.character_id) AS unread
     FROM conversations c JOIN conversation_members m ON m.conversation_id = c.id
     WHERE m.character_id = ? AND (c.last_message_at > 0 OR c.kind <> 'direct') ORDER BY c.last_message_at DESC LIMIT 50`,
    [characterId],
  );
  const online = await onlineCharacterIds(ctx);
  return Promise.all(rows.map(async (c) => {
    const last = await ctx.db.get('SELECT body, sender_id, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT 1', [c.id]);
    const other = c.kind === 'direct' ? await ctx.db.get('SELECT character_id FROM conversation_members WHERE conversation_id = ? AND character_id <> ?', [c.id, characterId]) : undefined;
    return {
      id: c.id as string,
      kind: c.kind as string,
      title: await titleFor(ctx, c as any, characterId),
      unread: c.unread as number,
      lastMessage: last ? { body: last.body, mine: last.sender_id === characterId, at: last.created_at } : null,
      online: other ? online.has(other.character_id) : false,
    };
  }));
}

export async function readMessages(ctx: Ctx, characterId: string, conversationId: string, markRead = true) {
  const conv = await membership(ctx, characterId, conversationId);
  const rows = await ctx.db.all(
    `SELECT x.id, x.body, x.sender_id, x.created_at, c.first_name, c.last_name FROM messages x JOIN characters c ON c.id = x.sender_id
     WHERE x.conversation_id = ? ORDER BY x.created_at DESC LIMIT 60`,
    [conversationId],
  );
  if (markRead && rows.length) {
    await ctx.db.run('UPDATE conversation_members SET last_read_at = ? WHERE conversation_id = ? AND character_id = ?', [rows[0].created_at, conversationId, characterId]);
  }
  const members = await ctx.db.all('SELECT c.id, c.first_name, c.last_name FROM conversation_members m JOIN characters c ON c.id = m.character_id WHERE m.conversation_id = ?', [conversationId]);
  return {
    id: conversationId,
    kind: conv.kind as string,
    title: await titleFor(ctx, conv as any, characterId),
    members: members.map((m) => ({ id: m.id, name: `${m.first_name} ${m.last_name}` })),
    messages: rows.reverse().map((m) => ({ id: m.id, body: m.body, mine: m.sender_id === characterId, sender: `${m.first_name} ${m.last_name}`, at: m.created_at })),
  };
}

export async function sendMessage(ctx: Ctx, characterId: string, conversationId: string, body: string) {
  const text = body.trim();
  if (!text) throw badRequest('Message is empty.');
  if (text.length > 500) throw badRequest('Messages are limited to 500 characters.');
  if (!ctx.limiter.take(`msg:${characterId}`, 20, 30_000)) throw tooMany('You are sending messages too quickly.');
  const conv = await membership(ctx, characterId, conversationId);
  const others = (await ctx.db.all('SELECT character_id FROM conversation_members WHERE conversation_id = ? AND character_id <> ?', [conversationId, characterId])).map((r) => r.character_id as string);
  if (conv.kind === 'direct') {
    if (!others.length) throw notFound('That person is no longer available.');
    await assertMayMessage(ctx, characterId, others[0]);
  }
  const id = newId();
  const at = monotonicNow();
  await ctx.db.tx(async () => {
    await ctx.db.run('INSERT INTO messages (id, conversation_id, sender_id, body, created_at) VALUES (?,?,?,?,?)', [id, conversationId, characterId, text, at]);
    await ctx.db.run('UPDATE conversations SET last_message_at = ? WHERE id = ?', [at, conversationId]);
    await ctx.db.run('UPDATE conversation_members SET last_read_at = ? WHERE conversation_id = ? AND character_id = ?', [at, conversationId, characterId]);
  });
  const sender = await nameOf(ctx, characterId);
  const links = others.length
    ? await ctx.db.all(`SELECT m.uuid FROM characters c JOIN minecraft_links m ON m.account_id = c.account_id JOIN account_state s ON s.account_id = c.account_id AND s.active_character_id = c.id WHERE c.id IN (${others.map(() => '?').join(',')})`, others)
    : [];
  ctx.bus.emit('message.new', { conversationId, id, from: sender, body: text, at, title: conv.title, kind: conv.kind, uuids: links.map((l) => l.uuid) }, { server: true, characters: [characterId, ...others] });
  await progressMissions(ctx, characterId, 'message_sent');
  return { id, at };
}
