import { badRequest, conflict, forbidden, notFound } from '../lib/errors.ts';
import { newId } from '../lib/util.ts';
import { audit, recordEvent } from './audit.ts';
import { nameOf } from './communication.ts';
import type { Actor, Ctx } from './context.ts';
import { credit, debit, record, wallet, walletChanged } from './economy.ts';
import { progressMissions } from './missions.ts';
import { notify } from './notifications.ts';
import { getConfig } from './settings.ts';

// ------------------------------------------------------------------ Jobs

export async function listJobs(ctx: Ctx, characterId: string) {
  const jobs = await ctx.db.all(
    `SELECT j.*, (SELECT COUNT(*) FROM character_jobs x WHERE x.job_id = j.id) AS filled FROM jobs j WHERE j.enabled = 1 ORDER BY j.name`,
  );
  const mine = await ctx.db.get('SELECT job_id, minutes_since_pay FROM character_jobs WHERE character_id = ?', [characterId]);
  const pending = new Set((await ctx.db.all("SELECT job_id FROM job_applications WHERE character_id = ? AND status = 'pending'", [characterId])).map((r) => r.job_id));
  const { payIntervalMinutes } = await getConfig(ctx, 'economy');
  return {
    payIntervalMinutes,
    currentJob: mine?.job_id ?? null,
    nextPayInMinutes: mine ? Math.max(0, payIntervalMinutes - mine.minutes_since_pay) : null,
    jobs: jobs.map((j) => ({ id: j.id, name: j.name, description: j.description, salary: j.salary, filled: j.filled, maxSlots: j.max_slots, requiresApproval: !!j.requires_approval, pending: pending.has(j.id) })),
  };
}

async function hire(ctx: Ctx, characterId: string, jobId: string) {
  const job = await ctx.db.get('SELECT name, max_slots FROM jobs WHERE id = ? AND enabled = 1', [jobId]);
  if (!job) throw notFound('That job no longer exists.');
  if (await ctx.db.get('SELECT 1 AS x FROM character_jobs WHERE character_id = ?', [characterId])) throw conflict('Quit your current job first.');
  const filled = (await ctx.db.get('SELECT COUNT(*) AS n FROM character_jobs WHERE job_id = ?', [jobId]))!.n;
  if (filled >= job.max_slots) throw conflict('There are no open positions.');
  await ctx.db.run('INSERT INTO character_jobs (character_id, job_id, hired_at) VALUES (?,?,?)', [characterId, jobId, Date.now()]);
  return job.name as string;
}

export async function applyForJob(ctx: Ctx, characterId: string, jobId: string, message = '') {
  const job = await ctx.db.get('SELECT name, requires_approval FROM jobs WHERE id = ? AND enabled = 1', [jobId]);
  if (!job) throw notFound('That job does not exist.');
  if (job.requires_approval) {
    await ctx.db.tx(async () => {
      if (await ctx.db.get('SELECT 1 AS x FROM character_jobs WHERE character_id = ?', [characterId])) throw conflict('Quit your current job first.');
      if (await ctx.db.get("SELECT 1 AS x FROM job_applications WHERE character_id = ? AND job_id = ? AND status = 'pending'", [characterId, jobId])) throw conflict('You already applied.');
      await ctx.db.run("INSERT INTO job_applications (id, job_id, character_id, message, status, created_at) VALUES (?,?,?,?,'pending',?)", [newId(), jobId, characterId, message.slice(0, 300), Date.now()]);
    });
    await recordEvent(ctx, 'application', `${await nameOf(ctx, characterId)} applied for ${job.name}`);
    return { status: 'pending' as const, job: job.name as string };
  }
  await ctx.db.tx(async () => hire(ctx, characterId, jobId));
  await notify(ctx, characterId, 'job', 'New job', `You are now employed as ${job.name}.`);
  await progressMissions(ctx, characterId, 'job_joined');
  return { status: 'hired' as const, job: job.name as string };
}

