import { z } from 'zod';
import type { Ctx } from './context.ts';

const int = (min: number, max: number, def: number) => z.number().int().min(min).max(max).default(def);

/** Server configuration editable from the dashboard. Every key has safe defaults. */
export const CONFIG_SCHEMAS = {
  economy: z.object({
    startingCash: int(0, 1_000_000, 500),
    startingBank: int(0, 10_000_000, 2500),
    maxTransfer: int(1, 1_000_000_000, 1_000_000),
    payIntervalMinutes: int(1, 1440, 15),
    orgCreationCost: int(0, 10_000_000, 1000),
    propertySellPercent: int(0, 100, 60),
  }),
  chat: z.object({
    bannedWords: z.array(z.string().min(2).max(40)).max(500).default([]),
    strikeLimit: int(1, 20, 3),
    muteMinutes: int(1, 10080, 5),
    spamPer10s: int(2, 30, 6),
    adCost: int(0, 100_000, 50),
  }),
  auth: z.object({
    mode: z.enum(['limbo', 'strict']).default('limbo'),
    rememberIpHours: int(0, 168, 0),
    linkCodeMinutes: int(2, 120, 15),
    ticketMinutes: int(1, 60, 5),
  }),
  gameplay: z.object({
    hungerDrainMultiplier: z.number().min(0).max(5).default(1),
    thirstEnabled: z.boolean().default(true),
    thirstPerMinute: z.number().min(0).max(20).default(1.5),
    staminaEnabled: z.boolean().default(true),
    temperatureEnabled: z.boolean().default(true),
    lowHungerWarning: z.boolean().default(true),
  }),
  server: z.object({
    name: z.string().max(40).default('Thamburaan SMP'),
    maxCharacters: int(1, 6, 3),
    rules: z.array(z.string().max(200)).max(30).default([
      'Stay in character in local chat; use /ooc for out-of-character talk.',
      'No griefing, cheating or exploiting.',
      'Respect other players and staff.',
    ]),
  }),
} as const;

export type ConfigKey = keyof typeof CONFIG_SCHEMAS;
export type ConfigValue<K extends ConfigKey> = z.infer<(typeof CONFIG_SCHEMAS)[K]>;
export const CONFIG_KEYS = Object.keys(CONFIG_SCHEMAS) as ConfigKey[];

export async function getConfig<K extends ConfigKey>(ctx: Ctx, key: K): Promise<ConfigValue<K>> {
  const row = await ctx.db.get('SELECT value_json FROM server_config WHERE key = ?', [key]);
  const stored = row ? JSON.parse(row.value_json) : {};
  return CONFIG_SCHEMAS[key].parse(stored) as ConfigValue<K>;
}

export async function setConfig<K extends ConfigKey>(ctx: Ctx, key: K, value: unknown): Promise<ConfigValue<K>> {
  const parsed = CONFIG_SCHEMAS[key].parse(value) as ConfigValue<K>;
  await ctx.db.run(
    'INSERT INTO server_config (key, value_json, updated_at) VALUES (?,?,?) ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at',
    [key, JSON.stringify(parsed), Date.now()],
  );
  ctx.bus.emit('config.updated', { key, value: parsed }, { server: true });
  return parsed;
}
