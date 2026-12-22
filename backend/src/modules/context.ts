import type { Config } from '../config.ts';
import type { Db } from '../db/index.ts';
import type { Bus } from '../lib/bus.ts';
import type { RateLimiter } from '../lib/ratelimit.ts';

/** Services shared by every module. */
export type Ctx = { db: Db; bus: Bus; config: Config; limiter: RateLimiter };

export type Actor = { id: string | null; name: string; ip?: string };
export const SYSTEM: Actor = { id: null, name: 'system' };