export async function quitJob(ctx: Ctx, characterId: string) {
  const result = await ctx.db.run('DELETE FROM character_jobs WHERE character_id = ?', [characterId]);
  if (!result.changes) throw badRequest('You do not have a job.');
}

export const listApplications = (ctx: Ctx) =>
  ctx.db.all(
    `SELECT a.id, a.message, a.status, a.created_at, j.name AS job, c.first_name || ' ' || c.last_name AS applicant
     FROM job_applications a JOIN jobs j ON j.id = a.job_id JOIN characters c ON c.id = a.character_id
     WHERE a.status = 'pending' ORDER BY a.created_at`,
  );

export async function decideApplication(ctx: Ctx, actor: Actor, applicationId: string, accept: boolean) {
  const app = await ctx.db.get("SELECT job_id, character_id FROM job_applications WHERE id = ? AND status = 'pending'", [applicationId]);
  if (!app) throw notFound('Application not found.');
  let jobName = '';
  await ctx.db.tx(async () => {
    if (accept) jobName = await hire(ctx, app.character_id, app.job_id);
    else jobName = (await ctx.db.get('SELECT name FROM jobs WHERE id = ?', [app.job_id]))!.name;
    await ctx.db.run('UPDATE job_applications SET status = ?, decided_at = ?, decided_by = ? WHERE id = ?', [accept ? 'accepted' : 'rejected', Date.now(), actor.id, applicationId]);
    await audit(ctx, actor, accept ? 'job.accepted' : 'job.rejected', applicationId, { job: jobName });
  });
  await notify(ctx, app.character_id, 'job', accept ? 'Application accepted' : 'Application declined', accept ? `Welcome to your new job: ${jobName}.` : `Your application for ${jobName} was declined.`);
  if (accept) await progressMissions(ctx, app.character_id, 'job_joined');
}

/** Called once a minute for online characters. */
export async function paySalaryTick(ctx: Ctx, characterId: string) {
  const { payIntervalMinutes } = await getConfig(ctx, 'economy');
  const paid = await ctx.db.tx(async () => {
    const row = await ctx.db.get('SELECT cj.minutes_since_pay, j.salary, j.name FROM character_jobs cj JOIN jobs j ON j.id = cj.job_id WHERE cj.character_id = ?', [characterId]);
    if (!row) return undefined;
    const minutes = row.minutes_since_pay + 1;
    if (minutes < payIntervalMinutes) {
      await ctx.db.run('UPDATE character_jobs SET minutes_since_pay = ? WHERE character_id = ?', [minutes, characterId]);
      return undefined;
    }
    await ctx.db.run('UPDATE character_jobs SET minutes_since_pay = 0 WHERE character_id = ?', [characterId]);
    if (row.salary > 0) {
      await credit(ctx, characterId, 'bank', row.salary);
      await record(ctx, { kind: 'salary', to: characterId, amount: row.salary, memo: row.name });
    }
    return row;
  });
  if (paid) {
    await notify(ctx, characterId, 'bank', 'Salary received', `$${paid.salary} from your job as ${paid.name}.`);
    await walletChanged(ctx, characterId);
  }
}

// ------------------------------------------------------------------ Properties

export async function listProperties(ctx: Ctx, characterId: string) {
  const { propertySellPercent } = await getConfig(ctx, 'economy');
  const rows = await ctx.db.all(
    `SELECT p.*, c.first_name, c.last_name FROM properties p LEFT JOIN characters c ON c.id = p.owner_character_id WHERE p.enabled = 1 ORDER BY p.price`,
  );
  return rows.map((p) => ({
    id: p.id, name: p.name, description: p.description, location: p.location, price: p.price,
    owner: p.owner_character_id ? `${p.first_name} ${p.last_name}` : null, mine: p.owner_character_id === characterId,
    sellPrice: Math.floor((p.price * propertySellPercent) / 100),
  }));
}

