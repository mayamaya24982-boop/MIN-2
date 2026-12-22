import { z } from 'zod';
import { badRequest, notFound } from '../lib/errors.ts';
import { addContact, createGroup, findByName, leaveGroup, openDirect, removeContact, sendMessage } from '../modules/communication.ts';
import type { Ctx } from '../modules/context.ts';
import { move, transfer, wallet } from '../modules/economy.ts';
import { claimMission } from '../modules/missions.ts';
import { markNotificationsRead } from '../modules/notifications.ts';
import { createOrganization, invite, kickMember, leaveOrganization, respondInvite, setRank, treasury } from '../modules/organizations.ts';
import { playerSettings, savePlayerSettings } from '../modules/playersettings.ts';
import { applyForJob, buyItem, buyProperty, quitJob, sellProperty } from '../modules/roleplay.ts';
import { comment, createPost, deletePost, react } from '../modules/social.ts';
import type { PhoneContext } from './views.ts';

const id = z.string().min(1).max(64);
const amount = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const target = z.object({ characterId: id.optional(), name: z.string().max(40).optional() });

async function resolveTarget(ctx: Ctx, t: { characterId?: string; name?: string }) {
  if (t.characterId) return t.characterId;
  if (t.name) return findByName(ctx, t.name);
  throw badRequest('Choose a person.');
}

type Handler<S extends z.ZodType> = { input: S; run: (ctx: Ctx, me: PhoneContext, input: z.infer<S>) => Promise<unknown> };
const action = <S extends z.ZodType>(input: S, run: Handler<S>['run']): Handler<S> => ({ input, run });

/** Every state-changing phone operation. Inputs are validated here; authorisation lives in each module. */
const ACTIONS = {
  'message.send': action(z.object({ conversationId: id, body: z.string().max(2000) }), (ctx, me, i) => sendMessage(ctx, me.characterId, i.conversationId, i.body)),
  'message.direct': action(target.extend({ body: z.string().max(2000).optional() }), async (ctx, me, i) => {
    const conversationId = await openDirect(ctx, me.characterId, await resolveTarget(ctx, i));
    if (i.body) await sendMessage(ctx, me.characterId, conversationId, i.body);
    return { conversationId };
  }),
  'group.create': action(z.object({ title: z.string().max(40), memberIds: z.array(id).min(1).max(19) }), async (ctx, me, i) => ({ conversationId: await createGroup(ctx, me.characterId, i.title, i.memberIds) })),
  'group.leave': action(z.object({ conversationId: id }), (ctx, me, i) => leaveGroup(ctx, me.characterId, i.conversationId)),
  'contact.add': action(target, async (ctx, me, i) => addContact(ctx, me.characterId, await resolveTarget(ctx, i))),
  'contact.remove': action(z.object({ characterId: id }), (ctx, me, i) => removeContact(ctx, me.characterId, i.characterId)),
  'post.create': action(z.object({ body: z.string().max(2000), source: z.enum(['feed', 'twt']).default('feed') }), (ctx, me, i) => createPost(ctx, me.characterId, i.body, i.source)),
  'post.comment': action(z.object({ postId: id, body: z.string().max(2000) }), (ctx, me, i) => comment(ctx, me.characterId, i.postId, i.body)),
  'post.react': action(z.object({ postId: id, kind: z.enum(['like', 'love', 'laugh', 'wow']) }), (ctx, me, i) => react(ctx, me.characterId, i.postId, i.kind)),
  'post.delete': action(z.object({ postId: id }), (ctx, me, i) => deletePost(ctx, me.characterId, i.postId)),
  'bank.transfer': action(target.extend({ amount, memo: z.string().max(80).optional(), idempotencyKey: z.string().min(8).max(64).optional() }), async (ctx, me, i) =>
    transfer(ctx, { from: me.characterId, to: await resolveTarget(ctx, i), amount: i.amount, memo: i.memo, actorAccountId: me.account.id, idempotencyKey: i.idempotencyKey })),
  'bank.deposit': action(z.object({ amount }), (ctx, me, i) => move(ctx, me.characterId, 'deposit', i.amount, me.account.id)),
  'bank.withdraw': action(z.object({ amount }), (ctx, me, i) => move(ctx, me.characterId, 'withdraw', i.amount, me.account.id)),
  'job.apply': action(z.object({ jobId: id, message: z.string().max(300).optional() }), (ctx, me, i) => applyForJob(ctx, me.characterId, i.jobId, i.message)),
  'job.quit': action(z.object({}), (ctx, me) => quitJob(ctx, me.characterId)),
  'property.buy': action(z.object({ propertyId: id }), (ctx, me, i) => buyProperty(ctx, me.characterId, i.propertyId)),
  'property.sell': action(z.object({ propertyId: id }), (ctx, me, i) => sellProperty(ctx, me.characterId, i.propertyId)),
  'shop.buy': action(z.object({ itemId: id }), (ctx, me, i) => buyItem(ctx, me.characterId, i.itemId)),
  'org.create': action(z.object({ name: z.string().max(40), tag: z.string().max(8), kind: z.enum(['organization', 'faction']), description: z.string().max(200).optional() }), (ctx, me, i) => createOrganization(ctx, me.characterId, i)),
  'org.invite': action(target, async (ctx, me, i) => invite(ctx, me.characterId, await resolveTarget(ctx, i))),
  'org.respond': action(z.object({ inviteId: id, accept: z.boolean() }), (ctx, me, i) => respondInvite(ctx, me.characterId, i.inviteId, i.accept)),
  'org.leave': action(z.object({}), (ctx, me) => leaveOrganization(ctx, me.characterId)),
  'org.kick': action(z.object({ characterId: id }), (ctx, me, i) => kickMember(ctx, me.characterId, i.characterId)),
  'org.rank': action(z.object({ characterId: id, rank: z.enum(['owner', 'officer', 'member']) }), (ctx, me, i) => setRank(ctx, me.characterId, i.characterId, i.rank)),
  'org.deposit': action(z.object({ amount }), (ctx, me, i) => treasury(ctx, me.characterId, 'deposit', i.amount)),
  'org.withdraw': action(z.object({ amount }), (ctx, me, i) => treasury(ctx, me.characterId, 'withdraw', i.amount)),
  'mission.claim': action(z.object({ missionId: id }), async (ctx, me, i) => ({ ...(await claimMission(ctx, me.characterId, i.missionId)), wallet: await wallet(ctx, me.characterId) })),
  'settings.phone': action(z.record(z.string(), z.unknown()), async (ctx, me, i) =>
    savePlayerSettings(ctx, me.account.id, 'phone', { ...(await playerSettings(ctx, me.account.id, 'phone')), ...i })),
  'settings.hud': action(z.record(z.string(), z.unknown()), (ctx, me, i) => savePlayerSettings(ctx, me.account.id, 'hud', i)),
  'notifications.read': action(z.object({}), (ctx, me) => markNotificationsRead(ctx, me.characterId)),
} as const;

export type PhoneAction = keyof typeof ACTIONS;
export const PHONE_ACTIONS = Object.keys(ACTIONS) as PhoneAction[];

export async function phoneAction(ctx: Ctx, me: PhoneContext, name: string, input: unknown) {
  if (!Object.hasOwn(ACTIONS, name)) throw notFound('Unknown action.');
  const handler = ACTIONS[name as PhoneAction] as unknown as Handler<z.ZodType>;
  const parsed = handler.input.safeParse(input ?? {});
  if (!parsed.success) throw badRequest('Invalid input.', 'invalid_input');
  return (await handler.run(ctx, me, parsed.data)) ?? { ok: true };
}
