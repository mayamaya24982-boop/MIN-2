import { defaultDoc, UI_SCHEMAS, UI_SURFACES, type UiDocs, type UiSurface } from '@thamburaan/shared/ui';
import { badRequest, notFound } from '../lib/errors.ts';
import { audit } from './audit.ts';
import type { Actor, Ctx } from './context.ts';

/** Drafts, publishing, immutable version history and rollback for every UI Studio surface. */
export async function ensureUiDefaults(ctx: Ctx) {
  for (const surface of UI_SURFACES) {
    if (await ctx.db.get('SELECT 1 AS x FROM ui_documents WHERE surface = ?', [surface])) continue;
    const json = JSON.stringify(defaultDoc(surface));
    await ctx.db.tx(async () => {
      await ctx.db.run('INSERT INTO ui_documents (surface, draft_json, published_json, published_version, updated_at, updated_by) VALUES (?,?,?,1,?,?)', [surface, json, json, Date.now(), 'system']);
      await ctx.db.run('INSERT INTO ui_versions (surface, version, json, note, created_at, created_by) VALUES (?,1,?,?,?,?)', [surface, json, 'Initial defaults', Date.now(), 'system']);
    });
  }
}

export const assertSurface = (surface: string): UiSurface => {
  if (!(UI_SURFACES as readonly string[]).includes(surface)) throw notFound('Unknown UI surface.');
  return surface as UiSurface;
};

const parse = <S extends UiSurface>(surface: S, json: string) => UI_SCHEMAS[surface].parse(JSON.parse(json)) as UiDocs[S];

export async function getUiDocument<S extends UiSurface>(ctx: Ctx, surface: S) {
  const row = await ctx.db.get('SELECT * FROM ui_documents WHERE surface = ?', [surface]);
  if (!row) throw notFound('UI document missing. Restart the API to recreate defaults.');
  return {
    surface,
    draft: parse(surface, row.draft_json),
    published: parse(surface, row.published_json),
    publishedVersion: row.published_version as number,
    dirty: row.draft_json !== row.published_json,
    updatedAt: row.updated_at as number,
    updatedBy: row.updated_by as string,
  };
}

export const publishedDoc = async <S extends UiSurface>(ctx: Ctx, surface: S): Promise<UiDocs[S]> => (await getUiDocument(ctx, surface)).published;

export async function allPublished(ctx: Ctx) {
  const entries = await Promise.all(UI_SURFACES.map(async (s) => [s, await publishedDoc(ctx, s)] as const));
  return Object.fromEntries(entries) as { [S in UiSurface]: UiDocs[S] };
}

export async function saveDraft<S extends UiSurface>(ctx: Ctx, actor: Actor, surface: S, input: unknown) {
  const parsed = UI_SCHEMAS[surface].parse(input);
  await ctx.db.run('UPDATE ui_documents SET draft_json = ?, updated_at = ?, updated_by = ? WHERE surface = ?', [JSON.stringify(parsed), Date.now(), actor.name, surface]);
  return getUiDocument(ctx, surface);
}

async function publishJson(ctx: Ctx, actor: Actor, surface: UiSurface, json: string, note: string) {
  const version = await ctx.db.tx(async () => {
    const current = (await ctx.db.get('SELECT MAX(version) AS v FROM ui_versions WHERE surface = ?', [surface]))!.v as number;
    const next = current + 1;
    await ctx.db.run('INSERT INTO ui_versions (surface, version, json, note, created_at, created_by) VALUES (?,?,?,?,?,?)', [surface, next, json, note.slice(0, 120), Date.now(), actor.name]);
    await ctx.db.run('UPDATE ui_documents SET draft_json = ?, published_json = ?, published_version = ?, updated_at = ?, updated_by = ? WHERE surface = ?', [json, json, next, Date.now(), actor.name, surface]);
    await audit(ctx, actor, 'ui.published', surface, { version: next, note });
    return next;
  });
  ctx.bus.emit('ui.published', { surface, version, doc: JSON.parse(json) }, { server: true, broadcast: true });
  return version;
}

export async function publish(ctx: Ctx, actor: Actor, surface: UiSurface, note: string) {
  const row = await ctx.db.get('SELECT draft_json, published_json FROM ui_documents WHERE surface = ?', [surface]);
  if (!row) throw notFound();
  if (row.draft_json === row.published_json) throw badRequest('There are no unpublished changes.');
  return publishJson(ctx, actor, surface, row.draft_json, note);
}

export async function rollback(ctx: Ctx, actor: Actor, surface: UiSurface, version: number) {
  const row = await ctx.db.get('SELECT json FROM ui_versions WHERE surface = ? AND version = ?', [surface, version]);
  if (!row) throw notFound('Version not found.');
  return publishJson(ctx, actor, surface, JSON.stringify(UI_SCHEMAS[surface].parse(JSON.parse(row.json))), `Rollback to v${version}`);
}

export const versions = (ctx: Ctx, surface: UiSurface) =>
  ctx.db.all('SELECT version, note, created_at, created_by FROM ui_versions WHERE surface = ? ORDER BY version DESC LIMIT 50', [surface]);