export async function buyProperty(ctx: Ctx, characterId: string, propertyId: string) {
  const property = await ctx.db.get('SELECT name, price FROM properties WHERE id = ? AND enabled = 1', [propertyId]);
  if (!property) throw notFound('Property not found.');
  await ctx.db.tx(async () => {
    const claimed = await ctx.db.run('UPDATE properties SET owner_character_id = ?, purchased_at = ? WHERE id = ? AND owner_character_id IS NULL', [characterId, Date.now(), propertyId]);
    if (claimed.changes !== 1) throw conflict('Someone already owns this property.');
    if (property.price > 0) {
      await debit(ctx, characterId, 'bank', property.price);
      await record(ctx, { kind: 'property_purchase', from: characterId, amount: property.price, memo: property.name });
    }
  });
  await recordEvent(ctx, 'property', `${await nameOf(ctx, characterId)} bought ${property.name}`);
  await walletChanged(ctx, characterId);
  return wallet(ctx, characterId);
}

export async function sellProperty(ctx: Ctx, characterId: string, propertyId: string) {
  const property = await ctx.db.get('SELECT name, price FROM properties WHERE id = ?', [propertyId]);
  if (!property) throw notFound('Property not found.');
  const { propertySellPercent } = await getConfig(ctx, 'economy');
  const value = Math.floor((property.price * propertySellPercent) / 100);
  await ctx.db.tx(async () => {
    const released = await ctx.db.run('UPDATE properties SET owner_character_id = NULL, purchased_at = NULL WHERE id = ? AND owner_character_id = ?', [propertyId, characterId]);
    if (released.changes !== 1) throw forbidden('You do not own this property.');
    if (value > 0) {
      await credit(ctx, characterId, 'bank', value);
      await record(ctx, { kind: 'property_sale', to: characterId, amount: value, memo: property.name });
    }
  });
  await walletChanged(ctx, characterId);
  return wallet(ctx, characterId);
}

// ------------------------------------------------------------------ Shop and deliveries

export const listShop = (ctx: Ctx) => ctx.db.all('SELECT id, name, description, price, material, quantity FROM shop_items WHERE enabled = 1 ORDER BY price');

export async function buyItem(ctx: Ctx, characterId: string, itemId: string) {
  const item = await ctx.db.get('SELECT * FROM shop_items WHERE id = ? AND enabled = 1', [itemId]);
  if (!item) throw notFound('That item is not for sale.');
  const deliveryId = newId();
  await ctx.db.tx(async () => {
    if (item.price > 0) {
      await debit(ctx, characterId, 'bank', item.price);
      await record(ctx, { kind: 'shop', from: characterId, amount: item.price, memo: item.name });
    }
    await ctx.db.run('INSERT INTO deliveries (id, character_id, material, quantity, label, created_at) VALUES (?,?,?,?,?,?)', [deliveryId, characterId, item.material, item.quantity, item.name, Date.now()]);
  });
  const owner = await ctx.db.get('SELECT m.uuid FROM characters c JOIN minecraft_links m ON m.account_id = c.account_id WHERE c.id = ?', [characterId]);
  ctx.bus.emit('delivery.pending', { characterId, uuid: owner?.uuid ?? null }, { server: true });
  await walletChanged(ctx, characterId);
  await progressMissions(ctx, characterId, 'item_purchased');
  return { delivery: item.name as string, wallet: await wallet(ctx, characterId) };
}

/** Each delivery is claimed exactly once before the game server hands out items. */
export async function claimDeliveries(ctx: Ctx, characterId: string) {
  const pending = await ctx.db.all('SELECT id, material, quantity, label FROM deliveries WHERE character_id = ? AND delivered_at IS NULL ORDER BY created_at', [characterId]);
  const claimed = [];
  for (const d of pending) {
    const result = await ctx.db.run('UPDATE deliveries SET delivered_at = ? WHERE id = ? AND delivered_at IS NULL', [Date.now(), d.id]);
    if (result.changes === 1) claimed.push({ material: d.material, quantity: d.quantity, label: d.label });
  }
  return claimed;
}
