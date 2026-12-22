import { badRequest, conflict, forbidden, notFound } from '../lib/errors.ts';
import { newId } from '../lib/util.ts';
import { audit } from './audit.ts';
import type { Actor, Ctx } from './context.ts';
import { progressMissions } from './missions.ts';
import { notify } from './notifications.ts';
import { getConfig } from './settings.ts';

export type Purse = 'cash' | 'bank';

export const wallet = async (ctx: Ctx, characterId: string) => {
  const row = await ctx.db.get('SELECT cash, bank FROM wallets WHERE character_id = ?', [characterId]);
  if (!row) throw notFound('Wallet not found.');
  return { cash: row.cash as number, bank: row.bank as number };
};

export async function walletChanged(ctx: Ctx, ...characterIds: (string | null | undefined)[]) {
  for (const id of characterIds) {
    if (!id) continue;
    const owner = await ctx.db.get('SELECT m.uuid FROM characters c JOIN minecraft_links m ON m.account_id = c.account_id WHERE c.id = ?', [id]);
    ctx.bus.emit('wallet.changed', { characterId: id, uuid: owner?.uuid ?? null, ...(await wallet(ctx, id)) }, { server: true, characters: [id] });
  }
}

export async function assertAmount(ctx: Ctx, amount: number) {
  const { maxTransfer } = await getConfig(ctx, 'economy');
  if (!Number.isSafeInteger(amount) || amount <= 0) throw badRequest('Enter a whole amount above zero.', 'invalid_amount');
  if (amount > maxTransfer) throw badRequest(`The maximum per transaction is ${maxTransfer}.`, 'invalid_amount');
}

/** Conditional debit: fails instead of ever going negative, safe under concurrency on both databases. */
export async function debit(ctx: Ctx, characterId: string, purse: Purse, amount: number) {
  const column = purse === 'cash' ? 'cash' : 'bank';
  const result = await ctx.db.run(`UPDATE wallets SET ${column} = ${column} - ? WHERE character_id = ? AND ${column} >= ?`, [amount, characterId, amount]);
  if (result.changes !== 1) throw conflict(purse === 'cash' ? 'You do not have enough cash.' : 'Insufficient bank balance.', 'insufficient_funds');
}

export async function credit(ctx: Ctx, characterId: string, purse: Purse, amount: number) {
  const column = purse === 'cash' ? 'cash' : 'bank';
  const result = await ctx.db.run(`UPDATE wallets SET ${column} = ${column} + ? WHERE character_id = ?`, [amount, characterId]);
  if (result.changes !== 1) throw notFound('Recipient wallet not found.');
}

export async function record(ctx: Ctx, tx: { kind: string; from?: string | null; to?: string | null; amount: number; memo?: string; actor?: string | null; key?: string | null }) {
  await ctx.db.run(
    'INSERT INTO transactions (id, kind, from_character_id, to_character_id, amount, memo, actor_account_id, idempotency_key, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    [newId(), tx.kind, tx.from ?? null, tx.to ?? null, tx.amount, (tx.memo ?? '').slice(0, 80), tx.actor ?? null, tx.key ?? null, Date.now()],
  );
}

export async function transfer(ctx: Ctx, input: { from: string; to: string; amount: number; purse?: Purse; memo?: string; actorAccountId: string; idempotencyKey?: string }) {
  await assertAmount(ctx, input.amount);
  if (input.from === input.to) throw badRequest('You cannot send money to yourself.');
  const purse = input.purse ?? 'bank';
  const recipient = await ctx.db.get('SELECT first_name, last_name FROM characters WHERE id = ? AND deleted_at IS NULL', [input.to]);
  if (!recipient) throw notFound('That person does not exist.');
  const sender = await ctx.db.get('SELECT first_name, last_name FROM characters WHERE id = ?', [input.from]);
  const duplicate = async () => !!input.idempotencyKey && !!(await ctx.db.get('SELECT 1 AS x FROM transactions WHERE actor_account_id = ? AND idempotency_key = ?', [input.actorAccountId, input.idempotencyKey]));
  const applied = await ctx.db.tx(async () => {
    if (await duplicate()) return false;
    await debit(ctx, input.from, purse, input.amount);
    await credit(ctx, input.to, purse, input.amount);
    await record(ctx, { kind: purse === 'cash' ? 'cash_payment' : 'transfer', from: input.from, to: input.to, amount: input.amount, memo: input.memo, actor: input.actorAccountId, key: input.idempotencyKey });
    return true;
  }).catch(async (error) => {
    // A concurrent retry with the same key loses on the unique index: report it as already applied.
    if (await duplicate()) return false;
    throw error;
  });
  if (applied) {
    await notify(ctx, input.to, 'bank', 'Money received', `${sender!.first_name} ${sender!.last_name} sent you $${input.amount.toLocaleString('en-US')}${input.memo ? ` - ${input.memo}` : ''}`);
    await walletChanged(ctx, input.from, input.to);
    await progressMissions(ctx, input.from, 'transfer_made');
  }
  return { applied, to: `${recipient.first_name} ${recipient.last_name}`, wallet: await wallet(ctx, input.from) };
}

/** Move money between a character's own cash and bank. */
export async function move(ctx: Ctx, characterId: string, direction: 'deposit' | 'withdraw', amount: number, actorAccountId: string) {
  await assertAmount(ctx, amount);
  const [from, to]: [Purse, Purse] = direction === 'deposit' ? ['cash', 'bank'] : ['bank', 'cash'];
  await ctx.db.tx(async () => {
    await debit(ctx, characterId, from, amount);
    await credit(ctx, characterId, to, amount);
    await record(ctx, { kind: direction, from: characterId, to: characterId, amount, actor: actorAccountId });
  });
  await walletChanged(ctx, characterId);
  return wallet(ctx, characterId);
}

export const history = (ctx: Ctx, characterId: string, limit = 30) =>
  ctx.db.all(
    `SELECT t.id, t.kind, t.amount, t.memo, t.created_at, t.from_character_id, t.to_character_id,
       f.first_name || ' ' || f.last_name AS from_name, r.first_name || ' ' || r.last_name AS to_name
     FROM transactions t
     LEFT JOIN characters f ON f.id = t.from_character_id
     LEFT JOIN characters r ON r.id = t.to_character_id
     WHERE t.from_character_id = ? OR t.to_character_id = ? ORDER BY t.created_at DESC LIMIT ?`,
    [characterId, characterId, limit],
  );

export async function adminAdjust(ctx: Ctx, actor: Actor, characterId: string, purse: Purse, delta: number, reason: string) {
  if (!Number.isSafeInteger(delta) || delta === 0) throw badRequest('Enter a non-zero whole amount.');
  if (!reason.trim()) throw forbidden('A reason is required for balance changes.');
  await ctx.db.tx(async () => {
    if (delta > 0) await credit(ctx, characterId, purse, delta);
    else await debit(ctx, characterId, purse, -delta);
    await record(ctx, { kind: delta > 0 ? 'admin_credit' : 'admin_debit', to: delta > 0 ? characterId : null, from: delta < 0 ? characterId : null, amount: Math.abs(delta), memo: reason, actor: actor.id });
    await audit(ctx, actor, 'economy.adjusted', characterId, { purse, delta, reason });
  });
  await notify(ctx, characterId, 'bank', 'Balance adjusted', `Staff ${delta > 0 ? 'added' : 'removed'} $${Math.abs(delta)}: ${reason}`);
  await walletChanged(ctx, characterId);
  return wallet(ctx, characterId);
}
