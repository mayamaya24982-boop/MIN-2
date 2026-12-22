import { z } from 'zod';

/** UI documents edited in the admin UI Studio. Every field has a default so older documents upgrade safely. */

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a #rrggbb colour');
const num = (min: number, max: number, def: number) => z.number().finite().min(min).max(max).default(def);

export const ANCHORS = ['top-left', 'top-center', 'top-right', 'middle-left', 'middle-center', 'middle-right', 'bottom-left', 'bottom-center', 'bottom-right'] as const;
export type Anchor = (typeof ANCHORS)[number];
export const FONTS = ['sans', 'condensed', 'display', 'mono', 'minecraft'] as const;
export const HUD_ICONS = ['heart', 'drumstick', 'drop', 'bolt', 'shield', 'star', 'thermometer', 'compass', 'pin', 'id', 'cash', 'bank', 'clock', 'calendar', 'bell', 'status', 'cross', 'utensils', 'none'] as const;
export type HudIcon = (typeof HUD_ICONS)[number];
export const HUD_ANIMATIONS = ['none', 'smooth', 'pulse', 'glow'] as const;

export const HUD_COMPONENTS = ['health', 'hunger', 'thirst', 'stamina', 'armor', 'experience', 'temperature', 'compass', 'coordinates', 'playerId', 'cash', 'bank', 'time', 'date', 'notifications', 'status'] as const;
export type HudComponentId = (typeof HUD_COMPONENTS)[number];

export const HUD_LABELS: Record<HudComponentId, string> = {
  health: 'Health', hunger: 'Hunger', thirst: 'Thirst', stamina: 'Stamina', armor: 'Armor', experience: 'Experience',
  temperature: 'Temperature', compass: 'Compass', coordinates: 'Coordinates', playerId: 'Player ID', cash: 'Cash',
  bank: 'Bank', time: 'Server time', date: 'Date', notifications: 'Notifications', status: 'Status',
};
/** Components drawn as a fill bar with a numeric value. */
export const BAR_COMPONENTS: readonly HudComponentId[] = ['health', 'hunger', 'thirst', 'stamina', 'armor', 'experience', 'temperature'];

export const hudComponentSchema = z.object({
  enabled: z.boolean().default(true),
  anchor: z.enum(ANCHORS).default('bottom-left'),
  x: num(-1920, 1920, 24),
  y: num(-1080, 1080, -24),
  width: num(40, 800, 260),
  height: num(12, 400, 34),
  scale: num(0.5, 3, 1),
  rotation: num(-180, 180, 0),
  color: hex.default('#8b5cf6'),
  textColor: hex.default('#f4f2ff'),
  background: hex.default('#0e0c16'),
  opacity: num(0, 1, 0.82),
  borderColor: hex.default('#2d2845'),
  borderWidth: num(0, 8, 1),
  radius: num(0, 40, 8),
  icon: z.enum(HUD_ICONS).default('none'),
  font: z.enum(FONTS).default('condensed'),
  fontSize: num(8, 48, 15),
  showIcon: z.boolean().default(true),
  showLabel: z.boolean().default(true),
  showValue: z.boolean().default(true),
  animation: z.enum(HUD_ANIMATIONS).default('smooth'),
  align: z.enum(['left', 'center', 'right']).default('left'),
  spacing: num(0, 32, 8),
  lowThreshold: num(0, 100, 25),
  locked: z.boolean().default(false),
});
export type HudComponent = z.infer<typeof hudComponentSchema>;

type Partialish = Partial<HudComponent>;
const bar = (y: number, color: string, icon: HudIcon, extra: Partialish = {}): Partialish => ({ anchor: 'bottom-left', x: 24, y, color, icon, ...extra });
const chip = (anchor: Anchor, x: number, y: number, icon: HudIcon, extra: Partialish = {}): Partialish => ({ anchor, x, y, icon, width: 170, height: 30, showLabel: false, ...extra });

