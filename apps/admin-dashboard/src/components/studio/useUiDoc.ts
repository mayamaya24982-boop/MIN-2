'use client';
import { useCallback, useEffect, useReducer, useState } from 'react';
import { api, type HudComponent, type HudComponentId, type UiDocs, type UiSurface } from '@thamburaan/shared/web';
import { useAction, useToast } from '../common';

export type Version = { version: number; note: string; created_at: number; created_by: string };
export type ServerDoc<S extends UiSurface> = {
  draft: UiDocs[S]; published: UiDocs[S]; publishedVersion: number; updatedAt: number; updatedBy: string; versions: Version[];
  presets?: Record<string, { label: string; components: Partial<Record<HudComponentId, Partial<HudComponent>>> }>;
};

type History<D> = { doc: D | null; past: D[]; future: D[]; tag: string; at: number };
type Action<D> = { type: 'reset'; doc: D | null } | { type: 'edit'; update: (d: D) => D; tag: string; at: number } | { type: 'undo' } | { type: 'redo' };

function reducer<D>(state: History<D>, action: Action<D>): History<D> {
  if (action.type === 'reset') return { doc: action.doc, past: [], future: [], tag: '', at: 0 };
  if (!state.doc) return state;
  if (action.type === 'undo') {
    const previous = state.past.at(-1);
    return previous ? { ...state, doc: previous, past: state.past.slice(0, -1), future: [state.doc, ...state.future], tag: '' } : state;
  }
  if (action.type === 'redo') {
    const [next, ...rest] = state.future;
    return next ? { ...state, doc: next, past: [...state.past, state.doc], future: rest, tag: '' } : state;
  }
  // Edits with the same tag collapse into one undo step: a whole pointer drag however long it lasts,
  // and quick repeats of anything else (typing, arrow keys, sliders).
  const merge = action.tag !== '' && action.tag === state.tag && (action.tag.startsWith('drag:') || action.at - state.at < 800);
  return { doc: action.update(state.doc), past: merge ? state.past : [...state.past.slice(-99), state.doc], future: [], tag: action.tag, at: action.at };
}

export type Editor<S extends UiSurface> = { doc: UiDocs[S]; setDoc: (update: (d: UiDocs[S]) => UiDocs[S], tag?: string) => void };

export function useUiDoc<S extends UiSurface>(surface: S) {
  const toast = useToast();
  const run = useAction();
  const [server, setServer] = useState<ServerDoc<S> | null>(null);
  const [history, dispatch] = useReducer(reducer<UiDocs[S]>, { doc: null, past: [], future: [], tag: '', at: 0 });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await api<ServerDoc<S>>(`/api/admin/ui/${surface}`);
    setServer(res);
    dispatch({ type: 'reset', doc: res.draft });
  }, [surface]);
  useEffect(() => {
    void load().catch((e) => toast(e.message, false));
  }, [load, toast]);

  const doc = history.doc;
  const unsaved = !!server && !!doc && JSON.stringify(doc) !== JSON.stringify(server.draft);
  const unpublished = !!server && JSON.stringify(server.draft) !== JSON.stringify(server.published);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  const setDoc = useCallback((update: (d: UiDocs[S]) => UiDocs[S], tag = '') => dispatch({ type: 'edit', update, tag, at: Date.now() }), []);
  const persist = async () => {
    const res = await api<ServerDoc<S>>(`/api/admin/ui/${surface}`, { method: 'PUT', body: { draft: doc } });
    setServer((s) => ({ ...s!, ...res }));
  };
  const wrap = async (fn: () => Promise<unknown>, success: string) => {
    setBusy(true);
    const ok = await run(fn, success);
    setBusy(false);
    return ok;
  };

  return {
    server, doc, setDoc, unsaved, unpublished, busy,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    undo: () => dispatch({ type: 'undo' }),
    redo: () => dispatch({ type: 'redo' }),
    save: () => wrap(persist, 'Draft saved'),
    publish: (note: string) => wrap(async () => {
      if (unsaved) await persist();
      await api(`/api/admin/ui/${surface}/publish`, { body: { note } });
      await load();
    }, 'Published. Players receive it now.'),
    rollback: (version: number) => wrap(async () => {
      await api(`/api/admin/ui/${surface}/rollback`, { body: { version } });
      await load();
    }, `Rolled back to version ${version}`),
    discard: () => dispatch({ type: 'edit', update: () => server!.published, tag: '', at: Date.now() }),
  };
}
