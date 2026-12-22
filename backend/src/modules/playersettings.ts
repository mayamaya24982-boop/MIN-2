import { hudOverrideSchema } from '@thamburaan/shared/ui';
import { z } from 'zod';
import type { Ctx } from './context.ts';

export const PHONE_SETTINGS = z.object({
  wallpaper: z.enum(['default', 'aurora', 'castle', 'midnight', 'ember', 'grid']).default('default'),
  theme: z.enum(['dark', 'light']).default('dark'),
  notifications: z.boolean().default(true),
  sound: z.boolean().default(true),
  appOrder: z.array(z.string().max(20)).max(20).default([]),
  hiddenApps: z.array(z.string().max(20)).max(20).default([]),
  privacy: z.enum(['everyone', 'contacts']).default('everyone'),
});
export type PhoneSettings = z.infer<typeof PHONE_SETTINGS>;

const SCHEMAS = { phone: PHONE_SETTINGS, hud: z.preprocess((v) => v ?? {}, hudOverrideSchema) } as const;
type Surface = keyof typeof SCHEMAS;

export async function playerSettings<S extends Surface>(ctx: Ctx, accountId: string, surface: S): Promise<z.infer<(typeof SCHEMAS)[S]>> {
  const row = await ctx.db.get('SELECT json FROM player_settings WHERE account_id = ? AND surface = ?', [accountId, surface]);
  return SCHEMAS[surface].parse(row ? JSON.parse(row.json) : {}) as z.infer<(typeof SCHEMAS)[S]>;
}

export async function savePlayerSettings<S extends Surface>(ctx: Ctx, accountId: string, surface: S, value: unknown) {
  const parsed = SCHEMAS[surface].parse(value);
  await ctx.db.run(
    'INSERT INTO player_settings (account_id, surface, json, updated_at) VALUES (?,?,?,?) ON CONFLICT (account_id, surface) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at',
    [accountId, surface, JSON.stringify(parsed), Date.now()],
  );
  const link = await ctx.db.get('SELECT uuid FROM minecraft_links WHERE account_id = ?', [accountId]);
  ctx.bus.emit('settings.changed', { accountId, uuid: link?.uuid ?? null, surface }, { server: true, accounts: [accountId] });
  return parsed;
}