export const HUD_DEFAULTS: Record<HudComponentId, Partialish> = {
  health: bar(-182, '#d6373a', 'cross'),
  stamina: bar(-142, '#eab308', 'bolt'),
  hunger: bar(-102, '#ea580c', 'utensils', { animation: 'pulse' }),
  thirst: bar(-62, '#2f7fd6', 'drop'),
  temperature: bar(-22, '#94a3b8', 'thermometer', { lowThreshold: 0 }),
  armor: bar(-222, '#9ca3af', 'shield', { enabled: false }),
  experience: bar(-24, '#22c55e', 'star', { anchor: 'bottom-center', x: 0, y: -96, width: 360, height: 24, showLabel: true }),
  compass: chip('top-center', 0, 20, 'compass', { width: 420, height: 34, align: 'center' }),
  coordinates: chip('top-left', 24, 20, 'pin', { width: 230 }),
  playerId: chip('top-right', -24, 20, 'id', { width: 190, showLabel: true }),
  cash: chip('top-right', -24, 58, 'cash', { color: '#22c55e', align: 'right' }),
  bank: chip('top-right', -24, 96, 'bank', { color: '#38bdf8', align: 'right' }),
  time: chip('top-right', -24, 134, 'clock', { width: 120 }),
  date: chip('top-right', -152, 134, 'calendar', { width: 140 }),
  notifications: chip('middle-right', -24, -120, 'bell', { width: 320, height: 64 }),
  status: chip('bottom-right', -24, -24, 'status', { width: 230 }),
};

const componentWithDefaults = (id: HudComponentId) =>
  z.preprocess((value) => ({ ...HUD_DEFAULTS[id], ...((value as object) ?? {}) }), hudComponentSchema);

export const hudDocSchema = z.object({
  preset: z.string().max(40).default('classic'),
  components: z.preprocess(
    (v) => v ?? {},
    z.object(Object.fromEntries(HUD_COMPONENTS.map((id) => [id, componentWithDefaults(id)])) as unknown as Record<HudComponentId, typeof hudComponentSchema>),
  ),
  /** Hide the vanilla heart/food rows when the custom HUD is drawn. */
  hideVanillaBars: z.boolean().default(true),
});
export type HudDoc = z.infer<typeof hudDocSchema>;

export const loginDocSchema = z.object({
  title: z.string().min(1).max(24).default('LOGIN'),
  subtitle: z.string().max(60).default('WELCOME TO THAMBURAAN SMP'),
  description: z.string().max(220).default('A premium roleplay world. Sign in to manage your characters, phone and bank, then press Play.'),
  accent: hex.default('#8b5cf6'),
  accent2: hex.default('#c084fc'),
  background: z.enum(['chevrons', 'grid', 'plain']).default('chevrons'),
  discordUrl: z.union([z.literal(''), z.url().max(200)]).default(''),
  websiteUrl: z.union([z.literal(''), z.url().max(200)]).default(''),
  showServerStatus: z.boolean().default(true),
});
export type LoginDoc = z.infer<typeof loginDocSchema>;

export const PHONE_APPS = ['messages', 'contacts', 'social', 'bank', 'jobs', 'properties', 'shop', 'orgs', 'missions', 'info', 'settings'] as const;
export type PhoneAppId = (typeof PHONE_APPS)[number];
export const PHONE_APP_LABELS: Record<PhoneAppId, string> = {
  messages: 'ThamChat', contacts: 'Contacts', social: 'Buzz', bank: 'Bank', jobs: 'Jobs', properties: 'Homes',
  shop: 'Shop', orgs: 'Guilds', missions: 'Missions', info: 'Server', settings: 'Settings',
};
export const WALLPAPERS = ['aurora', 'castle', 'midnight', 'ember', 'grid'] as const;
export type Wallpaper = (typeof WALLPAPERS)[number];

export const phoneDocSchema = z.object({
  brand: z.string().min(1).max(24).default('THAMBURAAN'),
  brandSub: z.string().max(12).default('SMP'),
  accent: hex.default('#8b5cf6'),
  frameColor: hex.default('#2a2733'),
  wallpaper: z.enum(WALLPAPERS).default('aurora'),
  welcomeTitle: z.string().max(40).default('Welcome Back!'),
  welcomeBody: z.string().max(80).default('Enjoy your stay in Thamburaan SMP'),
  apps: z
    .array(z.object({ id: z.enum(PHONE_APPS), label: z.string().min(1).max(14), visible: z.boolean() }))
    .default(() => PHONE_APPS.map((id) => ({ id, label: PHONE_APP_LABELS[id], visible: true }))),
});
export type PhoneDoc = z.infer<typeof phoneDocSchema>;

