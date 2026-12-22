import { ROLE_LABELS } from '@thamburaan/shared/roles';
import { WALLPAPERS } from '@thamburaan/shared/ui';
import type { Account } from '../authentication/sessions.ts';
import { notFound } from '../lib/errors.ts';
import { getCharacter } from '../modules/characters.ts';
import { listContacts, listConversations, readMessages, searchDirectory } from '../modules/communication.ts';
import type { Ctx } from '../modules/context.ts';
import { history, wallet } from '../modules/economy.ts';
import { listMissions } from '../modules/missions.ts';
import { listNotifications, unreadNotifications } from '../modules/notifications.ts';
import { myOrganization, listOrganizations } from '../modules/organizations.ts';
import { playerSettings } from '../modules/playersettings.ts';
import { listJobs, listProperties, listShop } from '../modules/roleplay.ts';
import { serverStatus } from '../modules/serverstatus.ts';
import { getConfig } from '../modules/settings.ts';
import { feed } from '../modules/social.ts';
import { publishedDoc } from '../modules/uistudio.ts';

export type PhoneContext = { account: Account; characterId: string };
export type ViewParams = { id?: string; q?: string };

export const announcements = (ctx: Ctx, limit = 5) => ctx.db.all('SELECT id, title, body, created_at FROM announcements ORDER BY created_at DESC LIMIT ?', [limit]);

/** Read-only data for each phone screen. Used by the web phone, the in-game menus and the enhanced client. */
const VIEWS = {
  async home(ctx: Ctx, me: PhoneContext) {
    const doc = await publishedDoc(ctx, 'phone');
    const settings = await playerSettings(ctx, me.account.id, 'phone');
    const character = (await getCharacter(ctx, me.characterId))!;
    const conversations = await listConversations(ctx, me.characterId);
    const order = (id: string) => { const i = settings.appOrder.indexOf(id); return i === -1 ? 100 : i; };
    return {
      brand: { name: doc.brand, sub: doc.brandSub, accent: doc.accent, frameColor: doc.frameColor, welcomeTitle: doc.welcomeTitle, welcomeBody: doc.welcomeBody },
      wallpaper: settings.wallpaper === 'default' ? doc.wallpaper : settings.wallpaper,
      theme: settings.theme,
      sound: settings.sound,
      profile: { name: character.name, level: character.level, role: ROLE_LABELS[me.account.role], cash: character.cash, bank: character.bank, job: character.job },
      apps: doc.apps.filter((a) => a.visible && !settings.hiddenApps.includes(a.id)).sort((a, b) => order(a.id) - order(b.id)).map((a) => ({ id: a.id, label: a.label })),
      unreadMessages: conversations.reduce((n, c) => n + c.unread, 0),
      unreadNotifications: await unreadNotifications(ctx, me.characterId),
      recent: conversations.slice(0, 3),
      announcements: await announcements(ctx, 1),
    };
  },
  messages: async (ctx: Ctx, me: PhoneContext) => ({ conversations: await listConversations(ctx, me.characterId), contacts: await listContacts(ctx, me.characterId) }),
  async conversation(ctx: Ctx, me: PhoneContext, p: ViewParams) {
    if (!p.id) throw notFound('Conversation not found.');
    return readMessages(ctx, me.characterId, p.id);
  },
  contacts: async (ctx: Ctx, me: PhoneContext, p: ViewParams) => ({
    contacts: await listContacts(ctx, me.characterId),
    results: p.q && p.q.trim().length >= 2 ? await searchDirectory(ctx, me.characterId, p.q) : [],
  }),
  social: async (ctx: Ctx, me: PhoneContext) => ({ posts: await feed(ctx, me.characterId) }),
  bank: async (ctx: Ctx, me: PhoneContext) => ({
    ...(await wallet(ctx, me.characterId)),
    history: await history(ctx, me.characterId),
    contacts: await listContacts(ctx, me.characterId),
    maxTransfer: (await getConfig(ctx, 'economy')).maxTransfer,
    characterId: me.characterId,
  }),
  jobs: (ctx: Ctx, me: PhoneContext) => listJobs(ctx, me.characterId),
  properties: async (ctx: Ctx, me: PhoneContext) => ({ properties: await listProperties(ctx, me.characterId), ...(await wallet(ctx, me.characterId)) }),
  shop: async (ctx: Ctx, me: PhoneContext) => ({ items: await listShop(ctx), ...(await wallet(ctx, me.characterId)) }),
  orgs: async (ctx: Ctx, me: PhoneContext) => ({
    ...(await myOrganization(ctx, me.characterId)),
    directory: await listOrganizations(ctx),
    creationCost: (await getConfig(ctx, 'economy')).orgCreationCost,
  }),
  missions: async (ctx: Ctx, me: PhoneContext) => ({ missions: await listMissions(ctx, me.characterId) }),
  async info(ctx: Ctx) {
    const server = await getConfig(ctx, 'server');
    const status = await serverStatus(ctx);
    return {
      name: server.name,
      rules: server.rules,
      address: ctx.config.minecraftAddress,
      online: status.online,
      players: status.players.map((p) => ({ name: p.characterName ?? p.name, client: p.client })),
      announcements: await announcements(ctx),
    };
  },
  settings: async (ctx: Ctx, me: PhoneContext) => {
    const doc = await publishedDoc(ctx, 'phone');
    const hud = await publishedDoc(ctx, 'hud');
    return {
      phone: await playerSettings(ctx, me.account.id, 'phone'),
      hud: await playerSettings(ctx, me.account.id, 'hud'),
      wallpapers: ['default', ...WALLPAPERS],
      apps: doc.apps.filter((a) => a.visible),
      hudComponents: Object.fromEntries(Object.entries(hud.components).map(([id, c]) => [id, { enabled: c.enabled, locked: c.locked, scale: c.scale, anchor: c.anchor }])),
    };
  },
  async notifications(ctx: Ctx, me: PhoneContext) {
    return { notifications: await listNotifications(ctx, me.characterId) };
  },
} as const;

export type PhoneView = keyof typeof VIEWS;
export const PHONE_VIEWS = Object.keys(VIEWS) as PhoneView[];

export async function phoneView(ctx: Ctx, me: PhoneContext, view: string, params: ViewParams = {}) {
  const handler = (VIEWS as Record<string, (ctx: Ctx, me: PhoneContext, p: ViewParams) => Promise<unknown>>)[view];
  if (!handler || !Object.hasOwn(VIEWS, view)) throw notFound('Unknown screen.');
  return handler(ctx, me, params);
}
