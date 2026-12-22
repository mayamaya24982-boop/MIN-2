import { createInterface } from 'node:readline/promises';
import { createContext } from '../app.ts';
import { loadConfig } from '../config.ts';
import { createAccount, setRole, USERNAME_PATTERN } from '../modules/identity.ts';
import { SYSTEM } from '../modules/context.ts';

// Usage: npm run create-owner -w backend  (or set OWNER_USERNAME / OWNER_PASSWORD)
const ctx = await createContext(loadConfig());
let username = process.env.OWNER_USERNAME ?? '';
let password = process.env.OWNER_PASSWORD ?? '';
if (!username || !password) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  username = username || (await rl.question('Owner username: ')).trim();
  password = password || (await rl.question('Owner password (8+ characters, visible while typing): '));
  rl.close();
}
if (!USERNAME_PATTERN.test(username)) throw new Error('Usernames are 3-16 letters, numbers or underscores.');
const existing = await ctx.db.get('SELECT id FROM accounts WHERE username_key = ?', [username.toLowerCase()]);
if (existing) {
  await setRole(ctx, SYSTEM, existing.id, 'owner');
  console.log(`${username} is now an owner. (The existing password was kept.)`);
} else {
  const account = await createAccount(ctx, username, password, 'owner');
  console.log(`Owner ${username} created. Recovery codes (store them safely, shown once):\n  ${account.recoveryCodes.join('\n  ')}`);
}
await ctx.db.close();