export const chatDocSchema = z.object({
  anchor: z.enum(ANCHORS).default('top-left'),
  x: num(-1920, 1920, 16),
  y: num(-1080, 1080, 60),
  width: num(200, 900, 460),
  height: num(80, 700, 260),
  opacity: num(0, 1, 0.7),
  fontSize: num(8, 32, 14),
  accent: hex.default('#8b5cf6'),
  showTimestamps: z.boolean().default(true),
  showRanks: z.boolean().default(true),
  localRadius: num(8, 128, 32),
});
export type ChatDoc = z.infer<typeof chatDocSchema>;

export const notificationsDocSchema = z.object({
  anchor: z.enum(ANCHORS).default('middle-right'),
  durationMs: num(1000, 20000, 5000),
  maxVisible: num(1, 6, 3),
  accent: hex.default('#8b5cf6'),
  sound: z.boolean().default(true),
});
export type NotificationsDoc = z.infer<typeof notificationsDocSchema>;

export const UI_SURFACES = ['hud', 'login', 'phone', 'chat', 'notifications'] as const;
export type UiSurface = (typeof UI_SURFACES)[number];
export const UI_SCHEMAS = { hud: hudDocSchema, login: loginDocSchema, phone: phoneDocSchema, chat: chatDocSchema, notifications: notificationsDocSchema } as const;
export type UiDocs = { hud: HudDoc; login: LoginDoc; phone: PhoneDoc; chat: ChatDoc; notifications: NotificationsDoc };
export const defaultDoc = <S extends UiSurface>(surface: S): UiDocs[S] => UI_SCHEMAS[surface].parse({}) as UiDocs[S];

/** Built-in HUD presets offered by the studio. Each is a partial override applied on top of the defaults. */
export const HUD_PRESETS: Record<string, { label: string; components: Partial<Record<HudComponentId, Partial<HudComponent>>> }> = {
  classic: { label: 'Classic (lower-left stack)', components: {} },
  compact: {
    label: 'Compact chips',
    components: {
      health: { width: 180, height: 26, x: 16, y: -120, showLabel: false },
      stamina: { width: 180, height: 26, x: 16, y: -90, showLabel: false },
      hunger: { width: 180, height: 26, x: 16, y: -60, showLabel: false },
      thirst: { width: 180, height: 26, x: 16, y: -30, showLabel: false },
      temperature: { enabled: false },
    },
  },
  split: {
    label: 'Split (hunger left, vitals right)',
    components: {
      health: { anchor: 'bottom-right', x: -24, y: -140 },
      stamina: { anchor: 'bottom-right', x: -24, y: -100 },
      status: { anchor: 'bottom-right', x: -24, y: -24 },
      hunger: { anchor: 'bottom-left', x: 24, y: -62 },
      thirst: { anchor: 'bottom-left', x: 24, y: -22 },
    },
  },
  minimal: {
    label: 'Minimal',
    components: {
      temperature: { enabled: false }, coordinates: { enabled: false }, date: { enabled: false }, status: { enabled: false },
      health: { y: -62, showLabel: false, width: 160 }, hunger: { y: -24, showLabel: false, width: 160 },
      stamina: { x: 192, y: -62, showLabel: false, width: 160 }, thirst: { x: 192, y: -24, showLabel: false, width: 160 },
    },
  },
};
export const applyPreset = (name: string): HudDoc => {
  const preset = HUD_PRESETS[name] ?? HUD_PRESETS.classic;
  return hudDocSchema.parse({ preset: name, components: Object.fromEntries(Object.entries(preset.components).map(([k, v]) => [k, v])) });
};

/** Player overrides: only presentation fields, and never for components the admin locked. */
export const hudOverrideSchema = z.partialRecord(
  z.enum(HUD_COMPONENTS),
  z.object({
    enabled: z.boolean(), anchor: z.enum(ANCHORS), x: z.number().min(-1920).max(1920), y: z.number().min(-1080).max(1080),
    scale: z.number().min(0.5).max(3), opacity: z.number().min(0).max(1), color: hex, width: z.number().min(40).max(800),
  }).partial().strict(),
);
export type HudOverrides = z.infer<typeof hudOverrideSchema>;

export const effectiveHud = (published: HudDoc, overrides: HudOverrides | undefined): HudDoc => {
  if (!overrides) return published;
  const components = { ...published.components };
  for (const [id, patch] of Object.entries(overrides) as [HudComponentId, Partial<HudComponent>][]) {
    if (!components[id] || components[id].locked) continue;
    components[id] = { ...components[id], ...patch };
  }
  return { ...published, components };
};
