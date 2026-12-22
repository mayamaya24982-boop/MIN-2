import { hash, verify } from '@node-rs/argon2';
import { badRequest } from '../lib/errors.ts';

/** Argon2id with OWASP-recommended parameters (19 MiB, 2 passes, 1 lane). */
// 2 = Argon2id (the library exposes Algorithm as an ambient const enum, unusable with type stripping).
const OPTIONS = { algorithm: 2, memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export const hashPassword = (password: string): Promise<string> => hash(password, OPTIONS);
export const verifyPassword = (digest: string, password: string): Promise<boolean> => verify(digest, password).catch(() => false);

let dummy: Promise<string> | undefined;
/** Spend the same time for unknown usernames so responses don't reveal which accounts exist. */
export const verifyDummy = async (password: string) => {
  dummy ??= hashPassword('timing-equalizer-password');
  await verifyPassword(await dummy, password);
};

const COMMON = new Set(['password', 'password1', 'password123', '12345678', '123456789', '1234567890', 'qwerty123', 'minecraft', 'minecraft1', 'iloveyou', '11111111', 'abc12345']);

export function assertPasswordPolicy(password: string, username: string): void {
  if (password.length < 8) throw badRequest('Password must be at least 8 characters.', 'weak_password');
  if (password.length > 128) throw badRequest('Password must be at most 128 characters.', 'weak_password');
  if (COMMON.has(password.toLowerCase())) throw badRequest('That password is too common.', 'weak_password');
  if (password.toLowerCase() === username.toLowerCase()) throw badRequest('Password cannot equal your username.', 'weak_password');
}
